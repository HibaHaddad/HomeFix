
import unittest
import json

import numpy as np

from scipy.sparse import load_npz

from build_features_v3 import (
    OUT,
    VARIANTS,
    bucket,
    feature_row,
    user_tokens,
    item_tokens
)

from feature_ranker import FeatureRanker


class FeatureTests(unittest.TestCase):

    @classmethod
    def setUpClass(cls):

        cls.ranker = FeatureRanker("M3")

        cls.params = {
            "category_id": "CAT001",
            "latitude": 36.8065,
            "longitude": 10.1815,
            "search_radius_km": 15.0,
            "limit": 5,
            "as_of": "2026-11-22"
        }

        cls.profile = {
            "city": "Tunis",
            "preferred_category_1": "CAT001",
            "preferred_category_2": "CAT002"
        }

    def test_bucket(self):

        self.assertEqual(
            bucket(5, [3, 7, 12]),
            "1"
        )

    def test_invalid_bucket(self):

        with self.assertRaises(ValueError):
            bucket(np.nan, [3, 7])

    def test_user_tokens(self):

        tokens = user_tokens(self.profile)

        self.assertIn(
            "user_city:Tunis",
            tokens
        )

        self.assertIn(
            "user_preference:CAT001",
            tokens
        )

    def test_item_tokens(self):

        profile = self.ranker.professionals.iloc[0]

        self.assertEqual(
            len(item_tokens(profile)),
            6
        )

    def test_unknown_feature(self):

        row = feature_row(
            "UNKNOWN",
            ["not_in_vocabulary"],
            {"known": 0},
            include_identity=False
        )

        self.assertEqual(row.nnz, 0)

    def test_normalized_feature_row(self):

        row = feature_row(
            "C001",
            ["city:Tunis"],
            {
                "C001": 0,
                "city:Tunis": 1
            }
        )

        np.testing.assert_allclose(
            row.toarray(),
            [[0.5, 0.5]]
        )

    def test_matrix_shapes(self):

        for name in VARIANTS:

            with self.subTest(variant=name):

                matrix = load_npz(
                    OUT / name / "interactions.npz"
                )

                self.assertEqual(
                    matrix.shape,
                    (475, 138)
                )

                self.assertEqual(
                    matrix.nnz,
                    3648
                )

    def test_feature_matrix_normalization(self):

        for name in VARIANTS:

            for filename in (
                "user_features.npz",
                "item_features.npz"
            ):

                matrix = load_npz(
                    OUT / name / filename
                )

                np.testing.assert_allclose(
                    np.asarray(
                        matrix.sum(axis=1)
                    ).ravel(),
                    1.0,
                    atol=1e-6
                )

    def test_cold_identity_excluded(self):

        self.assertNotIn(
            "C0476",
            self.ranker.mappings["users"]
        )

        self.assertNotIn(
            "P0141",
            self.ranker.mappings["items"]
        )

        self.assertNotIn(
            "C0476",
            self.ranker.mappings["user_features"]
        )

        self.assertNotIn(
            "P0141",
            self.ranker.mappings["item_features"]
        )

    def test_new_client_with_features(self):

        vector = self.ranker.user_vector(
            "NEW_CLIENT",
            self.profile
        )

        self.assertGreater(vector.nnz, 0)

        self.assertAlmostEqual(
            float(vector.sum()),
            1.0,
            places=6
        )

    def test_new_professional_with_features(self):

        vector = self.ranker.item_vector("P0141")

        self.assertGreater(vector.nnz, 0)

    def test_new_client_without_features(self):

        vector = self.ranker.user_vector(
            "UNKNOWN_NO_PROFILE"
        )

        self.assertEqual(vector.nnz, 0)

    def test_recommendation_constraints(self):

        result = self.ranker.recommend(
            client_id="C0001",
            **self.params
        )

        self.assertEqual(
            len(result["recommendations"]),
            5
        )

        for row in result["recommendations"]:

            self.assertEqual(
                row["category_id"],
                "CAT001"
            )

            self.assertLessEqual(
                row["distance_km"],
                15.0
            )

            self.assertLessEqual(
                row["distance_km"],
                row["service_radius_km"]
            )

            self.assertTrue(
                0 <= row["hybrid_score"] <= 1
            )

        json.dumps(result, allow_nan=False)

    def test_cold_profile_prediction(self):

        result = self.ranker.recommend(
            client_id="NEW_CLIENT",
            client_profile=self.profile,
            **self.params
        )

        self.assertFalse(
            result["metadata"]["known_client"]
        )

        self.assertTrue(any(
            row["raw_ml_score"] is not None
            for row in result["recommendations"]
        ))

    def test_fallback_without_profile(self):

        result = self.ranker.recommend(
            client_id="UNKNOWN_NO_PROFILE",
            **self.params
        )

        self.assertEqual(
            result["metadata"]["ranking_mode"],
            "cold_start"
        )

        self.assertTrue(all(
            row["raw_ml_score"] is None
            and not row["personalized"]
            for row in result["recommendations"]
        ))


if __name__ == "__main__":
    unittest.main(verbosity=2)

