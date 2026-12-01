import pandas as pd
from pathlib import Path
from lightfm.data import Dataset

# 1. Définir les chemins
BASE_DIR = Path(__file__).parent
DATA_DIR = BASE_DIR / "data" / "v2"

# 2. Charger les données
clients = pd.read_csv(DATA_DIR / "clients_v2.csv")
professionals = pd.read_csv(DATA_DIR / "professionals_v2.csv")
interactions_df = pd.read_csv(DATA_DIR / "processed_interactions.csv")

print("Clients :", len(clients))
print("Professionnels :", len(professionals))
print("Interactions :", len(interactions_df))

# 3. Créer le Dataset LightFM
dataset = Dataset()

# 4. Enregistrer les clients et professionnels
dataset.fit(
    users=clients["client_id"].tolist(),
    items=professionals["professional_id"].tolist()
)

# 5. Construire la matrice d'interactions
interactions, weights = dataset.build_interactions(
    (
        row.client_id,
        row.professional_id,
        row.total_weight
    )
    for row in interactions_df.itertuples(index=False)
)

# 6. Afficher les résultats
print("\n========== MATRICE LIGHTFM ==========")

print("Dimensions :", interactions.shape)
print("Nombre de clients :", interactions.shape[0])
print("Nombre de professionnels :", interactions.shape[1])
print("Nombre de cellules positives :", interactions.nnz)

print("\nMatrice des interactions :")
print(interactions.toarray())

print("\nMatrice des poids :")
print(weights.toarray())

print("\nConstruction de la matrice terminée !")
