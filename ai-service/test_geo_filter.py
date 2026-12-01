
import unittest

import pandas as pd

from geo_utils import haversine
from geo_filter import filter_professionals


class GeoFilterTests(unittest.TestCase):

    # ======================================
    # 1. PREPARATION DES DONNEES DE TEST
    # ======================================

    def setUp(self):

        self.latitude = 36.8065
        self.longitude = 10.1815

        self.professionals = pd.DataFrame([

            # P001 : professionnel eligible
            {
                "professional_id": "P001",
                "category_id": "CAT001",
                "approved": True,
                "latitude": 36.8200,
                "longitude": 10.1900,
                "service_radius_km": 20,
                "registered_date": "2026-07-01"
            },

            # P002 : mauvaise categorie
            {
                "professional_id": "P002",
                "category_id": "CAT002",
                "approved": True,
                "latitude": 36.8200,
                "longitude": 10.1900,
                "service_radius_km": 20,
                "registered_date": "2026-07-01"
            },

            # P003 : non approuve
            {
                "professional_id": "P003",
                "category_id": "CAT001",
                "approved": False,
                "latitude": 36.8200,
                "longitude": 10.1900,
                "service_radius_km": 20,
                "registered_date": "2026-07-01"
            },

            # P004 : hors rayon de recherche
            {
                "professional_id": "P004",
                "category_id": "CAT001",
                "approved": True,
                "latitude": 36.8065,
                "longitude": 10.5000,
                "service_radius_km": 50,
                "registered_date": "2026-07-01"
            },

            # P005 : rayon professionnel insuffisant
            {
                "professional_id": "P005",
                "category_id": "CAT001",
                "approved": True,
                "latitude": 36.8625,
                "longitude": 10.1956,
                "service_radius_km": 3,
                "registered_date": "2026-07-01"
            },

            # P006 : inscription future
            {
                "professional_id": "P006",
                "category_id": "CAT001",
                "approved": True,
                "latitude": 36.8200,
                "longitude": 10.1900,
                "service_radius_km": 20,
                "registered_date": "2026-11-01"
            },

            # P007 : professionnel le plus proche
            {
                "professional_id": "P007",
                "category_id": "CAT001",
                "approved": True,
                "latitude": 36.8100,
                "longitude": 10.1820,
                "service_radius_km": 10,
                "registered_date": "2026-07-01"
            },

            # P008 : coordonnees invalides
            {
                "professional_id": "P008",
                "category_id": "CAT001",
                "approved": True,
                "latitude": 95,
                "longitude": 10.1900,
                "service_radius_km": 20,
                "registered_date": "2026-07-01"
            }

        ])

    # ======================================
    # 2. FONCTION UTILITAIRE
    # ======================================

    def search(self, **kwargs):

        params = {
            "professionals": self.professionals,
            "category_id": "CAT001",
            "latitude": self.latitude,
            "longitude": self.longitude,
            "search_radius_km": 15,
            "as_of": "2026-10-15"
        }

        params.update(kwargs)

        return filter_professionals(**params)

    # ======================================
    # 3. TEST DES PROFESSIONNELS ELIGIBLES
    # ======================================

    def test_eligible_professionals(self):

        result = self.search()

        self.assertEqual(
            set(result["professional_id"]),
            {"P001", "P007"}
        )

    # ======================================
    # 4. TEST DE LA CATEGORIE
    # ======================================

    def test_wrong_category(self):

        result = self.search()

        self.assertNotIn(
            "P002",
            result["professional_id"].tolist()
        )

        self.assertTrue(
            result["category_id"].eq("CAT001").all()
        )

    # ======================================
    # 5. TEST DE L'APPROBATION
    # ======================================

    def test_unapproved_professional(self):

        result = self.search()

        self.assertNotIn(
            "P003",
            result["professional_id"].tolist()
        )

    # ======================================
    # 6. TEST DU RAYON CLIENT
    # ======================================

    def test_outside_search_radius(self):

        result = self.search()

        self.assertNotIn(
            "P004",
            result["professional_id"].tolist()
        )

        self.assertTrue(
            result["distance_km"].le(15).all()
        )

    # ======================================
    # 7. TEST DU RAYON PROFESSIONNEL
    # ======================================

    def test_outside_service_radius(self):

        result = self.search()

        self.assertNotIn(
            "P005",
            result["professional_id"].tolist()
        )

        self.assertTrue(
            (
                result["distance_km"]
                <= result["service_radius_km"]
            ).all()
        )

    # ======================================
    # 8. TEST DE L'INSCRIPTION FUTURE
    # ======================================

    def test_future_registration(self):

        result = self.search()

        self.assertNotIn(
            "P006",
            result["professional_id"].tolist()
        )

    # ======================================
    # 9. TEST APRES INSCRIPTION
    # ======================================

    def test_registered_professional(self):

        result = self.search(
            as_of="2026-11-22"
        )

        self.assertIn(
            "P006",
            result["professional_id"].tolist()
        )

    # ======================================
    # 10. TEST DU TRI PAR DISTANCE
    # ======================================

    def test_distance_order(self):

        result = self.search()

        self.assertTrue(
            result["distance_km"]
            .is_monotonic_increasing
        )

        self.assertEqual(
            result.iloc[0]["professional_id"],
            "P007"
        )

    # ======================================
    # 11. TEST SANS RESULTAT
    # ======================================

    def test_no_results(self):

        result = self.search(
            search_radius_km=0.01
        )

        self.assertTrue(result.empty)

    # ======================================
    # 12. TEST DU RAYON INVALIDE
    # ======================================

    def test_invalid_radius(self):

        for radius in [
            0,
            -5,
            float("nan"),
            float("inf")
        ]:

            with self.subTest(radius=radius):

                with self.assertRaises(ValueError):

                    self.search(
                        search_radius_km=radius
                    )

    # ======================================
    # 13. TEST DES COORDONNEES CLIENT
    # ======================================

    def test_invalid_client_coordinates(self):

        with self.assertRaises(ValueError):

            self.search(latitude=95)

        with self.assertRaises(ValueError):

            self.search(longitude=200)

    # ======================================
    # 14. TEST DES COORDONNEES PROFESSIONNEL
    # ======================================

    def test_invalid_professional_coordinates(self):

        result = self.search()

        self.assertNotIn(
            "P008",
            result["professional_id"].tolist()
        )

    # ======================================
    # 15. TEST DE NON-MODIFICATION
    # ======================================

    def test_catalog_not_modified(self):

        original = self.professionals.copy(
            deep=True
        )

        self.search()

        pd.testing.assert_frame_equal(
            original,
            self.professionals
        )

    # ======================================
    # 16. TEST A LA LIMITE DES RAYONS
    # ======================================

    def test_radius_boundary(self):

        catalog = self.professionals[
            self.professionals["professional_id"]
            == "P001"
        ].copy()

        distance = haversine(
            self.latitude,
            self.longitude,
            36.8200,
            10.1900
        )

        catalog["service_radius_km"] = distance

        result = self.search(
            professionals=catalog,
            search_radius_km=distance
        )

        self.assertEqual(len(result), 1)

        result = self.search(
            professionals=catalog,
            search_radius_km=distance - 0.000001
        )

        self.assertTrue(result.empty)

    # ======================================
    # 17. TEST DES COLONNES MANQUANTES
    # ======================================

    def test_missing_columns(self):

        catalog = self.professionals.drop(
            columns=["latitude"]
        )

        with self.assertRaises(ValueError):

            self.search(
                professionals=catalog
            )

    # ======================================
    # 18. TEST DU CATALOGUE VIDE
    # ======================================

    def test_empty_catalog(self):

        catalog = self.professionals.iloc[0:0].copy()

        result = self.search(
            professionals=catalog
        )

        self.assertTrue(result.empty)

    # ======================================
    # 19. TEST DU TRI EN CAS D'EGALITE
    # ======================================

    def test_equal_distance_order(self):

        catalog = self.professionals[
            self.professionals["professional_id"]
            == "P001"
        ].copy()

        duplicate = catalog.copy()

        duplicate["professional_id"] = "P000"

        catalog = pd.concat(
            [catalog, duplicate],
            ignore_index=True
        )

        result = self.search(
            professionals=catalog
        )

        self.assertEqual(
            result["professional_id"].tolist(),
            ["P000", "P001"]
        )


if __name__ == "__main__":
    unittest.main()

