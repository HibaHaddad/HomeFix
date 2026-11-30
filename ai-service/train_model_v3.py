
import json
import hashlib
import pickle
import platform
import time

from pathlib import Path
from importlib.metadata import version
from datetime import datetime, timezone

import numpy as np

from scipy.sparse import load_npz
from lightfm import LightFM


# ==========================================
# 1. CONFIGURATION
# ==========================================

BASE = Path(__file__).resolve().parent

MATRIX_DIR = BASE / "models" / "v3" / "development"

OUT = MATRIX_DIR / "baseline"

MATRIX_REPORT = MATRIX_DIR / "matrix_report.json"

INTERACTIONS_FILE = MATRIX_DIR / "train_interactions.npz"

WEIGHTS_FILE = MATRIX_DIR / "train_weights.npz"

DATASET_FILE = MATRIX_DIR / "lightfm_dataset_v3.pkl"

MAPPINGS_FILE = MATRIX_DIR / "mappings.json"

MODEL_FILE = OUT / "lightfm_model_v3.pkl"

TRAINING_REPORT = OUT / "training_report.json"

MODEL_CONFIG_FILE = OUT / "model_config.json"

MODEL_CONFIG = {
    "no_components": 20,
    "learning_rate": 0.05,
    "loss": "warp",
    "learning_schedule": "adagrad",
    "user_alpha": 0.0,
    "item_alpha": 0.0,
    "max_sampled": 10,
    "random_state": 42
}

EPOCHS = 30

NUM_THREADS = 1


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


def read_json(path):

    return json.loads(
        path.read_text(encoding="utf-8")
    )


def write_json(path, content):

    path.write_text(

        json.dumps(
            content,
            indent=2,
            ensure_ascii=False,
            allow_nan=False
        ),

        encoding="utf-8"
    )


# ==========================================
# 3. VERIFICATION DES ARTEFACTS
# ==========================================

def verify_artifacts():

    report = read_json(MATRIX_REPORT)

    require(
        report["version"] == "V3",
        "Version incorrecte"
    )

    require(
        report["source_split"] == "train",
        "Seul le Train est autorise"
    )

    require(
        report["mapping_source"] == "train_only",
        "Mappings non conformes"
    )

    require(
        report["validation_used_for_training"] is False,
        "Validation utilisee pour apprentissage"
    )

    require(
        report["test_used_for_training"] is False,
        "Test utilise pour apprentissage"
    )

    require(
        report["saved_artifacts_verified"] is True,
        "Artefacts non verifies"
    )

    for path in [
        INTERACTIONS_FILE,
        WEIGHTS_FILE,
        DATASET_FILE,
        MAPPINGS_FILE
    ]:

        expected_hash = report[
            "artifact_sha256"
        ][path.name]

        require(
            sha256_file(path) == expected_hash,
            f"Artefact modifie : {path.name}"
        )

        print(path.name, ": SHA256 OK")

    return report


# ==========================================
# 4. CHARGEMENT DES MATRICES
# ==========================================

def load_training_data():

    report = verify_artifacts()

    interactions = load_npz(
        INTERACTIONS_FILE
    ).tocoo()

    weights = load_npz(
        WEIGHTS_FILE
    ).tocoo()

    mappings = read_json(
        MAPPINGS_FILE
    )

    # Charger uniquement notre propre pickle local
    # dont l'empreinte a ete verifiee.

    with DATASET_FILE.open("rb") as file:

        dataset = pickle.load(file)

    return (
        interactions,
        weights,
        dataset,
        mappings,
        report
    )


# ==========================================
# 5. VALIDATION AVANT ENTRAINEMENT
# ==========================================

def validate_training_data(
    interactions,
    weights,
    dataset,
    mappings,
    report
):

    expected_shape = tuple(
        report["matrix_shape"]
    )

    require(
        interactions.shape == expected_shape,
        "Dimensions interactions incorrectes"
    )

    require(
        weights.shape == expected_shape,
        "Dimensions poids incorrectes"
    )

    require(
        interactions.nnz
        == report["interaction_nnz"],
        "Nombre d'interactions incorrect"
    )

    require(
        weights.nnz == interactions.nnz,
        "Nombre de poids incorrect"
    )

    require(
        interactions.dtype == np.float32,
        "Interactions non float32"
    )

    require(
        weights.dtype == np.float32,
        "Poids non float32"
    )

    require(
        np.all(interactions.data == 1),
        "Interactions non binaires"
    )

    require(
        np.isfinite(weights.data).all(),
        "Poids non finis"
    )

    require(
        np.all(weights.data > 0),
        "Poids non positifs"
    )

    require(
        np.array_equal(
            interactions.row,
            weights.row
        ),
        "Lignes non alignees"
    )

    require(
        np.array_equal(
            interactions.col,
            weights.col
        ),
        "Colonnes non alignees"
    )

    require(
        np.isclose(
            weights.data.sum(dtype=np.float64),
            report["weight_sum"],
            rtol=0,
            atol=1e-6
        ),
        "Somme des poids incorrecte"
    )

    coordinates = set(zip(
        interactions.row.tolist(),
        interactions.col.tolist()
    ))

    require(
        len(coordinates) == interactions.nnz,
        "Coordonnees dupliquees"
    )

    (
        user_mapping,
        user_feature_mapping,
        item_mapping,
        item_feature_mapping
    ) = dataset.mapping()

    require(
        user_mapping
        == mappings["client_id_to_index"],
        "Mapping clients incorrect"
    )

    require(
        item_mapping
        == mappings["professional_id_to_index"],
        "Mapping professionnels incorrect"
    )

    require(
        user_mapping == user_feature_mapping,
        "Features clients non conformes au modele ID-only"
    )

    require(
        item_mapping == item_feature_mapping,
        "Features professionnels non conformes"
    )

    require(
        len(user_mapping) == expected_shape[0],
        "Nombre de clients incorrect"
    )

    require(
        len(item_mapping) == expected_shape[1],
        "Nombre de professionnels incorrect"
    )

    require(
        np.all(
            interactions.tocsr().getnnz(axis=1) > 0
        ),
        "Client sans historique"
    )

    require(
        np.all(
            interactions.tocsc().getnnz(axis=0) > 0
        ),
        "Professionnel sans historique"
    )

    print("\nValidation avant entrainement : OK")

    print("Dimensions :", interactions.shape)

    print("Preferences positives :", interactions.nnz)

    print("Somme des poids :", weights.data.sum())


# ==========================================
# 6. ENTRAINEMENT LIGHTFM
# ==========================================

def train_model(interactions, weights):

    model = LightFM(
        **MODEL_CONFIG
    )

    print("\n========== ENTRAINEMENT ==========")

    print("Algorithme : LightFM WARP")

    print("Epochs :", EPOCHS)

    print("Composantes :", MODEL_CONFIG["no_components"])

    print("Learning rate :", MODEL_CONFIG["learning_rate"])

    print("Threads :", NUM_THREADS)

    start = time.perf_counter()

    model.fit(

        interactions=interactions,

        sample_weight=weights,

        epochs=EPOCHS,

        num_threads=NUM_THREADS,

        verbose=True
    )

    duration = time.perf_counter() - start

    print("\nEntrainement termine.")

    print(
        "Duree :",
        round(duration, 4),
        "secondes"
    )

    return model, duration


# ==========================================
# 7. VALIDATION DU MODELE
# ==========================================

def validate_model(model, matrix_shape):

    n_users, n_items = matrix_shape

    n_components = MODEL_CONFIG[
        "no_components"
    ]

    require(
        model.user_embeddings.shape
        == (n_users, n_components),
        "Dimensions embeddings clients incorrectes"
    )

    require(
        model.item_embeddings.shape
        == (n_items, n_components),
        "Dimensions embeddings professionnels incorrectes"
    )

    require(
        model.user_biases.shape == (n_users,),
        "Dimensions biais clients incorrectes"
    )

    require(
        model.item_biases.shape == (n_items,),
        "Dimensions biais professionnels incorrectes"
    )

    arrays = {

        "user_embeddings":
            model.user_embeddings,

        "item_embeddings":
            model.item_embeddings,

        "user_biases":
            model.user_biases,

        "item_biases":
            model.item_biases
    }

    for name, array in arrays.items():

        require(
            np.isfinite(array).all(),
            f"Valeurs non finies : {name}"
        )

    # Tester toutes les combinaisons du mapping.
    # Possible ici car le dataset est petit.

    user_indices = np.repeat(

        np.arange(
            n_users,
            dtype=np.int32
        ),

        n_items
    )

    item_indices = np.tile(

        np.arange(
            n_items,
            dtype=np.int32
        ),

        n_users
    )

    scores = model.predict(

        user_ids=user_indices,

        item_ids=item_indices,

        num_threads=NUM_THREADS
    )

    require(
        len(scores) == n_users * n_items,
        "Nombre de scores incorrect"
    )

    require(
        np.isfinite(scores).all(),
        "Scores non finis"
    )

    require(
        float(np.std(scores)) > 0,
        "Tous les scores sont identiques"
    )

    print("\n========== VALIDATION MODELE ==========")

    print("Embeddings clients :", model.user_embeddings.shape)

    print("Embeddings professionnels :", model.item_embeddings.shape)

    print("Scores verifies :", len(scores))

    print("Valeurs non finies : aucune")

    print("Validation structurelle du modele : OK")

    return scores


# ==========================================
# 8. TEST DE PREDICTION
# ==========================================

def test_prediction(model, mappings, interactions):

    users = mappings["client_id_to_index"]

    professionals = mappings[
        "index_to_professional_id"
    ]

    # Choix reproductible d'un client du Train.

    client_id = mappings[
        "index_to_client_id"
    ][0]

    user_index = users[client_id]

    item_indices = np.arange(
        len(professionals),
        dtype=np.int32
    )

    scores = model.predict(

        user_ids=user_index,

        item_ids=item_indices,

        num_threads=NUM_THREADS
    )

    # Tri par score decroissant, puis indice croissant.

    ranked_indices = np.lexsort(
        (item_indices, -scores)
    )

    seen_indices = set(

        interactions.tocsr()
        .getrow(user_index)
        .indices.tolist()
    )

    results = []

    print("\n========== TEST PREDICTION ==========")

    print("Client :", client_id)

    print("Top 5 collaboratif brut :")

    for rank, item_index in enumerate(
        ranked_indices[:5],
        start=1
    ):

        result = {

            "rank": rank,

            "professional_id":
                professionals[int(item_index)],

            "raw_score":
                float(scores[item_index]),

            "seen_in_train":
                int(item_index) in seen_indices
        }

        results.append(result)

        print(
            rank,
            "-",
            result["professional_id"],
            "| score :",
            round(result["raw_score"], 6),
            "| deja observe :",
            result["seen_in_train"]
        )

    return {
        "client_id": client_id,
        "results": results
    }


# ==========================================
# 9. SAUVEGARDE DU MODELE
# ==========================================

def save_model(model):

    OUT.mkdir(
        parents=True,
        exist_ok=True
    )

    # Le mode xb interdit l'ecrasement.

    with MODEL_FILE.open("xb") as file:

        pickle.dump(

            model,

            file,

            protocol=pickle.HIGHEST_PROTOCOL
        )

    config = {

        "version": "V3",

        "phase": "development",

        "experiment": "baseline",

        "algorithm": "LightFM",

        "hyperparameters": MODEL_CONFIG,

        "epochs": EPOCHS,

        "num_threads": NUM_THREADS,

        "sample_weight": True,

        "weight_transformation": "none",

        "source_split": "train",

        "side_features_used": False
    }

    write_json(
        MODEL_CONFIG_FILE,
        config
    )

    print("\nSauvegarde du modele : OK")


# ==========================================
# 10. VERIFICATION APRES SAUVEGARDE
# ==========================================

def verify_saved_model(
    original_model,
    original_scores,
    matrix_shape
):

    # Relecture de notre propre modele local.

    with MODEL_FILE.open("rb") as file:

        saved_model = pickle.load(file)

    for attribute in [

        "user_embeddings",

        "item_embeddings",

        "user_biases",

        "item_biases"
    ]:

        require(

            np.array_equal(

                getattr(original_model, attribute),

                getattr(saved_model, attribute)
            ),

            f"Parametre modifie : {attribute}"
        )

    n_users, n_items = matrix_shape

    user_indices = np.repeat(

        np.arange(
            n_users,
            dtype=np.int32
        ),

        n_items
    )

    item_indices = np.tile(

        np.arange(
            n_items,
            dtype=np.int32
        ),

        n_users
    )

    saved_scores = saved_model.predict(

        user_ids=user_indices,

        item_ids=item_indices,

        num_threads=NUM_THREADS
    )

    require(
        np.array_equal(
            original_scores,
            saved_scores
        ),
        "Predictions modifiees apres sauvegarde"
    )

    print("Relecture du modele : OK")

    print("Predictions identiques apres relecture : OK")


# ==========================================
# 11. RAPPORT D'ENTRAINEMENT
# ==========================================

def build_training_report(
    model,
    interactions,
    weights,
    scores,
    duration,
    matrix_report,
    prediction_test
):

    parameter_count = (

        model.user_embeddings.size

        + model.item_embeddings.size

        + model.user_biases.size

        + model.item_biases.size
    )

    return {

        "version": "V3",

        "stage": "12.4.1",

        "phase": "development",

        "experiment": "baseline",

        "synthetic_data": True,

        "trained_at_utc":
            datetime.now(timezone.utc).isoformat(),

        "algorithm": "LightFM",

        "hyperparameters": MODEL_CONFIG,

        "epochs": EPOCHS,

        "num_threads": NUM_THREADS,

        "source_split": "train",

        "train_end": matrix_report["train_end"],

        "matrix_shape": list(interactions.shape),

        "training_positive_pairs": interactions.nnz,

        "sample_weight_sum": float(
            weights.data.sum(dtype=np.float64)
        ),

        "training_duration_seconds": round(
            duration, 6
        ),

        "user_embedding_shape": list(
            model.user_embeddings.shape
        ),

        "item_embedding_shape": list(
            model.item_embeddings.shape
        ),

        "user_bias_shape": list(
            model.user_biases.shape
        ),

        "item_bias_shape": list(
            model.item_biases.shape
        ),

        "trainable_parameter_count":
            int(parameter_count),

        "score_statistics": {

            "count": int(scores.size),

            "min": float(scores.min()),

            "max": float(scores.max()),

            "mean": float(scores.mean()),

            "std": float(scores.std())
        },

        "prediction_test": prediction_test,

        "environment": {

            "python": platform.python_version(),

            "platform": platform.platform(),

            "lightfm": version("lightfm"),

            "numpy": version("numpy"),

            "scipy": version("scipy"),

            "pandas": version("pandas")
        },

        "source_sha256": {

            path.name: sha256_file(path)

            for path in [

                INTERACTIONS_FILE,

                WEIGHTS_FILE,

                DATASET_FILE,

                MAPPINGS_FILE,

                MATRIX_REPORT
            ]
        },

        "artifact_sha256": {

            MODEL_FILE.name:
                sha256_file(MODEL_FILE),

            MODEL_CONFIG_FILE.name:
                sha256_file(MODEL_CONFIG_FILE)
        },

        "sample_weight_used": True,

        "weight_transformation": "none",

        "side_features_used": False,

        "geographic_filter_applied": False,

        "validation_used_for_training": False,

        "test_used_for_training": False,

        "validation_evaluated": False,

        "test_evaluated": False,

        "hyperparameter_tuning_performed": False,

        "saved_model_verified": True,

        "model_trained": True
    }


# ==========================================
# 12. PROGRAMME PRINCIPAL
# ==========================================

def main():

    print("========== TRAIN MODEL V3 ==========")

    for path in [

        MODEL_FILE,

        MODEL_CONFIG_FILE,

        TRAINING_REPORT
    ]:

        if path.exists():

            raise FileExistsError(
                f"Fichier deja existant : {path}"
            )

    (
        interactions,
        weights,
        dataset,
        mappings,
        matrix_report
    ) = load_training_data()

    validate_training_data(

        interactions,

        weights,

        dataset,

        mappings,

        matrix_report
    )

    model, duration = train_model(

        interactions,

        weights
    )

    scores = validate_model(

        model,

        interactions.shape
    )

    prediction_test = test_prediction(

        model,

        mappings,

        interactions
    )

    save_model(model)

    verify_saved_model(

        model,

        scores,

        interactions.shape
    )

    report = build_training_report(

        model,

        interactions,

        weights,

        scores,

        duration,

        matrix_report,

        prediction_test
    )

    write_json(
        TRAINING_REPORT,
        report
    )

    print("\n========== RAPPORT ENTRAINEMENT ==========")

    print(
        json.dumps(
            report,
            indent=2,
            ensure_ascii=False
        )
    )

    print("\nModele sauvegarde :", MODEL_FILE)

    print("Rapport :", TRAINING_REPORT)

    print("\nEntrainement LightFM V3 reussi !")


if __name__ == "__main__":
    main()

