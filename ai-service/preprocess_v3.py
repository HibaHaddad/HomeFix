
import json
import hashlib

from pathlib import Path

import pandas as pd
import numpy as np


# ==========================================
# 1. CONFIGURATION
# ==========================================

BASE = Path(__file__).resolve().parent

OUT = BASE / "evaluation" / "v3"

TRAIN_FILE = OUT / "train_interactions.csv"

SPLIT_REPORT = OUT / "split_report.json"

PROCESSED_FILE = OUT / "train_processed.csv"

PREPROCESS_REPORT = OUT / "preprocess_report.json"

ALLOWED_TYPES = {
    "FAVORITE",
    "REQUEST",
    "COMPLETED",
    "REVIEW"
}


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


# ==========================================
# 3. CHARGEMENT DU TRAIN UNIQUEMENT
# ==========================================

def load_train():

    report = json.loads(
        SPLIT_REPORT.read_text(
            encoding="utf-8"
        )
    )

    require(
        report["version"] == "V3",
        "Version du dataset incorrecte"
    )

    require(
        report["interaction_overlap"] is False,
        "Chevauchement des interactions"
    )

    require(
        report["temporal_overlap"] is False,
        "Chevauchement temporel"
    )

    expected_hash = report[
        "output_sha256"
    ][TRAIN_FILE.name]

    actual_hash = sha256_file(TRAIN_FILE)

    require(
        actual_hash == expected_hash,
        "Le fichier Train a ete modifie"
    )

    train = pd.read_csv(TRAIN_FILE)

    print("Integrite du Train : OK")

    return train, report


# ==========================================
# 4. VALIDATION DU TRAIN
# ==========================================

def validate_train(train, report):

    required_columns = {
        "interaction_id",
        "client_id",
        "professional_id",
        "interaction_type",
        "weight",
        "rating",
        "interaction_date"
    }

    missing = required_columns - set(
        train.columns
    )

    require(
        not missing,
        f"Colonnes manquantes : {missing}"
    )

    require(
        not train.empty,
        "Train vide"
    )

    mandatory = required_columns - {"rating"}

    require(
        not train[list(mandatory)]
        .isna().any().any(),
        "Valeurs obligatoires manquantes"
    )

    require(
        train["interaction_id"].is_unique,
        "Interactions dupliquees"
    )

    require(
        len(train)
        == report["splits"]["train"]["interactions"],
        "Nombre d'interactions incorrect"
    )

    for column in [
        "interaction_id",
        "client_id",
        "professional_id"
    ]:

        require(
            train[column].astype(str)
            .str.strip().ne("").all(),
            f"Identifiant vide : {column}"
        )

    train["weight"] = pd.to_numeric(
        train["weight"],
        errors="raise"
    )

    require(
        np.isfinite(train["weight"]).all(),
        "Poids non finis"
    )

    require(
        train["weight"].gt(0).all(),
        "Poids non positifs dans le Train"
    )

    require(
        train["interaction_type"]
        .isin(ALLOWED_TYPES).all(),
        "Type d'interaction inconnu"
    )

    train["interaction_date"] = pd.to_datetime(
        train["interaction_date"],
        format="%Y-%m-%d",
        errors="raise"
    )

    train_end = pd.Timestamp(
        report["train_end"]
    )

    train_start = pd.Timestamp(
        report["splits"]["train"]["date_min"]
    )

    require(
        train["interaction_date"].between(
            train_start,
            train_end
        ).all(),
        "Interaction hors periode Train"
    )

    print("Validation du Train : OK")


# ==========================================
# 5. VERIFICATION DES POIDS METIER
# ==========================================

def validate_weights(train):

    expected = train["interaction_type"].map({
        "FAVORITE": 1.0,
        "REQUEST": 2.0,
        "COMPLETED": 3.0
    })

    reviews = train[
        "interaction_type"
    ].eq("REVIEW")

    ratings = pd.to_numeric(
        train["rating"],
        errors="raise"
    )

    require(
        ratings[reviews].isin(
            [1, 2, 3, 4, 5]
        ).all(),
        "Note REVIEW invalide"
    )

    require(
        ratings[~reviews].isna().all(),
        "Note presente hors REVIEW"
    )

    expected.loc[reviews] = ratings[
        reviews
    ].map({
        1: 0.0,
        2: 0.0,
        3: 1.5,
        4: 3.0,
        5: 3.0
    })

    require(
        np.allclose(
            train["weight"].to_numpy(),
            expected.to_numpy(),
            rtol=0,
            atol=1e-9
        ),
        "Ponderation metier incoherente"
    )

    print("Verification des poids : OK")


# ==========================================
# 6. AGREGATION DES INTERACTIONS
# ==========================================

def aggregate_interactions(train):

    processed = (

        train.groupby(
            ["client_id", "professional_id"],
            as_index=False
        )

        .agg(

            total_weight=(
                "weight",
                "sum"
            ),

            interaction_count=(
                "interaction_id",
                "count"
            ),

            interaction_types=(
                "interaction_type",
                lambda values: "|".join(
                    sorted(set(values))
                )
            ),

            first_interaction_date=(
                "interaction_date",
                "min"
            ),

            last_interaction_date=(
                "interaction_date",
                "max"
            )
        )
    )

    processed = processed.sort_values(
        ["client_id", "professional_id"]
    ).reset_index(drop=True)

    return processed


# ==========================================
# 7. VALIDATION DE L'AGREGATION
# ==========================================

def validate_processed(
    train,
    processed,
    report
):

    require(
        not processed.empty,
        "Dataset agrege vide"
    )

    require(
        not processed.duplicated(
            ["client_id", "professional_id"]
        ).any(),
        "Paires client-professionnel dupliquees"
    )

    require(
        len(processed)
        == report["splits"]["train"]["distinct_pairs"],
        "Nombre de paires incorrect"
    )

    require(
        np.isfinite(
            processed["total_weight"]
        ).all(),
        "Poids agreges non finis"
    )

    require(
        processed["total_weight"].gt(0).all(),
        "Poids agreges non positifs"
    )

    require(
        processed["interaction_count"].gt(0).all(),
        "Nombre d'interactions invalide"
    )

    require(
        int(processed["interaction_count"].sum())
        == len(train),
        "Interactions perdues pendant aggregation"
    )

    require(
        np.isclose(
            processed["total_weight"].sum(),
            train["weight"].sum(),
            rtol=0,
            atol=1e-9
        ),
        "Poids perdus pendant aggregation"
    )

    original_pairs = set(zip(
        train["client_id"],
        train["professional_id"]
    ))

    processed_pairs = set(zip(
        processed["client_id"],
        processed["professional_id"]
    ))

    require(
        original_pairs == processed_pairs,
        "Paires perdues ou ajoutees"
    )

    require(
        set(processed["client_id"])
        == set(train["client_id"]),
        "Clients perdus"
    )

    require(
        set(processed["professional_id"])
        == set(train["professional_id"]),
        "Professionnels perdus"
    )

    require(
        (
            processed["first_interaction_date"]
            <= processed["last_interaction_date"]
        ).all(),
        "Dates agregees incoherentes"
    )

    require(
        processed["last_interaction_date"].max()
        <= pd.Timestamp(report["train_end"]),
        "Fuite temporelle detectee"
    )

    print("Validation de l'agregation : OK")


# ==========================================
# 8. CONSTRUCTION DU RAPPORT
# ==========================================

def build_report(train, processed, split_report):

    n_clients = int(
        processed["client_id"].nunique()
    )

    n_professionals = int(
        processed["professional_id"].nunique()
    )

    n_pairs = len(processed)

    possible_pairs = (
        n_clients * n_professionals
    )

    density = n_pairs / possible_pairs

    weights = processed["total_weight"]

    counts = processed["interaction_count"]

    return {

        "version": "V3",

        "stage": "12.2",

        "synthetic_data": True,

        "source_split": "train",

        "train_end": split_report["train_end"],

        "source_sha256": sha256_file(
            TRAIN_FILE
        ),

        "input_interactions": len(train),

        "output_distinct_pairs": n_pairs,

        "clients": n_clients,

        "professionals": n_professionals,

        "expected_matrix_shape": [
            n_clients,
            n_professionals
        ],

        "possible_pairs": possible_pairs,

        "expected_nonzero_entries": n_pairs,

        "expected_density_pct": round(
            density * 100,
            4
        ),

        "expected_sparsity_pct": round(
            (1 - density) * 100,
            4
        ),

        "aggregation_method":
            "sum_of_positive_weights",

        "weight_statistics": {

            "total_before":
                float(train["weight"].sum()),

            "total_after":
                float(weights.sum()),

            "min":
                float(weights.min()),

            "max":
                float(weights.max()),

            "mean":
                float(weights.mean()),

            "median":
                float(weights.median()),

            "p95":
                float(weights.quantile(0.95))
        },

        "interaction_count_statistics": {

            "min": int(counts.min()),

            "max": int(counts.max()),

            "mean": float(counts.mean()),

            "pairs_with_multiple_interactions":
                int(counts.gt(1).sum())
        },

        "validation_used_for_training": False,

        "test_used_for_training": False,

        "normalization_applied": False,

        "model_trained": False
    }


# ==========================================
# 9. PROGRAMME PRINCIPAL
# ==========================================

def main():

    print("========== PREPROCESS V3 ==========")

    # Protection contre l'ecrasement

    for path in [
        PROCESSED_FILE,
        PREPROCESS_REPORT
    ]:

        if path.exists():

            raise FileExistsError(
                f"Fichier deja existant : {path}"
            )

    train, split_report = load_train()

    validate_train(
        train,
        split_report
    )

    validate_weights(train)

    processed = aggregate_interactions(
        train
    )

    validate_processed(
        train,
        processed,
        split_report
    )

    report = build_report(
        train,
        processed,
        split_report
    )

    processed.to_csv(
        PROCESSED_FILE,
        index=False,
        encoding="utf-8-sig",
        date_format="%Y-%m-%d"
    )

    report["processed_sha256"] = sha256_file(
        PROCESSED_FILE
    )

    PREPROCESS_REPORT.write_text(

        json.dumps(
            report,
            indent=2,
            ensure_ascii=False
        ),

        encoding="utf-8"
    )

    print("\n========== APERCU ==========")

    print(
        processed.head(10)
        .to_string(index=False)
    )

    print("\n========== RAPPORT ==========")

    print(
        json.dumps(
            report,
            indent=2,
            ensure_ascii=False
        )
    )

    print("\nFichier agrege :", PROCESSED_FILE)

    print("Rapport :", PREPROCESS_REPORT)

    print("\nPretraitement V3 reussi !")


if __name__ == "__main__":
    main()

