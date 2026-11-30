
import json
import hashlib
import pickle
import math
import time

from pathlib import Path

import numpy as np
import pandas as pd

from candidate_service import CandidateService
from geo_utils import haversine

from recommendation_config import (
    DEFAULT_SEARCH_RADIUS_KM,
    RANDOM_STATE
)


# ==========================================
# 1. CONFIGURATION
# ==========================================

BASE = Path(__file__).resolve().parent

DATA = BASE / "data" / "v3"

EVALUATION = BASE / "evaluation" / "v3"

MODEL_DIR = BASE / "models" / "v3" / "development"

BASELINE_DIR = MODEL_DIR / "baseline"

OUT = EVALUATION / "validation_baseline"

TRAIN_FILE = EVALUATION / "train_processed.csv"

VALIDATION_FILE = EVALUATION / "validation_interactions.csv"

SPLIT_REPORT = EVALUATION / "split_report.json"

PREPROCESS_REPORT = EVALUATION / "preprocess_report.json"

TRAINING_REPORT = BASELINE_DIR / "training_report.json"

MODEL_FILE = BASELINE_DIR / "lightfm_model_v3.pkl"

MAPPINGS_FILE = MODEL_DIR / "mappings.json"

K_VALUES = (3, 5)

MAX_K = max(K_VALUES)

SEARCH_RADIUS_KM = DEFAULT_SEARCH_RADIUS_KM

METHODS = (
    "Random",
    "Popularity",
    "Nearest",
    "LightFM_WARP"
)

MODES = (
    "general",
    "discovery"
)

# Plusieurs repetitions pour stabiliser
# la baseline aleatoire.

RANDOM_REPEATS = 10


# ==========================================
# 2. FONCTIONS UTILITAIRES
# ==========================================

def require(condition, message):

    if not condition:
        raise ValueError(message)


def read_json(path):

    return json.loads(
        path.read_text(encoding="utf-8")
    )


def sha256_file(path):

    return hashlib.sha256(
        path.read_bytes()
    ).hexdigest()


def verify_hash(path, expected):

    require(
        sha256_file(path) == expected,
        f"SHA256 incorrect : {path.name}"
    )

    print(path.name, ": SHA256 OK")


# ==========================================
# 3. CHARGEMENT ET VERIFICATION
# ==========================================

def load_data():

    split_report = read_json(SPLIT_REPORT)

    preprocess_report = read_json(
        PREPROCESS_REPORT
    )

    training_report = read_json(
        TRAINING_REPORT
    )

    require(
        training_report["model_trained"] is True,
        "Modele non entraine"
    )

    require(
        training_report["source_split"] == "train",
        "Source apprentissage incorrecte"
    )

    require(
        training_report["test_used_for_training"] is False,
        "Test utilise pour apprentissage"
    )

    require(
        training_report["validation_used_for_training"] is False,
        "Validation utilisee pour apprentissage"
    )

    require(
        training_report["train_end"]
        == split_report["train_end"],
        "Date de fin Train incoherente"
    )

    verify_hash(
        TRAIN_FILE,
        preprocess_report["processed_sha256"]
    )

    verify_hash(
        VALIDATION_FILE,
        split_report["output_sha256"][
            VALIDATION_FILE.name
        ]
    )

    verify_hash(
        MODEL_FILE,
        training_report["artifact_sha256"][
            MODEL_FILE.name
        ]
    )

    verify_hash(
        MAPPINGS_FILE,
        training_report["source_sha256"][
            MAPPINGS_FILE.name
        ]
    )

    # Verifier le catalogue utilise pour
    # la selection des candidats.

    for filename in [
        "professionals_v3.csv",
        "categories_v3.csv"
    ]:

        verify_hash(
            DATA / filename,
            split_report["source_sha256"][filename]
        )

    train = pd.read_csv(TRAIN_FILE)

    validation = pd.read_csv(VALIDATION_FILE)

    mappings = read_json(MAPPINGS_FILE)

    # Charger uniquement notre propre modele local.

    with MODEL_FILE.open("rb") as file:

        model = pickle.load(file)

    professionals = pd.read_csv(
        DATA / "professionals_v3.csv"
    )

    categories = pd.read_csv(
        DATA / "categories_v3.csv"
    )

    service = CandidateService(
        professionals=professionals,
        categories=categories
    )

    return (
        train,
        validation,
        model,
        mappings,
        service,
        split_report
    )


# ==========================================
# 4. VALIDATION DES DONNEES
# ==========================================

def validate_data(
    train,
    validation,
    model,
    mappings,
    split_report
):

    required_columns = {

        "interaction_id",

        "client_id",

        "professional_id",

        "category_id",

        "weight",

        "interaction_date",

        "service_latitude",

        "service_longitude"
    }

    missing = required_columns - set(
        validation.columns
    )

    require(
        not missing,
        f"Colonnes manquantes : {missing}"
    )

    require(
        not validation[list(required_columns)]
        .isna().any().any(),
        "Valeurs obligatoires manquantes"
    )

    require(
        validation["interaction_id"].is_unique,
        "Interactions dupliquees"
    )

    require(
        len(validation)
        == split_report["splits"]["validation"][
            "interactions"
        ],
        "Nombre d'interactions incorrect"
    )

    require(
        np.isfinite(validation["weight"]).all()
        and validation["weight"].gt(0).all(),
        "Interactions non positives ou invalides"
    )

    validation["interaction_date"] = pd.to_datetime(

        validation["interaction_date"],

        format="%Y-%m-%d",

        errors="raise"
    )

    train_end = pd.Timestamp(
        split_report["train_end"]
    )

    validation_end = pd.Timestamp(
        split_report["validation_end"]
    )

    require(
        validation["interaction_date"].gt(
            train_end
        ).all(),
        "Fuite temporelle detectee"
    )

    require(
        validation["interaction_date"].le(
            validation_end
        ).all(),
        "Evenement hors Validation"
    )

    users = mappings["client_id_to_index"]

    items = mappings["professional_id_to_index"]

    require(
        set(users) == set(train["client_id"]),
        "Mapping clients non conforme au Train"
    )

    require(
        set(items) == set(train["professional_id"]),
        "Mapping professionnels non conforme"
    )

    require(
        model.user_embeddings.shape[0]
        == len(users),
        "Dimensions clients incorrectes"
    )

    require(
        model.item_embeddings.shape[0]
        == len(items),
        "Dimensions professionnels incorrectes"
    )

    # Notre Validation ne contient pas de
    # clients ou professionnels cibles cold start.

    require(
        set(validation["client_id"]).issubset(users),
        "Client inconnu dans la Validation"
    )

    require(
        set(validation["professional_id"]).issubset(items),
        "Professionnel cible inconnu"
    )

    print("\nValidation des donnees : OK")

    print("Evenements :", len(validation))

    print(
        "Clients :",
        validation["client_id"].nunique()
    )

    print(
        "Professionnels cibles :",
        validation["professional_id"].nunique()
    )


# ==========================================
# 5. POPULARITE ET HISTORIQUE
# ==========================================

def build_train_statistics(train):

    popularity = (

        train.groupby("professional_id")[
            "total_weight"
        ]

        .sum()

        .to_dict()
    )

    history = (

        train.groupby("client_id")[
            "professional_id"
        ]

        .apply(set)

        .to_dict()
    )

    print("\nPopularite issue du Train : OK")

    print("Historique clients : OK")

    return popularity, history


# ==========================================
# 6. VERIFICATION DES CANDIDATS
# ==========================================

def validate_candidates(candidates, event):

    require(
        candidates["professional_id"].is_unique,
        "Candidats dupliques"
    )

    if candidates.empty:
        return

    approved = (

        candidates["approved"]

        .astype(str)

        .str.strip()

        .str.lower()

        .eq("true")
    )

    require(
        approved.all(),
        "Professionnel non approuve"
    )

    require(
        candidates["category_id"].eq(
            event.category_id
        ).all(),
        "Categorie incorrecte"
    )

    registered = pd.to_datetime(
        candidates["registered_date"],
        errors="raise"
    )

    require(
        registered.le(event.interaction_date).all(),
        "Professionnel inscrit dans le futur"
    )

    require(
        candidates["distance_km"].le(
            SEARCH_RADIUS_KM + 1e-9
        ).all(),
        "Rayon client depasse"
    )

    require(
        candidates["distance_km"].le(
            candidates["service_radius_km"] + 1e-9
        ).all(),
        "Rayon professionnel depasse"
    )

    # Verification independante des distances.

    for row in candidates.itertuples(index=False):

        distance = haversine(

            event.service_latitude,

            event.service_longitude,

            row.latitude,

            row.longitude
        )

        require(
            np.isclose(
                distance,
                row.distance_km,
                rtol=0,
                atol=1e-6
            ),
            "Distance incorrecte"
        )


# ==========================================
# 7. CLASSEMENT DES CANDIDATS
# ==========================================

def rank_candidates(
    candidates,
    event,
    model,
    mappings,
    popularity
):

    if candidates.empty:

        return {
            method: []
            for method in METHODS
        }

    candidates = candidates.sort_values(
        "professional_id"
    ).reset_index(drop=True)

    ids = candidates[
        "professional_id"
    ].tolist()

    users = mappings["client_id_to_index"]

    items = mappings["professional_id_to_index"]

    # Tous les candidats de cette experience
    # doivent appartenir au mapping collaboratif.

    require(
        all(pid in items for pid in ids),
        "Candidat cold start : fallback necessaire"
    )

    item_indices = np.array(

        [items[pid] for pid in ids],

        dtype=np.int32
    )

    user_index = users[event.client_id]

    ml_scores = model.predict(

        user_ids=user_index,

        item_ids=item_indices,

        num_threads=1
    )

    require(
        np.isfinite(ml_scores).all(),
        "Scores LightFM invalides"
    )

    ranked = candidates.assign(

        ml_score=ml_scores,

        popularity_score=[

            popularity.get(pid, 0.0)

            for pid in ids
        ]
    )

    # Popularite : poids total decroissant.

    popularity_rank = ranked.sort_values(

        ["popularity_score", "professional_id"],

        ascending=[False, True]
    )["professional_id"].tolist()

    # Nearest : distance croissante.

    nearest_rank = ranked.sort_values(

        ["distance_km", "professional_id"],

        ascending=[True, True]
    )["professional_id"].tolist()

    # LightFM : score brut decroissant.

    ml_rank = ranked.sort_values(

        ["ml_score", "professional_id"],

        ascending=[False, True]
    )["professional_id"].tolist()

    # Seed stable par evenement.
    # Ne pas utiliser hash() de Python,
    # qui varie entre processus.

    seed_text = (

        f"{RANDOM_STATE}:"

        f"{event.interaction_id}"
    )

    seed = int.from_bytes(

        hashlib.sha256(
            seed_text.encode("utf-8")
        ).digest()[:8],

        byteorder="little"
    )

    rng = np.random.default_rng(seed)

    random_rank = rng.permutation(
        ids
    ).tolist()

    return {

        "Random": random_rank,

        "Popularity": popularity_rank,

        "Nearest": nearest_rank,

        "LightFM_WARP": ml_rank
    }


# ==========================================
# 8. METRIQUES DE CLASSEMENT
# ==========================================

def compute_metrics(
    ranked_ids,
    target_id,
    k,
    distances
):

    top_k = ranked_ids[:k]

    if target_id in top_k:

        rank = top_k.index(target_id) + 1

        hit = 1.0

        ndcg = 1.0 / math.log2(rank + 1)

        mrr = 1.0 / rank

    else:

        rank = None

        hit = 0.0

        ndcg = 0.0

        mrr = 0.0

    mean_distance = (

        float(np.mean([

            distances[pid]

            for pid in top_k
        ]))

        if top_k else None
    )

    return {

        "precision": hit / k,

        "recall": hit,

        "hit_rate": hit,

        "ndcg": ndcg,

        "mrr": mrr,

        "target_rank_at_k": rank,

        "returned_count": len(top_k),

        "mean_distance_km": mean_distance,

        "top_k_ids": "|".join(top_k)
    }


# ==========================================
# 9. REPETITIONS RANDOM
# ==========================================

def random_rankings(
    candidate_ids,
    interaction_id,
    mode
):

    candidate_ids = sorted(candidate_ids)

    for repeat in range(RANDOM_REPEATS):

        seed_text = (

            f"{RANDOM_STATE}:"

            f"{interaction_id}:"

            f"{mode}:"

            f"{repeat}"
        )

        seed = int.from_bytes(

            hashlib.sha256(
                seed_text.encode("utf-8")
            ).digest()[:8],

            byteorder="little"
        )

        rng = np.random.default_rng(seed)

        yield rng.permutation(
            candidate_ids
        ).tolist()


# ==========================================
# 10. EVALUATION CONTEXTUELLE
# ==========================================

def evaluate(
    validation,
    model,
    mappings,
    service,
    popularity,
    history
):

    details = []

    contexts = []

    start = time.perf_counter()

    validation = validation.sort_values(

        ["interaction_date", "interaction_id"]
    )

    for number, event in enumerate(

        validation.itertuples(index=False),

        start=1
    ):

        candidates, metadata = service.get_candidates(

            client_id=event.client_id,

            category_id=event.category_id,

            latitude=event.service_latitude,

            longitude=event.service_longitude,

            search_radius_km=SEARCH_RADIUS_KM,

            limit=MAX_K,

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

        target_id = event.professional_id

        target_seen = target_id in seen

        # General : tous les evenements.
        #
        # Discovery : uniquement les evenements
        # dont la cible est nouvelle pour le client.

        for mode in MODES:

            if mode == "discovery" and target_seen:

                continue

            current = candidates.copy()

            if mode == "discovery":

                current = current[

                    ~current["professional_id"].isin(
                        seen
                    )
                ].copy()

            candidate_ids = set(
                current["professional_id"]
            )

            target_eligible = (
                target_id in candidate_ids
            )

            distances = dict(zip(

                current["professional_id"],

                current["distance_km"]
            ))

            contexts.append({

                "interaction_id":
                    event.interaction_id,

                "client_id":
                    event.client_id,

                "category_id":
                    event.category_id,

                "mode": mode,

                "target_id": target_id,

                "target_seen_in_train":
                    target_seen,

                "target_eligible":
                    target_eligible,

                "candidate_count":
                    len(current),

                "empty_candidates":
                    current.empty,

                "enough_candidates_top5":
                    len(current) >= 5
            })

            rankings = rank_candidates(

                current,

                event,

                model,

                mappings,

                popularity
            )

            for method in METHODS:

                if method == "Random":

                    repetitions = list(

                        random_rankings(

                            candidate_ids,

                            event.interaction_id,

                            mode
                        )
                    )

                else:

                    repetitions = [
                        rankings[method]
                    ]

                for repeat, ranking in enumerate(
                    repetitions
                ):

                    require(
                        set(ranking) == candidate_ids
                        and len(ranking) == len(candidate_ids),
                        "Classement incomplet ou invalide"
                    )

                    for k in K_VALUES:

                        metrics = compute_metrics(

                            ranking,

                            target_id,

                            k,

                            distances
                        )

                        details.append({

                            "interaction_id":
                                event.interaction_id,

                            "client_id":
                                event.client_id,

                            "category_id":
                                event.category_id,

                            "interaction_date":
                                event.interaction_date.date().isoformat(),

                            "mode": mode,

                            "method": method,

                            "repeat": repeat,

                            "k": k,

                            "target_id":
                                target_id,

                            "target_eligible":
                                target_eligible,

                            "candidate_count":
                                len(current),

                            **metrics
                        })

        if number % 200 == 0:

            print(

                f"Progression : "

                f"{number}/{len(validation)}"
            )

    duration = time.perf_counter() - start

    return (

        pd.DataFrame(details),

        pd.DataFrame(contexts),

        duration
    )


# ==========================================
# 11. AGREGATION DES METRIQUES
# ==========================================

def summarize(details):

    metric_columns = [

        "precision",

        "recall",

        "hit_rate",

        "ndcg",

        "mrr",

        "returned_count",

        "mean_distance_km"
    ]

    rows = []

    for scope in [

        "all_events",

        "eligible_targets_only"
    ]:

        if scope == "all_events":

            subset = details.copy()

        else:

            subset = details[
                details["target_eligible"]
            ].copy()

        for (mode, method, k), group in subset.groupby(

            ["mode", "method", "k"]
        ):

            # Moyenner d'abord les repetitions
            # Random pour chaque evenement.
            #
            # Chaque evenement conserve ainsi
            # le meme poids dans la comparaison.

            per_event = group.groupby(

                ["interaction_id", "client_id"]

            )[metric_columns].mean()

            recommended_ids = set()

            for value in group["top_k_ids"]:

                if value:

                    recommended_ids.update(
                        value.split("|")
                    )

            row = {

                "scope": scope,

                "mode": mode,

                "method": method,

                "k": int(k),

                "evaluated_events":
                    len(per_event),

                "evaluated_clients":
                    per_event.index.get_level_values(
                        "client_id"
                    ).nunique(),

                "unique_recommended_professionals":
                    len(recommended_ids)
            }

            for metric in metric_columns:

                row[metric] = float(
                    per_event[metric].mean()
                )

            # Moyenne macro par client :
            # chaque client a le meme poids.

            per_client = per_event.groupby(
                level="client_id"
            )[["ndcg", "recall"]].mean()

            row["macro_client_ndcg"] = float(
                per_client["ndcg"].mean()
            )

            row["macro_client_recall"] = float(
                per_client["recall"].mean()
            )

            rows.append(row)

    return pd.DataFrame(rows).sort_values(

        ["scope", "mode", "k", "method"]

    ).reset_index(drop=True)


# ==========================================
# 12. COUVERTURE GEOGRAPHIQUE
# ==========================================

def summarize_contexts(contexts):

    rows = []

    for mode, group in contexts.groupby("mode"):

        rows.append({

            "mode": mode,

            "events": len(group),

            "clients":
                group["client_id"].nunique(),

            "eligible_targets":
                int(group["target_eligible"].sum()),

            "ineligible_targets":
                int((~group["target_eligible"]).sum()),

            "target_coverage_pct":
                float(
                    group["target_eligible"].mean()
                    * 100
                ),

            "empty_candidate_events":
                int(group["empty_candidates"].sum()),

            "candidate_coverage_pct":
                float(
                    (~group["empty_candidates"]).mean()
                    * 100
                ),

            "top5_coverage_pct":
                float(
                    group["enough_candidates_top5"].mean()
                    * 100
                ),

            "mean_candidates":
                float(group["candidate_count"].mean())
        })

    return pd.DataFrame(rows)


# ==========================================
# 13. VERIFICATION DES RESULTATS
# ==========================================

def validate_results(
    details,
    contexts,
    summary,
    validation
):

    general = contexts[
        contexts["mode"] == "general"
    ]

    require(
        len(general) == len(validation),
        "Evenements General manquants"
    )

    require(
        not contexts.duplicated(
            ["interaction_id", "mode"]
        ).any(),
        "Contextes dupliques"
    )

    require(
        not details.duplicated([

            "interaction_id",

            "mode",

            "method",

            "repeat",

            "k"
        ]).any(),
        "Resultats dupliques"
    )

    for mode, group in contexts.groupby("mode"):

        expected_ids = set(
            group["interaction_id"]
        )

        for method in METHODS:

            for k in K_VALUES:

                subset = details[

                    details["mode"].eq(mode)

                    & details["method"].eq(method)

                    & details["k"].eq(k)
                ]

                require(
                    set(subset["interaction_id"])
                    == expected_ids,
                    "Comparaison non equitable"
                )

                expected_repeats = (

                    RANDOM_REPEATS

                    if method == "Random"

                    else 1
                )

                require(
                    len(subset)
                    == len(expected_ids) * expected_repeats,
                    "Nombre de repetitions incorrect"
                )

    for column in [

        "precision",

        "recall",

        "hit_rate",

        "ndcg",

        "mrr"
    ]:

        require(
            details[column].between(0, 1).all(),
            f"Metrique invalide : {column}"
        )

    require(
        np.allclose(

            details["precision"],

            details["hit_rate"] / details["k"]
        ),
        "Precision incoherente"
    )

    require(
        np.allclose(

            details["recall"],

            details["hit_rate"]
        ),
        "Recall et Hit Rate incoherents"
    )

    require(
        details["returned_count"].le(
            details["k"]
        ).all(),
        "Top K depasse"
    )

    require(
        details["returned_count"].le(
            details["candidate_count"]
        ).all(),
        "Nombre de recommandations incorrect"
    )

    require(
        details.loc[

            ~details["target_eligible"],

            "hit_rate"

        ].eq(0).all(),
        "Cible ineligible recommandee"
    )

    require(
        summary["ndcg"].between(0, 1).all(),
        "NDCG agrege invalide"
    )

    print("\nVerification des metriques : OK")

    print("Comparaison equitable : OK")

    print("Contraintes geographiques : OK")


# ==========================================
# 14. SAUVEGARDE DES RESULTATS
# ==========================================

def save_results(
    details,
    contexts,
    summary,
    coverage,
    duration
):

    OUT.mkdir(
        parents=True,
        exist_ok=True
    )

    files = {

        "validation_details.csv": details,

        "validation_contexts.csv": contexts,

        "validation_summary.csv": summary,

        "validation_coverage.csv": coverage
    }

    for filename, dataframe in files.items():

        dataframe.to_csv(

            OUT / filename,

            index=False,

            encoding="utf-8-sig"
        )

    report = {

        "version": "V3",

        "stage": "12.4.2",

        "experiment": "baseline",

        "evaluation_split": "validation",

        "synthetic_data": True,

        "search_radius_km": SEARCH_RADIUS_KM,

        "k_values": list(K_VALUES),

        "methods": list(METHODS),

        "modes": list(MODES),

        "random_repeats": RANDOM_REPEATS,

        "random_state": RANDOM_STATE,

        "relevance_definition":
            "single_observed_positive_target_per_event",

        "precision_denominator":
            "requested_k",

        "popularity_source":
            "train_only",

        "history_source":
            "train_only",

        "model_source":
            "train_only",

        "discovery_policy":
            "exclude_train_history_and_repeated_targets",

        "ineligible_targets_policy":
            "count_as_misses_in_all_events",

        "empty_results_policy":
            "count_as_misses",

        "automatic_radius_expansion": False,

        "cold_start_evaluated": False,

        "geographic_violations": 0,

        "validation_evaluated": True,

        "test_evaluated": False,

        "model_retrained": False,

        "hyperparameter_tuning_performed": False,

        "duration_seconds":
            round(duration, 6),

        "coverage":
            coverage.to_dict(orient="records"),

        "source_sha256": {

            "model":
                sha256_file(MODEL_FILE),

            "train_processed":
                sha256_file(TRAIN_FILE),

            "validation":
                sha256_file(VALIDATION_FILE),

            "mappings":
                sha256_file(MAPPINGS_FILE)
        },

        "output_sha256": {

            filename:
                sha256_file(OUT / filename)

            for filename in files
        }
    }

    (OUT / "validation_report.json").write_text(

        json.dumps(

            report,

            indent=2,

            ensure_ascii=False,

            allow_nan=False
        ),

        encoding="utf-8"
    )

    return report


# ==========================================
# 15. PROGRAMME PRINCIPAL
# ==========================================

def main():

    print("========== EVALUATION VALIDATION V3 ==========")

    if OUT.exists() and any(OUT.iterdir()):

        raise FileExistsError(
            f"Resultats deja existants : {OUT}"
        )

    (

        train,

        validation,

        model,

        mappings,

        service,

        split_report

    ) = load_data()

    validate_data(

        train,

        validation,

        model,

        mappings,

        split_report
    )

    popularity, history = build_train_statistics(
        train
    )

    print("\n========== EVALUATION ==========")

    print("Rayon :", SEARCH_RADIUS_KM, "km")

    print("Top K :", K_VALUES)

    print("Methodes :", METHODS)

    details, contexts, duration = evaluate(

        validation,

        model,

        mappings,

        service,

        popularity,

        history
    )

    summary = summarize(details)

    coverage = summarize_contexts(contexts)

    validate_results(

        details,

        contexts,

        summary,

        validation
    )

    report = save_results(

        details,

        contexts,

        summary,

        coverage,

        duration
    )

    print("\n========== COUVERTURE ==========")

    print(
        coverage.round(4).to_string(index=False)
    )

    columns = [

        "scope",

        "mode",

        "method",

        "k",

        "evaluated_events",

        "precision",

        "recall",

        "ndcg",

        "mrr",

        "mean_distance_km"
    ]

    print("\n========== RESULTATS ==========")

    print(

        summary[columns]

        .round(4)

        .to_string(index=False)
    )

    print("\n========== RAPPORT ==========")

    print(
        json.dumps(report, indent=2)
    )

    print("\nResultats sauvegardes dans :", OUT)

    print("\nEvaluation Validation V3 reussie !")


if __name__ == "__main__":
    main()

