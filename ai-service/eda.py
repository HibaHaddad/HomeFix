import pandas as pd
from pathlib import Path

DATA_DIR = Path(__file__).parent / "data"

# Chargement des fichiers CSV
clients = pd.read_csv(DATA_DIR / "clients.csv", encoding="utf-8-sig")
professionals = pd.read_csv(DATA_DIR / "professionals.csv", encoding="utf-8-sig")
categories = pd.read_csv(DATA_DIR / "categories.csv", encoding="utf-8-sig")
interactions = pd.read_csv(DATA_DIR / "interactions.csv", encoding="utf-8-sig")

print("\n========== 1. DIMENSIONS DES DONNEES ==========")
print("Clients :", clients.shape)
print("Professionnels :", professionals.shape)
print("Categories :", categories.shape)
print("Interactions :", interactions.shape)

print("\n========== 2. INFORMATIONS DES INTERACTIONS ==========")
interactions.info()

print("\n========== 3. VALEURS MANQUANTES ==========")
print(interactions.isnull().sum())

print("\n========== 4. DOUBLONS ==========")
print("Interactions dupliquees :",
      interactions.duplicated().sum())

print("Paires client-professionnel dupliquees :",
      interactions.duplicated(
          subset=["client_id", "professional_id"]
      ).sum())

print("\n========== 5. TYPES D'INTERACTIONS ==========")
print(interactions["interaction_type"].value_counts())

print("\n========== 6. REPARTITION DES CATEGORIES ==========")
print(professionals["category_id"].value_counts())

print("\n========== 7. STATISTIQUES DES PROFESSIONNELS ==========")
print(professionals[
    ["experience_years", "avg_rating", "hourly_rate"]
].describe())

print("\n========== 8. VALIDATION DES IDENTIFIANTS ==========")

clients_in_interactions = set(interactions["client_id"])
known_clients = set(clients["client_id"])

professionals_in_interactions = set(interactions["professional_id"])
known_professionals = set(professionals["professional_id"])

print("Clients inconnus :",
      clients_in_interactions - known_clients)

print("Professionnels inconnus :",
      professionals_in_interactions - known_professionals)

print("\n========== 9. VALIDATION DES NOTES ==========")

invalid_reviews = interactions[
    (interactions["interaction_type"] == "REVIEW")
    & (
        interactions["rating"].isnull()
        | ~interactions["rating"].between(1, 5)
    )
]

ratings_without_review = interactions[
    (interactions["interaction_type"] != "REVIEW")
    & interactions["rating"].notnull()
]

print("Avis avec note invalide :", len(invalid_reviews))
print("Notes sans interaction REVIEW :", len(ratings_without_review))

print("\n========== FIN DE L'ANALYSE ==========")
