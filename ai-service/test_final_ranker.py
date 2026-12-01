
import json
import unittest

import numpy as np
import pandas as pd

from scipy.sparse import load_npz

from final_ranker import (
    FinalRanker,
    FinalFeatureRanker,
    build_final_hybrid
)

from cold_start_ranker import policy_scores

from evaluate_final_v3 import (
    stable_seed,
    segment_name,
    random_metrics
)

from evaluate_feature_model_v3 import metrics

from analyze_final_results import paired_bootstrap

from prepare_final_data_v3 import (
    FINAL_EVAL,
    FINAL_MODELS,
    VARIANTS,
    read_json,
    sha
)


class FinalRankerTests(unittest.TestCase):

    @classmethod
    def setUpClass(cls):

        cls.ranker = FinalRanker()

        cls.feature_ranker = FinalFeatureRanker("M3")

        cls.hybrid = build_final_hybrid()

        cls.protocol = read_json(
            FINAL_EVAL / "locked_protocol.json"
        )

        cls.development = pd.read_csv(
            FINAL_EVAL / "development_interactions.csv"
        )

        cls.processed = pd.read_csv(
            FINAL_EVAL / "development_processed.csv"
        )

        cls.params = {
            "category_id": "CAT001",
            "latitude": 36.8065,
            "longitude": 10.1815,
            "search_radius_km": 15.0,
            "limit": 5,
            "as_of": "2026-10-31"
        }

    def test_locked_selection(self):

        self.assertEqual(
            self.protocol["selected_method"],
            "Stage13"
        )

        self.assertFalse(
            self.protocol["test_used_for_selection"]
        )

    def test_development_size(self):

        self.assertEqual(
            len(self.development),
            7438
        )

        self.assertTrue(
            self.development.interaction_id.is_unique
        )

    def test_temporal_cutoff(self):

        self.assertLessEqual(
            pd.to_datetime(
                self.development.interaction_date
            ).max(),
            pd.Timestamp("2026-10-31")
        )

    def test_weight_conservation(self):

        self.assertAlmostEqual(
            self.processed.total_weight.sum(),
            self.development.weight.sum()
        )

        self.assertEqual(
            self.processed.interaction_count.sum(),
            7438
        )

    def test_no_duplicate_pairs(self):

        self.assertFalse(
            self.processed.duplicated(
                ["client_id", "professional_id"]
            ).any()
        )

    def test_all_matrix_shapes(self):

        for name in VARIANTS:

            matrix = load_npz(
                FINAL_MODELS / name
                / "interactions.npz"
            )

            self.assertEqual(
                matrix.shape,
                (
                    self.processed.client_id.nunique(),
                    self.processed.professional_id.nunique()
                )
            )

            self.assertEqual(
                matrix.nnz,
                len(self.processed)
            )

    def test_weight_matrix_alignment(self):

        for name in VARIANTS:

            folder = FINAL_MODELS / name

            matrix = load_npz(
                folder / "interactions.npz"
            ).tocoo()

            weights = load_npz(
                folder / "weights.npz"
            ).tocoo()

            np.testing.assert_array_equal(
                matrix.row,
                weights.row
            )

            np.testing.assert_array_equal(
                matrix.col,
                weights.col
            )

    def test_cold_identities_excluded(self):

        for name in VARIANTS:

            maps = read_json(
                FINAL_MODELS / name / "mappings.json"
            )

            self.assertNotIn(
                "C0476",
                maps["users"]
            )

            self.assertNotIn(
                "P0141",
                maps["items"]
            )

    def test_model_integrity(self):

        for name in VARIANTS:

            folder = FINAL_MODELS / name

            report = read_json(
                folder / "training_report.json"
            )

            self.assertEqual(
                sha(folder / "model.pkl"),
                report["model_sha256"]
            )

            self.assertFalse(
                report["test_used_for_training"]
            )

    def test_warm_recommendation(self):

        result = self.ranker.recommend(
            client_id="C0001",
            **self.params
        )

        self.assertEqual(
            len(result["recommendations"]),
            5
        )

        self.assertTrue(all(
            row["personalized"]
            for row in result["recommendations"]
        ))

    def test_unknown_client(self):

        result = self.ranker.recommend(
            client_id="NEW_FINAL_CLIENT",
            **self.params
        )

        self.assertGreater(
            len(result["recommendations"]),
            0
        )

        self.assertTrue(all(
            not row["personalized"]
            for row in result["recommendations"]
        ))

    def test_geographic_constraints(self):

        result = self.ranker.recommend(
            client_id="C0001",
            **self.params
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

    def test_json_serialization(self):

        result = self.ranker.recommend(
            client_id="NEW_FINAL_CLIENT",
            **self.params
        )

        json.dumps(result, allow_nan=False)

    def test_deterministic_ranking(self):

        first = self.ranker.recommend(
            client_id="C0001",
            **self.params
        )

        second = self.ranker.recommend(
            client_id="C0001",
            **self.params
        )

        self.assertEqual(first, second)

    def test_empty_candidates(self):

        params = {
            **self.params,
            "latitude": 0.0,
            "longitude": 0.0,
            "search_radius_km": 1.0
        }

        result = self.ranker.recommend(
            client_id="C0001",
            **params
        )

        self.assertEqual(
            result["recommendations"],
            []
        )

    def test_mixed_fallback_formula(self):

        configs = self.protocol["configurations"]

        _, geo, final, personalized, mode = (
            policy_scores(
                [1.0, np.nan],
                [2.0, 5.0],
                [0.8, 0.9],
                True,
                configs["hybrid"],
                configs["cold"]
            )
        )

        np.testing.assert_allclose(
            final,
            0.8 * geo
            + 0.2 * np.array([0.8, 0.9])
        )

        self.assertFalse(personalized.any())

        self.assertEqual(
            mode,
            "mixed_fallback"
        )

    def test_feature_cold_profile(self):

        result = self.feature_ranker.recommend(
            client_id="NEW_FEATURE_CLIENT",
            client_profile={
                "city": "Tunis",
                "preferred_category_1": "CAT001",
                "preferred_category_2": "CAT002"
            },
            **self.params
        )

        self.assertTrue(any(
            row["raw_ml_score"] is not None
            for row in result["recommendations"]
        ))

    def test_metric_known_example(self):

        result = metrics(
            ["P1", "P2", "P3"],
            "P2",
            {
                "P1": 1.0,
                "P2": 2.0,
                "P3": 3.0
            },
            5
        )

        self.assertAlmostEqual(
            result["precision"],
            0.2
        )

        self.assertEqual(
            result["recall"],
            1.0
        )

        self.assertAlmostEqual(
            result["ndcg"],
            1 / np.log2(3)
        )

        self.assertAlmostEqual(
            result["mrr"],
            0.5
        )

    def test_random_reproducibility(self):

        args = (
            ["P1", "P2", "P3"],
            "P2",
            {
                "P1": 1.0,
                "P2": 2.0,
                "P3": 3.0
            },
            "I00001",
            "general",
            3,
            10
        )

        self.assertEqual(
            random_metrics(*args),
            random_metrics(*args)
        )

        self.assertEqual(
            stable_seed("I1", "general", 0),
            stable_seed("I1", "general", 0)
        )

        self.assertEqual(
            segment_name(
                "NEW",
                "P1",
                {"C1"},
                {"P1"}
            ),
            "cold_warm"
        )

    def test_paired_bootstrap(self):

        frame = pd.DataFrame([
            {
                "client_id": client,
                "interaction_id": interaction,
                "method": method,
                "ndcg": score
            }
            for client, interaction in (
                ("C1", "I1"),
                ("C1", "I2"),
                ("C2", "I3")
            )
            for method, score in (
                ("Stage13", 0.7),
                ("Nearest", 0.5)
            )
        ])

        result = paired_bootstrap(
            frame,
            "Stage13",
            "Nearest",
            100,
            42
        )

        self.assertAlmostEqual(
            result["ndcg_difference"],
            0.2
        )

        self.assertAlmostEqual(
            result["difference_ci_lower"],
            0.2
        )

        self.assertAlmostEqual(
            result["difference_ci_upper"],
            0.2
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)

