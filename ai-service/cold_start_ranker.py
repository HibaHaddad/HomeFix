
"""
HomeFix V3 - Stage 13
Advanced Cold Start recommendation policy.
"""

import json

from pathlib import Path

import numpy as np

from hybrid_ranker import HybridRanker

from scoring_utils import (
    normalize_ml_scores,
    compute_geo_scores,
    combine_scores
)


BASE = Path(__file__).resolve().parent

OUT = BASE / "evaluation/v3/cold_start"


def policy_scores(
    raw,
    distance,
    quality,
    known_client,
    config,
    policy
):

    raw = np.asarray(raw, dtype=float)

    distance = np.asarray(distance, dtype=float)

    quality = np.asarray(quality, dtype=float)

    if not (
        raw.shape == distance.shape == quality.shape
    ) or raw.ndim != 1:

        raise ValueError("Incompatible score arrays")

    if (
        np.isinf(raw).any()
        or not np.isfinite(distance).all()
        or not np.isfinite(quality).all()
        or (distance < 0).any()
        or ((quality < 0) | (quality > 1)).any()
    ):

        raise ValueError("Invalid scores")

    known = np.isfinite(raw) & bool(known_client)

    geo_weight = float(policy["cold_geo_weight"])

    tau = float(policy["cold_tau_km"])

    neutral = float(policy["unknown_ml_score"])

    strategy = policy["mixed_strategy"]

    if (
        not 0 <= geo_weight <= 1
        or not 0 <= neutral <= 1
        or not np.isfinite(tau)
        or tau <= 0
        or strategy not in ("neutral", "fallback_all")
    ):

        raise ValueError("Invalid cold policy")

    ml = np.full(len(raw), neutral, dtype=float)

    if known.any():

        ml[known] = normalize_ml_scores(raw[known])

    fallback = (
        not known.any()
        or (
            not known.all()
            and strategy == "fallback_all"
        )
    )

    if fallback:

        geo = compute_geo_scores(
            distance,
            tau_km=tau
        )

        final = combine_scores(
            ml,
            geo,
            quality,
            ml_weight=0.0,
            geo_weight=geo_weight,
            quality_weight=1.0 - geo_weight
        )

        mode = (
            "cold_start"
            if not known.any()
            else "mixed_fallback"
        )

    else:

        geo = compute_geo_scores(
            distance,
            tau_km=config["geo_tau_km"]
        )

        final = combine_scores(
            ml,
            geo,
            quality,
            ml_weight=config["ml_weight"],
            geo_weight=config["geo_weight"],
            quality_weight=config["quality_weight"]
        )

        mode = (
            "hybrid"
            if known.all()
            else "hybrid_mixed"
        )

    personalized = known & (not fallback)

    return ml, geo, final, personalized, mode


class ColdStartRanker(HybridRanker):

    def __init__(self, *args, policy=None, **kwargs):

        super().__init__(*args, **kwargs)

        self.policy = (
            dict(policy)
            if policy is not None
            else json.loads(
                (OUT / "cold_policy.json").read_text()
            )
        )

        # Validate the policy during initialization.

        policy_scores(
            [np.nan],
            [0.0],
            [0.8],
            False,
            self.config,
            self.policy
        )

    def score_candidates(self, candidates, client_id):

        scored = super().score_candidates(
            candidates,
            client_id
        )

        if scored.empty:

            return scored

        if scored["ranking_mode"].iloc[0] == "hybrid":

            # Preserve the validated stage 12 ranking.

            return scored

        ml, geo, final, personalized, mode = (
            policy_scores(
                scored["raw_ml_score"],
                scored["distance_km"],
                scored["quality_score"],
                client_id in self.user_mapping,
                self.config,
                self.policy
            )
        )

        scored["ml_score"] = ml

        scored["geo_score"] = geo

        scored["hybrid_score"] = final

        scored["personalized"] = personalized

        scored["ranking_mode"] = mode

        return scored.sort_values(
            ["hybrid_score", "professional_id"],
            ascending=[False, True]
        ).reset_index(drop=True)


def main():

    ranker = ColdStartRanker()

    for client in ("C0001", "NEW_STAGE13"):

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

