
import json
import pickle
from pathlib import Path

import numpy as np

from candidate_service import CandidateService

from recommendation_config import (
    DEFAULT_SEARCH_RADIUS_KM,
    DEFAULT_TOP_K
)

from scoring_utils import (
    normalize_ml_scores,
    compute_geo_scores,
    compute_quality_scores,
    combine_scores
)

BASE = Path(__file__).resolve().parent

MODEL_DIR = BASE / "models/v3/development"

CONFIG_FILE = (
    BASE / "evaluation/v3/hybrid_tuning/hybrid_config.json"
)


class HybridRanker:

    def __init__(
        self,
        candidate_service=None,
        model=None,
        mappings=None,
        config=None
    ):
        self.service = (
            candidate_service
            if candidate_service is not None
            else CandidateService()
        )

        if model is None:
            # Trusted locally generated model only.
            with (
                MODEL_DIR / "tuned/lightfm_model_v3.pkl"
            ).open("rb") as file:
                model = pickle.load(file)

        if mappings is None:
            mappings = json.loads(
                (MODEL_DIR / "mappings.json").read_text()
            )

        if config is None:
            config = json.loads(CONFIG_FILE.read_text())

        self.model = model

        self.user_mapping = dict(
            mappings["client_id_to_index"]
        )

        self.item_mapping = dict(
            mappings["professional_id_to_index"]
        )

        self.config = dict(config)

        assert sorted(self.user_mapping.values()) == list(
            range(len(self.user_mapping))
        )

        assert sorted(self.item_mapping.values()) == list(
            range(len(self.item_mapping))
        )

        if (
            self.model.user_embeddings.shape[0]
            != len(self.user_mapping)
        ):
            raise ValueError("User mapping/model mismatch")

        if (
            self.model.item_embeddings.shape[0]
            != len(self.item_mapping)
        ):
            raise ValueError("Item mapping/model mismatch")

        # Validate configuration through scoring utilities.
        combine_scores(
            [0.5], [0.5], [0.5],
            ml_weight=self.config["ml_weight"],
            geo_weight=self.config["geo_weight"],
            quality_weight=self.config["quality_weight"]
        )

        compute_geo_scores(
            [0.0],
            tau_km=self.config["geo_tau_km"]
        )

        combine_scores(
            [0.5], [0.5], [0.5],
            ml_weight=0.0,
            geo_weight=self.config["cold_geo_weight"],
            quality_weight=self.config["cold_quality_weight"]
        )

    def score_candidates(self, candidates, client_id):

        scored = candidates.copy()

        count = len(scored)

        if count == 0:
            return scored

        ids = scored["professional_id"].tolist()

        if len(set(ids)) != count:
            raise ValueError("Duplicate candidate IDs")

        known_client = client_id in self.user_mapping

        known_items = np.array(
            [pid in self.item_mapping for pid in ids],
            dtype=bool
        )

        personalized = known_items & known_client

        raw = np.full(count, np.nan, dtype=float)

        ml = np.full(count, 0.5, dtype=float)

        positions = np.flatnonzero(personalized)

        if len(positions):

            item_indices = np.array(
                [
                    self.item_mapping[ids[i]]
                    for i in positions
                ],
                dtype=np.int32
            )

            user_indices = np.full(
                len(positions),
                self.user_mapping[client_id],
                dtype=np.int32
            )

            predictions = np.asarray(
                self.model.predict(
                    user_ids=user_indices,
                    item_ids=item_indices,
                    num_threads=1
                ),
                dtype=float
            )

            if predictions.shape != (len(positions),):
                raise ValueError("Invalid prediction shape")

            if not np.isfinite(predictions).all():
                raise ValueError("Nonfinite predictions")

            raw[positions] = predictions

            ml[positions] = normalize_ml_scores(
                predictions
            )

        geo = compute_geo_scores(
            scored["distance_km"].to_numpy(dtype=float),
            tau_km=self.config["geo_tau_km"]
        )

        quality = compute_quality_scores(
            scored["avg_rating"].to_numpy(dtype=float)
        )

        if not known_client or not personalized.any():

            final = combine_scores(
                ml, geo, quality,
                ml_weight=0.0,
                geo_weight=self.config["cold_geo_weight"],
                quality_weight=self.config[
                    "cold_quality_weight"
                ]
            )

            mode = "cold_start"

        else:
            # Unknown professionals receive neutral ML=0.5.
            # Same weights for all candidates in this context.
            final = combine_scores(
                ml, geo, quality,
                ml_weight=self.config["ml_weight"],
                geo_weight=self.config["geo_weight"],
                quality_weight=self.config["quality_weight"]
            )

            mode = (
                "hybrid"
                if personalized.all()
                else "hybrid_mixed"
            )

        scored["raw_ml_score"] = raw
        scored["ml_score"] = ml
        scored["geo_score"] = geo
        scored["quality_score"] = quality
        scored["hybrid_score"] = final
        scored["personalized"] = personalized
        scored["ranking_mode"] = mode

        if not np.isfinite(final).all():
            raise ValueError("Invalid final scores")

        if not np.all((final >= 0) & (final <= 1)):
            raise ValueError("Score outside [0, 1]")

        return scored.sort_values(
            ["hybrid_score", "professional_id"],
            ascending=[False, True]
        ).reset_index(drop=True)

    def recommend(
        self,
        client_id,
        category_id,
        latitude,
        longitude,
        search_radius_km=DEFAULT_SEARCH_RADIUS_KM,
        limit=DEFAULT_TOP_K,
        as_of=None
    ):

        candidates, metadata = self.service.get_candidates(
            client_id=client_id,
            category_id=category_id,
            latitude=latitude,
            longitude=longitude,
            search_radius_km=search_radius_km,
            limit=limit,
            as_of=as_of
        )

        metadata = dict(metadata)

        client_id = metadata["client_id"]

        if candidates.empty:
            metadata.update({
                "ranking_mode": "no_candidates",
                "returned_count": 0,
                "known_client": (
                    client_id in self.user_mapping
                )
            })

            return {
                "metadata": metadata,
                "recommendations": []
            }

        scored = self.score_candidates(
            candidates,
            client_id
        )

        top = scored.head(limit).copy()

        recommendations = []

        for rank, row in enumerate(
            top.itertuples(index=False),
            start=1
        ):

            recommendations.append({
                "rank": rank,
                "professional_id": row.professional_id,
                "name": row.name,
                "category_id": row.category_id,
                "city": row.city,
                "distance_km": float(row.distance_km),
                "service_radius_km": float(
                    row.service_radius_km
                ),
                "avg_rating": float(row.avg_rating),
                "raw_ml_score": (
                    float(row.raw_ml_score)
                    if np.isfinite(row.raw_ml_score)
                    else None
                ),
                "ml_score": float(row.ml_score),
                "geo_score": float(row.geo_score),
                "quality_score": float(row.quality_score),
                "hybrid_score": float(row.hybrid_score),
                "personalized": bool(row.personalized)
            })

        metadata.update({
            "ranking_mode": scored["ranking_mode"].iloc[0],
            "known_client": client_id in self.user_mapping,
            "returned_count": len(recommendations),
            "experiment_id": self.config["experiment_id"],
            "model_experiment": self.config[
                "lightfm_experiment"
            ]
        })

        return {
            "metadata": metadata,
            "recommendations": recommendations
        }


def main():

    ranker = HybridRanker()

    for client in ["C0001", "NEW_CLIENT_001"]:

        result = ranker.recommend(
            client_id=client,
            category_id="CAT001",
            latitude=36.8065,
            longitude=10.1815,
            search_radius_km=15.0,
            limit=5,
            as_of="2026-11-22"
        )

        print(f"\n========== {client} ==========")

        print(
            json.dumps(
                result,
                indent=4,
                ensure_ascii=False,
                allow_nan=False
            )
        )


if __name__ == "__main__":
    main()

