"""HomeFix V4 internal recommendation API."""

from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path

import hmac
import logging
import os
import time

from fastapi import (
    Depends,
    FastAPI,
    Header,
    HTTPException,
    Request,
)

from api_schemas_v4 import (
    RecommendationRequest,
    RecommendationResponse,
)

from ranker_v4 import (
    RankerV4,
    read_json,
    sha256,
)


BASE = Path(__file__).resolve().parent
MODEL_DIR = BASE / "models/v4/final"

logger = logging.getLogger("homefix.api.v4")


def verify_model_artifacts():
    report = read_json(
        MODEL_DIR / "training_report.json"
    )

    if report["version"] != "V4":
        raise RuntimeError("Unexpected model version")

    if report["training_split"] != (
        "train_plus_validation"
    ):
        raise RuntimeError("Unexpected training split")

    if report["test_used_for_training"]:
        raise RuntimeError("Invalid training protocol")

    if report["test_used_for_selection"]:
        raise RuntimeError("Invalid selection protocol")

    for filename, expected in (
        report["artifact_sha256"].items()
    ):
        path = MODEL_DIR / filename

        if not path.is_file():
            raise RuntimeError(
                f"Missing model artifact: {filename}"
            )

        if sha256(path) != expected:
            raise RuntimeError(
                f"Invalid checksum: {filename}"
            )

    return report


@asynccontextmanager
async def lifespan(app: FastAPI):
    api_key = os.environ.get(
        "HOMEFIX_AI_API_KEY", ""
    )

    if len(api_key) < 32:
        raise RuntimeError(
            "HOMEFIX_AI_API_KEY must contain "
            "at least 32 characters"
        )

    started = time.perf_counter()

    report = verify_model_artifacts()

    policy = read_json(
        MODEL_DIR / "hybrid_policy.json"
    )

    ranker = RankerV4(
        model_dir=MODEL_DIR,
        policy=policy,
    )

    app.state.api_key = api_key
    app.state.ranker = ranker
    app.state.training_report = report

    app.state.model_loading_ms = (
        time.perf_counter() - started
    ) * 1000

    app.state.ready = True

    logger.info(
        "HomeFix V4 model loaded successfully"
    )

    try:
        yield
    finally:
        app.state.ready = False
        app.state.ranker = None


app = FastAPI(
    title="HomeFix Recommendation API",
    description=(
        "Internal hybrid recommendation service "
        "using LightFM V4, geography and quality."
    ),
    version="4.0.0",
    lifespan=lifespan,
)


def require_api_key(
    request: Request,
    x_api_key: str | None = Header(default=None),
):
    expected = getattr(
        request.app.state,
        "api_key",
        "",
    )

    if (
        not expected
        or not x_api_key
        or not hmac.compare_digest(
            x_api_key.encode("utf-8"),
            expected.encode("utf-8"),
        )
    ):
        raise HTTPException(
            status_code=401,
            detail="Unauthorized",
        )


def get_ranker(request: Request):
    if not getattr(
        request.app.state, "ready", False
    ):
        raise HTTPException(
            status_code=503,
            detail="Recommendation model unavailable",
        )

    return request.app.state.ranker


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "homefix-recommendation",
        "version": "V4",
    }


@app.get("/ready")
def ready(request: Request):
    get_ranker(request)

    return {
        "status": "ready",
        "model_loaded": True,
        "version": "V4",
    }


@app.get(
    "/v4/model/info",
    dependencies=[Depends(require_api_key)],
)
def model_info(request: Request):
    ranker = get_ranker(request)
    report = request.app.state.training_report

    return {
        "version": "V4",
        "algorithm": "LightFM",
        "architecture": "hybrid",
        "training_source": report["source"],
        "synthetic": report["synthetic"],
        "training_split": report["training_split"],
        "training_events": report["training_events"],
        "known_clients": len(ranker.users),
        "known_professionals": len(ranker.items),
        "policy": ranker.policy,
        "model_loading_ms": round(
            request.app.state.model_loading_ms,
            3,
        ),
    }


@app.post(
    "/v4/recommendations",
    response_model=RecommendationResponse,
    dependencies=[Depends(require_api_key)],
)
def recommendations(
    payload: RecommendationRequest,
    request: Request,
):
    ranker = get_ranker(request)

    started = time.perf_counter()

    professionals = [
        professional.model_dump(mode="json")
        for professional in payload.professionals
    ]

    try:
        result = ranker.recommend(
            payload.client_id,
            professionals,
            payload.category_id,
            payload.latitude,
            payload.longitude,
            radius=payload.search_radius_km,
            limit=payload.limit,
            as_of=datetime.now(timezone.utc).isoformat(),
        )

        metadata = result["metadata"]

        items = []

        for rank, row in enumerate(
            result["recommendations"],
            start=1,
        ):
            professional_id = row.get(
                "professional_id",
                row.get("id"),
            )

            items.append({
                "rank": rank,
                "professional_id": int(
                    professional_id
                ),
                "distance_km": float(
                    row["distance_km"]
                ),
                "score": float(row["score"]),
                "personalized": bool(
                    row["personalized"]
                ),
            })

        response = RecommendationResponse(
            metadata={
                "model_version": "V4",
                "ranking_mode": metadata[
                    "ranking_mode"
                ],
                "candidate_count": int(
                    metadata["candidate_count"]
                ),
                "returned_count": len(items),
                "requested_limit": payload.limit,
                "search_radius_km": (
                    payload.search_radius_km
                ),
                "radius_expanded": bool(
                    metadata["radius_expanded"]
                ),
                "can_expand_radius": bool(
                    metadata["can_expand_radius"]
                ),
                "processing_time_ms": round(
                    (
                        time.perf_counter() - started
                    ) * 1000,
                    3,
                ),
            },
            recommendations=items,
        )

        return response

    except Exception:
        logger.exception(
            "Recommendation computation failed"
        )

        raise HTTPException(
            status_code=500,
            detail="Recommendation computation failed",
        ) from None
