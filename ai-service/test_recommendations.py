import pickle
from pathlib import Path

import numpy as np
import pandas as pd

BASE_DIR = Path(__file__).parent
DATA_DIR = BASE_DIR / "data" / "v2"
MODEL_DIR = BASE_DIR / "models"

# 1. Charger le modèle et le Dataset
with open(MODEL_DIR / "lightfm_model.pkl", "rb") as file:
    model = pickle.load(file)

with open(MODEL_DIR / "lightfm_dataset.pkl", "rb") as file:
    dataset = pickle.load(file)

# 2. Charger les clients et les professionnels
clients = pd.read_csv(DATA_DIR / "clients_v2.csv")
professionals = pd.read_csv(DATA_DIR / "professionals_v2.csv")

# 3. Récupérer les correspondances des identifiants
user_mapping, _, item_mapping, _ = dataset.mapping()

# 4. Choisir le premier client
client_id = clients.iloc[0]["client_id"]
user_index = user_mapping[client_id]

# 5. Calculer les scores pour tous les professionnels
scores = model.predict(
    user_index,
    np.arange(len(item_mapping))
)

# 6. Trier les professionnels par score décroissant
professional_ids = list(item_mapping.keys())

results = pd.DataFrame({
    "professional_id": professional_ids,
    "score": scores
})

results = results.sort_values(
    by="score",
    ascending=False
)

# 7. Afficher les 5 meilleurs professionnels
results = results.merge(
    professionals,
    on="professional_id"
)

print(f"\nRecommandations pour le client : {client_id}")
print(results[["professional_id", "score"]].head(5).to_string(index=False))
