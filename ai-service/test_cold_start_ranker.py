
import unittest
import json

import numpy as np

from cold_start_ranker import (
    policy_scores,
    ColdStartRanker
)

from hybrid_ranker import HybridRanker

from tune_cold_start_v3 import BASELINE


CONFIG = {
    "ml_weight": 0.1,
    "geo_weight": 0.7,
    "quality_weight": 0.2,
    "geo_tau_km": 20.0
}


class ColdStartPolicyTests(unittest.TestCase):

    def test_unknown_client(self):

        ml, geo, scores, personalized, mode = (
            policy_scores(
                [np.nan, np.nan],
                [0.0, 10.0],
                [0.8, 0.9],
                False,
                CONFIG,
                BASELINE
            )
        )

        expected = (
            0.6 * geo
            + 0.4 * np.array([0.8, 0.9])
        )

        np.testing.assert_allclose(
            scores,
            expected
        )

        self.assertFalse(personalized.any())

        self.assertEqual(mode, "cold_start")

    def test_mixed_professionals(self):

        ml, geo, scores, personalized, mode = (
            policy_scores(
                [1.0, np.nan, 2.0],
                [1.0, 2.0, 3.0],
                [0.8, 0.8, 0.8],
                True,
                CONFIG,
                BASELINE
            )
        )

        np.testing.assert_allclose(
            ml,
            [0.0, 0.5, 1.0]
        )

        np.testing.assert_array_equal(
            personalized,
            [True, False, True]
        )

        self.assertEqual(mode, "hybrid_mixed")

    def test_fallback_all(self):

        policy = {
            **BASELINE,
            "mixed_strategy": "fallback_all"
        }

        _, geo, scores, personalized, mode = (
            policy_scores(
                [1.0, np.nan],
                [1.0, 2.0],
                [0.8, 0.8],
                True,
                CONFIG,
                policy
            )
        )

        expected = 0.6 * geo + 0.4 * 0.8

        np.testing.assert_allclose(
            scores,
            expected
        )

        self.assertFalse(personalized.any())

        self.assertEqual(
            mode,
            "mixed_fallback"
        )

    def test_warm_context_unchanged(self):

        ml, geo, scores, personalized, mode = (
            policy_scores(
                [1.0, 2.0],
                [1.0, 2.0],
                [0.8, 0.8],
                True,
                CONFIG,
                BASELINE
            )
        )

        expected = (
            0.1 * ml
            + 0.7 * geo
            + 0.2 * 0.8
        )

        np.testing.assert_allclose(
            scores,
            expected
        )

        self.assertTrue(personalized.all())

        self.assertEqual(mode, "hybrid")

    def test_invalid_policy(self):

        invalid_policies = (
            {
                **BASELINE,
                "cold_tau_km": 0
            },
            {
                **BASELINE,
                "cold_geo_weight": 2
            },
            {
                **BASELINE,
                "unknown_ml_score": -1
            },
            {
                **BASELINE,
                "mixed_strategy": "invalid"
            }
        )

        for policy in invalid_policies:

            with self.subTest(policy=policy):

                with self.assertRaises(ValueError):

                    policy_scores(
                        [np.nan],
                        [1.0],
                        [0.8],
                        False,
                        CONFIG,
                        policy
                    )

    def test_all_unknown_professionals(self):

        _, _, _, personalized, mode = (
            policy_scores(
                [np.nan, np.nan],
                [1.0, 2.0],
                [0.8, 0.9],
                True,
                CONFIG,
                BASELINE
            )
        )

        self.assertEqual(mode, "cold_start")

        self.assertFalse(personalized.any())

    def test_real_model_integration(self):

        ranker = ColdStartRanker()

        params = {
            "category_id": "CAT001",
            "latitude": 36.8065,
            "longitude": 10.1815,
            "search_radius_km": 15.0,
            "limit": 5,
            "as_of": "2026-10-15"
        }

        for client in (
            "C0001",
            "NEW_STAGE13"
        ):

            result = ranker.recommend(
                client_id=client,
                **params
            )

            json.dumps(
                result,
                allow_nan=False
            )

            self.assertEqual(
                len(result["recommendations"]),
                5
            )

            for row in result["recommendations"]:

                self.assertLessEqual(
                    row["distance_km"],
                    15.0
                )

                self.assertLessEqual(
                    row["distance_km"],
                    row["service_radius_km"]
                )

                self.assertGreaterEqual(
                    row["hybrid_score"],
                    0.0
                )

                self.assertLessEqual(
                    row["hybrid_score"],
                    1.0
                )

            if client == "NEW_STAGE13":

                self.assertTrue(all(
                    not row["personalized"]
                    for row in result["recommendations"]
                ))

        # Verify exact preservation of the warm ranking.

        previous = HybridRanker().recommend(
            client_id="C0001",
            **params
        )

        current = ranker.recommend(
            client_id="C0001",
            **params
        )

        self.assertEqual(previous, current)


if __name__ == "__main__":
    unittest.main(verbosity=2)

