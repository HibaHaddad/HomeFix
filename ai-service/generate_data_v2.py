
import csv
import random
from datetime import datetime, timedelta
from pathlib import Path

random.seed(42)

BASE_DIR = Path(__file__).parent
DATA_DIR = BASE_DIR / "data" / "v2"
DATA_DIR.mkdir(parents=True, exist_ok=True)

# 1. Categories
categories = [
    {"category_id": "CAT001", "name": "Plomberie"},
    {"category_id": "CAT002", "name": "Electricite"},
    {"category_id": "CAT003", "name": "Climatisation"},
    {"category_id": "CAT004", "name": "Peinture"},
    {"category_id": "CAT005", "name": "Menuiserie"},
    {"category_id": "CAT006", "name": "Nettoyage"},
    {"category_id": "CAT007", "name": "Jardinage"},
    {"category_id": "CAT008", "name": "Maconnerie"},
]

category_ids = [c["category_id"] for c in categories]

# 2. Clients avec deux categories preferees
first_names = [
    "Ahmed", "Amine", "Sami", "Yassine", "Karim",
    "Nour", "Mariem", "Salma", "Ines", "Meriem",
    "Omar", "Rania", "Sarra", "Hatem", "Mouna",
    "Fares", "Amina", "Lina", "Tarek", "Yasmine"
]

cities = [
    "Tunis", "Ariana", "Ben Arous", "Manouba",
    "Nabeul", "Sousse", "Monastir", "Sfax"
]

clients = []

for i, name in enumerate(first_names):
    preferred = random.sample(category_ids, 2)

    clients.append({
        "client_id": f"C{i+1:03d}",
        "first_name": name,
        "city": random.choice(cities),
        "preferred_category_1": preferred[0],
        "preferred_category_2": preferred[1]
    })

# 3. Professionnels
professional_names = [
    "Expert Plomberie", "ElecPro TN", "Clima Services",
    "Color Maison", "Bois Design", "Clean House",
    "Green Garden", "BatiPro", "Plomberie Express",
    "Electricite Plus", "Clima Confort", "Peinture Moderne",
    "Menuiserie Elite", "Nettoyage Rapide", "Jardin Expert"
]

professionals = []

for i, name in enumerate(professional_names):
    category = categories[i % len(categories)]

    professionals.append({
        "professional_id": f"P{i+1:03d}",
        "name": name,
        "category_id": category["category_id"],
        "city": random.choice(cities),
        "experience_years": random.randint(1, 20),
        "avg_rating": round(random.uniform(3.5, 5.0), 1),
        "hourly_rate": random.choice([20, 25, 30, 35, 40, 45, 50]),
        "approved": True
    })

# 4. Generer 200 interactions coherentes
interaction_types = ["FAVORITE", "REQUEST", "COMPLETED", "REVIEW"]

base_weights = {
    "FAVORITE": 1.0,
    "REQUEST": 2.0,
    "COMPLETED": 3.0,
    "REVIEW": 3.0
}

interactions = []
interaction_number = 1

for client in clients:

    preferred = [
        client["preferred_category_1"],
        client["preferred_category_2"]
    ]

    for _ in range(10):

        # 80 % de chances de choisir une categorie preferee
        if random.random() < 0.80:
            selected_category = random.choice(preferred)
        else:
            selected_category = random.choice(category_ids)

        # Choisir un professionnel de cette categorie
        candidates = [
            p for p in professionals
            if p["category_id"] == selected_category
        ]

        professional = random.choice(candidates)

        interaction_type = random.choice(interaction_types)

        rating = ""

        if interaction_type == "REVIEW":
            rating = random.choices(
                [1, 2, 3, 4, 5],
                weights=[3, 5, 15, 35, 42]
            )[0]

            # Une mauvaise note n'est pas un signal positif
            weight = 0 if rating <= 2 else (
                1.5 if rating == 3 else 3.0
            )
        else:
            weight = base_weights[interaction_type]

        interaction_date = datetime(2026, 10, 1) + timedelta(
            days=random.randint(0, 51)
        )

        interactions.append({
            "interaction_id": f"I{interaction_number:03d}",
            "client_id": client["client_id"],
            "professional_id": professional["professional_id"],
            "category_id": professional["category_id"],
            "interaction_type": interaction_type,
            "weight": weight,
            "rating": rating,
            "interaction_date": interaction_date.strftime("%Y-%m-%d")
        })

        interaction_number += 1


# 5. Enregistrer les fichiers CSV
def save_csv(filename, rows):
    path = DATA_DIR / filename

    with open(path, "w", newline="", encoding="utf-8-sig") as file:
        writer = csv.DictWriter(file, fieldnames=rows[0].keys())
        writer.writeheader()
        writer.writerows(rows)

    print(f"{filename} : {len(rows)} lignes creees")


save_csv("categories_v2.csv", categories)
save_csv("clients_v2.csv", clients)
save_csv("professionals_v2.csv", professionals)
save_csv("interactions_v2.csv", interactions)

print("\nGeneration de la version 2 terminee !")
print("Dossier :", DATA_DIR)
