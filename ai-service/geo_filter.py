
from pathlib import Path
from datetime import date
from math import isfinite

import pandas as pd
import numpy as np

from geo_utils import haversine


# ==========================================
# 1. CONFIGURATION
# ==========================================

BASE = Path(__file__).resolve().parent
DATA = BASE / "data" / "v3"


# ==========================================
# 2. CHARGEMENT DU CATALOGUE
# ==========================================

def load_professionals():

    professionals = pd.read_csv(
        DATA / "professionals_v3.csv"
    )

    return professionals


# ==========================================
# 3. FILTRAGE GEOGRAPHIQUE
# ==========================================

def filter_professionals(
    professionals,
    category_id,
    latitude,
    longitude,
    search_radius_km=15,
    as_of=None
):

    # --------------------------------------
    # Validation des parametres
    # --------------------------------------

    if not isinstance(category_id, str):
        raise ValueError("Categorie invalide")

    if not category_id.strip():
        raise ValueError("Categorie obligatoire")

    # Validation des coordonnees GPS
    haversine(
        latitude,
        longitude,
        latitude,
        longitude
    )

    if (
        not isfinite(search_radius_km)
        or search_radius_km <= 0
    ):
        raise ValueError(
            "Le rayon doit etre strictement positif"
        )

    if as_of is None:
        as_of = date.today()

    reference_date = pd.Timestamp(as_of)

    if pd.isna(reference_date):
        raise ValueError("Date invalide")

    required_columns = {
        "professional_id",
        "category_id",
        "approved",
        "latitude",
        "longitude",
        "service_radius_km",
        "registered_date"
    }

    missing = required_columns - set(
        professionals.columns
    )

    if missing:
        raise ValueError(
            f"Colonnes manquantes : {missing}"
        )

    # Copie pour ne pas modifier le catalogue

    candidates = professionals.copy()

    # --------------------------------------
    # Filtre 1 : professionnels approuves
    # --------------------------------------

    approved = (
        candidates["approved"]
        .astype(str)
        .str.strip()
        .str.lower()
        .eq("true")
    )

    candidates = candidates[approved].copy()

    # --------------------------------------
    # Filtre 2 : categorie demandee
    # --------------------------------------

    candidates = candidates[
        candidates["category_id"] == category_id
    ].copy()

    # --------------------------------------
    # Filtre 3 : date d'inscription
    # --------------------------------------

    registered = pd.to_datetime(
        candidates["registered_date"],
        errors="coerce"
    )

    candidates = candidates[
        registered.notna()
        & (registered <= reference_date)
    ].copy()

    # --------------------------------------
    # Filtre 4 : coordonnees et rayons valides
    # --------------------------------------

    for column in [
        "latitude",
        "longitude",
        "service_radius_km"
    ]:

        candidates[column] = pd.to_numeric(
            candidates[column],
            errors="coerce"
        )

    candidates = candidates[
        candidates["latitude"].between(-90, 90)
        & candidates["longitude"].between(-180, 180)
        & np.isfinite(
            candidates["service_radius_km"]
        )
        & candidates["service_radius_km"].gt(0)
    ].copy()

    # --------------------------------------
    # Calcul des distances Haversine
    # --------------------------------------

    candidates["distance_km"] = [
        haversine(
            latitude,
            longitude,
            row.latitude,
            row.longitude
        )
        for row in candidates.itertuples(index=False)
    ]

    # --------------------------------------
    # Filtre 5 : rayon de recherche du client
    # --------------------------------------

    candidates = candidates[
        candidates["distance_km"]
        <= search_radius_km
    ].copy()

    # --------------------------------------
    # Filtre 6 : rayon du professionnel
    # --------------------------------------

    candidates = candidates[
        candidates["distance_km"]
        <= candidates["service_radius_km"]
    ].copy()

    # --------------------------------------
    # Tri par proximite
    # --------------------------------------

    candidates = candidates.sort_values(
        by=["distance_km", "professional_id"],
        ascending=[True, True]
    )

    return candidates.reset_index(drop=True)


# ==========================================
# 4. DEMONSTRATION
# ==========================================

def main():

    professionals = load_professionals()

    print("========== RECHERCHE GEOGRAPHIQUE ==========")

    print("Professionnels total :", len(professionals))

    category_id = "CAT001"

    latitude = 36.8065
    longitude = 10.1815

    search_radius_km = 15

    results = filter_professionals(
        professionals=professionals,
        category_id=category_id,
        latitude=latitude,
        longitude=longitude,
        search_radius_km=search_radius_km,
        as_of="2026-11-22"
    )

    print("\nCategorie : Plomberie")
    print("Localisation : Tunis")
    print("Rayon de recherche :", search_radius_km, "km")

    print(
        "Professionnels eligibles :",
        len(results)
    )

    if results.empty:

        print("\nAucun professionnel eligible.")

    else:

        columns = [
            "professional_id",
            "name",
            "city",
            "category_id",
            "avg_rating",
            "service_radius_km",
            "distance_km"
        ]

        print("\n========== RESULTATS ==========")

        display = results[columns].copy()

        display["distance_km"] = (
            display["distance_km"].round(2)
        )

        print(display.to_string(index=False))


if __name__ == "__main__":
    main()

