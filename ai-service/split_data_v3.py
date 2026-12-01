
import json
import hashlib

from pathlib import Path
from itertools import combinations

import pandas as pd
import numpy as np


# ==========================================
# 1. CONFIGURATION
# ==========================================

BASE = Path(__file__).resolve().parent

DATA = BASE / "data" / "v3"

OUT = BASE / "evaluation" / "v3"

TRAIN_END = pd.Timestamp("2026-09-30")

VALIDATION_END = pd.Timestamp("2026-10-31")


# ==========================================
# 2. FONCTIONS UTILITAIRES
# ==========================================

def require(condition, message):

    if not condition:

        raise ValueError(message)


def sha256_file(path):

    return hashlib.sha256(
        path.read_bytes()
    ).hexdigest()


def get_pairs(df):

    return set(
        zip(
            df["client_id"],
            df["professional_id"]
        )
    )


def describe_split(df, total_positive):

    return {

        "interactions": len(df),

        "percentage": round(
            100 * len(df) / total_positive,
            4
        ),

        "clients":
            int(df["client_id"].nunique()),

        "professionals":
            int(df["professional_id"].nunique()),

        "distinct_pairs":
            len(get_pairs(df)),

        "date_min":
            df["interaction_date"].min()
            .date().isoformat(),

        "date_max":
            df["interaction_date"].max()
            .date().isoformat()
    }


# ==========================================
# 3. CHARGEMENT DES DONNEES
# ==========================================

def load_data():

    clients = pd.read_csv(
        DATA / "clients_v3.csv"
    )

    professionals = pd.read_csv(
        DATA / "professionals_v3.csv"
    )

    categories = pd.read_csv(
        DATA / "categories_v3.csv"
    )

    interactions = pd.read_csv(
        DATA / "interactions_v3.csv"
    )

    metadata = json.loads(
        (DATA / "generation_metadata.json")
        .read_text(encoding="utf-8")
    )

    return (
        clients,
        professionals,
        categories,
        interactions,
        metadata
    )


# ==========================================
# 4. VALIDATION DES DONNEES
# ==========================================

def validate_data(
    clients,
    professionals,
    categories,
    interactions,
    metadata
):

    required_columns = {

        "interaction_id",
        "client_id",
        "professional_id",
        "category_id",
        "interaction_type",
        "weight",
        "interaction_date",
        "service_latitude",
        "service_longitude",
        "distance_km"
    }

    missing = (
        required_columns
        - set(interactions.columns)
    )

    require(
        not missing,
        f"Colonnes manquantes : {missing}"
    )

    require(
        not interactions[
            list(required_columns)
        ].isna().any().any(),
        "Valeurs obligatoires manquantes"
    )

    require(
        interactions["interaction_id"].is_unique,
        "Identifiants interactions dupliques"
    )

    for df, column in [

        (clients, "client_id"),

        (professionals, "professional_id"),

        (categories, "category_id")
    ]:

        require(
            df[column].notna().all(),
            f"Identifiants manquants : {column}"
        )

        require(
            df[column].is_unique,
            f"Identifiants dupliques : {column}"
        )

        require(
            interactions[column].isin(
                df[column]
            ).all(),
            f"Reference inconnue : {column}"
        )

    # Validation des poids

    interactions["weight"] = pd.to_numeric(
        interactions["weight"],
        errors="raise"
    )

    require(
        np.isfinite(
            interactions["weight"]
        ).all(),
        "Poids non finis"
    )

    require(
        interactions["weight"].ge(0).all(),
        "Poids negatifs detectes"
    )

    # Validation des dates

    interactions["interaction_date"] = (
        pd.to_datetime(
            interactions["interaction_date"],
            format="%Y-%m-%d",
            errors="raise"
        )
    )

    require(
        interactions["interaction_date"]
        .notna().all(),
        "Dates manquantes"
    )

    require(
        metadata["synthetic"] is True,
        "Dataset synthetique attendu"
    )

    require(
        pd.Timestamp(metadata["cutoff_date"])
        == VALIDATION_END,
        "Date de coupure incoherente"
    )

    require(
        interactions["interaction_date"].between(
            pd.Timestamp(metadata["start"]),
            pd.Timestamp(metadata["end"])
        ).all(),
        "Interactions hors periode"
    )

    require(
        TRAIN_END < VALIDATION_END,
        "Dates de separation invalides"
    )

    # Validation du contexte geographique

    for column in [

        "service_latitude",
        "service_longitude",
        "distance_km"
    ]:

        interactions[column] = pd.to_numeric(
            interactions[column],
            errors="raise"
        )

        require(
            np.isfinite(
                interactions[column]
            ).all(),
            f"Valeurs non finies : {column}"
        )

    require(
        interactions["service_latitude"]
        .between(-90, 90).all(),
        "Latitude invalide"
    )

    require(
        interactions["service_longitude"]
        .between(-180, 180).all(),
        "Longitude invalide"
    )

    require(
        interactions["distance_km"].ge(0).all(),
        "Distance negative"
    )

    print("Validation des donnees : OK")


# ==========================================
# 5. SEPARATION CHRONOLOGIQUE
# ==========================================

def split_interactions(interactions):

    positive = interactions[
        interactions["weight"] > 0
    ].copy()

    positive = positive.sort_values(
        ["interaction_date", "interaction_id"]
    ).reset_index(drop=True)

    train = positive[
        positive["interaction_date"] <= TRAIN_END
    ].copy()

    validation = positive[

        (positive["interaction_date"] > TRAIN_END)

        &

        (
            positive["interaction_date"]
            <= VALIDATION_END
        )

    ].copy()

    test = positive[

        positive["interaction_date"]
        > VALIDATION_END

    ].copy()

    return positive, train, validation, test


# ==========================================
# 6. CONTROLES ANTI-DATA LEAKAGE
# ==========================================

def validate_splits(
    positive,
    train,
    validation,
    test
):

    splits = {

        "train": train,

        "validation": validation,

        "test": test
    }

    for name, df in splits.items():

        require(
            not df.empty,
            f"Ensemble vide : {name}"
        )

        require(
            df["weight"].gt(0).all(),
            f"Poids non positif : {name}"
        )

    # Aucun evenement dans deux ensembles

    for first, second in combinations(
        splits.keys(), 2
    ):

        first_ids = set(
            splits[first]["interaction_id"]
        )

        second_ids = set(
            splits[second]["interaction_id"]
        )

        require(
            first_ids.isdisjoint(second_ids),
            f"Chevauchement : {first}/{second}"
        )

    # Ordre temporel strict

    require(
        train["interaction_date"].max()
        < validation["interaction_date"].min(),
        "Chevauchement temporel Train/Validation"
    )

    require(
        validation["interaction_date"].max()
        < test["interaction_date"].min(),
        "Chevauchement temporel Validation/Test"
    )

    # Conservation de tous les evenements positifs

    combined = pd.concat(
        [train, validation, test],
        ignore_index=True
    )

    require(
        len(combined) == len(positive),
        "Nombre interactions incoherent"
    )

    require(
        set(combined["interaction_id"])
        == set(positive["interaction_id"]),
        "Interactions perdues ou ajoutees"
    )

    print("Controles anti-Data Leakage : OK")


# ==========================================
# 7. ANALYSE DU COLD START
# ==========================================

def analyze_cold_start(
    reference,
    target
):

    known_clients = set(
        reference["client_id"]
    )

    known_professionals = set(
        reference["professional_id"]
    )

    cold_clients = sorted(

        set(target["client_id"])
        - known_clients
    )

    cold_professionals = sorted(

        set(target["professional_id"])
        - known_professionals
    )

    client_known = target[
        "client_id"
    ].isin(known_clients)

    professional_known = target[
        "professional_id"
    ].isin(known_professionals)

    return {

        "cold_clients_count":
            len(cold_clients),

        "cold_professionals_count":
            len(cold_professionals),

        "cold_client_ids":
            cold_clients,

        "cold_professional_ids":
            cold_professionals,

        "interaction_segments": {

            "warm_client_warm_professional":
                int(
                    (
                        client_known
                        & professional_known
                    ).sum()
                ),

            "cold_client_warm_professional":
                int(
                    (
                        ~client_known
                        & professional_known
                    ).sum()
                ),

            "warm_client_cold_professional":
                int(
                    (
                        client_known
                        & ~professional_known
                    ).sum()
                ),

            "cold_client_cold_professional":
                int(
                    (
                        ~client_known
                        & ~professional_known
                    ).sum()
                )
        }
    }


# ==========================================
# 8. ANALYSE DES PAIRES REPETEES
# ==========================================

def analyze_pairs(reference, target):

    reference_pairs = get_pairs(reference)

    target_pairs = get_pairs(target)

    repeated = (
        reference_pairs & target_pairs
    )

    novel = (
        target_pairs - reference_pairs
    )

    return {

        "target_distinct_pairs":
            len(target_pairs),

        "repeated_pairs":
            len(repeated),

        "novel_pairs":
            len(novel),

        "repeated_pairs_pct":
            round(
                100 * len(repeated)
                / len(target_pairs),
                4
            )
    }


# ==========================================
# 9. PROGRAMME PRINCIPAL
# ==========================================

def main():

    print("========== SPLIT DATA V3 ==========")

    (
        clients,
        professionals,
        categories,
        interactions,
        metadata
    ) = load_data()

    validate_data(
        clients,
        professionals,
        categories,
        interactions,
        metadata
    )

    (
        positive,
        train,
        validation,
        test
    ) = split_interactions(interactions)

    validate_splits(
        positive,
        train,
        validation,
        test
    )

    development = pd.concat(
        [train, validation],
        ignore_index=True
    )

    report = {

        "version": "V3",

        "synthetic": True,

        "split_method":
            "global_chronological",

        "train_end":
            TRAIN_END.date().isoformat(),

        "validation_end":
            VALIDATION_END.date().isoformat(),

        "total_interactions":
            len(interactions),

        "positive_interactions":
            len(positive),

        "excluded_non_positive":
            len(interactions) - len(positive),

        "source_sha256": {

            path.name: sha256_file(path)

            for path in sorted(
                DATA.glob("*.csv")
            )
        },

        "splits": {

            "train":
                describe_split(
                    train, len(positive)
                ),

            "validation":
                describe_split(
                    validation, len(positive)
                ),

            "test":
                describe_split(
                    test, len(positive)
                )
        },

        "cold_start": {

            "validation_vs_train":
                analyze_cold_start(
                    train, validation
                ),

            "test_vs_train":
                analyze_cold_start(
                    train, test
                ),

            "test_vs_development":
                analyze_cold_start(
                    development, test
                )
        },

        "pair_overlap": {

            "validation_vs_train":
                analyze_pairs(
                    train, validation
                ),

            "test_vs_train":
                analyze_pairs(
                    train, test
                ),

            "test_vs_development":
                analyze_pairs(
                    development, test
                )
        },

        "interaction_overlap": False,

        "temporal_overlap": False,

        "aggregation_performed": False,

        "model_trained": False
    }

    # ======================================
    # 10. SAUVEGARDE
    # ======================================

    OUT.mkdir(
        parents=True,
        exist_ok=True
    )

    outputs = {

        "train_interactions.csv": train,

        "validation_interactions.csv":
            validation,

        "test_interactions.csv": test
    }

    # Eviter un ecrasement accidentel

    target_paths = [

        OUT / filename

        for filename in outputs
    ]

    target_paths.append(
        OUT / "split_report.json"
    )

    for path in target_paths:

        if path.exists():

            raise FileExistsError(
                f"Fichier deja existant : {path}"
            )

    for filename, df in outputs.items():

        df.to_csv(
            OUT / filename,
            index=False,
            encoding="utf-8-sig",
            date_format="%Y-%m-%d"
        )

    report["output_sha256"] = {

        filename: sha256_file(
            OUT / filename
        )

        for filename in outputs
    }

    (OUT / "split_report.json").write_text(

        json.dumps(
            report,
            indent=2,
            ensure_ascii=False
        ),

        encoding="utf-8"
    )

    print("\n========== RAPPORT SPLIT ==========")

    print(
        json.dumps(
            report,
            indent=2,
            ensure_ascii=False
        )
    )

    print("\nFichiers sauvegardes dans :", OUT)

    print("\nSeparation chronologique V3 reussie !")


if __name__ == "__main__":
    main()

