
import unittest

import pandas as pd

from candidate_service import CandidateService

from recommendation_config import (
    DEFAULT_SEARCH_RADIUS_KM,
    DEFAULT_TOP_K,
    MIN_SEARCH_RADIUS_KM,
    MAX_SEARCH_RADIUS_KM,
    MAX_TOP_K
)


class CandidateServiceTests(unittest.TestCase):

    # ==========================================
    # 1. PREPARATION DU CATALOGUE DE TEST
    # ==========================================

    def setUp(self):

        self.latitude = 36.8065
        self.longitude = 10.1815

        self.categories = pd.DataFrame({
            "category_id": ["CAT001", "CAT002"],
            "name": ["Plomberie", "Electricite"]
        })

        # Six professionnels eligibles

        records = []

        for i in range(1, 7):

            records.append({

                "professional_id": f"P{i:03d}",

                "category_id": "CAT001",

                "approved": True,

                "latitude": 36.8065 + i * 0.001,

                "longitude": 10.1815,

                "service_radius_km": 20,

                "registered_date": "2026-07-01"
            })

        # Professionnel non approuve

        records.append({
            **records[0],
            "professional_id": "P007",
            "approved": False
        })

        # Professionnel d'une autre categorie

        records.append({
            **records[0],
            "professional_id": "P008",
            "category_id": "CAT002"
        })

        # Professionnel hors zone

        records.append({
            **records[0],
            "professional_id": "P009",
            "latitude": 34.7406,
            "longitude": 10.7603
        })

        # Nouveau professionnel inscrit en novembre

        records.append({
            **records[0],
            "professional_id": "P010",
            "registered_date": "2026-11-01"
        })

        self.professionals = pd.DataFrame(records)

        self.service = CandidateService(
            professionals=self.professionals,
            categories=self.categories
        )


    # ==========================================
    # 2. FONCTION UTILITAIRE
    # ==========================================

    def search(self, **kwargs):

        params = {
            "client_id": "C0001",
            "category_id": "CAT001",
            "latitude": self.latitude,
            "longitude": self.longitude,
            "as_of": "2026-10-15"
        }

        params.update(kwargs)

        return self.service.get_candidates(
            **params
        )


    # ==========================================
    # 3. RECHERCHE NORMALE
    # ==========================================

    def test_normal_search(self):

        candidates, metadata = self.search()

        self.assertEqual(len(candidates), 6)

        self.assertEqual(
            metadata["status"],
            "ok"
        )

        self.assertEqual(
            metadata["candidate_count"],
            6
        )

        self.assertEqual(
            metadata["expected_result_count"],
            5
        )


    # ==========================================
    # 4. CONFIGURATION PAR DEFAUT
    # ==========================================

    def test_default_configuration(self):

        _, metadata = self.search()

        self.assertEqual(
            metadata["search_radius_km"],
            DEFAULT_SEARCH_RADIUS_KM
        )

        self.assertEqual(
            metadata["requested_limit"],
            DEFAULT_TOP_K
        )


    # ==========================================
    # 5. CONSERVATION DES CANDIDATS
    # ==========================================

    def test_candidates_not_truncated(self):

        candidates, metadata = self.search(
            limit=2
        )

        self.assertEqual(len(candidates), 6)

        self.assertEqual(
            metadata["expected_result_count"],
            2
        )


    # ==========================================
    # 6. NOUVEAU CLIENT
    # ==========================================

    def test_unknown_client_allowed(self):

        candidates, metadata = self.search(
            client_id="NEW_CLIENT_001"
        )

        self.assertEqual(len(candidates), 6)

        self.assertEqual(
            metadata["client_id"],
            "NEW_CLIENT_001"
        )


    # ==========================================
    # 7. NOUVEAU PROFESSIONNEL
    # ==========================================

    def test_new_professional_allowed(self):

        candidates, _ = self.search(
            as_of="2026-11-22"
        )

        self.assertIn(
            "P010",
            candidates["professional_id"].tolist()
        )

        self.assertEqual(len(candidates), 7)


    # ==========================================
    # 8. INSCRIPTION FUTURE
    # ==========================================

    def test_future_professional_excluded(self):

        candidates, _ = self.search()

        self.assertNotIn(
            "P010",
            candidates["professional_id"].tolist()
        )


    # ==========================================
    # 9. CONTRAINTES OBLIGATOIRES
    # ==========================================

    def test_hard_constraints(self):

        candidates, _ = self.search()

        expected = {
            "P001",
            "P002",
            "P003",
            "P004",
            "P005",
            "P006"
        }

        self.assertEqual(
            set(candidates["professional_id"]),
            expected
        )


    # ==========================================
    # 10. CANDIDATS INSUFFISANTS
    # ==========================================

    def test_insufficient_candidates(self):

        candidates, metadata = self.search(
            limit=10
        )

        self.assertEqual(len(candidates), 6)

        self.assertEqual(
            metadata["status"],
            "insufficient_candidates"
        )

        self.assertEqual(
            metadata["expected_result_count"],
            6
        )

        self.assertTrue(
            metadata["can_expand_radius"]
        )

        self.assertFalse(
            metadata["radius_expanded"]
        )


    # ==========================================
    # 11. AUCUN RESULTAT
    # ==========================================

    def test_no_candidates(self):

        candidates, metadata = self.search(
            latitude=33.8869,
            longitude=9.5375,
            search_radius_km=5
        )

        self.assertTrue(candidates.empty)

        self.assertEqual(
            metadata["status"],
            "no_candidates"
        )

        self.assertEqual(
            metadata["expected_result_count"],
            0
        )

        self.assertTrue(
            metadata["can_expand_radius"]
        )


    # ==========================================
    # 12. RAYON MAXIMAL
    # ==========================================

    def test_max_radius_no_expansion(self):

        _, metadata = self.search(
            search_radius_km=MAX_SEARCH_RADIUS_KM,
            limit=10
        )

        self.assertFalse(
            metadata["can_expand_radius"]
        )

        self.assertFalse(
            metadata["radius_expanded"]
        )


    # ==========================================
    # 13. PAS D'EXTENSION AUTOMATIQUE
    # ==========================================

    def test_no_automatic_expansion(self):

        _, metadata = self.search(
            latitude=33.8869,
            longitude=9.5375,
            search_radius_km=5
        )

        self.assertEqual(
            metadata["search_radius_km"],
            5
        )

        self.assertFalse(
            metadata["radius_expanded"]
        )


    # ==========================================
    # 14. CATEGORIE INVALIDE
    # ==========================================

    def test_invalid_category(self):

        for category in [
            "CAT999",
            "",
            None,
            123
        ]:

            with self.subTest(category=category):

                with self.assertRaises(ValueError):

                    self.search(
                        category_id=category
                    )


    # ==========================================
    # 15. IDENTIFIANT CLIENT INVALIDE
    # ==========================================

    def test_invalid_client_id(self):

        for client_id in [
            "",
            "   ",
            None,
            123
        ]:

            with self.subTest(client_id=client_id):

                with self.assertRaises(ValueError):

                    self.search(
                        client_id=client_id
                    )


    # ==========================================
    # 16. RAYONS INVALIDES
    # ==========================================

    def test_invalid_radius(self):

        invalid_values = [
            0,
            -5,
            0.5,
            31,
            50,
            float("nan"),
            float("inf"),
            "15",
            True,
            None
        ]

        for radius in invalid_values:

            with self.subTest(radius=radius):

                with self.assertRaises(ValueError):

                    self.search(
                        search_radius_km=radius
                    )


    # ==========================================
    # 17. LIMITES DE RAYON VALIDES
    # ==========================================

    def test_valid_radius_boundaries(self):

        for radius in [
            MIN_SEARCH_RADIUS_KM,
            MAX_SEARCH_RADIUS_KM
        ]:

            with self.subTest(radius=radius):

                _, metadata = self.search(
                    search_radius_km=radius
                )

                self.assertEqual(
                    metadata["search_radius_km"],
                    radius
                )


    # ==========================================
    # 18. LIMIT INVALIDES
    # ==========================================

    def test_invalid_limit(self):

        for limit in [
            0,
            -1,
            MAX_TOP_K + 1,
            2.5,
            "5",
            True,
            None
        ]:

            with self.subTest(limit=limit):

                with self.assertRaises(ValueError):

                    self.search(limit=limit)


    # ==========================================
    # 19. LIMITES VALIDES
    # ==========================================

    def test_valid_limit_boundaries(self):

        for limit in [1, MAX_TOP_K]:

            with self.subTest(limit=limit):

                _, metadata = self.search(
                    limit=limit
                )

                self.assertEqual(
                    metadata["requested_limit"],
                    limit
                )


    # ==========================================
    # 20. COORDONNEES INVALIDES
    # ==========================================

    def test_invalid_coordinates(self):

        tests = [
            {"latitude": 100},
            {"latitude": -100},
            {"longitude": 200},
            {"longitude": -200},
            {"latitude": float("nan")},
            {"longitude": float("inf")},
            {"latitude": "36.8065"},
            {"longitude": None},
            {"latitude": True}
        ]

        for params in tests:

            with self.subTest(params=params):

                with self.assertRaises(ValueError):

                    self.search(**params)


    # ==========================================
    # 21. DATE INVALIDE
    # ==========================================

    def test_invalid_date(self):

        for value in [
            "invalid-date",
            "2026-02-30",
            "NaT",
            123,
            "2026-10-15T12:00:00+01:00"
        ]:

            with self.subTest(value=value):

                with self.assertRaises(ValueError):

                    self.search(as_of=value)


    # ==========================================
    # 22. IDENTIFIANTS DUPLIQUES
    # ==========================================

    def test_duplicate_professional_ids(self):

        catalog = pd.concat(
            [
                self.professionals,
                self.professionals.iloc[[0]]
            ],
            ignore_index=True
        )

        with self.assertRaises(ValueError):

            CandidateService(
                professionals=catalog,
                categories=self.categories
            )


    # ==========================================
    # 23. IDENTIFIANT PROFESSIONNEL MANQUANT
    # ==========================================

    def test_missing_professional_id(self):

        catalog = self.professionals.copy()

        catalog.loc[
            0,
            "professional_id"
        ] = None

        with self.assertRaises(ValueError):

            CandidateService(
                professionals=catalog,
                categories=self.categories
            )


    # ==========================================
    # 24. NON-MODIFICATION DU CATALOGUE
    # ==========================================

    def test_catalog_not_modified(self):

        original = self.professionals.copy(
            deep=True
        )

        self.search()

        pd.testing.assert_frame_equal(
            original,
            self.professionals
        )

        pd.testing.assert_frame_equal(
            original,
            self.service.professionals
        )


if __name__ == "__main__":

    unittest.main()

