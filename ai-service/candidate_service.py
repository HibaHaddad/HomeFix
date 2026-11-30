
from pathlib import Path
from datetime import date
from math import isfinite
from numbers import Real, Integral

import pandas as pd

from geo_utils import haversine

from geo_filter import (
    load_professionals,
    filter_professionals
)

from recommendation_config import (
    DEFAULT_SEARCH_RADIUS_KM,
    MIN_SEARCH_RADIUS_KM,
    MAX_SEARCH_RADIUS_KM,
    DEFAULT_TOP_K,
    MAX_TOP_K
)


# ==========================================
# 1. CONFIGURATION
# ==========================================

BASE = Path(__file__).resolve().parent

DATA = BASE / "data" / "v3"


# ==========================================
# 2. SERVICE DE SELECTION DES CANDIDATS
# ==========================================

class CandidateService:

    def __init__(
        self,
        professionals=None,
        categories=None
    ):

        if professionals is None:

            professionals = load_professionals()

        if categories is None:

            categories = pd.read_csv(
                DATA / "categories_v3.csv"
            )

        self.professionals = professionals.copy()

        self.categories = categories.copy()

        self.valid_categories = set(
            self.categories["category_id"]
        )

        if not self.professionals[
            "professional_id"
        ].is_unique:

            raise ValueError(
                "Identifiants professionnels dupliques"
            )

        if self.professionals[
            "professional_id"
        ].isna().any():

            raise ValueError(
                "Identifiants professionnels manquants"
            )


    # ======================================
    # 3. VALIDATION DE LA DEMANDE
    # ======================================

    def validate_request(
        self,
        client_id,
        category_id,
        latitude,
        longitude,
        search_radius_km,
        limit,
        as_of
    ):

        # Identifiant client

        if (
            not isinstance(client_id, str)
            or not client_id.strip()
        ):

            raise ValueError(
                "Identifiant client obligatoire"
            )

        # Categorie

        if (
            not isinstance(category_id, str)
            or category_id not in self.valid_categories
        ):

            raise ValueError(
                "Categorie de service inconnue"
            )

        # Coordonnees GPS

        for coordinate in [latitude, longitude]:

            if (
                isinstance(coordinate, bool)
                or not isinstance(coordinate, Real)
                or not isfinite(coordinate)
            ):

                raise ValueError(
                    "Coordonnees GPS invalides"
                )

        haversine(
            latitude,
            longitude,
            latitude,
            longitude
        )

        # Rayon de recherche

        if (
            isinstance(search_radius_km, bool)
            or not isinstance(search_radius_km, Real)
            or not isfinite(search_radius_km)
        ):

            raise ValueError(
                "Rayon de recherche invalide"
            )

        if not (
            MIN_SEARCH_RADIUS_KM
            <= search_radius_km
            <= MAX_SEARCH_RADIUS_KM
        ):

            raise ValueError(
                f"Le rayon doit etre compris entre "
                f"{MIN_SEARCH_RADIUS_KM} et "
                f"{MAX_SEARCH_RADIUS_KM} km"
            )

        # Nombre de recommandations

        if (
            isinstance(limit, bool)
            or not isinstance(limit, Integral)
            or not 1 <= limit <= MAX_TOP_K
        ):

            raise ValueError(
                f"Limit doit etre compris entre "
                f"1 et {MAX_TOP_K}"
            )

        # Date de reference

        if as_of is None:

            as_of = date.today()

        if not isinstance(as_of, (str, date)):

            raise ValueError(
                "Date de reference invalide"
            )

        try:

            reference_date = pd.Timestamp(as_of)

        except (ValueError, TypeError) as error:

            raise ValueError(
                "Date de reference invalide"
            ) from error

        if pd.isna(reference_date):

            raise ValueError(
                "Date de reference invalide"
            )

        if reference_date.tzinfo is not None:

            raise ValueError(
                "Utiliser une date sans fuseau horaire"
            )

        return reference_date.normalize()


    # ======================================
    # 4. PREPARATION DES CANDIDATS
    # ======================================

    def get_candidates(
        self,
        client_id,
        category_id,
        latitude,
        longitude,
        search_radius_km=DEFAULT_SEARCH_RADIUS_KM,
        limit=DEFAULT_TOP_K,
        as_of=None
    ):

        reference_date = self.validate_request(
            client_id=client_id,
            category_id=category_id,
            latitude=latitude,
            longitude=longitude,
            search_radius_km=search_radius_km,
            limit=limit,
            as_of=as_of
        )

        # Application des contraintes obligatoires

        candidates = filter_professionals(
            professionals=self.professionals,
            category_id=category_id,
            latitude=latitude,
            longitude=longitude,
            search_radius_km=search_radius_km,
            as_of=reference_date
        )

        candidate_count = len(candidates)

        # Determination du statut de recherche

        if candidate_count == 0:

            status = "no_candidates"

        elif candidate_count < limit:

            status = "insufficient_candidates"

        else:

            status = "ok"

        # Informations utiles pour le futur ranking

        metadata = {

            "client_id": client_id.strip(),

            "category_id": category_id,

            "search_radius_km":
                float(search_radius_km),

            "requested_limit":
                int(limit),

            "candidate_count":
                candidate_count,

            "expected_result_count":
                min(candidate_count, int(limit)),

            "status":
                status,

            "can_expand_radius":
                bool(
                    candidate_count < limit
                    and search_radius_km
                    < MAX_SEARCH_RADIUS_KM
                ),

            "radius_expanded":
                False,

            "as_of":
                reference_date.date().isoformat()
        }

        # Ne pas appliquer head(limit) ici.
        # LightFM doit pouvoir classer tous les
        # professionnels eligibles.

        return candidates, metadata


# ==========================================
# 5. DEMONSTRATION
# ==========================================

def main():

    import json

    service = CandidateService()

    candidates, metadata = service.get_candidates(

        client_id="C0001",

        category_id="CAT001",

        latitude=36.8065,

        longitude=10.1815,

        search_radius_km=15,

        limit=5,

        as_of="2026-11-22"
    )

    print("========== CANDIDATE SERVICE ==========")

    print("\n========== METADONNEES ==========")

    print(json.dumps(metadata, indent=2))

    print("\n========== CANDIDATS ELIGIBLES ==========")

    if candidates.empty:

        print("Aucun professionnel eligible.")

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

        display = candidates[columns].copy()

        display["distance_km"] = (
            display["distance_km"].round(2)
        )

        print(display.to_string(index=False))


if __name__ == "__main__":
    main()

