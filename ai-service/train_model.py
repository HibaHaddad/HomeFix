import pandas as pd
import pickle
from pathlib import Path

from lightfm import LightFM
from lightfm.data import Dataset

# 1. Définir les chemins
BASE_DIR = Path(__file__).parent
DATA_DIR = BASE_DIR / "data" / "v2"
MODEL_DIR = BASE_DIR / "models"

MODEL_DIR.mkdir(exist_ok=True)

# 2. Charger les données
clients = pd.read_csv(DATA_DIR / "clients_v2.csv")
professionals = pd.read_csv(DATA_DIR / "professionals_v2.csv")
interactions_df = pd.read_csv(DATA_DIR / "processed_interactions.csv")

# 3. Construire le Dataset LightFM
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
    for row in interactions_df.itertuples(index=False)
)

# 4. Créer le modèle
model = LightFM(
    no_components=20,
    loss="warp",
    learning_rate=0.05,
    random_state=42
)

print("Début de l'entraînement...")

# 5. Entraîner le modèle
model.fit(
    interactions,
    sample_weight=weights,
    epochs=30,
    num_threads=1,
    verbose=True
)

print("\nEntraînement terminé !")

# 6. Sauvegarder le modèle et le Dataset
with open(MODEL_DIR / "lightfm_model.pkl", "wb") as file:
    pickle.dump(model, file)

with open(MODEL_DIR / "lightfm_dataset.pkl", "wb") as file:
    pickle.dump(dataset, file)

print("Modèle sauvegardé :", MODEL_DIR / "lightfm_model.pkl")
print("Dataset sauvegardé :", MODEL_DIR / "lightfm_dataset.pkl")
