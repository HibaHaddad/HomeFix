
from fastapi import FastAPI, HTTPException
from pathlib import Path
import pickle
import numpy as np
import pandas as pd

app = FastAPI(
    title="HomeFix AI Service",
    description="Service de recommandation des professionnels HomeFix",
    version="1.0.0"
)

# 1. Définir les chemins
BASE_DIR = Path(__file__).parent
DATA_DIR = BASE_DIR / "data" / "v2"
MODEL_DIR = BASE_DIR / "models"

# 2. Charger le modèle et le Dataset
with open(MODEL_DIR / "lightfm_model.pkl", "rb") as file:
    model = pickle.load(file)

with open(MODEL_DIR / "lightfm_dataset.pkl", "rb") as file:
    dataset = pickle.load(file)

# 3. Charger les fichiers CSV
clients = pd.read_csv(DATA_DIR / "clients_v2.csv")
professionals = pd.read_csv(DATA_DIR / "professionals_v2.csv")
categories = pd.read_csv(DATA_DIR / "categories_v2.csv")

# 4. Récupérer les correspondances LightFM
user_mapping, _, item_mapping, _ = dataset.mapping()


@app.get("/")
def home():
    return {
        "message": "Bienvenue dans le service IA HomeFix",
        "status": "running"
    }


@app.get("/health")
def health_check():
    return {
        "status": "healthy",
        "service": "HomeFix AI",
        "model": "LightFM"
    }


# 5. Route de recommandation
@app.get("/recommendations/{client_id}")
def get_recommendations(client_id: str, limit: int = 5):

    # Vérifier si le client existe
    if client_id not in user_mapping:
        raise HTTPException(
            status_code=404,
            detail="Client introuvable dans le modèle"
        )

    if limit < 1 or limit > len(item_mapping):
        raise HTTPException(
            status_code=400,
            detail=f"Le paramètre limit doit être compris entre 1 et {len(item_mapping)}"
        )

    # Récupérer l'index du client
    user_index = user_mapping[client_id]

    # Calculer les scores
    scores = model.predict(
        user_index,
        np.arange(len(item_mapping))
    )

    # Construire le classement
    professional_ids = [
        professional_id
        for professional_id, index in item_mapping.items()
    ]

    results = pd.DataFrame({
        "professional_id": professional_ids,
        "score": scores
    })

    # Ajouter les informations des professionnels
    results = results.merge(
        professionals,
        on="professional_id"
    )

    # Ajouter le nom des catégories
    results = results.merge(
        categories,
        on="category_id",
        how="left",
        suffixes=("", "_category")
    )

    # Filtrer les professionnels approuvés
    results = results[
        results["approved"].astype(str).str.lower() == "true"
    ]

    # Trier par score décroissant
    results = results.sort_values(
        by="score",
        ascending=False
    )

    # Limiter les résultats
    results = results.head(limit)

    # Préparer la réponse JSON
    recommendations = results.rename(
        columns={"name_category": "category"}
    )[
        [
            "professional_id",
            "name",
            "category",
            "city",
            "experience_years",
            "avg_rating",
            "hourly_rate",
            "approved",
            "score"
        ]
    ].to_dict(orient="records")

    return {
        "client_id": client_id,
        "total_recommendations": len(recommendations),
        "recommendations": recommendations
    }

