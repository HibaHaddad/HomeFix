import pandas as pd
from pathlib import Path

DATA_DIR = Path(__file__).parent / "data" / "v2"

clients = pd.read_csv(DATA_DIR / "clients_v2.csv", encoding="utf-8-sig")
professionals = pd.read_csv(DATA_DIR / "professionals_v2.csv", encoding="utf-8-sig")
categories = pd.read_csv(DATA_DIR / "categories_v2.csv", encoding="utf-8-sig")
interactions = pd.read_csv(DATA_DIR / "interactions_v2.csv", encoding="utf-8-sig")

print("\n========== 1. DIMENSIONS ==========")
print("Clients :", clients.shape)
print("Professionnels :", professionals.shape)
print("Categories :", categories.shape)
print("Interactions :", interactions.shape)

print("\n========== 2. TYPES D'INTERACTIONS ==========")
print(interactions["interaction_type"].value_counts())

print("\n========== 3. POIDS DES INTERACTIONS ==========")
print(interactions["weight"].value_counts().sort_index())

print("\n========== 4. NOTES DES AVIS ==========")
print(interactions.loc[
    interactions["interaction_type"] == "REVIEW", "rating"
].value_counts().sort_index())

print("\n========== 5. VALEURS MANQUANTES ==========")
print(interactions.isnull().sum())

print("\n========== 6. DOUBLONS ==========")
print("Lignes identiques :", interactions.duplicated().sum())
print(
    "Paires client-professionnel répétées :",
    interactions.duplicated(
        subset=["client_id", "professional_id"]
    ).sum()
)

print("\n========== 7. CATEGORIES PREFEREES ==========")

client_preferences = clients.set_index("client_id")[
    ["preferred_category_1", "preferred_category_2"]
]

def is_preferred(row):
    preferences = client_preferences.loc[row["client_id"]]
    return row["category_id"] in preferences.values

interactions["preferred_category"] = interactions.apply(
    is_preferred, axis=1
)

preferred_count = interactions["preferred_category"].sum()
total = len(interactions)

print("Interactions dans une catégorie préférée :", preferred_count)
print("Interactions hors catégories préférées :", total - preferred_count)
print("Pourcentage de correspondance :", round(preferred_count / total * 100, 2), "%")

print("\n========== 8. IDENTIFIANTS ==========")
print(
    "Clients inconnus :",
    set(interactions["client_id"]) - set(clients["client_id"])
)
print(
    "Professionnels inconnus :",
    set(interactions["professional_id"]) - set(professionals["professional_id"])
)
print(
    "Categories inconnues :",
    set(interactions["category_id"]) - set(categories["category_id"])
)

print("\n========== 9. COHERENCE DES CATEGORIES ==========")
professional_categories = professionals.set_index(
    "professional_id"
)["category_id"]

wrong_categories = interactions[
    interactions.apply(
        lambda row: professional_categories[row["professional_id"]]
        != row["category_id"],
        axis=1
    )
]

print("Interactions avec catégorie incorrecte :", len(wrong_categories))

print("\n========== 10. INTERACTIONS PAR CLIENT ==========")
print(interactions.groupby("client_id").size().describe())

print("\n========== FIN DE L'EDA V2 ==========")
