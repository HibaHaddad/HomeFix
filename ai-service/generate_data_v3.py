
import csv
import json
import random
import math

from datetime import date, timedelta
from pathlib import Path
from geo_utils import haversine


# ==========================================
# 1. CONFIGURATION
# ==========================================

BASE = Path(__file__).resolve().parent
OUT = BASE / "data" / "v3"

SEED = 42

CITIES = {
    "Tunis": (36.8065, 10.1815),
    "Ariana": (36.8625, 10.1956),
    "Ben Arous": (36.7531, 10.2189),
    "Manouba": (36.8080, 10.0972),
    "Nabeul": (36.4513, 10.7357),
    "Sousse": (35.8256, 10.6369),
    "Monastir": (35.7643, 10.8113),
    "Sfax": (34.7406, 10.7603)
}

NAMES = [
    "Plomberie",
    "Electricite",
    "Climatisation",
    "Peinture",
    "Menuiserie",
    "Nettoyage",
    "Jardinage",
    "Maconnerie"
]

START = date(2026, 7, 1)
CUTOFF = date(2026, 10, 31)
END = date(2026, 11, 22)


# ==========================================
# 2. GENERATION DES DONNEES
# ==========================================

def generate():

    rng = random.Random(SEED)

    categories = [
        {
            "category_id": f"CAT{i:03d}",
            "name": name
        }
        for i, name in enumerate(NAMES, 1)
    ]

    cats = [
        c["category_id"]
        for c in categories
    ]

    cities = list(CITIES)

    # Position synthetique autour du centre-ville
    def position(city):

        lat, lon = CITIES[city]

        r = 3 * math.sqrt(rng.random())
        angle = rng.uniform(0, 2 * math.pi)

        latitude = (
            lat + r * math.cos(angle) / 111.195
        )

        longitude = (
            lon + r * math.sin(angle)
            / (111.195 * math.cos(math.radians(lat)))
        )

        return round(latitude, 6), round(longitude, 6)

    clients = []
    pros = []
    events = []

    # ======================================
    # 3. GENERATION DES CLIENTS
    # ======================================

    for i in range(500):

        city = rng.choice(cities)
        lat, lon = position(city)

        a, b = rng.sample(cats, 2)

        registered = (
            START if i < 475
            else CUTOFF + timedelta(days=1)
        )

        clients.append({
            "client_id": f"C{i+1:04d}",
            "first_name": f"Client {i+1}",
            "city": city,
            "preferred_category_1": a,
            "preferred_category_2": b,
            "latitude": lat,
            "longitude": lon,
            "registered_date": str(registered)
        })

    # ======================================
    # 4. GENERATION DES PROFESSIONNELS
    # ======================================

    for i in range(150):

        # Garantir une couverture minimale
        # de chaque categorie dans chaque ville

        city = (
            cities[(i // 8) % 8]
            if i < 64
            else rng.choice(cities)
        )

        cat = (
            cats[i % 8]
            if i < 64
            else rng.choice(cats)
        )

        lat, lon = position(city)

        pros.append({
            "professional_id": f"P{i+1:04d}",
            "name": f"Pro {i+1}",
            "category_id": cat,
            "city": city,
            "experience_years": rng.randint(1, 20),
            "avg_rating": round(
                rng.uniform(3.5, 5), 1
            ),
            "hourly_rate": rng.choice(
                [20, 25, 30, 35, 40, 45, 50]
            ),
            "approved": (
                True if i < 64 or i >= 140
                else rng.random() < 0.95
            ),
            "latitude": lat,
            "longitude": lon,
            "service_radius_km": rng.choice(
                [10, 15, 20, 30]
            ),
            "registered_date": str(
                START if i < 140
                else CUTOFF + timedelta(days=1)
            )
        })

    # ======================================
    # 5. GENERATION D'UNE INTERACTION
    # ======================================

    def event(client, day, forced=None):

        # Le lieu d'intervention peut etre
        # different de la ville du client.

        city = (
            client["city"]
            if rng.random() < 0.9
            else rng.choice(cities)
        )

        lat, lon = position(city)

        preferred = [
            client["preferred_category_1"],
            client["preferred_category_2"]
        ]

        cat = (
            forced["category_id"]
            if forced
            else rng.choice(
                preferred
                if rng.random() < 0.8
                else cats
            )
        )

        if forced:
            lat = forced["latitude"]
            lon = forced["longitude"]

        candidates = []

        # Filtrage des professionnels eligibles

        for p in pros:

            if not p["approved"]:
                continue

            if p["category_id"] != cat:
                continue

            if p["registered_date"] > str(day):
                continue

            distance = haversine(
                lat,
                lon,
                p["latitude"],
                p["longitude"]
            )

            if distance <= p["service_radius_km"]:

                candidates.append(
                    (p, distance)
                )

        # Selection du professionnel

        if forced:

            p, d = next(
                (p, d)
                for p, d in candidates
                if p == forced
            )

        else:

            if not candidates:
                raise RuntimeError(
                    "Aucun candidat : verifier la couverture"
                )

            # Choix probabiliste selon
            # la proximite et la qualite.

            weights = [
                (
                    0.4 + math.exp(-d / 12)
                )
                * (
                    0.5 + q["avg_rating"] / 5
                )
                * rng.uniform(0.8, 1.2)

                for q, d in candidates
            ]

            p, d = rng.choices(
                candidates,
                weights=weights
            )[0]

        # Types d'interactions

        kind = rng.choice([
            "FAVORITE",
            "REQUEST",
            "COMPLETED",
            "REVIEW"
        ])

        rating = (
            rng.choices(
                [1, 2, 3, 4, 5],
                weights=[3, 5, 15, 35, 42]
            )[0]
            if kind == "REVIEW"
            else ""
        )

        # Regles de ponderation V2

        if kind == "REVIEW":

            if rating <= 2:
                weight = 0

            elif rating == 3:
                weight = 1.5

            else:
                weight = 3

        else:

            weight = {
                "FAVORITE": 1,
                "REQUEST": 2,
                "COMPLETED": 3
            }[kind]

        # Garantir une interaction positive
        # pour les nouveaux professionnels.

        if forced and weight == 0:
            kind = "REQUEST"
            rating = ""
            weight = 2

        events.append({
            "interaction_id": f"I{len(events)+1:05d}",
            "client_id": client["client_id"],
            "professional_id": p["professional_id"],
            "category_id": cat,
            "interaction_type": kind,
            "weight": weight,
            "rating": rating,
            "interaction_date": str(day),
            "service_latitude": lat,
            "service_longitude": lon,
            "distance_km": round(d, 6)
        })

    # ======================================
    # 6. GENERATION DES 10000 INTERACTIONS
    # ======================================

    for i, client in enumerate(clients):

        for j in range(20):

            if i < 475 and j < 16:

                lo = START
                hi = CUTOFF

            else:

                lo = CUTOFF + timedelta(days=1)
                hi = END

            day = lo + timedelta(
                days=rng.randint(0, (hi - lo).days)
            )

            # Cas Cold Start professionnel

            forced = (
                pros[140 + i]
                if i < 10 and j == 19
                else None
            )

            event(client, day, forced)

    return {
        "categories": categories,
        "clients": clients,
        "professionals": pros,
        "interactions": events
    }


# ==========================================
# 7. SAUVEGARDE DES FICHIERS CSV
# ==========================================

def main():

    # Protection contre l'ecrasement

    if OUT.exists():

        raise FileExistsError(
            f"{OUT} existe deja : "
            "aucun ecrasement autorise"
        )

    data = generate()

    OUT.mkdir(parents=True)

    for name, rows in data.items():

        path = OUT / f"{name}_v3.csv"

        with path.open(
            "w",
            newline="",
            encoding="utf-8-sig"
        ) as f:

            writer = csv.DictWriter(
                f,
                fieldnames=list(rows[0])
            )

            writer.writeheader()
            writer.writerows(rows)

        print(name, len(rows))

    metadata = {
        "seed": SEED,
        "synthetic": True,
        "cutoff_date": str(CUTOFF),
        "start": str(START),
        "end": str(END)
    }

    (OUT / "generation_metadata.json").write_text(
        json.dumps(metadata, indent=2),
        encoding="utf-8"
    )


if __name__ == "__main__":
    main()

