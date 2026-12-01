"""Integration tests for HomeFix FastAPI V4."""

import os
import unittest

from unittest.mock import patch

from fastapi.testclient import TestClient

from api_v4 import app


TEST_KEY = "homefix-v4-integration-test-key-2026"

HEADERS = {
    "X-API-Key": TEST_KEY,
}


def professional(pro_id, **changes):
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


class TestApiV4(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        cls.env = patch.dict(
            os.environ,
            {"HOMEFIX_AI_API_KEY": TEST_KEY},
        )

        cls.env.start()
        cls.addClassCleanup(cls.env.stop)

        cls.context = TestClient(app)
        cls.client = cls.context.__enter__()

        cls.addClassCleanup(
            cls.context.__exit__,
            None, None, None,
        )

        cls.ranker = app.state.ranker

        cls.known_client = next(
            iter(cls.ranker.users)
        )

        cls.known_pro = next(
            iter(cls.ranker.items)
        )

    def payload(self, **changes):
        return {
            "client_id": self.known_client,
            "category_id": 12,
            "latitude": 36.8065,
            "longitude": 10.1815,
            "search_radius_km": 15.0,
            "limit": 5,
            "professionals": [
                professional(self.known_pro),
            ],
            **changes,
        }

    def recommend(self, **changes):
        return self.client.post(
            "/v4/recommendations",
            json=self.payload(**changes),
            headers=HEADERS,
        )

    def test_health(self):
        response = self.client.get("/health")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json()["status"], "ok"
        )

    def test_ready(self):
        response = self.client.get("/ready")

        self.assertEqual(response.status_code, 200)
        self.assertTrue(
            response.json()["model_loaded"]
        )

    def test_model_info(self):
        response = self.client.get(
            "/v4/model/info",
            headers=HEADERS,
        )

        self.assertEqual(response.status_code, 200)

        data = response.json()

        self.assertEqual(data["version"], "V4")
        self.assertEqual(data["known_clients"], 475)
        self.assertEqual(
            data["known_professionals"], 138
        )
        self.assertEqual(
            data["training_events"], 7103
        )

    def test_model_info_unauthorized(self):
        response = self.client.get(
            "/v4/model/info"
        )

        self.assertEqual(response.status_code, 401)

    def test_missing_api_key(self):
        response = self.client.post(
            "/v4/recommendations",
            json=self.payload(),
        )

        self.assertEqual(response.status_code, 401)

    def test_invalid_api_key(self):
        response = self.client.post(
            "/v4/recommendations",
            json=self.payload(),
            headers={"X-API-Key": "invalid"},
        )

        self.assertEqual(response.status_code, 401)

    def test_warm_recommendation(self):
        response = self.recommend()

        self.assertEqual(
            response.status_code,
            200,
            response.text,
        )

        data = response.json()

        self.assertEqual(
            data["metadata"]["ranking_mode"],
            "hybrid",
        )

        self.assertEqual(
            data["metadata"]["returned_count"], 1
        )

        self.assertTrue(
            data["recommendations"][0][
                "personalized"
            ]
        )

        self.assertEqual(
            data["recommendations"][0][
                "professional_id"
            ],
            self.known_pro,
        )

    def test_cold_start(self):
        response = self.recommend(
            client_id=2147483647,
        )

        self.assertEqual(
            response.status_code,
            200,
            response.text,
        )

        data = response.json()

        self.assertEqual(
            data["metadata"]["ranking_mode"],
            "cold_start",
        )

        self.assertFalse(
            data["recommendations"][0][
                "personalized"
            ]
        )

    def test_mixed_candidates(self):
        response = self.recommend(
            professionals=[
                professional(self.known_pro),
                professional(2147483647),
            ],
        )

        self.assertEqual(
            response.status_code,
            200,
            response.text,
        )

        data = response.json()

        self.assertEqual(
            data["metadata"]["ranking_mode"],
            "mixed_fallback",
        )

        self.assertTrue(all(
            not row["personalized"]
            for row in data["recommendations"]
        ))

    def test_empty_catalog(self):
        response = self.recommend(
            professionals=[],
        )

        self.assertEqual(
            response.status_code,
            200,
            response.text,
        )

        data = response.json()

        self.assertEqual(
            data["recommendations"], []
        )

        self.assertEqual(
            data["metadata"]["candidate_count"], 0
        )

        self.assertEqual(
            data["metadata"]["ranking_mode"],
            "no_candidates",
        )

    def test_business_filters(self):
        cases = (
            {"status": "PENDING"},
            {"isPublic": False},
            {"isSuspended": True},
            {"termsAccepted": False},
            {"categoryActive": False},
            {"categoryId": 5},
        )

        for changes in cases:
            with self.subTest(changes=changes):
                response = self.recommend(
                    professionals=[
                        professional(
                            self.known_pro,
                            **changes,
                        ),
                    ],
                )

                self.assertEqual(
                    response.status_code,
                    200,
                    response.text,
                )

                self.assertEqual(
                    response.json()[
                        "recommendations"
                    ],
                    [],
                )

    def test_outside_search_radius(self):
        response = self.recommend(
            professionals=[
                professional(
                    self.known_pro,
                    serviceLatitude=35.8256,
                ),
            ],
        )

        self.assertEqual(response.status_code, 200)

        self.assertEqual(
            response.json()["recommendations"],
            [],
        )

    def test_outside_service_radius(self):
        response = self.recommend(
            professionals=[
                professional(
                    self.known_pro,
                    serviceLatitude=36.85,
                    serviceRadiusKm=1.0,
                ),
            ],
        )

        self.assertEqual(response.status_code, 200)

        self.assertEqual(
            response.json()["recommendations"],
            [],
        )

    def test_missing_service_area(self):
        response = self.recommend(
            professionals=[
                professional(
                    self.known_pro,
                    serviceLatitude=None,
                    serviceLongitude=None,
                    serviceRadiusKm=None,
                ),
            ],
        )

        self.assertEqual(response.status_code, 200)

        self.assertEqual(
            response.json()["recommendations"],
            [],
        )

    def test_invalid_coordinates(self):
        for changes in (
            {"latitude": 91},
            {"latitude": -91},
            {"longitude": 181},
            {"longitude": -181},
            {"latitude": True},
            {"latitude": "36.8"},
        ):
            with self.subTest(changes=changes):
                response = self.recommend(**changes)

                self.assertEqual(
                    response.status_code, 422
                )

    def test_invalid_radius(self):
        for radius in (0, -1, 31, True, "15"):
            with self.subTest(radius=radius):
                response = self.recommend(
                    search_radius_km=radius,
                )

                self.assertEqual(
                    response.status_code, 422
                )

    def test_invalid_limit(self):
        for limit in (0, 21, True, 1.5, "5"):
            with self.subTest(limit=limit):
                response = self.recommend(
                    limit=limit,
                )

                self.assertEqual(
                    response.status_code, 422
                )

    def test_invalid_client_id(self):
        for value in (
            0, -1, True, "4", 2147483648
        ):
            with self.subTest(value=value):
                response = self.recommend(
                    client_id=value,
                )

                self.assertEqual(
                    response.status_code, 422
                )

    def test_duplicate_professionals(self):
        response = self.recommend(
            professionals=[
                professional(self.known_pro),
                professional(self.known_pro),
            ],
        )

        self.assertEqual(response.status_code, 422)

    def test_incomplete_service_area(self):
        response = self.recommend(
            professionals=[
                professional(
                    self.known_pro,
                    serviceLatitude=None,
                ),
            ],
        )

        self.assertEqual(response.status_code, 422)

    def test_invalid_rating(self):
        response = self.recommend(
            professionals=[
                professional(
                    self.known_pro,
                    avg_rating=6,
                ),
            ],
        )

        self.assertEqual(response.status_code, 422)

    def test_unknown_request_field(self):
        response = self.recommend(
            unexpected_field=True,
        )

        self.assertEqual(response.status_code, 422)

    def test_private_fields_rejected(self):
        response = self.recommend(
            professionals=[
                professional(
                    self.known_pro,
                    password="not-allowed",
                ),
            ],
        )

        self.assertEqual(response.status_code, 422)

    def test_top_k(self):
        response = self.recommend(
            professionals=[
                professional(2147483640),
                professional(2147483641),
                professional(2147483642),
            ],
            limit=2,
        )

        self.assertEqual(
            response.status_code,
            200,
            response.text,
        )

        data = response.json()

        self.assertEqual(
            len(data["recommendations"]), 2
        )

        self.assertEqual(
            data["metadata"]["candidate_count"], 3
        )

        self.assertEqual(
            [
                row["rank"]
                for row in data["recommendations"]
            ],
            [1, 2],
        )

    def test_response_privacy(self):
        response = self.recommend()

        self.assertEqual(response.status_code, 200)

        row = response.json()["recommendations"][0]

        self.assertEqual(
            set(row),
            {
                "rank",
                "professional_id",
                "distance_km",
                "score",
                "personalized",
            },
        )

    def test_no_automatic_radius_expansion(self):
        response = self.recommend(
            professionals=[],
        )

        self.assertEqual(response.status_code, 200)

        self.assertFalse(
            response.json()["metadata"][
                "radius_expanded"
            ]
        )

    def test_scores_are_bounded(self):
        response = self.recommend()

        self.assertEqual(response.status_code, 200)

        for row in response.json()["recommendations"]:
            self.assertGreaterEqual(
                row["score"], 0
            )

            self.assertLessEqual(
                row["score"], 1
            )

    def test_repeatability(self):
        first = self.recommend()
        second = self.recommend()

        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 200)

        self.assertEqual(
            first.json()["recommendations"],
            second.json()["recommendations"],
        )


if __name__ == "__main__":
    unittest.main()
