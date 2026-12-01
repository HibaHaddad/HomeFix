import pandas as pd
from pathlib import Path

DATA_DIR = Path(__file__).parent / "data" / "v2"

# 1. Charger les interactions
interactions = pd.read_csv(
    DATA_DIR / "interactions_v2.csv",
    encoding="utf-8-sig"
)

print("Interactions initiales :", len(interactions))

# 2. Vérifier les poids
if interactions["weight"].isnull().any():
    raise ValueError("Des poids sont manquants.")

if (interactions["weight"] < 0).any():
    raise ValueError("Des poids négatifs ont été détectés.")

# 3. Conserver uniquement les interactions positives
positive_interactions = interactions[
    interactions["weight"] > 0
].copy()

print("Interactions positives :", len(positive_interactions))
print(
    "Interactions exclues :",
    len(interactions) - len(positive_interactions)
)

# 4. Regrouper les interactions par client et professionnel
processed = (
    positive_interactions
    .groupby(["client_id", "professional_id"], as_index=False)
    .agg(
        total_weight=("weight", "sum"),
        interaction_count=("interaction_id", "count"),
        interaction_types=(
            "interaction_type",
            lambda values: ", ".join(sorted(set(values)))
        )
    )
)

# 5. Trier les résultats
processed = processed.sort_values(
    ["client_id", "professional_id"]
).reset_index(drop=True)

# 6. Sauvegarder le résultat
output_path = DATA_DIR / "processed_interactions.csv"

processed.to_csv(
    output_path,
    index=False,
    encoding="utf-8-sig"
)

print("\n========== RESULTAT DU PRETRAITEMENT ==========")
print("Nombre de paires client-professionnel :", len(processed))
print("Nombre total de clients :", processed["client_id"].nunique())
print("Nombre total de professionnels :", processed["professional_id"].nunique())

print("\nStatistiques des poids agrégés :")
print(processed["total_weight"].describe())

print("\nPremières interactions agrégées :")
print(processed.head(10).to_string(index=False))

print("\nFichier créé :", output_path)
print("\nPrétraitement terminé !")
