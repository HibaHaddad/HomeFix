
import json
import hashlib
import pickle

from pathlib import Path

import numpy as np
import pandas as pd

from scipy.sparse import save_npz, load_npz
from lightfm.data import Dataset


# ==========================================
# 1. CONFIGURATION
# ==========================================

BASE = Path(__file__).resolve().parent

EVALUATION = BASE / "evaluation" / "v3"

OUT = BASE / "models" / "v3" / "development"

PROCESSED_FILE = EVALUATION / "train_processed.csv"

PREPROCESS_REPORT = EVALUATION / "preprocess_report.json"

INTERACTIONS_FILE = OUT / "train_interactions.npz"

WEIGHTS_FILE = OUT / "train_weights.npz"

DATASET_FILE = OUT / "lightfm_dataset_v3.pkl"

MAPPINGS_FILE = OUT / "mappings.json"

MATRIX_REPORT = OUT / "matrix_report.json"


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
# 3. CHARGEMENT DES DONNEES
# ==========================================

def load_processed():

    report = json.loads(
        PREPROCESS_REPORT.read_text(
            encoding="utf-8"
        )
    )

    require(
        report["version"] == "V3",
        "Version incorrecte"
    )

    require(
        report["source_split"] == "train",
        "Seul le Train est autorise"
    )

    require(
        report["validation_used_for_training"] is False,
        "Validation utilisee prematurement"
    )

    require(
        report["test_used_for_training"] is False,
        "Test utilise prematurement"
    )

    require(
        sha256_file(PROCESSED_FILE)
        == report["processed_sha256"],
        "Le fichier agrege a ete modifie"
    )

    processed = pd.read_csv(PROCESSED_FILE)

    print("Integrite du fichier agrege : OK")

    return processed, report


# ==========================================
# 4. VALIDATION DES DONNEES
# ==========================================

def validate_processed(processed, report):

    required_columns = {
        "client_id",
        "professional_id",
        "total_weight",
        "interaction_count",
        "first_interaction_date",
        "last_interaction_date"
    }

    missing = required_columns - set(
        processed.columns
    )

    require(
        not missing,
        f"Colonnes manquantes : {missing}"
    )

    require(
        not processed.empty,
        "Dataset agrege vide"
    )

    require(
        not processed[list(required_columns)]
        .isna().any().any(),
        "Valeurs obligatoires manquantes"
    )

    require(
        not processed.duplicated(
            ["client_id", "professional_id"]
        ).any(),
        "Paires dupliquees"
    )

    for column in [
        "client_id",
        "professional_id"
    ]:

        require(
            processed[column].astype(str)
            .str.strip().ne("").all(),
            f"Identifiant vide : {column}"
        )

    processed["total_weight"] = pd.to_numeric(
        processed["total_weight"],
        errors="raise"
    )

    require(
        np.isfinite(
            processed["total_weight"]
        ).all(),
        "Poids non finis"
    )

    require(
        processed["total_weight"].gt(0).all(),
        "Poids non positifs"
    )

    counts = pd.to_numeric(
        processed["interaction_count"],
        errors="raise"
    )

    require(
        np.isfinite(counts).all()
        and counts.gt(0).all()
        and (counts % 1 == 0).all(),
        "Nombre d'interactions invalide"
    )

    require(
        len(processed)
        == report["output_distinct_pairs"],
        "Nombre de paires incorrect"
    )

    require(
        int(counts.sum())
        == report["input_interactions"],
        "Nombre d'interactions incorrect"
    )

    require(
        np.isclose(
            processed["total_weight"].sum(),
            report["weight_statistics"]["total_after"],
            rtol=0,
            atol=1e-9
        ),
        "Somme des poids incorrecte"
    )

    first_dates = pd.to_datetime(
        processed["first_interaction_date"],
        format="%Y-%m-%d",
        errors="raise"
    )

    last_dates = pd.to_datetime(
        processed["last_interaction_date"],
        format="%Y-%m-%d",
        errors="raise"
    )

    require(
        first_dates.notna().all()
        and last_dates.notna().all(),
        "Dates manquantes"
    )

    require(
        (first_dates <= last_dates).all(),
        "Dates incoherentes"
    )

    require(
        last_dates.max()
        <= pd.Timestamp(report["train_end"]),
        "Fuite temporelle detectee"
    )

    print("Validation des donnees agregees : OK")


# ==========================================
# 5. CONSTRUCTION DES MAPPINGS
# ==========================================

def build_dataset(processed):

    # Identifiants issus exclusivement du Train.
    # Le tri garantit des mappings reproductibles.

    client_ids = sorted(
        processed["client_id"].unique().tolist()
    )

    professional_ids = sorted(
        processed["professional_id"]
        .unique().tolist()
    )

    dataset = Dataset(
        user_identity_features=True,
        item_identity_features=True
    )

    dataset.fit(
        users=client_ids,
        items=professional_ids
    )

    (
        user_mapping,
        user_feature_mapping,
        item_mapping,
        item_feature_mapping
    ) = dataset.mapping()

    mappings = {

        "client_id_to_index": {
            key: int(value)
            for key, value in user_mapping.items()
        },

        "professional_id_to_index": {
            key: int(value)
            for key, value in item_mapping.items()
        },

        "index_to_client_id": [
            key for key, value in sorted(
                user_mapping.items(),
                key=lambda pair: pair[1]
            )
        ],

        "index_to_professional_id": [
            key for key, value in sorted(
                item_mapping.items(),
                key=lambda pair: pair[1]
            )
        ]
    }

    require(
        set(user_mapping.values())
        == set(range(len(client_ids))),
        "Indices clients invalides"
    )

    require(
        set(item_mapping.values())
        == set(range(len(professional_ids))),
        "Indices professionnels invalides"
    )

    print("Mappings LightFM : OK")

    print("Clients :", len(client_ids))

    print("Professionnels :", len(professional_ids))

    return dataset, mappings


# ==========================================
# 6. CONSTRUCTION DES MATRICES
# ==========================================

def build_matrices(dataset, processed):

    processed = processed.sort_values(
        ["client_id", "professional_id"]
    ).reset_index(drop=True)

    interactions, weights = dataset.build_interactions(

        (
            row.client_id,
            row.professional_id,
            float(row.total_weight)
        )

        for row in processed.itertuples(
            index=False
        )
    )

    # LightFM attend des poids de type float32.
    # Conservation du format COO et de l'ordre
    # des coordonnees des deux matrices.

    interactions = interactions.tocoo().astype(
        np.float32
    )

    weights = weights.tocoo().astype(
        np.float32
    )

    return interactions, weights


# ==========================================
# 7. VALIDATION DES MATRICES
# ==========================================

def validate_matrices(
    interactions,
    weights,
    processed,
    mappings,
    report
):

    expected_shape = tuple(
        report["expected_matrix_shape"]
    )

    expected_nnz = len(processed)

    require(
        interactions.shape == expected_shape,
        "Dimensions interactions incorrectes"
    )

    require(
        weights.shape == expected_shape,
        "Dimensions poids incorrectes"
    )

    require(
        interactions.nnz == expected_nnz,
        "Nombre de cellules interactions incorrect"
    )

    require(
        weights.nnz == expected_nnz,
        "Nombre de cellules poids incorrect"
    )

    require(
        np.all(interactions.data == 1),
        "La matrice interactions doit etre binaire"
    )

    require(
        np.isfinite(weights.data).all(),
        "Poids non finis"
    )

    require(
        np.all(weights.data > 0),
        "Poids non positifs"
    )

    # Verification de l'alignement exact.
    # Important pour sample_weight dans LightFM.

    require(
        np.array_equal(
            interactions.row,
            weights.row
        ),
        "Ordre des lignes different"
    )

    require(
        np.array_equal(
            interactions.col,
            weights.col
        ),
        "Ordre des colonnes different"
    )

    coordinates = set(zip(
        interactions.row.tolist(),
        interactions.col.tolist()
    ))

    require(
        len(coordinates) == expected_nnz,
        "Coordonnees matricielles dupliquees"
    )

    require(
        np.isclose(
            weights.data.sum(dtype=np.float64),
            processed["total_weight"].sum(),
            rtol=0,
            atol=1e-6
        ),
        "Somme des poids incorrecte"
    )

    # Verification de chaque paire originale.

    weights_csr = weights.tocsr()

    user_mapping = mappings[
        "client_id_to_index"
    ]

    item_mapping = mappings[
        "professional_id_to_index"
    ]

    for row in processed.itertuples(index=False):

        user_index = user_mapping[row.client_id]

        item_index = item_mapping[
            row.professional_id
        ]

        matrix_weight = float(
            weights_csr[user_index, item_index]
        )

        require(
            np.isclose(
                matrix_weight,
                row.total_weight,
                rtol=0,
                atol=1e-6
            ),
            "Poids matriciel different du poids source"
        )

    # Aucun utilisateur ou item sans historique.

    require(
        np.all(
            interactions.tocsr().getnnz(axis=1) > 0
        ),
        "Client sans interaction dans le mapping"
    )

    require(
        np.all(
            interactions.tocsc().getnnz(axis=0) > 0
        ),
        "Professionnel sans interaction dans le mapping"
    )

    print("Dimensions des matrices : OK")

    print("Alignement interactions/poids : OK")

    print("Verification de toutes les paires : OK")

    print("Conservation des poids : OK")


# ==========================================
# 8. CONSTRUCTION DU RAPPORT
# ==========================================

def build_report(
    interactions,
    weights,
    preprocess_report
):

    n_users, n_items = interactions.shape

    total_cells = n_users * n_items

    density = interactions.nnz / total_cells

    interactions_memory = (

        interactions.data.nbytes
        + interactions.row.nbytes
        + interactions.col.nbytes
    )

    weights_memory = (

        weights.data.nbytes
        + weights.row.nbytes
        + weights.col.nbytes
    )

    return {

        "version": "V3",

        "stage": "12.3",

        "phase": "development",

        "source_split": "train",

        "train_end":
            preprocess_report["train_end"],

        "synthetic_data": True,

        "source_processed_sha256":
            sha256_file(PROCESSED_FILE),

        "clients": n_users,

        "professionals": n_items,

        "matrix_shape": [n_users, n_items],

        "total_cells": total_cells,

        "interaction_nnz": interactions.nnz,

        "weight_nnz": weights.nnz,

        "unobserved_cells":
            total_cells - interactions.nnz,

        "density_pct": round(
            density * 100, 4
        ),

        "sparsity_pct": round(
            (1 - density) * 100, 4
        ),

        "matrix_format": interactions.format,

        "interaction_dtype":
            str(interactions.dtype),

        "weight_dtype":
            str(weights.dtype),

        "weight_sum": float(
            weights.data.sum(dtype=np.float64)
        ),

        "weight_min": float(
            weights.data.min()
        ),

        "weight_max": float(
            weights.data.max()
        ),

        "weight_mean": float(
            weights.data.mean(dtype=np.float64)
        ),

        "interaction_matrix_memory_bytes":
            int(interactions_memory),

        "weight_matrix_memory_bytes":
            int(weights_memory),

        "dense_float32_matrix_bytes":
            int(total_cells * 4),

        "binary_interactions": True,

        "aligned_sample_weights": True,

        "mapping_source": "train_only",

        "weight_transformation": "none",

        "user_identity_features": True,

        "item_identity_features": True,

        "side_features_used": False,

        "validation_used_for_training": False,

        "test_used_for_training": False,

        "model_trained": False
    }


# ==========================================
# 9. SAUVEGARDE
# ==========================================

def save_artifacts(
    dataset,
    mappings,
    interactions,
    weights
):

    OUT.mkdir(
        parents=True,
        exist_ok=True
    )

    save_npz(
        INTERACTIONS_FILE,
        interactions,
        compressed=True
    )

    save_npz(
        WEIGHTS_FILE,
        weights,
        compressed=True
    )

    with DATASET_FILE.open("wb") as file:

        pickle.dump(
            dataset,
            file,
            protocol=pickle.HIGHEST_PROTOCOL
        )

    MAPPINGS_FILE.write_text(

        json.dumps(
            mappings,
            indent=2,
            ensure_ascii=False
        ),

        encoding="utf-8"
    )

    print("Artefacts sauvegardes : OK")


# ==========================================
# 10. VERIFICATION APRES SAUVEGARDE
# ==========================================

def verify_saved_artifacts(
    interactions,
    weights,
    mappings
):

    saved_interactions = load_npz(
        INTERACTIONS_FILE
    ).tocoo()

    saved_weights = load_npz(
        WEIGHTS_FILE
    ).tocoo()

    for original, saved in [

        (interactions, saved_interactions),

        (weights, saved_weights)
    ]:

        require(
            original.shape == saved.shape,
            "Dimensions modifiees apres sauvegarde"
        )

        require(
            original.dtype == saved.dtype,
            "Type modifie apres sauvegarde"
        )

        for attribute in ["row", "col", "data"]:

            require(
                np.array_equal(
                    getattr(original, attribute),
                    getattr(saved, attribute)
                ),
                f"Matrice modifiee : {attribute}"
            )

    # Charger uniquement notre propre pickle local.

    with DATASET_FILE.open("rb") as file:

        saved_dataset = pickle.load(file)

    saved_mappings = json.loads(
        MAPPINGS_FILE.read_text(
            encoding="utf-8"
        )
    )

    require(
        saved_mappings == mappings,
        "Mappings JSON modifies"
    )

    (
        user_mapping,
        _,
        item_mapping,
        _
    ) = saved_dataset.mapping()

    require(
        user_mapping
        == mappings["client_id_to_index"],
        "Mapping clients incoherent"
    )

    require(
        item_mapping
        == mappings["professional_id_to_index"],
        "Mapping professionnels incoherent"
    )

    print("Relecture des artefacts : OK")


# ==========================================
# 11. PROGRAMME PRINCIPAL
# ==========================================

def main():

    print("========== BUILD MATRIX V3 ==========")

    output_files = [

        INTERACTIONS_FILE,

        WEIGHTS_FILE,

        DATASET_FILE,

        MAPPINGS_FILE,

        MATRIX_REPORT
    ]

    # Protection contre l'ecrasement.

    for path in output_files:

        if path.exists():

            raise FileExistsError(
                f"Fichier deja existant : {path}"
            )

    processed, preprocess_report = load_processed()

    validate_processed(
        processed,
        preprocess_report
    )

    dataset, mappings = build_dataset(
        processed
    )

    interactions, weights = build_matrices(
        dataset,
        processed
    )

    validate_matrices(
        interactions,
        weights,
        processed,
        mappings,
        preprocess_report
    )

    report = build_report(
        interactions,
        weights,
        preprocess_report
    )

    save_artifacts(
        dataset,
        mappings,
        interactions,
        weights
    )

    verify_saved_artifacts(
        interactions,
        weights,
        mappings
    )

    report["saved_artifacts_verified"] = True

    report["artifact_sha256"] = {

        path.name: sha256_file(path)

        for path in output_files

        if path != MATRIX_REPORT
    }

    MATRIX_REPORT.write_text(

        json.dumps(
            report,
            indent=2,
            ensure_ascii=False
        ),

        encoding="utf-8"
    )

    print("\n========== RAPPORT MATRICES ==========")

    print(
        json.dumps(
            report,
            indent=2,
            ensure_ascii=False
        )
    )

    print("\nArtefacts sauvegardes dans :", OUT)

    print("\nConstruction des matrices V3 reussie !")


if __name__ == "__main__":
    main()

