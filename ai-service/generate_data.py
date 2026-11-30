import csv
import random
from datetime import datetime, timedelta
from pathlib import Path

# Générateur reproductible : mêmes données à chaque exécution
random.seed(42)

DATA_DIR = Path(__file__).parent / "data"
DATA_DIR.mkdir(exist_ok=True)

# 1. Catégories de services
categories = [
    {"category_id": "CAT001", "name": "Plomberie"},
    {"category_id": "CAT002", "name": "Électricité"},
    {"category_id": "CAT003", "name": "Climatisation"},
    {"category_id": "CAT004", "name": "Peinture"},
    {"category_id": "CAT005", "name": "Menuiserie"},
    {"category_id": "CAT006", "name": "Nettoyage"},
    {"category_id": "CAT007", "name": "Jardinage"},
    {"category_id": "CAT008", "name": "Maçonnerie"},
]

# 2. Clients fictifs
first_names = [
    "Ahmed", "Amine", "Sami", "Yassine", "Karim",
    "Nour", "Mariem", "Salma", "Ines", "Meriem",
    "Omar", "Rania", "Sarra", "Hatem", "Mouna",
    "Fares", "Amina", "Lina", "Tarek", "Yasmine"
]

last_names = [
    "Ben Ali", "Trabelsi", "Mansouri", "Gharbi",
    "Jaziri", "Khaldi", "Bouzid", "Saidi",
    "Hamdi", "Mejri", "Ayari", "Bensaid"
]

cities = [
    "Tunis", "Ariana", "Ben Arous", "Manouba",
    "Nabeul", "Sousse", "Monastir", "Sfax"
]

clients = []
for i in range(20):
    clients.append({
        "client_id": f"C{i+1:03d}",
        "first_name": first_names[i],
        "last_name": random.choice(last_names),
        "city": random.choice(cities)
    })

# 3. Professionnels fictifs
professional_names = [
    "Expert Plomberie", "ElecPro TN", "Clima Services",
    "Color Maison", "Bois Design", "Clean House",
    "Green Garden", "BatiPro", "Plomberie Express",
    "Electricité Plus", "Clima Confort", "Peinture Moderne",
    "Menuiserie Elite", "Nettoyage Rapide", "Jardin Expert"
]

professionals = []
for i in range(15):
    category = categories[i % len(categories)]
    professionals.append({
        "professional_id": f"P{i+1:03d}",
        "name": professional_names[i],
        "category_id": category["category_id"],
        "city": random.choice(cities),
        "experience_years": random.randint(1, 20),
        "avg_rating": round(random.uniform(3.5, 5.0), 1),
        "hourly_rate": random.choice([20, 25, 30, 35, 40, 45, 50]),
        "approved": True
    })

# 4. Interactions clients-professionnels
interaction_types = ["FAVORITE", "REQUEST", "COMPLETED", "REVIEW"]
interaction_weights = {
    "FAVORITE": 1.0,
    "REQUEST": 2.0,
    "COMPLETED": 3.0,
    "REVIEW": 3.0
}

interactions = []

for i in range(150):
    client = clients[i % len(clients)] if i < 20 else random.choice(clients)
    professional = (
        professionals[i % len(professionals)]
        if i < 15 else random.choice(professionals)
    )

    interaction_type = random.choice(interaction_types)
    rating = ""

    if interaction_type == "REVIEW":
        rating = random.randint(1, 5)

    interaction_date = datetime(2026, 10, 1) + timedelta(
        days=random.randint(0, 51)
    )

    interactions.append({
        "interaction_id": f"I{i+1:03d}",
        "client_id": client["client_id"],
        "professional_id": professional["professional_id"],
        "category_id": professional["category_id"],
        "interaction_type": interaction_type,
        "weight": interaction_weights[interaction_type],
        "rating": rating,
        "interaction_date": interaction_date.strftime("%Y-%m-%d")
    })

# Fonction pour écrire les fichiers CSV
def save_csv(filename, rows):
    path = DATA_DIR / filename
    with open(path, "w", newline="", encoding="utf-8-sig") as file:
        writer = csv.DictWriter(file, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)
    print(f"{filename} créé : {len(rows)} lignes")

save_csv("categories.csv", categories)
save_csv("clients.csv", clients)
save_csv("professionals.csv", professionals)
save_csv("interactions.csv", interactions)

print("\nJeu de données synthétiques généré avec succès !")
