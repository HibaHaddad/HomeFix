
import json
import unittest

import numpy as np
import pandas as pd

from hybrid_ranker import HybridRanker
from candidate_service import CandidateService


class FakeModel:

    def __init__(self):
        self.user_embeddings = np.zeros((1, 2))
        self.item_embeddings = np.zeros((3, 2))
        self.calls = 0

    def predict(self, user_ids, item_ids, num_threads=1):
        self.calls += 1

        values = np.array([0.2, 1.8, -0.4])

        return values[item_ids]


class HybridRankerTests(unittest.TestCase):

    def setUp(self):

        rows = []

        for i in range(1, 5):

            rows.append({
                "professional_id": f"P{i:03d}",
                "name": f"Professional {i}",
                "category_id": "CAT001",
                "city": "Tunis",
                "latitude": 36.8065 + i * 0.005,
                "longitude": 10.1815,
                "approved": True,
                "avg_rating": 4.0 + i * 0.2,
                "service_radius_km": 20.0,
                "registered_date": "2026-07-01"
            })

        rows.append({
            **rows[0],
            "professional_id": "P005",
            "approved": False
        })

        rows.append({
            **rows[0],
            "professional_id": "P006",
            "category_id": "CAT002"
        })

        rows.append({
            **rows[0],
            "professional_id": "P007",
            "latitude": 34.7406,
            "longitude": 10.7603
        })

        rows.append({
            **rows[0],
            "professional_id": "P008",
            "registered_date": "2026-11-01"
        })

        self.catalog = pd.DataFrame(rows)

        categories = pd.DataFrame({
            "category_id": ["CAT001", "CAT002"],
            "name": ["Plomberie", "Electricite"]
        })

        self.service = CandidateService(
            professionals=self.catalog,
            categories=categories
        )

        self.model = FakeModel()

        self.mappings = {
            "client_id_to_index": {"C001": 0},
            "professional_id_to_index": {
                "P001": 0,
                "P002": 1,
                "P003": 2
            }
        }

        self.config = {
            "experiment_id": "TEST",
            "lightfm_experiment": "FAKE",
            "ml_weight": 0.6,
            "geo_weight": 0.3,
            "quality_weight": 0.1,
            "geo_tau_km": 10.0,
            "cold_geo_weight": 0.6,
            "cold_quality_weight": 0.4
        }

        self.ranker = HybridRanker(
            candidate_service=self.service,
            model=self.model,
            mappings=self.mappings,
            config=self.config
        )

    def recommend(self, **overrides):

        params = {
            "client_id": "C001",
            "category_id": "CAT001",
            "latitude": 36.8065,
            "longitude": 10.1815,
            "search_radius_km": 15.0,
            "limit": 5,
            "as_of": "2026-10-15"
        }

        params.update(overrides)

        return self.ranker.recommend(**params)

    def test_known_client(self):
        result = self.recommend()

        self.assertTrue(result["metadata"]["known_client"])

        self.assertEqual(
            result["metadata"]["ranking_mode"],
            "hybrid_mixed"
        )

    def test_unknown_client(self):
        result = self.recommend(client_id="NEW")

        self.assertEqual(
            result["metadata"]["ranking_mode"],
            "cold_start"
        )

        self.assertEqual(self.model.calls, 0)

        self.assertTrue(all(
            not row["personalized"]
            for row in result["recommendations"]
        ))

    def test_unknown_professional(self):
        result = self.recommend()

        row = next(
            r for r in result["recommendations"]
            if r["professional_id"] == "P004"
        )

        self.assertEqual(row["ml_score"], 0.5)
        self.assertIsNone(row["raw_ml_score"])
        self.assertFalse(row["personalized"])

    def test_all_warm(self):
        result = self.recommend(search_radius_km=2.0)

        self.assertEqual(
            result["metadata"]["ranking_mode"],
            "hybrid"
        )

    def test_hard_constraints(self):
        result = self.recommend()

        ids = {
            r["professional_id"]
            for r in result["recommendations"]
        }

        self.assertEqual(
            ids,
            {"P001", "P002", "P003", "P004"}
        )

    def test_limit(self):
        result = self.recommend(limit=2)

        self.assertEqual(
            len(result["recommendations"]), 2
        )

        self.assertEqual(
            result["metadata"]["candidate_count"], 4
        )

    def test_insufficient_candidates(self):
        result = self.recommend(limit=10)

        self.assertEqual(
            len(result["recommendations"]), 4
        )

        self.assertEqual(
            result["metadata"]["status"],
            "insufficient_candidates"
        )

    def test_empty_candidates(self):
        result = self.recommend(
            latitude=33.8869,
            longitude=9.5375,
            search_radius_km=1.0
        )

        self.assertEqual(result["recommendations"], [])
        self.assertEqual(self.model.calls, 0)

    def test_no_radius_expansion(self):
        result = self.recommend(search_radius_km=1.0)

        self.assertFalse(
            result["metadata"]["radius_expanded"]
        )

        for row in result["recommendations"]:
            self.assertLessEqual(row["distance_km"], 1.0)

    def test_score_bounds(self):
        for row in self.recommend()["recommendations"]:
            for key in [
                "ml_score",
                "geo_score",
                "quality_score",
                "hybrid_score"
            ]:
                self.assertGreaterEqual(row[key], 0.0)
                self.assertLessEqual(row[key], 1.0)

    def test_hybrid_formula(self):
        for row in self.recommend()["recommendations"]:
            expected = (
                0.6 * row["ml_score"]
                + 0.3 * row["geo_score"]
                + 0.1 * row["quality_score"]
            )

            self.assertAlmostEqual(
                row["hybrid_score"], expected
            )

    def test_cold_formula(self):
        result = self.recommend(client_id="NEW")

        for row in result["recommendations"]:

            expected = (
                0.6 * row["geo_score"]
                + 0.4 * row["quality_score"]
            )

            self.assertAlmostEqual(
                row["hybrid_score"], expected
            )

    def test_descending_order(self):
        rows = self.recommend()["recommendations"]

        scores = [r["hybrid_score"] for r in rows]

        self.assertEqual(
            scores,
            sorted(scores, reverse=True)
        )

    def test_sequential_ranks(self):
        rows = self.recommend()["recommendations"]

        self.assertEqual(
            [r["rank"] for r in rows],
            list(range(1, len(rows) + 1))
        )

    def test_deterministic(self):
        self.assertEqual(
            self.recommend(),
            self.recommend()
        )

    def test_json_serializable(self):
        json.dumps(
            self.recommend(),
            allow_nan=False
        )

        json.dumps(
            self.recommend(client_id="NEW"),
            allow_nan=False
        )

    def test_invalid_coordinates(self):
        with self.assertRaises(ValueError):
            self.recommend(latitude=91.0)

    def test_invalid_category(self):
        with self.assertRaises(ValueError):
            self.recommend(category_id="INVALID")

    def test_invalid_radius(self):
        with self.assertRaises(ValueError):
            self.recommend(search_radius_km=100.0)

    def test_invalid_limit(self):
        with self.assertRaises(ValueError):
            self.recommend(limit=0)

    def test_catalog_not_modified(self):
        original = self.catalog.copy(deep=True)

        self.recommend()

        pd.testing.assert_frame_equal(
            self.catalog, original
        )

    def test_invalid_weights(self):
        config = {
            **self.config,
            "ml_weight": 0.9
        }

        with self.assertRaises(ValueError):
            HybridRanker(
                candidate_service=self.service,
                model=self.model,
                mappings=self.mappings,
                config=config
            )


class HybridIntegrationTests(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        cls.ranker = HybridRanker()

    def recommend(self, client_id):
        return self.ranker.recommend(
            client_id=client_id,
            category_id="CAT001",
            latitude=36.8065,
            longitude=10.1815,
            search_radius_km=15.0,
            limit=5,
            as_of="2026-10-15"
        )

    def test_real_model_prediction(self):
        result = self.recommend("C0001")

        self.assertEqual(
            len(result["recommendations"]), 5
        )

        self.assertTrue(all(
            row["personalized"]
            for row in result["recommendations"]
        ))

    def test_real_cold_start(self):
        result = self.recommend("COLD_TEST")

        self.assertEqual(
            result["metadata"]["ranking_mode"],
            "cold_start"
        )

        self.assertEqual(
            len(result["recommendations"]), 5
        )

    def test_real_geographical_constraints(self):
        result = self.recommend("C0001")

        for row in result["recommendations"]:

            self.assertLessEqual(
                row["distance_km"], 15.0
            )

            self.assertLessEqual(
                row["distance_km"],
                row["service_radius_km"]
            )

            self.assertEqual(
                row["category_id"], "CAT001"
            )

    def test_real_json_response(self):
        json.dumps(
            self.recommend("C0001"),
            allow_nan=False
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)

