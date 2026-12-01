"""HomeFix V4 hybrid recommendation engine."""

from pathlib import Path
from numbers import Integral, Real
import hashlib
import json
import pickle

import numpy as np
import pandas as pd

from geo_utils import haversine
from scoring_utils import normalize_ml_scores


BASE = Path(__file__).resolve().parent

DEFAULT_POLICY = {
    "ml_weight": 0.1,
    "geo_weight": 0.7,
    "quality_weight": 0.2,
    "geo_tau_km": 20.0,
    "cold_geo_weight": 0.8,
    "cold_tau_km": 15.0,
}

DEFAULT_RADIUS = 15.0
DEFAULT_LIMIT = 5


def read_json(path):
    return json.loads(
        Path(path).read_text(encoding="utf-8")
    )


def sha256(path):
    return hashlib.sha256(
        Path(path).read_bytes()
    ).hexdigest()


def validate_id(value):
    if (
        isinstance(value, bool)
        or not isinstance(value, Integral)
        or not 1 <= value <= 2147483647
    ):
        raise ValueError("Invalid PostgreSQL ID")

    return int(value)


def validate_number(value, name, minimum, maximum):
    if (
        isinstance(value, bool)
        or not isinstance(value, Real)
        or not np.isfinite(value)
        or not minimum <= value <= maximum
    ):
        raise ValueError(f"Invalid {name}")

    return float(value)


def validate_policy(policy):
    result = dict(policy)

    for key in (
        "ml_weight",
        "geo_weight",
        "quality_weight",
        "cold_geo_weight",
    ):
        result[key] = validate_number(
            result[key], key, 0, 1
        )

    for key in ("geo_tau_km", "cold_tau_km"):
        result[key] = validate_number(
            result[key], key, 0.001, 1000
        )

    if not np.isclose(
        result["ml_weight"]
        + result["geo_weight"]
        + result["quality_weight"],
        1.0,
        atol=1e-12,
        rtol=0,
    ):
        raise ValueError("Weights must sum to one")

    return result


def quality_score(rating):
    if rating is None:
        return 0.5

    return validate_number(
        rating, "rating", 1, 5
    ) / 5.0


def eligible_professionals(
    professionals,
    category_id,
    latitude,
    longitude,
    radius=DEFAULT_RADIUS,
    as_of=None,
):
    category_id = validate_id(category_id)

    latitude = validate_number(
        latitude, "latitude", -90, 90
    )

    longitude = validate_number(
        longitude, "longitude", -180, 180
    )

    radius = validate_number(
        radius, "search radius", 1, 30
    )

    cutoff = (
        pd.to_datetime(as_of, utc=True)
        if as_of is not None
        else None
    )

    candidates = []
    seen = set()

    for source in professionals:
        row = dict(source)

        professional_id = validate_id(row["id"])

        if professional_id in seen:
            raise ValueError("Duplicate professional ID")

        seen.add(professional_id)

        if row.get("categoryId") != category_id:
            continue

        if row.get("status") != "APPROVED":
            continue

        if row.get("isPublic") is not True:
            continue

        if row.get("termsAccepted") is not True:
            continue

        if row.get("isSuspended") is not False:
            continue

        if row.get("categoryActive") is not True:
            continue

        if cutoff is not None:
            created = pd.to_datetime(
                row["createdAt"], utc=True
            )

            verified = pd.to_datetime(
                row.get("verifiedAt"), utc=True
            )

            if created > cutoff:
                continue

            if pd.isna(verified) or verified > cutoff:
                continue

        try:
            pro_lat = validate_number(
                row.get("serviceLatitude"),
                "professional latitude",
                -90, 90,
            )

            pro_lon = validate_number(
                row.get("serviceLongitude"),
                "professional longitude",
                -180, 180,
            )

            service_radius = validate_number(
                row.get("serviceRadiusKm"),
                "service radius",
                1, 100,
            )

        except ValueError:
            continue

        distance = haversine(
            latitude, longitude,
            pro_lat, pro_lon,
        )

        if distance > radius:
            continue

        if distance > service_radius:
            continue

        row["distance_km"] = float(distance)

        candidates.append(row)

    return sorted(
        candidates,
        key=lambda row: row["id"],
    )


class HistoricalQuality:
    """Ratings strictly preceding the recommendation."""

    def __init__(self, events):
        reviews = events.loc[
            events["interaction_type"] == "REVIEW"
        ].copy()

        reviews["interaction_date"] = pd.to_datetime(
            reviews["interaction_date"], utc=True
        )

        self.histories = {}

        for professional_id, group in reviews.groupby(
            "professional_id"
        ):
            group = group.sort_values(
                "interaction_date"
            )

            dates = group[
                "interaction_date"
            ].astype("int64").to_numpy()

            ratings = group[
                "rating"
            ].to_numpy(dtype=float)

            if not np.isfinite(ratings).all():
                raise ValueError("Invalid ratings")

            if not ((ratings >= 1) & (ratings <= 5)).all():
                raise ValueError("Rating outside range")

            self.histories[int(professional_id)] = (
                dates,
                np.cumsum(ratings),
            )

    def rating(self, professional_id, as_of):
        history = self.histories.get(
            int(professional_id)
        )

        if history is None:
            return None

        dates, cumulative = history

        cutoff = pd.to_datetime(
            as_of, utc=True
        ).value

        count = int(
            np.searchsorted(
                dates, cutoff, side="left"
            )
        )

        if count == 0:
            return None

        return float(
            cumulative[count - 1] / count
        )


class RankerV4:

    def __init__(
        self,
        model_dir=None,
        policy=None,
    ):
        self.model_dir = Path(
            model_dir
            or BASE / "models/v4/development"
        )

        report = read_json(
            self.model_dir / "training_report.json"
        )

        for name, expected in report[
            "artifact_sha256"
        ].items():
            if sha256(
                self.model_dir / name
            ) != expected:
                raise ValueError(
                    f"Artifact modified: {name}"
                )

        mappings = read_json(
            self.model_dir / "mappings.json"
        )

        if mappings["id_namespace"] != (
            "postgresql_user_id"
        ):
            raise ValueError("Invalid ID namespace")

        self.users = {
            int(key): int(value)
            for key, value in mappings[
                "client_id_to_index"
            ].items()
        }

        self.items = {
            int(key): int(value)
            for key, value in mappings[
                "professional_id_to_index"
            ].items()
        }

        with (
            self.model_dir / "lightfm_model_v4.pkl"
        ).open("rb") as file:
            self.model = pickle.load(file)

        if len(self.users) != len(
            self.model.user_embeddings
        ):
            raise ValueError("User mapping mismatch")

        if len(self.items) != len(
            self.model.item_embeddings
        ):
            raise ValueError("Item mapping mismatch")

        self.policy = validate_policy(
            DEFAULT_POLICY if policy is None else policy
        )

    def raw_scores(self, client_id, candidates):
        client_id = validate_id(client_id)

        scores = np.full(
            len(candidates),
            np.nan,
            dtype=float,
        )

        user_index = self.users.get(client_id)

        if user_index is None:
            return scores

        positions = [
            index
            for index, row in enumerate(candidates)
            if row["id"] in self.items
        ]

        if not positions:
            return scores

        item_indices = np.array(
            [
                self.items[candidates[i]["id"]]
                for i in positions
            ],
            dtype=np.int32,
        )

        predicted = self.model.predict(
            user_index,
            item_indices,
            num_threads=1,
        )

        if not np.isfinite(predicted).all():
            raise ValueError("Non-finite ML scores")

        scores[positions] = predicted

        return scores

    def score_candidates(
        self,
        client_id,
        candidates,
        policy=None,
    ):
        client_id = validate_id(client_id)

        if not candidates:
            return [], "no_candidates"

        policy = validate_policy(
            self.policy if policy is None else policy
        )

        raw = self.raw_scores(
            client_id, candidates
        )

        distances = np.array(
            [
                row["distance_km"]
                for row in candidates
            ],
            dtype=float,
        )

        if (
            not np.isfinite(distances).all()
            or (distances < 0).any()
        ):
            raise ValueError("Invalid distances")

        quality = np.array(
            [
                quality_score(row.get("avg_rating"))
                for row in candidates
            ],
            dtype=float,
        )

        known = np.isfinite(raw)

        ml = np.full(
            len(candidates), 0.5
        )

        if known.any():
            ml[known] = normalize_ml_scores(
                raw[known]
            )

        # Stage 13 policy:
        # fallback for unknown clients or mixed pools.

        if known.all():
            mode = "hybrid"

            geo = np.exp(
                -distances / policy["geo_tau_km"]
            )

            final = (
                policy["ml_weight"] * ml
                + policy["geo_weight"] * geo
                + policy["quality_weight"] * quality
            )

            ml_used = policy["ml_weight"] > 0

        else:
            mode = (
                "mixed_fallback"
                if known.any()
                else "cold_start"
            )

            geo = np.exp(
                -distances / policy["cold_tau_km"]
            )

            weight = policy["cold_geo_weight"]

            final = (
                weight * geo
                + (1 - weight) * quality
            )

            ml_used = False

        result = []

        for i, row in enumerate(candidates):
            result.append({
                "professional_id": int(row["id"]),
                "category_id": int(row["categoryId"]),
                "distance_km": float(distances[i]),
                "avg_rating": row.get("avg_rating"),
                "raw_ml_score": (
                    float(raw[i])
                    if known[i] else None
                ),
                "ml_score": float(ml[i]),
                "geo_score": float(geo[i]),
                "quality_score": float(quality[i]),
                "score": float(final[i]),
                "personalized": bool(ml_used),
                "known_professional": (
                    row["id"] in self.items
                ),
            })

        result.sort(
            key=lambda row: (
                -row["score"],
                row["distance_km"],
                row["professional_id"],
            )
        )

        return result, mode

    def recommend(
        self,
        client_id,
        professionals,
        category_id,
        latitude,
        longitude,
        radius=DEFAULT_RADIUS,
        limit=DEFAULT_LIMIT,
        as_of=None,
    ):
        client_id = validate_id(client_id)

        if (
            isinstance(limit, bool)
            or not isinstance(limit, Integral)
            or not 1 <= limit <= 20
        ):
            raise ValueError("Invalid limit")

        candidates = eligible_professionals(
            professionals,
            category_id,
            latitude,
            longitude,
            radius,
            as_of,
        )

        ranked, mode = self.score_candidates(
            client_id, candidates
        )

        recommendations = ranked[:limit]

        for rank, row in enumerate(
            recommendations, start=1
        ):
            row["rank"] = rank

        count = len(candidates)

        return {
            "metadata": {
                "version": "V4",
                "client_id": client_id,
                "category_id": int(category_id),
                "candidate_count": count,
                "returned_count": len(recommendations),
                "requested_limit": int(limit),
                "search_radius_km": float(radius),
                "ranking_mode": mode,
                "known_client": client_id in self.users,
                "ml_used": any(
                    row["personalized"]
                    for row in recommendations
                ),
                "status": (
                    "no_candidates" if count == 0
                    else "insufficient_candidates"
                    if count < limit
                    else "ok"
                ),
                "can_expand_radius": (
                    count < limit and radius < 30
                ),
                "radius_expanded": False,
            },
            "recommendations": recommendations,
        }
