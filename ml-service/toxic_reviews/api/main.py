import logging
from contextlib import asynccontextmanager
from secrets import compare_digest
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Request, Security
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.security import APIKeyHeader
from pydantic import BaseModel, ConfigDict, Field, field_validator

from api.model import ModelUnavailable, load_model
from api.settings import Settings
from moderation import classify_score
from preprocessing import preprocess_text

logger = logging.getLogger("uvicorn.error")
api_key_header = APIKeyHeader(name="X-API-Key", scheme_name="HomeFixApiKey", auto_error=False)
AUTH_UNAVAILABLE = "Clé API serveur non configurée."
LEVELS = {
    "faible": ("low", "publish"),
    "intermediaire": ("medium", "publish_and_flag"),
    "forte": ("high", "pending_moderation"),
}


class PredictionResponse(BaseModel):
    toxicity_score: float = Field(ge=0, le=1)
    level: Literal["low", "medium", "high"]
    is_flagged: bool
    recommended_action: Literal["publish", "publish_and_flag", "pending_moderation"]
    model_version: Literal["v4"] = "v4"


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings if settings is not None else Settings.from_env()
    expected_key = settings.api_key.encode("utf-8")

    @asynccontextmanager
    async def lifespan(service: FastAPI):
        service.state.model = None
        try:
            service.state.model = load_model(settings.model_config)
        except ModelUnavailable as error:
            service.state.model_error = str(error)
            logger.warning("%s", error)
        try:
            yield
        finally:
            service.state.model = None

    service = FastAPI(title="HomeFix TN — Détection des avis toxiques", version="v4", lifespan=lifespan)
    service.state.model = None
    service.state.model_error = "Pipeline V4 non initialisé."
    service.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.origins),
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "X-API-Key"],
    )

    class PredictionRequest(BaseModel):
        model_config = ConfigDict(extra="forbid")
        text: str = Field(strict=True, min_length=1, max_length=settings.max_text_length)

        @field_validator("text")
        @classmethod
        def require_meaningful_text(cls, text: str) -> str:
            if not preprocess_text(text):
                raise ValueError("Le commentaire est vide après prétraitement.")
            return text

    def authorize(key: str | None = Security(api_key_header)) -> None:
        if not expected_key:
            raise HTTPException(status_code=503, detail=AUTH_UNAVAILABLE)
        if not key or not compare_digest(key.encode("utf-8"), expected_key):
            raise HTTPException(
                status_code=401, detail="Clé API manquante ou invalide.", headers={"WWW-Authenticate": "APIKey"},
            )

    @service.exception_handler(RequestValidationError)
    async def validation_error(_request: Request, error: RequestValidationError):
        # FastAPI's default error body can echo rejected values.
        messages = {
            "missing": "Le champ text est obligatoire.",
            "string_type": "Le champ text doit être une chaîne.",
            "string_too_short": "Le commentaire est vide.",
            "string_too_long": f"Le commentaire dépasse {settings.max_text_length} caractères.",
            "value_error": "Le commentaire est vide après prétraitement.",
            "extra_forbidden": "Seul le champ text est accepté.",
            "json_invalid": "Corps JSON invalide.",
        }
        detail = [
            {
                "loc": ["body", "text"] if item["loc"] == ("body", "text") else ["body"],
                "type": item["type"],
                "msg": messages.get(item["type"], "Envoyez un objet JSON contenant le champ text."),
            }
            for item in error.errors()
        ]
        return JSONResponse(status_code=422, content={"detail": detail})

    @service.get("/health", responses={503: {"description": "Service indisponible"}})
    def health():
        model_loaded = service.state.model is not None
        state = {"status": "ok", "model_loaded": model_loaded, "model_version": "v4"}
        if not model_loaded or not expected_key:
            detail = service.state.model_error if not model_loaded else AUTH_UNAVAILABLE
            return JSONResponse(status_code=503, content=dict(state, status="unavailable", detail=detail))
        return state

    @service.post(
        "/predict", response_model=PredictionResponse, dependencies=[Depends(authorize)],
        responses={401: {"description": "Clé API invalide"}, 503: {"description": "Service indisponible"}},
    )
    def predict(body: PredictionRequest) -> PredictionResponse:
        model = service.state.model
        if model is None:
            raise HTTPException(status_code=503, detail=service.state.model_error)
        try:
            score = model.score(body.text)
            suspicion = classify_score(score, model.lower_threshold, model.upper_threshold)
        except Exception:
            logger.error("Échec de l’inférence du modèle V4.")
            raise HTTPException(status_code=503, detail="Analyse temporairement indisponible.") from None
        level, action = LEVELS[suspicion]
        return PredictionResponse(
            toxicity_score=score, level=level, is_flagged=level != "low", recommended_action=action,
        )

    return service


app = create_app()
