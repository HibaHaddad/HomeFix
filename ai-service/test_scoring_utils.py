
"""
HomeFix - Recommendation System V3
Stage 12.5.2 - Unit tests for scoring utilities.

Tests:
    - Numerical validation
    - Min-Max normalization
    - Numerical stability
    - Geographical scoring
    - Quality scoring
    - Hybrid weights
    - Hybrid score combination
    - Mathematical properties

No model training.
No dataset access.
No artifact modification.
"""

import unittest

import numpy as np

from scoring_utils import (
    DEFAULT_GEO_TAU_KM,
    DEFAULT_ML_WEIGHT,
    DEFAULT_GEO_WEIGHT,
    DEFAULT_QUALITY_WEIGHT,
    NEUTRAL_ML_SCORE,
    validate_numeric_vector,
    validate_numeric_scalar,
    validate_unit_scores,
    validate_weights,
    normalize_ml_scores,
    compute_geo_scores,
    compute_quality_scores,
    combine_scores
)


# ==========================================================
# 1. NUMERICAL VALIDATION
# ==========================================================

class NumericValidationTests(unittest.TestCase):

    def test_valid_numeric_vector(self):

        result = validate_numeric_vector(
            [1, -2.5, 3]
        )

        np.testing.assert_array_equal(
            result,
            [1.0, -2.5, 3.0]
        )

        self.assertEqual(
            result.dtype,
            np.float64
        )

    def test_empty_vector(self):

        result = validate_numeric_vector([])

        self.assertEqual(result.size, 0)

        self.assertEqual(
            result.dtype,
            np.float64
        )

    def test_scalar_rejected(self):

        for value in (5, 2.5, None):

            with self.subTest(value=value):

                with self.assertRaises(ValueError):

                    validate_numeric_vector(value)

    def test_multidimensional_vector_rejected(self):

        with self.assertRaises(ValueError):

            validate_numeric_vector(
                [[1, 2], [3, 4]]
            )

    def test_nonfinite_values_rejected(self):

        for value in (
            np.nan,
            np.inf,
            -np.inf
        ):

            with self.subTest(value=value):

                with self.assertRaises(ValueError):

                    validate_numeric_vector(
                        [1.0, value]
                    )

    def test_strings_rejected(self):

        for values in (
            ["1.5"],
            [1.0, "2.5"],
            ["invalid"]
        ):

            with self.subTest(values=values):

                with self.assertRaises(ValueError):

                    validate_numeric_vector(values)

    def test_booleans_rejected(self):

        for values in (
            [True],
            [False],
            [1.0, True],
            [np.bool_(True)]
        ):

            with self.subTest(values=values):

                with self.assertRaises(ValueError):

                    validate_numeric_vector(values)

    def test_complex_and_none_rejected(self):

        for value in (
            1 + 2j,
            None
        ):

            with self.subTest(value=value):

                with self.assertRaises(ValueError):

                    validate_numeric_vector([value])

    def test_vector_is_independent_copy(self):

        original = np.array(
            [1.0, 2.0, 3.0]
        )

        result = validate_numeric_vector(
            original
        )

        result[0] = 99.0

        self.assertEqual(original[0], 1.0)

        self.assertFalse(
            np.shares_memory(original, result)
        )

    def test_valid_scalar(self):

        for value in (
            1,
            -2.5,
            np.float32(3.5),
            np.int64(4)
        ):

            with self.subTest(value=value):

                result = validate_numeric_scalar(
                    value,
                    "test"
                )

                self.assertEqual(
                    result,
                    float(value)
                )

    def test_invalid_scalar(self):

        for value in (
            True,
            np.bool_(False),
            "5",
            None,
            np.nan,
            np.inf,
            -np.inf,
            [5],
            1 + 2j
        ):

            with self.subTest(value=value):

                with self.assertRaises(ValueError):

                    validate_numeric_scalar(
                        value,
                        "test"
                    )

    def test_unit_score_boundaries(self):

        result = validate_unit_scores(
            [0.0, 0.5, 1.0],
            "scores"
        )

        np.testing.assert_array_equal(
            result,
            [0.0, 0.5, 1.0]
        )

    def test_invalid_unit_scores(self):

        for value in (
            -0.01,
            1.01,
            np.nan,
            np.inf
        ):

            with self.subTest(value=value):

                with self.assertRaises(ValueError):

                    validate_unit_scores(
                        [value],
                        "scores"
                    )


# ==========================================================
# 2. LIGHTFM NORMALIZATION
# ==========================================================

class MLNormalizationTests(unittest.TestCase):

    def test_basic_minmax(self):

        result = normalize_ml_scores(
            [10.0, 20.0, 30.0]
        )

        np.testing.assert_allclose(
            result,
            [0.0, 0.5, 1.0]
        )

    def test_negative_scores(self):

        result = normalize_ml_scores(
            [-10.0, -5.0, 0.0]
        )

        np.testing.assert_allclose(
            result,
            [0.0, 0.5, 1.0]
        )

    def test_all_negative_scores(self):

        result = normalize_ml_scores(
            [-30.0, -20.0, -10.0]
        )

        np.testing.assert_allclose(
            result,
            [0.0, 0.5, 1.0]
        )

    def test_mixed_scores(self):

        result = normalize_ml_scores(
            [-2.0, 0.0, 2.0]
        )

        np.testing.assert_allclose(
            result,
            [0.0, 0.5, 1.0]
        )

    def test_unsorted_scores(self):

        result = normalize_ml_scores(
            [30.0, 10.0, 20.0]
        )

        np.testing.assert_allclose(
            result,
            [1.0, 0.0, 0.5]
        )

    def test_constant_scores(self):

        for value in (-5.0, 0.0, 5.0):

            with self.subTest(value=value):

                result = normalize_ml_scores(
                    [value, value, value]
                )

                np.testing.assert_array_equal(
                    result,
                    [0.5, 0.5, 0.5]
                )

    def test_single_candidate(self):

        result = normalize_ml_scores(
            [9.5]
        )

        np.testing.assert_array_equal(
            result,
            [NEUTRAL_ML_SCORE]
        )

    def test_empty_candidates(self):

        result = normalize_ml_scores([])

        self.assertEqual(result.size, 0)

    def test_duplicate_scores(self):

        result = normalize_ml_scores(
            [1.0, 2.0, 2.0, 3.0]
        )

        np.testing.assert_allclose(
            result,
            [0.0, 0.5, 0.5, 1.0]
        )

    def test_order_preservation(self):

        raw = np.array(
            [5.0, -3.0, 8.0, 1.0]
        )

        normalized = normalize_ml_scores(raw)

        np.testing.assert_array_equal(
            np.argsort(raw),
            np.argsort(normalized)
        )

    def test_positive_affine_invariance(self):

        raw = np.array(
            [-2.0, 0.0, 3.0, 5.0]
        )

        transformed = 3.0 * raw + 7.0

        np.testing.assert_allclose(
            normalize_ml_scores(raw),
            normalize_ml_scores(transformed),
            rtol=0,
            atol=1e-12
        )

    def test_input_not_modified(self):

        raw = np.array(
            [-2.0, 1.0, 4.0]
        )

        backup = raw.copy()

        result = normalize_ml_scores(raw)

        np.testing.assert_array_equal(
            raw,
            backup
        )

        self.assertFalse(
            np.shares_memory(raw, result)
        )

    def test_invalid_ml_scores(self):

        for value in (
            np.nan,
            np.inf,
            -np.inf,
            True,
            "2.0"
        ):

            with self.subTest(value=value):

                with self.assertRaises(ValueError):

                    normalize_ml_scores([value])


# ==========================================================
# 3. NUMERICAL STABILITY
# ==========================================================

class NumericalStabilityTests(unittest.TestCase):

    def test_extreme_finite_scores(self):

        maximum = np.finfo(np.float64).max

        with np.errstate(
            over="raise",
            invalid="raise"
        ):

            result = normalize_ml_scores(
                [-maximum, 0.0, maximum]
            )

        np.testing.assert_allclose(
            result,
            [0.0, 0.5, 1.0]
        )

        self.assertTrue(
            np.isfinite(result).all()
        )

    def test_very_small_scores(self):

        result = normalize_ml_scores(
            [-1e-300, 0.0, 1e-300]
        )

        np.testing.assert_allclose(
            result,
            [0.0, 0.5, 1.0]
        )

    def test_nearly_identical_scores(self):

        result = normalize_ml_scores(
            [1.0, 1.0 + 1e-14]
        )

        np.testing.assert_array_equal(
            result,
            [0.5, 0.5]
        )

    def test_large_positive_scores(self):

        result = normalize_ml_scores(
            [1e307, 2e307, 3e307]
        )

        np.testing.assert_allclose(
            result,
            [0.0, 0.5, 1.0]
        )

    def test_extreme_distance(self):

        result = compute_geo_scores(
            [np.finfo(np.float64).max]
        )

        np.testing.assert_array_equal(
            result,
            [0.0]
        )

    def test_extreme_distance_tau_ratio(self):

        result = compute_geo_scores(
            [0.0, 1e308],
            tau_km=1e-300
        )

        np.testing.assert_array_equal(
            result,
            [1.0, 0.0]
        )


# ==========================================================
# 4. GEOGRAPHICAL SCORING
# ==========================================================

class GeoScoringTests(unittest.TestCase):

    def test_zero_distance(self):

        result = compute_geo_scores([0.0])

        self.assertEqual(result[0], 1.0)

    def test_known_distances(self):

        distances = np.array(
            [0.0, 5.0, 10.0, 15.0, 30.0]
        )

        result = compute_geo_scores(distances)

        expected = np.exp(
            -distances / 10.0
        )

        np.testing.assert_allclose(
            result,
            expected,
            rtol=0,
            atol=1e-12
        )

    def test_monotonic_decrease(self):

        result = compute_geo_scores(
            [0.0, 1.0, 5.0, 10.0, 30.0]
        )

        self.assertTrue(
            np.all(np.diff(result) < 0)
        )

    def test_equal_distances(self):

        result = compute_geo_scores(
            [5.0, 5.0]
        )

        self.assertEqual(
            result[0],
            result[1]
        )

    def test_custom_tau(self):

        result = compute_geo_scores(
            [5.0],
            tau_km=5.0
        )

        self.assertAlmostEqual(
            result[0],
            np.exp(-1.0),
            places=12
        )

    def test_tau_influence(self):

        small_tau = compute_geo_scores(
            [10.0],
            tau_km=5.0
        )

        large_tau = compute_geo_scores(
            [10.0],
            tau_km=20.0
        )

        self.assertLess(
            small_tau[0],
            large_tau[0]
        )

    def test_candidate_set_independence(self):

        single = compute_geo_scores([5.0])

        multiple = compute_geo_scores(
            [1.0, 5.0, 20.0]
        )

        self.assertAlmostEqual(
            single[0],
            multiple[1],
            places=12
        )

    def test_negative_distance_rejected(self):

        with self.assertRaises(ValueError):

            compute_geo_scores(
                [0.0, -1.0]
            )

    def test_invalid_tau(self):

        for tau in (
            0.0,
            -1.0,
            np.nan,
            np.inf,
            True,
            "10"
        ):

            with self.subTest(tau=tau):

                with self.assertRaises(ValueError):

                    compute_geo_scores(
                        [5.0],
                        tau_km=tau
                    )

    def test_invalid_distances(self):

        for value in (
            np.nan,
            np.inf,
            -np.inf,
            True,
            "5"
        ):

            with self.subTest(value=value):

                with self.assertRaises(ValueError):

                    compute_geo_scores([value])

    def test_empty_distances(self):

        self.assertEqual(
            compute_geo_scores([]).size,
            0
        )

    def test_distance_input_not_modified(self):

        distances = np.array(
            [0.0, 5.0, 10.0]
        )

        backup = distances.copy()

        compute_geo_scores(distances)

        np.testing.assert_array_equal(
            distances,
            backup
        )


# ==========================================================
# 5. QUALITY SCORING
# ==========================================================

class QualityScoringTests(unittest.TestCase):

    def test_rating_boundaries(self):

        result = compute_quality_scores(
            [0.0, 5.0]
        )

        np.testing.assert_array_equal(
            result,
            [0.0, 1.0]
        )

    def test_known_ratings(self):

        result = compute_quality_scores(
            [2.5, 3.5, 4.0, 4.5, 5.0]
        )

        np.testing.assert_allclose(
            result,
            [0.5, 0.7, 0.8, 0.9, 1.0]
        )

    def test_quality_order(self):

        result = compute_quality_scores(
            [3.5, 4.0, 4.5, 5.0]
        )

        self.assertTrue(
            np.all(np.diff(result) > 0)
        )

    def test_invalid_rating_range(self):

        for rating in (-0.1, 5.1, 10.0):

            with self.subTest(rating=rating):

                with self.assertRaises(ValueError):

                    compute_quality_scores([rating])

    def test_missing_rating_rejected(self):

        for rating in (
            None,
            np.nan
        ):

            with self.subTest(rating=rating):

                with self.assertRaises(ValueError):

                    compute_quality_scores([rating])

    def test_invalid_rating_type(self):

        for rating in (
            True,
            "4.5",
            np.inf
        ):

            with self.subTest(rating=rating):

                with self.assertRaises(ValueError):

                    compute_quality_scores([rating])

    def test_empty_ratings(self):

        self.assertEqual(
            compute_quality_scores([]).size,
            0
        )

    def test_ratings_not_modified(self):

        ratings = np.array(
            [3.5, 4.0, 5.0]
        )

        backup = ratings.copy()

        compute_quality_scores(ratings)

        np.testing.assert_array_equal(
            ratings,
            backup
        )


# ==========================================================
# 6. HYBRID WEIGHTS
# ==========================================================

class WeightValidationTests(unittest.TestCase):

    def test_default_weights(self):

        result = validate_weights(
            DEFAULT_ML_WEIGHT,
            DEFAULT_GEO_WEIGHT,
            DEFAULT_QUALITY_WEIGHT
        )

        np.testing.assert_allclose(
            result,
            [0.6, 0.3, 0.1]
        )

        self.assertAlmostEqual(
            result.sum(),
            1.0
        )

    def test_valid_boundary_weights(self):

        for weights in (
            (1.0, 0.0, 0.0),
            (0.0, 1.0, 0.0),
            (0.0, 0.0, 1.0)
        ):

            with self.subTest(weights=weights):

                result = validate_weights(
                    *weights
                )

                np.testing.assert_array_equal(
                    result,
                    weights
                )

    def test_negative_weights_rejected(self):

        with self.assertRaises(ValueError):

            validate_weights(
                -0.1, 0.6, 0.5
            )

    def test_weight_above_one_rejected(self):

        with self.assertRaises(ValueError):

            validate_weights(
                1.1, 0.0, 0.0
            )

    def test_invalid_weight_sum(self):

        for weights in (
            (0.0, 0.0, 0.0),
            (0.2, 0.2, 0.2),
            (0.6, 0.6, 0.1)
        ):

            with self.subTest(weights=weights):

                with self.assertRaises(ValueError):

                    validate_weights(*weights)

    def test_invalid_weight_types(self):

        for value in (
            True,
            "0.6",
            np.nan,
            np.inf,
            None
        ):

            with self.subTest(value=value):

                with self.assertRaises(ValueError):

                    validate_weights(
                        value, 0.3, 0.1
                    )

    def test_floating_point_tolerance(self):

        result = validate_weights(
            0.1 + 0.2,
            0.6,
            0.1
        )

        self.assertAlmostEqual(
            result.sum(),
            1.0,
            places=12
        )


# ==========================================================
# 7. HYBRID SCORE COMBINATION
# ==========================================================

class HybridScoringTests(unittest.TestCase):

    def test_default_combination(self):

        result = combine_scores(
            [1.0, 0.0],
            [0.0, 1.0],
            [0.5, 1.0]
        )

        np.testing.assert_allclose(
            result,
            [0.65, 0.40]
        )

    def test_ml_only(self):

        ml = [0.2, 0.5, 0.9]

        result = combine_scores(
            ml,
            [0.9, 0.2, 0.1],
            [0.5, 0.6, 0.7],
            ml_weight=1.0,
            geo_weight=0.0,
            quality_weight=0.0
        )

        np.testing.assert_allclose(
            result,
            ml
        )

    def test_geo_only(self):

        geo = [0.9, 0.2, 0.1]

        result = combine_scores(
            [0.2, 0.5, 0.9],
            geo,
            [0.5, 0.6, 0.7],
            ml_weight=0.0,
            geo_weight=1.0,
            quality_weight=0.0
        )

        np.testing.assert_allclose(
            result,
            geo
        )

    def test_quality_only(self):

        quality = [0.5, 0.6, 0.7]

        result = combine_scores(
            [0.2, 0.5, 0.9],
            [0.9, 0.2, 0.1],
            quality,
            ml_weight=0.0,
            geo_weight=0.0,
            quality_weight=1.0
        )

        np.testing.assert_allclose(
            result,
            quality
        )

    def test_score_boundaries(self):

        result = combine_scores(
            [0.0, 1.0],
            [0.0, 1.0],
            [0.0, 1.0]
        )

        np.testing.assert_allclose(
            result,
            [0.0, 1.0]
        )

    def test_custom_weights(self):

        result = combine_scores(
            [0.8],
            [0.5],
            [0.9],
            ml_weight=0.3,
            geo_weight=0.6,
            quality_weight=0.1
        )

        np.testing.assert_allclose(
            result,
            [0.63]
        )

    def test_single_candidate(self):

        result = combine_scores(
            [0.5],
            [1.0],
            [0.9]
        )

        np.testing.assert_allclose(
            result,
            [0.69]
        )

    def test_empty_candidates(self):

        result = combine_scores(
            [], [], []
        )

        self.assertEqual(result.size, 0)

    def test_different_lengths_rejected(self):

        with self.assertRaises(ValueError):

            combine_scores(
                [0.1, 0.2],
                [0.5],
                [0.7]
            )

    def test_invalid_component_scores(self):

        for position in range(3):

            for invalid in (
                -0.1,
                1.1,
                np.nan,
                np.inf,
                True
            ):

                with self.subTest(
                    position=position,
                    invalid=invalid
                ):

                    vectors = [
                        [0.5],
                        [0.5],
                        [0.5]
                    ]

                    vectors[position] = [invalid]

                    with self.assertRaises(ValueError):

                        combine_scores(*vectors)

    def test_invalid_combination_weights(self):

        with self.assertRaises(ValueError):

            combine_scores(
                [0.5],
                [0.5],
                [0.5],
                ml_weight=0.7,
                geo_weight=0.7,
                quality_weight=0.1
            )

    def test_inputs_not_modified(self):

        ml = np.array([0.1, 0.9])

        geo = np.array([0.5, 0.3])

        quality = np.array([0.8, 0.9])

        backups = [
            ml.copy(),
            geo.copy(),
            quality.copy()
        ]

        result = combine_scores(
            ml, geo, quality
        )

        for original, backup in zip(
            (ml, geo, quality),
            backups
        ):

            np.testing.assert_array_equal(
                original,
                backup
            )

            self.assertFalse(
                np.shares_memory(
                    original,
                    result
                )
            )


# ==========================================================
# 8. MATHEMATICAL PROPERTIES
# ==========================================================

class ScoringPropertyTests(unittest.TestCase):

    def test_default_configuration(self):

        self.assertEqual(
            DEFAULT_GEO_TAU_KM,
            10.0
        )

        self.assertEqual(
            NEUTRAL_ML_SCORE,
            0.5
        )

        self.assertAlmostEqual(
            DEFAULT_ML_WEIGHT
            + DEFAULT_GEO_WEIGHT
            + DEFAULT_QUALITY_WEIGHT,
            1.0
        )

    def test_randomized_score_bounds(self):

        rng = np.random.default_rng(42)

        for size in (1, 2, 5, 20, 100):

            with self.subTest(size=size):

                raw = rng.normal(
                    0.0, 10.0, size
                )

                distances = rng.uniform(
                    0.0, 30.0, size
                )

                ratings = rng.uniform(
                    0.0, 5.0, size
                )

                ml = normalize_ml_scores(raw)

                geo = compute_geo_scores(
                    distances
                )

                quality = compute_quality_scores(
                    ratings
                )

                weights = rng.dirichlet(
                    [1.0, 1.0, 1.0]
                )

                hybrid = combine_scores(
                    ml,
                    geo,
                    quality,
                    ml_weight=weights[0],
                    geo_weight=weights[1],
                    quality_weight=weights[2]
                )

                for scores in (
                    ml, geo, quality, hybrid
                ):

                    self.assertEqual(
                        len(scores),
                        size
                    )

                    self.assertTrue(
                        np.isfinite(scores).all()
                    )

                    self.assertTrue(
                        np.all(scores >= 0.0)
                    )

                    self.assertTrue(
                        np.all(scores <= 1.0)
                    )

    def test_convex_combination_property(self):

        rng = np.random.default_rng(42)

        components = rng.uniform(
            0.0, 1.0, size=(3, 100)
        )

        result = combine_scores(
            components[0],
            components[1],
            components[2]
        )

        lower = components.min(axis=0)

        upper = components.max(axis=0)

        self.assertTrue(
            np.all(result >= lower - 1e-12)
        )

        self.assertTrue(
            np.all(result <= upper + 1e-12)
        )

    def test_deterministic_results(self):

        raw = [-2.0, 0.5, 1.8]

        distances = [1.0, 5.0, 12.0]

        ratings = [4.2, 4.5, 4.8]

        def calculate():

            return combine_scores(
                normalize_ml_scores(raw),
                compute_geo_scores(distances),
                compute_quality_scores(ratings)
            )

        first = calculate()

        second = calculate()

        np.testing.assert_array_equal(
            first,
            second
        )

    def test_candidate_permutation(self):

        raw = np.array(
            [1.8, 0.9, 1.2, -0.4, 0.5]
        )

        distances = np.array(
            [12.0, 2.0, 5.0, 1.0, 8.0]
        )

        ratings = np.array(
            [4.5, 4.8, 4.9, 4.2, 5.0]
        )

        order = np.array(
            [3, 0, 4, 2, 1]
        )

        original = combine_scores(
            normalize_ml_scores(raw),
            compute_geo_scores(distances),
            compute_quality_scores(ratings)
        )

        permuted = combine_scores(
            normalize_ml_scores(raw[order]),
            compute_geo_scores(distances[order]),
            compute_quality_scores(ratings[order])
        )

        np.testing.assert_allclose(
            permuted,
            original[order],
            rtol=0,
            atol=1e-12
        )

    def test_geo_monotonic_hybrid_score(self):

        result = combine_scores(
            [0.5, 0.5, 0.5],
            compute_geo_scores(
                [1.0, 5.0, 10.0]
            ),
            [0.9, 0.9, 0.9]
        )

        self.assertTrue(
            np.all(np.diff(result) < 0)
        )

    def test_full_demonstration_ranking(self):

        ids = np.array(
            ["P001", "P002", "P003", "P004", "P005"]
        )

        raw = [1.8, 0.9, 1.2, -0.4, 0.5]

        distances = [12.0, 2.0, 5.0, 1.0, 8.0]

        ratings = [4.5, 4.8, 4.9, 4.2, 5.0]

        scores = combine_scores(
            normalize_ml_scores(raw),
            compute_geo_scores(distances),
            compute_quality_scores(ratings)
        )

        ranking = np.argsort(-scores)

        self.assertEqual(
            ids[ranking].tolist(),
            [
                "P001",
                "P003",
                "P002",
                "P005",
                "P004"
            ]
        )


if __name__ == "__main__":

    unittest.main(verbosity=2)

