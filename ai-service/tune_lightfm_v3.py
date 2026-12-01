
import json
import pickle
import time
import hashlib

from pathlib import Path
from itertools import product

import numpy as np
import pandas as pd

from scipy.sparse import load_npz
from lightfm import LightFM

from evaluate_validation_v3 import (
    load_data,
    validate_data,
    build_train_statistics,
    validate_candidates,
    compute_metrics
)

from recommendation_config import (
    DEFAULT_SEARCH_RADIUS_KM,
    RANDOM_STATE
)


# ==========================================
# 1. CONFIGURATION
# ==========================================

BASE = Path(__file__).resolve().parent

MODEL_DIR = BASE / "models" / "v3" / "development"

EVAL_DIR = BASE / "evaluation" / "v3"

OUT = EVAL_DIR / "hyperparameter_tuning"

BEST_DIR = MODEL_DIR / "tuned"

BASELINE_DIR = EVAL_DIR / "validation_baseline"

K_VALUES = (3, 5)

COMPONENTS = (10, 20, 40)

LEARNING_RATES = (0.01, 0.05)

EPOCHS = (15, 30, 60)

REGULARIZATION = (0.0, 0.0001)

BASELINE_CONFIG = {
    "no_components": 20,
    "learning_rate": 0.05,
    "epochs": 30,
    "user_alpha": 0.0,
    "item_alpha": 0.0
}


# ==========================================
# 2. UTILITAIRES
# ==========================================

def require(condition, message):

    if not condition:
        raise ValueError(message)


def sha256_file(path):

    return hashlib.sha256(
        path.read_bytes()
    ).hexdigest()


def read_json(path):

    return json.loads(
        path.read_text(encoding="utf-8")
    )


def save_json(path, data):

    path.write_text(
        json.dumps(
            data,
            indent=2,
            ensure_ascii=False,
            allow_nan=False
        ),
        encoding="utf-8"
    )


def verify_hash(path, expected):

    require(
        sha256_file(path) == expected,
        f"SHA256 incorrect : {path.name}"
    )

    print(path.name, ": SHA256 OK")


# ==========================================
# 3. CHARGEMENT DES MATRICES TRAIN
# ==========================================

def load_training_matrices():

    report = read_json(
        MODEL_DIR / "baseline" / "training_report.json"
    )

    for filename in (
        "train_interactions.npz",
        "train_weights.npz"
    ):

        verify_hash(
            MODEL_DIR / filename,
            report["source_sha256"][filename]
        )

    interactions = load_npz(
        MODEL_DIR / "train_interactions.npz"
    ).tocoo()

    weights = load_npz(
        MODEL_DIR / "train_weights.npz"
    ).tocoo()

    require(
        interactions.shape == weights.shape,
        "Dimensions incompatibles"
    )

    require(
        interactions.shape == (475, 138),
        "Dimensions Train inattendues"
    )

    require(
        interactions.nnz == 3648,
        "Nombre de paires incorrect"
    )

    require(
        np.array_equal(
            interactions.row,
            weights.row
        )
        and np.array_equal(
            interactions.col,
            weights.col
        ),
        "Matrices non alignees"
    )

    require(
        np.isfinite(weights.data).all()
        and (weights.data > 0).all(),
        "Poids invalides"
    )

    require(
        np.all(interactions.data == 1),
        "Matrice non binaire"
    )

    print("\nMatrices Train : OK")

    return interactions, weights


# ==========================================
# 4. PREPARATION DES CONTEXTES
# ==========================================

def prepare_contexts(
    validation,
    service,
    mappings,
    history
):

    users = mappings["client_id_to_index"]

    items = mappings["professional_id_to_index"]

    contexts = []

    validation = validation.sort_values(
        ["interaction_date", "interaction_id"]
    )

    for number, event in enumerate(
        validation.itertuples(index=False),
        start=1
    ):

        candidates, _ = service.get_candidates(

            client_id=event.client_id,

            category_id=event.category_id,

            latitude=event.service_latitude,

            longitude=event.service_longitude,

            search_radius_km=DEFAULT_SEARCH_RADIUS_KM,

            limit=max(K_VALUES),

            as_of=event.interaction_date
        )

        validate_candidates(
            candidates,
            event
        )

        seen = history.get(
            event.client_id,
            set()
        )

        for mode in ("general", "discovery"):

            if (
                mode == "discovery"
                and event.professional_id in seen
            ):
                continue

            current = candidates.copy()

            if mode == "discovery":

                current = current[
                    ~current["professional_id"].isin(
                        seen
                    )
                ]

            current = current.sort_values(
                "professional_id"
            )

            ids = current[
                "professional_id"
            ].tolist()

            require(
                all(pid in items for pid in ids),
                "Candidat absent du mapping Train"
            )

            contexts.append({

                "interaction_id":
                    event.interaction_id,

                "client_id":
                    event.client_id,

                "user_index":
                    users[event.client_id],

                "mode":
                    mode,

                "target_id":
                    event.professional_id,

                "target_eligible":
                    event.professional_id in ids,

                "candidate_ids":
                    ids,

                "item_indices":
                    np.array(
                        [items[pid] for pid in ids],
                        dtype=np.int32
                    ),

                "distances":
                    dict(zip(
                        ids,
                        current["distance_km"]
                    ))
            })

        if number % 400 == 0:

            print(
                "Preparation :",
                number,
                "/",
                len(validation)
            )

    general_count = sum(
        c["mode"] == "general"
        for c in contexts
    )

    discovery_count = sum(
        c["mode"] == "discovery"
        for c in contexts
    )

    require(
        general_count == 1859,
        "Nombre General incorrect"
    )

    require(
        discovery_count == 905,
        "Nombre Discovery incorrect"
    )

    print("\nGeneral :", general_count)

    print("Discovery :", discovery_count)

    print("Contextes prepares :", len(contexts))

    return contexts


# ==========================================
# 5. VERIFICATION DES CONTEXTES
# ==========================================

def verify_contexts(contexts):

    path = BASELINE_DIR / "validation_contexts.csv"

    report = read_json(
        BASELINE_DIR / "validation_report.json"
    )

    verify_hash(
        path,
        report["output_sha256"][path.name]
    )

    baseline = pd.read_csv(path)

    reference = {

        (row.interaction_id, row.mode): row

        for row in baseline.itertuples(index=False)
    }

    require(
        len(reference) == len(contexts),
        "Contextes incompatibles"
    )

    for context in contexts:

        key = (
            context["interaction_id"],
            context["mode"]
        )

        row = reference[key]

        require(
            row.candidate_count
            == len(context["candidate_ids"]),
            "Nombre de candidats modifie"
        )

        require(
            row.target_id == context["target_id"],
            "Cible modifiee"
        )

        require(
            bool(row.target_eligible)
            == context["target_eligible"],
            "Eligibilite modifiee"
        )

    print("Coherence des contextes : OK")


# ==========================================
# 6. EVALUATION RAPIDE
# ==========================================

def evaluate_model(model, contexts):

    rows = []

    for context in contexts:

        ids = context["candidate_ids"]

        if ids:

            scores = model.predict(

                user_ids=context["user_index"],

                item_ids=context["item_indices"],

                num_threads=1
            )

            require(
                np.isfinite(scores).all(),
                "Score non fini"
            )

            ranking = sorted(

                zip(ids, scores),

                key=lambda pair: (
                    -float(pair[1]),
                    pair[0]
                )
            )

            ranked_ids = [
                pid for pid, _ in ranking
            ]

        else:

            ranked_ids = []

        for k in K_VALUES:

            metrics = compute_metrics(

                ranked_ids,

                context["target_id"],

                k,

                context["distances"]
            )

            rows.append({

                "interaction_id":
                    context["interaction_id"],

                "client_id":
                    context["client_id"],

                "mode":
                    context["mode"],

                "target_eligible":
                    context["target_eligible"],

                "k": k,

                **metrics
            })

    details = pd.DataFrame(rows)

    results = []

    for scope in (
        "all_events",
        "eligible_targets_only"
    ):

        if scope == "all_events":

            subset = details

        else:

            subset = details[
                details["target_eligible"]
            ]

        for (mode, k), group in subset.groupby(
            ["mode", "k"]
        ):

            results.append({

                "scope": scope,

                "mode": mode,

                "k": int(k),

                "evaluated_events": len(group),

                "precision":
                    float(group["precision"].mean()),

                "recall":
                    float(group["recall"].mean()),

                "ndcg":
                    float(group["ndcg"].mean()),

                "mrr":
                    float(group["mrr"].mean()),

                "mean_distance_km":
                    float(
                        group["mean_distance_km"].mean()
                    ),

                "macro_client_ndcg":
                    float(
                        group.groupby("client_id")[
                            "ndcg"
                        ].mean().mean()
                    )
            })

    return pd.DataFrame(results)


# ==========================================
# 7. REPRODUCTION DE LA BASELINE
# ==========================================

def verify_baseline(summary):

    path = BASELINE_DIR / "validation_summary.csv"

    report = read_json(
        BASELINE_DIR / "validation_report.json"
    )

    verify_hash(
        path,
        report["output_sha256"][path.name]
    )

    reference = pd.read_csv(path)

    reference = reference[
        reference["method"] == "LightFM_WARP"
    ]

    comparison = summary.merge(

        reference,

        on=["scope", "mode", "k"],

        suffixes=("_new", "_reference"),

        validate="one_to_one"
    )

    require(
        len(comparison) == 8,
        "Comparaison baseline incomplete"
    )

    for metric in (
        "precision",
        "recall",
        "ndcg",
        "mrr",
        "mean_distance_km"
    ):

        require(
            np.allclose(

                comparison[f"{metric}_new"],

                comparison[f"{metric}_reference"],

                rtol=0,

                atol=1e-8
            ),

            f"Baseline non reproduite : {metric}"
        )

    print("Reproduction des metriques baseline : OK")


# ==========================================
# 8. CONFIGURATIONS EXPERIMENTALES
# ==========================================

def generate_configs():

    for components, lr, epochs, alpha in product(

        COMPONENTS,

        LEARNING_RATES,

        EPOCHS,

        REGULARIZATION
    ):

        yield {

            "no_components": components,

            "learning_rate": lr,

            "epochs": epochs,

            "user_alpha": alpha,

            "item_alpha": alpha
        }


def train_model(config, interactions, weights):

    model = LightFM(

        no_components=config["no_components"],

        learning_rate=config["learning_rate"],

        user_alpha=config["user_alpha"],

        item_alpha=config["item_alpha"],

        loss="warp",

        learning_schedule="adagrad",

        max_sampled=10,

        random_state=RANDOM_STATE
    )

    model.fit(

        interactions,

        sample_weight=weights,

        epochs=config["epochs"],

        num_threads=1,

        verbose=False
    )

    return model


# ==========================================
# 9. SELECTION DE LA CONFIGURATION
# ==========================================

def get_primary_result(summary):

    result = summary[

        summary["scope"].eq("all_events")

        & summary["mode"].eq("general")

        & summary["k"].eq(5)
    ]

    require(
        len(result) == 1,
        "Metrique principale introuvable"
    )

    return result.iloc[0]


def selection_key(result, config):

    # NDCG maximal.
    # Puis Recall maximal.
    # Puis modele plus compact.
    # Puis moins d'epochs.

    return (

        float(result["ndcg"]),

        float(result["recall"]),

        -config["no_components"],

        -config["epochs"]
    )


# ==========================================
# 10. GRID SEARCH
# ==========================================

def run_grid_search(
    interactions,
    weights,
    contexts
):

    configs = list(generate_configs())

    require(
        len(configs) == 36,
        "Nombre de configurations incorrect"
    )

    results = []

    all_summaries = []

    best_model = None

    best_config = None

    best_summary = None

    best_key = None

    baseline_reproduced = False

    for number, config in enumerate(
        configs,
        start=1
    ):

        experiment_id = f"EXP{number:03d}"

        start = time.perf_counter()

        model = train_model(

            config,

            interactions,

            weights
        )

        training_duration = (
            time.perf_counter() - start
        )

        summary = evaluate_model(
            model,
            contexts
        )

        result = get_primary_result(summary)

        key = selection_key(
            result,
            config
        )

        if config == BASELINE_CONFIG:

            verify_baseline(summary)

            baseline_reproduced = True

        results.append({

            "experiment_id": experiment_id,

            **config,

            "ndcg_at_5":
                float(result["ndcg"]),

            "recall_at_5":
                float(result["recall"]),

            "precision_at_5":
                float(result["precision"]),

            "mrr_at_5":
                float(result["mrr"]),

            "mean_distance_km":
                float(result["mean_distance_km"]),

            "training_duration_seconds":
                training_duration
        })

        all_summaries.append(
            summary.assign(
                experiment_id=experiment_id
            )
        )

        if best_key is None or key > best_key:

            best_key = key

            best_model = model

            best_config = {
                "experiment_id": experiment_id,
                **config
            }

            best_summary = summary.copy()

        print(

            f"[{number:02d}/36] "

            f"{experiment_id} | "

            f"components={config['no_components']} | "

            f"lr={config['learning_rate']} | "

            f"epochs={config['epochs']} | "

            f"alpha={config['user_alpha']} | "

            f"NDCG@5={result['ndcg']:.6f} | "

            f"Recall@5={result['recall']:.6f}"
        )

    require(
        baseline_reproduced,
        "Configuration baseline non testee"
    )

    leaderboard = pd.DataFrame(results)

    leaderboard = leaderboard.sort_values(

        [
            "ndcg_at_5",
            "recall_at_5",
            "no_components",
            "epochs",
            "experiment_id"
        ],

        ascending=[
            False,
            False,
            True,
            True,
            True
        ]

    ).reset_index(drop=True)

    leaderboard.insert(
        0,
        "rank",
        np.arange(1, len(leaderboard) + 1)
    )

    require(
        leaderboard.iloc[0]["experiment_id"]
        == best_config["experiment_id"],
        "Selection incoherente"
    )

    return (

        leaderboard,

        pd.concat(
            all_summaries,
            ignore_index=True
        ),

        best_model,

        best_config,

        best_summary
    )


# ==========================================
# 11. SAUVEGARDE
# ==========================================

def save_results(
    leaderboard,
    all_summaries,
    best_model,
    best_config,
    best_summary,
    contexts,
    duration
):

    OUT.mkdir(
        parents=True,
        exist_ok=False
    )

    BEST_DIR.mkdir(
        parents=True,
        exist_ok=False
    )

    leaderboard.to_csv(

        OUT / "tuning_leaderboard.csv",

        index=False,

        encoding="utf-8-sig"
    )

    all_summaries.to_csv(

        OUT / "tuning_metrics.csv",

        index=False,

        encoding="utf-8-sig"
    )

    best_summary.to_csv(

        OUT / "best_model_validation_summary.csv",

        index=False,

        encoding="utf-8-sig"
    )

    config = {

        **best_config,

        "loss": "warp",

        "learning_schedule": "adagrad",

        "max_sampled": 10,

        "random_state": RANDOM_STATE,

        "num_threads": 1,

        "source_split": "train"
    }

    save_json(
        BEST_DIR / "model_config.json",
        config
    )

    model_path = (
        BEST_DIR / "lightfm_model_v3.pkl"
    )

    with model_path.open("wb") as file:

        pickle.dump(
            best_model,
            file,
            protocol=pickle.HIGHEST_PROTOCOL
        )

    # Verifier le modele sauvegarde.

    with model_path.open("rb") as file:

        restored = pickle.load(file)

    restored_summary = evaluate_model(
        restored,
        contexts
    )

    pd.testing.assert_frame_equal(

        restored_summary,

        best_summary,

        check_exact=True
    )

    primary = get_primary_result(
        best_summary
    )

    baseline = pd.read_csv(
        BASELINE_DIR / "validation_summary.csv"
    )

    baseline = baseline[

        baseline["scope"].eq("all_events")

        & baseline["mode"].eq("general")

        & baseline["k"].eq(5)
    ]

    baseline_ml = float(
        baseline.loc[
            baseline["method"].eq("LightFM_WARP"),
            "ndcg"
        ].iloc[0]
    )

    nearest = float(
        baseline.loc[
            baseline["method"].eq("Nearest"),
            "ndcg"
        ].iloc[0]
    )

    best_ndcg = float(primary["ndcg"])

    report = {

        "version": "V3",

        "stage": "12.4.3",

        "phase": "development",

        "synthetic_data": True,

        "selection_metric":
            "general_all_events_ndcg_at_5",

        "configurations_tested": len(leaderboard),

        "training_split": "train",

        "selection_split": "validation",

        "test_evaluated": False,

        "validation_used_for_training": False,

        "test_used_for_training": False,

        "baseline_reproduced": True,

        "geographic_violations": 0,

        "search_radius_km":
            DEFAULT_SEARCH_RADIUS_KM,

        "best_config": config,

        "baseline_ndcg_at_5": baseline_ml,

        "nearest_ndcg_at_5": nearest,

        "best_ndcg_at_5": best_ndcg,

        "best_recall_at_5":
            float(primary["recall"]),

        "absolute_ndcg_improvement":
            best_ndcg - baseline_ml,

        "relative_ndcg_improvement_pct":
            100 * (
                best_ndcg - baseline_ml
            ) / baseline_ml,

        "outperforms_nearest":
            bool(best_ndcg > nearest),

        "saved_model_verified": True,

        "duration_seconds": duration,

        "source_sha256": {

            "train_interactions.npz":
                sha256_file(
                    MODEL_DIR / "train_interactions.npz"
                ),

            "train_weights.npz":
                sha256_file(
                    MODEL_DIR / "train_weights.npz"
                ),

            "mappings.json":
                sha256_file(
                    MODEL_DIR / "mappings.json"
                ),

            "validation_interactions.csv":
                sha256_file(
                    EVAL_DIR / "validation_interactions.csv"
                )
        },

        "artifact_sha256": {

            "lightfm_model_v3.pkl":
                sha256_file(model_path),

            "model_config.json":
                sha256_file(
                    BEST_DIR / "model_config.json"
                )
        },

        "output_sha256": {

            filename: sha256_file(OUT / filename)

            for filename in (
                "tuning_leaderboard.csv",
                "tuning_metrics.csv",
                "best_model_validation_summary.csv"
            )
        }
    }

    save_json(
        OUT / "tuning_report.json",
        report
    )

    return report


# ==========================================
# 12. PROGRAMME PRINCIPAL
# ==========================================

def main():

    print("========== LIGHTFM V3 TUNING ==========")

    if OUT.exists() or BEST_DIR.exists():

        raise FileExistsError(
            "Resultats tuning deja existants"
        )

    start = time.perf_counter()

    (
        train,
        validation,
        baseline_model,
        mappings,
        service,
        split_report
    ) = load_data()

    validate_data(

        train,

        validation,

        baseline_model,

        mappings,

        split_report
    )

    interactions, weights = load_training_matrices()

    _, history = build_train_statistics(train)

    print("\n========== CONTEXTES ==========")

    contexts = prepare_contexts(

        validation,

        service,

        mappings,

        history
    )

    verify_contexts(contexts)

    # Verification du modele deja sauvegarde.

    baseline_summary = evaluate_model(

        baseline_model,

        contexts
    )

    verify_baseline(baseline_summary)

    print("\n========== GRID SEARCH ==========")

    (

        leaderboard,

        all_summaries,

        best_model,

        best_config,

        best_summary

    ) = run_grid_search(

        interactions,

        weights,

        contexts
    )

    duration = time.perf_counter() - start

    report = save_results(

        leaderboard,

        all_summaries,

        best_model,

        best_config,

        best_summary,

        contexts,

        duration
    )

    print("\n========== TOP 10 ==========")

    print(

        leaderboard.head(10)

        .round(6)

        .to_string(index=False)
    )

    print("\n========== MEILLEUR MODELE ==========")

    print(
        best_summary.round(6).to_string(
            index=False
        )
    )

    print("\n========== RAPPORT ==========")

    print(
        json.dumps(report, indent=2)
    )

    print("\nOptimisation LightFM V3 reussie !")


if __name__ == "__main__":
    main()

