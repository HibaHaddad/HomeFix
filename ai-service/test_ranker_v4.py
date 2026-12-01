import unittest

import numpy as np
import pandas as pd

from ranker_v4 import (
    RankerV4,
    HistoricalQuality,
    eligible_professionals,
    quality_score,
    validate_id,
    validate_policy,
    DEFAULT_POLICY,
)


def professional(pro_id=100, **changes):
    return {
        "id": pro_id,
        "categoryId": 12,
        "categoryActive": True,
        "status": "APPROVED",
        "isPublic": True,
        "isSuspended": False,
        "termsAccepted": True,
        "serviceLatitude": 36.8065,
        "serviceLongitude": 10.1815,
        "serviceRadiusKm": 15.0,
        "createdAt": "2026-07-01T00:00:00Z",
        "verifiedAt": "2026-07-01T00:00:00Z",
        "avg_rating": 4.5,
        **changes,
    }


class TestRankerV4(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        cls.ranker = RankerV4()

    def candidates(self, rows, **kwargs):
        return eligible_professionals(
            rows,
            12,
            36.8065,
            10.1815,
            **kwargs,
        )

    def test_valid_id(self):
        self.assertEqual(validate_id(4), 4)

    def test_invalid_ids(self):
        for value in (
            True, False, 0, -1, "4",
            1.5, 2147483648,
        ):
            with self.subTest(value=value):
                with self.assertRaises(ValueError):
                    validate_id(value)

    def test_quality_neutral(self):
        self.assertEqual(
            quality_score(None), 0.5
        )

    def test_quality_valid(self):
        self.assertEqual(
            quality_score(4.5), 0.9
        )

    def test_invalid_rating(self):
        with self.assertRaises(ValueError):
            quality_score(6)

    def test_invalid_policy(self):
        with self.assertRaises(ValueError):
            validate_policy({
                **DEFAULT_POLICY,
                "ml_weight": 0.9,
            })

    def test_valid_candidate(self):
        result = self.candidates(
            [professional()]
        )

        self.assertEqual(len(result), 1)

        self.assertAlmostEqual(
            result[0]["distance_km"], 0
        )

    def test_business_filters(self):
        cases = [
            {"status": "PENDING"},
            {"isPublic": False},
            {"isSuspended": True},
            {"termsAccepted": False},
            {"categoryActive": False},
            {"categoryId": 5},
        ]

        for changes in cases:
            with self.subTest(changes=changes):
                self.assertEqual(
                    self.candidates([
                        professional(**changes)
                    ]),
                    [],
                )

    def test_missing_coordinates(self):
        self.assertEqual(
            self.candidates([
                professional(
                    serviceLatitude=None
                )
            ]),
            [],
        )

    def test_outside_search_radius(self):
        self.assertEqual(
            self.candidates([
                professional(
                    serviceLatitude=35.8256
                )
            ]),
            [],
        )

    def test_outside_service_radius(self):
        self.assertEqual(
            self.candidates([
                professional(
                    serviceLatitude=36.85,
                    serviceRadiusKm=1.0,
                )
            ]),
            [],
        )

    def test_invalid_radius(self):
        with self.assertRaises(ValueError):
            self.candidates(
                [professional()],
                radius=31,
            )

    def test_future_registration(self):
        self.assertEqual(
            self.candidates(
                [professional()],
                as_of="2026-06-30",
            ),
            [],
        )

    def test_future_approval(self):
        self.assertEqual(
            self.candidates(
                [
                    professional(
                        verifiedAt="2026-11-01"
                    )
                ],
                as_of="2026-10-01",
            ),
            [],
        )

    def test_duplicate_professionals(self):
        with self.assertRaises(ValueError):
            self.candidates([
                professional(),
                professional(),
            ])

    def test_empty_candidates(self):
        rows, mode = self.ranker.score_candidates(
            1, []
        )

        self.assertEqual(rows, [])
        self.assertEqual(mode, "no_candidates")

    def test_unknown_client(self):
        pro_id = next(
            iter(self.ranker.items)
        )

        rows, mode = self.ranker.score_candidates(
            2147483647,
            self.candidates([
                professional(pro_id)
            ]),
        )

        self.assertEqual(mode, "cold_start")

        self.assertFalse(
            rows[0]["personalized"]
        )

    def test_known_client_and_item(self):
        client = next(
            iter(self.ranker.users)
        )

        pro_id = next(
            iter(self.ranker.items)
        )

        rows, mode = self.ranker.score_candidates(
            client,
            self.candidates([
                professional(pro_id)
            ]),
        )

        self.assertEqual(mode, "hybrid")
        self.assertTrue(rows[0]["personalized"])

        self.assertTrue(
            np.isfinite(rows[0]["raw_ml_score"])
        )

    def test_mixed_candidates(self):
        client = next(
            iter(self.ranker.users)
        )

        pro_id = next(
            iter(self.ranker.items)
        )

        rows, mode = self.ranker.score_candidates(
            client,
            self.candidates([
                professional(pro_id),
                professional(2147483647),
            ]),
        )

        self.assertEqual(mode, "mixed_fallback")

        self.assertTrue(
            all(
                not row["personalized"]
                for row in rows
            )
        )

    def test_cold_score(self):
        rows, _ = self.ranker.score_candidates(
            2147483647,
            self.candidates([
                professional(avg_rating=5)
            ]),
        )

        self.assertAlmostEqual(
            rows[0]["score"], 1.0
        )

    def test_top_k(self):
        result = self.ranker.recommend(
            1,
            [
                professional(100),
                professional(101),
                professional(102),
            ],
            12,
            36.8065,
            10.1815,
            limit=2,
        )

        self.assertEqual(
            len(result["recommendations"]), 2
        )

        self.assertEqual(
            result["metadata"]["candidate_count"],
            3,
        )

    def test_no_radius_expansion(self):
        result = self.ranker.recommend(
            1, [], 12,
            36.8065, 10.1815,
        )

        self.assertFalse(
            result["metadata"]["radius_expanded"]
        )

        self.assertTrue(
            result["metadata"]["can_expand_radius"]
        )

    def test_historical_quality(self):
        events = pd.DataFrame([
            {
                "professional_id": 100,
                "interaction_type": "REVIEW",
                "interaction_date": "2026-09-01",
                "rating": 2,
            },
            {
                "professional_id": 100,
                "interaction_type": "REVIEW",
                "interaction_date": "2026-10-01",
                "rating": 5,
            },
        ])

        quality = HistoricalQuality(events)

        self.assertIsNone(
            quality.rating(100, "2026-09-01")
        )

        self.assertEqual(
            quality.rating(100, "2026-10-01"),
            2.0,
        )

        self.assertEqual(
            quality.rating(100, "2026-10-02"),
            3.5,
        )


if __name__ == "__main__":
    unittest.main()
