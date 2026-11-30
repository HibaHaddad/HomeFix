import json
import math
from contextlib import asynccontextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase, TestCase
from unittest.mock import Mock, patch

from httpx2 import ASGITransport, AsyncClient

from api.main import create_app
from api.model import load_model
from api.settings import DEFAULT_CONFIG, Settings


@asynccontextmanager
async def running_api(settings):
    app = create_app(settings)
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:
            yield client, app


class PredictionApiTests(IsolatedAsyncioTestCase):
    key = "local-test-key"
    headers = {"X-API-Key": key}
    settings = Settings(api_key=key, origins=("http://localhost:3000",), max_text_length=120)

    async def test_startup_loads_once_and_serves_real_probabilities_for_all_levels(self):
        with patch("api.main.load_model", wraps=load_model) as loader:
            async with running_api(self.settings) as (client, app):
                health = await client.get("/health")
                self.assertEqual(health.status_code, 200)
                self.assertEqual(health.json(), {"status": "ok", "model_loaded": True, "model_version": "v4"})
                fixtures = [
                    ("La réparation est mauvaise, la fuite continue.", "low", "publish"),
                    ("  Merci pour cette intervention.  ", "medium", "publish_and_flag"),
                    ("Ya 7mar, oskot.", "high", "pending_moderation"),
                ]
                pipeline = app.state.model.pipeline
                with patch.object(pipeline, "predict_proba", wraps=pipeline.predict_proba) as predict_proba:
                    for text, level, action in fixtures:
                        with self.subTest(level=level):
                            response = await client.post("/predict", json={"text": text}, headers=self.headers)
                            self.assertEqual(response.status_code, 200)
                            predict_proba.assert_called_with([text])
                            expected = pipeline.predict_proba([text])[0, list(pipeline.classes_).index(1)]
                            self.assertEqual(response.json(), {
                                "toxicity_score": float(expected), "level": level, "is_flagged": level != "low",
                                "recommended_action": action, "model_version": "v4",
                            })
                            self.assertNotIn(float(expected), (0, 1))
                self.assertEqual((await client.get("/health")).status_code, 200)
            loader.assert_called_once_with(DEFAULT_CONFIG)

    async def test_inclusive_threshold_boundaries_use_unrounded_scores(self):
        config = json.loads(DEFAULT_CONFIG.read_text(encoding="utf-8"))
        low, high = config["lower_threshold"], config["upper_threshold"]
        scores = [math.nextafter(low, 0), low, math.nextafter(high, 0), high]
        fixture = SimpleNamespace(lower_threshold=low, upper_threshold=high, score=Mock(side_effect=scores))
        with patch("api.main.load_model", return_value=fixture):
            async with running_api(self.settings) as (client, _):
                for score, level in zip(scores, ("low", "medium", "medium", "high"), strict=True):
                    response = await client.post("/predict", json={"text": "Commentaire de test."}, headers=self.headers)
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual((response.json()["toxicity_score"], response.json()["level"]), (score, level))

    async def test_threshold_changes_in_configuration_change_the_decision(self):
        config = json.loads(DEFAULT_CONFIG.read_text(encoding="utf-8"))
        config["model_file"] = str((DEFAULT_CONFIG.parent / config["model_file"]).resolve())
        config.update(lower_threshold=0.1, upper_threshold=0.3)
        with TemporaryDirectory() as directory:
            path = Path(directory) / "decision.json"
            path.write_text(json.dumps(config), encoding="utf-8")
            async with running_api(Settings(api_key=self.key, model_config=path)) as (client, _):
                response = await client.post(
                    "/predict", json={"text": "La réparation est mauvaise, la fuite continue."}, headers=self.headers,
                )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["level"], "high")

    async def test_validation_and_swagger_limit_do_not_echo_private_input(self):
        with patch("api.main.load_model", return_value=Mock()) as loader:
            async with running_api(Settings(api_key=self.key, max_text_length=30)) as (client, _):
                private = "commentaire confidentiel " * 3
                inputs = [
                    ({}, "missing"), ({"text": None}, "string_type"),
                    ({"text": 4}, "string_type"), ({"text": ""}, "string_too_short"),
                    ({"text": " \t\n"}, "value_error"), ({"text": "https://example.org"}, "value_error"),
                    ({"text": private}, "string_too_long"),
                    ({"text": "valide", "private_value": private}, "extra_forbidden"),
                ]
                for body, expected in inputs:
                    with self.subTest(expected=expected):
                        response = await client.post("/predict", json=body, headers=self.headers)
                        self.assertEqual(response.status_code, 422)
                        self.assertEqual(response.json()["detail"][0]["type"], expected)
                        self.assertNotIn("confidentiel", response.text)
                malformed = await client.post(
                    "/predict", content='{"text":', headers={**self.headers, "Content-Type": "application/json"},
                )
                self.assertEqual(malformed.status_code, 422)
                self.assertEqual(malformed.json()["detail"][0]["type"], "json_invalid")
                schema = (await client.get("/openapi.json")).json()
                self.assertEqual(schema["components"]["schemas"]["PredictionRequest"]["properties"]["text"]["maxLength"], 30)
                self.assertEqual(schema["components"]["securitySchemes"]["HomeFixApiKey"]["name"], "X-API-Key")
                self.assertEqual(schema["paths"]["/predict"]["post"]["security"], [{"HomeFixApiKey": []}])
                self.assertEqual((await client.get("/docs")).status_code, 200)
            loader.return_value.score.assert_not_called()

    async def test_api_key_required_and_no_key_configuration_fails_closed(self):
        with patch("api.main.load_model", return_value=Mock()) as loader:
            async with running_api(self.settings) as (client, _):
                for headers in ({}, {"X-API-Key": "incorrect"}):
                    response = await client.post("/predict", json={"text": "Un avis."}, headers=headers)
                    self.assertEqual(response.status_code, 401)
                    self.assertEqual(response.headers["WWW-Authenticate"], "APIKey")
                response = await client.post(f"/predict?key={self.key}", json={"text": "Un avis."})
                self.assertEqual(response.status_code, 401)
            async with running_api(Settings()) as (client, _):
                self.assertEqual((await client.get("/health")).status_code, 503)
                response = await client.post("/predict", json={"text": "Un avis."}, headers=self.headers)
                self.assertEqual(response.status_code, 503)
                self.assertIn("non configurée", response.json()["detail"])
            loader.return_value.score.assert_not_called()

    async def test_cors_only_grants_access_to_allowed_origins(self):
        with patch("api.main.load_model", return_value=Mock()):
            async with running_api(self.settings) as (client, _):
                for origin, status in (("http://localhost:3000", 200), ("https://unauthorized.example", 400)):
                    response = await client.options("/predict", headers={
                        "Origin": origin, "Access-Control-Request-Method": "POST",
                        "Access-Control-Request-Headers": "content-type,x-api-key",
                    })
                    self.assertEqual(response.status_code, status)
                    self.assertEqual(response.headers.get("access-control-allow-origin"), origin if status == 200 else None)
                direct = await client.get("/health", headers={"Origin": "https://unauthorized.example"})
                self.assertNotIn("access-control-allow-origin", direct.headers)

    async def test_missing_or_mismatched_artifact_is_explicit(self):
        original = json.loads(DEFAULT_CONFIG.read_text(encoding="utf-8"))
        with TemporaryDirectory() as directory:
            config_path = Path(directory) / "decision.json"
            for case, detail in (
                ("missing_config", "configuration du modèle V4 introuvable"),
                ("missing_pipeline", "Pipeline Joblib du modèle V4 introuvable"),
                ("hash_mismatch", "empreinte du pipeline diffère"),
                ("invalid_thresholds", "Configuration du modèle V4 invalide"),
            ):
                if case != "missing_config":
                    config = dict(original, model_file="classifier.joblib")
                    if case == "invalid_thresholds":
                        config["lower_threshold"] = config["upper_threshold"]
                    config_path.write_text(json.dumps(config), encoding="utf-8")
                if case == "hash_mismatch":
                    (config_path.parent / "classifier.joblib").write_bytes(b"not the frozen model")
                with self.assertLogs("uvicorn.error", level="WARNING"):
                    async with running_api(Settings(api_key=self.key, model_config=config_path)) as (client, _):
                        health = await client.get("/health")
                        self.assertEqual(health.status_code, 503)
                        self.assertFalse(health.json()["model_loaded"])
                        response = await client.post("/predict", json={"text": "Un avis."}, headers=self.headers)
                        self.assertEqual(response.status_code, 503)
                        self.assertIn(detail, response.json()["detail"])
                        self.assertNotIn("toxicity_score", response.json())

    async def test_failed_inference_neither_logs_nor_returns_input_or_key(self):
        private = "information confidentielle"
        model = SimpleNamespace(score=Mock(side_effect=RuntimeError(f"{private} {self.key}")))
        with patch("api.main.load_model", return_value=model), self.assertLogs("uvicorn.error", level="ERROR") as captured:
            async with running_api(self.settings) as (client, _):
                response = await client.post("/predict", json={"text": private}, headers=self.headers)
        self.assertEqual(response.status_code, 503)
        details = response.text + " ".join(captured.output)
        self.assertNotIn(private, details)
        self.assertNotIn(self.key, details)


class EnvironmentTests(TestCase):
    def test_settings_read_environment_and_reject_wildcard_or_invalid_length(self):
        with patch.dict("os.environ", {
            "TOXIC_REVIEWS_API_KEY": "server-key",
            "TOXIC_REVIEWS_CORS_ORIGINS": "http://localhost:3000/, https://reviews.example",
            "TOXIC_REVIEWS_MAX_TEXT_LENGTH": "40",
        }, clear=True):
            settings = Settings.from_env()
            self.assertEqual(settings.origins, ("http://localhost:3000", "https://reviews.example"))
            self.assertEqual(settings.max_text_length, 40)
            self.assertNotIn("server-key", repr(settings))
        with patch.dict("os.environ", {"TOXIC_REVIEWS_CORS_ORIGINS": "*"}, clear=True):
            with self.assertRaisesRegex(ValueError, "TOXIC_REVIEWS_CORS_ORIGINS"):
                Settings.from_env()
        with patch.dict("os.environ", {"TOXIC_REVIEWS_MAX_TEXT_LENGTH": "0"}, clear=True):
            with self.assertRaisesRegex(ValueError, "TOXIC_REVIEWS_MAX_TEXT_LENGTH"):
                Settings.from_env()
