
import json
from pathlib import Path

import numpy as np
import pandas as pd


# 1. Configuration
BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data" / "v2"
OUTPUT_DIR = BASE_DIR / "evaluation" / "v2"

TEST_RATIO = 0.20


def main():

    # 2. Charger les donnees originales
    interactions = pd.read_csv(
        DATA_DIR / "interactions_v2.csv",
        encoding="utf-8-sig"
    )

    clients = pd.read_csv(
        DATA_DIR / "clients_v2.csv"
    )

    professionals = pd.read_csv(
        DATA_DIR / "professionals_v2.csv"
    )

    print("========== CHARGEMENT ==========")
    print("Interactions initiales :", len(interactions))

    # 3. Verifier les colonnes necessaires
    required_columns = {
        "interaction_id",
        "client_id",
        "professional_id",
        "interaction_type",
        "weight",
        "interaction_date"
    }

    missing = required_columns - set(interactions.columns)

    if missing:
        raise ValueError(
            f"Colonnes manquantes : {missing}"
        )

    # 4. Verifier la qualite des donnees
    if interactions["interaction_id"].isna().any():
        raise ValueError("Identifiants d'interaction manquants.")

    if interactions["interaction_id"].duplicated().any():
        raise ValueError("Interactions dupliquees detectees.")

    interactions["weight"] = pd.to_numeric(
        interactions["weight"],
        errors="raise"
    )

    if not np.isfinite(interactions["weight"]).all():
        raise ValueError("Poids manquants ou non finis.")

    if (interactions["weight"] < 0).any():
        raise ValueError("Poids negatifs detectes.")

    if not interactions["client_id"].isin(
        clients["client_id"]
    ).all():
        raise ValueError("Identifiants clients inconnus.")

    if not interactions["professional_id"].isin(
        professionals["professional_id"]
    ).all():
        raise ValueError("Identifiants professionnels inconnus.")

    # 5. Convertir les dates
    interactions["interaction_date"] = pd.to_datetime(
        interactions["interaction_date"],
        errors="raise"
    )

    if interactions["interaction_date"].isna().any():
        raise ValueError("Dates manquantes.")

    # 6. Conserver les interactions positives
    positive = interactions[
        interactions["weight"] > 0
    ].copy()

    positive = positive.sort_values(
        ["interaction_date", "interaction_id"]
    ).reset_index(drop=True)

    print("Interactions positives :", len(positive))
    print(
        "Interactions exclues :",
        len(interactions) - len(positive)
    )

    if len(positive) < 2:
        raise ValueError("Pas assez d'interactions.")

    # 7. Determiner la date de separation
    # Les interactions d'une meme date restent ensemble.
    target_train_size = int(
        len(positive) * (1 - TEST_RATIO)
    )

    daily_counts = positive.groupby(
        "interaction_date"
    ).size()

    cumulative = daily_counts.cumsum()

    # Exclure la derniere date pour garantir un test non vide
    possible_cutoffs = cumulative.iloc[:-1]

    if possible_cutoffs.empty:
        raise ValueError(
            "Au moins deux dates distinctes sont necessaires."
        )

    cutoff_date = (
        possible_cutoffs - target_train_size
    ).abs().idxmin()

    # 8. Separation chronologique globale
    train = positive[
        positive["interaction_date"] <= cutoff_date
    ].copy()

    test = positive[
        positive["interaction_date"] > cutoff_date
    ].copy()

    if train.empty or test.empty:
        raise ValueError("Train ou test vide.")

    # 9. Verifier l'absence de fuite temporelle
    assert (
        train["interaction_date"].max()
        < test["interaction_date"].min()
    )

    assert set(train["interaction_id"]).isdisjoint(
        set(test["interaction_id"])
    )

    # 10. Agreger uniquement le train
    train_processed = (
        train.groupby(
            ["client_id", "professional_id"],
            as_index=False
        )
        .agg(
            total_weight=("weight", "sum"),
            interaction_count=("interaction_id", "count")
        )
    )

    # 11. Identifier les paires deja connues
    train_pairs = set(
        zip(train["client_id"], train["professional_id"])
    )

    test_pairs = set(
        zip(test["client_id"], test["professional_id"])
    )

    repeated_pairs = train_pairs & test_pairs
    novel_pairs = test_pairs - train_pairs

    # 12. Identifier les utilisateurs sans historique
    cold_clients = (
        set(test["client_id"]) - set(train["client_id"])
    )

    cold_professionals = (
        set(test["professional_id"])
        - set(train["professional_id"])
    )

    # 13. Sauvegarder dans un dossier independant
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    train.to_csv(
        OUTPUT_DIR / "train_interactions.csv",
        index=False,
        encoding="utf-8-sig"
    )

    test.to_csv(
        OUTPUT_DIR / "test_interactions.csv",
        index=False,
        encoding="utf-8-sig"
    )

    train_processed.to_csv(
        OUTPUT_DIR / "train_processed.csv",
        index=False,
        encoding="utf-8-sig"
    )

    # 14. Construire le rapport
    report = {
        "dataset_version": "v2",
        "split_method": "global_temporal",
        "cutoff_date": str(cutoff_date.date()),
        "total_interactions": len(interactions),
        "positive_interactions": len(positive),
        "train_interactions": len(train),
        "test_interactions": len(test),
        "train_ratio": len(train) / len(positive),
        "test_ratio": len(test) / len(positive),
        "train_pairs": len(train_pairs),
        "test_pairs": len(test_pairs),
        "repeated_test_pairs": len(repeated_pairs),
        "novel_test_pairs": len(novel_pairs),
        "cold_clients": sorted(cold_clients),
        "cold_professionals": sorted(cold_professionals)
    }

    with open(
        OUTPUT_DIR / "split_report.json",
        "w",
        encoding="utf-8"
    ) as file:
        json.dump(
            report,
            file,
            indent=4,
            ensure_ascii=False
        )

    # 15. Afficher les resultats
    print("\n========== SEPARATION ==========")
    print(json.dumps(report, indent=4))
    print("\nFichiers sauvegardes dans :", OUTPUT_DIR)
    print("Separation terminee avec succes !")


if __name__ == "__main__":
    main()

