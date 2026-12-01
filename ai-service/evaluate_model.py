
import json
from pathlib import Path

import numpy as np
import pandas as pd

from lightfm import LightFM
from lightfm.data import Dataset


# 1. Configuration
BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data" / "v2"
EVAL_DIR = BASE_DIR / "evaluation" / "v2"

K_VALUES = [3, 5]
RANDOM_STATE = 42

MODEL_PARAMS = {
    "no_components": 20,
    "loss": "warp",
    "learning_rate": 0.05,
    "random_state": RANDOM_STATE
}

EPOCHS = 30
NUM_THREADS = 1


# 2. Calcul des metriques
def calculate_metrics(recommendations, relevant, k):

    relevant = set(relevant)

    if not relevant:
        raise ValueError("Ensemble pertinent vide.")

    top_k = recommendations[:k]

    hits = np.array(
        [int(item in relevant) for item in top_k],
        dtype=float
    )

    precision = hits.sum() / k
    recall = hits.sum() / len(relevant)

    discounts = np.log2(
        np.arange(2, len(hits) + 2)
    )

    dcg = np.sum(hits / discounts)

    ideal_length = min(k, len(relevant))

    idcg = np.sum(
        1.0 / np.log2(
            np.arange(2, ideal_length + 2)
        )
    )

    ndcg = dcg / idcg if idcg > 0 else 0.0

    return {
        "precision": float(precision),
        "recall": float(recall),
        "ndcg": float(ndcg)
    }


# 3. Classement deterministe
def rank_items(candidates, score_by_item):

    return sorted(
        candidates,
        key=lambda item: (
            -score_by_item[item],
            item
        )
    )


def main():

    # 4. Charger les donnees
    clients = pd.read_csv(
        DATA_DIR / "clients_v2.csv"
    )

    professionals = pd.read_csv(
        DATA_DIR / "professionals_v2.csv"
    )

    train = pd.read_csv(
        EVAL_DIR / "train_interactions.csv"
    )

    test = pd.read_csv(
        EVAL_DIR / "test_interactions.csv"
    )

    train_processed = pd.read_csv(
        EVAL_DIR / "train_processed.csv"
    )

    train_dates = pd.to_datetime(
        train["interaction_date"]
    )

    test_dates = pd.to_datetime(
        test["interaction_date"]
    )

    if train_dates.max() >= test_dates.min():
        raise ValueError("Separation temporelle invalide.")

    print("========== DONNEES ==========")
    print("Train :", len(train))
    print("Test :", len(test))
    print("Paires train :", len(train_processed))

    # 5. Identifier les professionnels approuves
    approved_mask = (
        professionals["approved"]
        .astype(str)
        .str.strip()
        .str.lower()
        .eq("true")
    )

    approved_items = set(
        professionals.loc[
            approved_mask,
            "professional_id"
        ]
    )

    # 6. Identifier les clients et items connus du train
    warm_users = set(train["client_id"])
    warm_items = set(train["professional_id"])

    # Le modele collaboratif est evalue uniquement
    # sur les professionnels ayant un historique.
    catalog = sorted(
        approved_items & warm_items
    )

    if len(catalog) < 2:
        raise ValueError("Catalogue eligible insuffisant.")

    # 7. Construire le Dataset LightFM
    dataset = Dataset()

    dataset.fit(
        users=clients["client_id"].tolist(),
        items=professionals["professional_id"].tolist()
    )

    interactions, weights = dataset.build_interactions(
        (
            row.client_id,
            row.professional_id,
            row.total_weight
        )
        for row in train_processed.itertuples(index=False)
    )

    user_mapping, _, item_mapping, _ = dataset.mapping()

    # 8. Entrainer un nouveau modele experimental
    print("\n========== ENTRAINEMENT ==========")

    model = LightFM(**MODEL_PARAMS)

    model.fit(
        interactions,
        sample_weight=weights,
        epochs=EPOCHS,
        num_threads=NUM_THREADS,
        verbose=True
    )

    print("Entrainement experimental termine.")

    # 9. Construire la baseline Popularity
    # Utiliser exclusivement les interactions du train.
    popularity = (
        train.groupby("professional_id")["weight"]
        .sum()
        .to_dict()
    )

    popularity_scores = {
        item: float(popularity.get(item, 0.0))
        for item in catalog
    }

    # 10. Historique par client
    history = (
        train.groupby("client_id")["professional_id"]
        .apply(set)
        .to_dict()
    )

    test_relevant = (
        test.groupby("client_id")["professional_id"]
        .apply(set)
        .to_dict()
    )

    # 11. Initialiser les resultats
    records = []

    scenario_stats = {
        "general": {
            "evaluated_users": 0,
            "skipped_users": 0,
            "cold_users": 0,
            "users_without_relevant_items": 0,
            "relevant_pairs_excluded": 0
        },
        "discovery": {
            "evaluated_users": 0,
            "skipped_users": 0,
            "cold_users": 0,
            "users_without_relevant_items": 0,
            "relevant_pairs_excluded": 0
        }
    }

    rng = np.random.default_rng(RANDOM_STATE)

    # 12. Evaluer chaque client du test
    for client_id in sorted(test_relevant):

        # Le cold start sera traite dans une autre etape.
        if client_id not in warm_users:

            for stats in scenario_stats.values():
                stats["skipped_users"] += 1
                stats["cold_users"] += 1

            continue

        # Calculer les scores LightFM sur le catalogue
        item_indices = np.array(
            [item_mapping[item] for item in catalog],
            dtype=np.int32
        )

        ml_predictions = model.predict(
            user_mapping[client_id],
            item_indices,
            num_threads=NUM_THREADS
        )

        ml_scores = dict(
            zip(catalog, ml_predictions)
        )

        # Scores aleatoires reproductibles
        random_scores = dict(
            zip(catalog, rng.random(len(catalog)))
        )

        # 13. Evaluer les deux scenarios
        for scenario in ["general", "discovery"]:

            candidates = set(catalog)

            if scenario == "discovery":
                candidates -= history.get(
                    client_id,
                    set()
                )

            # Memes candidats et memes cibles
            # pour les trois methodes.
            relevant = (
                test_relevant[client_id] & candidates
            )

            stats = scenario_stats[scenario]

            stats["relevant_pairs_excluded"] += len(
                test_relevant[client_id] - relevant
            )

            if not relevant:
                stats["skipped_users"] += 1
                stats["users_without_relevant_items"] += 1
                continue

            stats["evaluated_users"] += 1

            rankings = {
                "Random": rank_items(
                    candidates,
                    random_scores
                ),
                "Popularity": rank_items(
                    candidates,
                    popularity_scores
                ),
                "LightFM_WARP": rank_items(
                    candidates,
                    ml_scores
                )
            }

            # 14. Calculer les metriques
            for model_name, ranking in rankings.items():

                for k in K_VALUES:

                    metrics = calculate_metrics(
                        ranking,
                        relevant,
                        k
                    )

                    records.append({
                        "scenario": scenario,
                        "model": model_name,
                        "client_id": client_id,
                        "k": k,
                        "candidate_count": len(candidates),
                        "relevant_count": len(relevant),
                        "returned_count": min(k, len(ranking)),
                        **metrics
                    })

    # 15. Verifier que des resultats existent
    if not records:
        raise ValueError(
            "Aucun utilisateur eligible pour l'evaluation."
        )

    details = pd.DataFrame(records)

    # 16. Calculer les moyennes par utilisateur
    summary = (
        details.groupby(
            ["scenario", "model", "k"],
            as_index=False
        )
        .agg(
            precision=("precision", "mean"),
            recall=("recall", "mean"),
            ndcg=("ndcg", "mean"),
            evaluated_users=("client_id", "nunique"),
            avg_candidates=("candidate_count", "mean"),
            avg_returned=("returned_count", "mean")
        )
    )

    # 17. Sauvegarder les resultats
    details.to_csv(
        EVAL_DIR / "evaluation_details.csv",
        index=False,
        encoding="utf-8-sig"
    )

    summary.to_csv(
        EVAL_DIR / "evaluation_summary.csv",
        index=False,
        encoding="utf-8-sig"
    )

    report = {
        "dataset_version": "v2",
        "random_state": RANDOM_STATE,
        "model_params": MODEL_PARAMS,
        "epochs": EPOCHS,
        "num_threads": NUM_THREADS,
        "k_values": K_VALUES,
        "test_users": len(test_relevant),
        "catalog_size": len(catalog),
        "approved_items": len(approved_items),
        "warm_items": len(warm_items),
        "scenarios": scenario_stats,
        "model_saved": False
    }

    with open(
        EVAL_DIR / "evaluation_report.json",
        "w",
        encoding="utf-8"
    ) as file:
        json.dump(
            report,
            file,
            indent=4,
            ensure_ascii=False
        )

    # 18. Afficher les resultats
    print("\n========== RESULTATS ==========")

    for scenario in ["general", "discovery"]:

        print(f"\nScenario : {scenario}")

        scenario_results = summary[
            summary["scenario"] == scenario
        ]

        if scenario_results.empty:
            print("Aucun utilisateur eligible.")
            continue

        print(
            scenario_results[
                [
                    "model",
                    "k",
                    "precision",
                    "recall",
                    "ndcg",
                    "evaluated_users"
                ]
            ].round(4).to_string(index=False)
        )

    print("\n========== RAPPORT ==========")
    print(json.dumps(report, indent=4))

    print("\nResultats sauvegardes dans :", EVAL_DIR)
    print("Les modeles existants n'ont pas ete modifies.")
    print("Evaluation terminee avec succes !")


if __name__ == "__main__":
    main()

