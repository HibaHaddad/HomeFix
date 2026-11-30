
"""
HomeFix V3 - Stage 15
Independent final test evaluation.
"""

import hashlib
import time

import numpy as np
import pandas as pd

from candidate_service import CandidateService

from geo_utils import haversine

from evaluate_feature_model_v3 import metrics

from final_ranker import (
    FinalRanker,
    FinalFeatureRanker,
    build_final_hybrid,
    load_protocol
)

from prepare_final_data_v3 import (
    EVAL,
    FINAL_EVAL,
    read_json,
    write_json,
    require,
    sha
)


def load_test():

    split = read_json(
        EVAL / "split_report.json"
    )

    path = EVAL / "test_interactions.csv"

    require(
        sha(path) == split["output_sha256"][path.name],
        "Test integrity failure"
    )

    test = pd.read_csv(path)

    development = pd.read_csv(
        FINAL_EVAL / "development_interactions.csv"
    )

    require(
        len(test) == 2352,
        "Unexpected Test size"
    )

    require(
        test.interaction_id.is_unique,
        "Duplicate Test IDs"
    )

    require(
        test.weight.gt(0).all(),
        "Invalid Test weight"
    )

    require(
        np.isfinite(test.weight).all(),
        "Non-finite Test weight"
    )

    require(
        set(test.interaction_id).isdisjoint(
            development.interaction_id
        ),
        "Interaction leakage"
    )

    require(
        pd.to_datetime(
            development.interaction_date
        ).max()
        < pd.to_datetime(
            test.interaction_date
        ).min(),
        "Temporal leakage"
    )

    return test.sort_values(
        ["interaction_date", "interaction_id"]
    ).reset_index(drop=True)


def validate_candidates(candidates, event, radius):

    require(
        candidates.professional_id.is_unique,
        "Duplicate candidate"
    )

    require(
        candidates.approved.astype(str)
        .str.lower().eq("true").all(),
        "Unapproved professional"
    )

    require(
        candidates.category_id.eq(
            event.category_id
        ).all(),
        "Category violation"
    )

    require(
        (
            pd.to_datetime(candidates.registered_date)
            <= pd.Timestamp(event.interaction_date)
        ).all(),
        "Registration date violation"
    )

    require(
        candidates.distance_km.le(radius).all(),
        "Search radius violation"
    )

    require(
        (
            candidates.distance_km
            <= candidates.service_radius_km
        ).all(),
        "Professional radius violation"
    )

    distances = [
        haversine(
            event.service_latitude,
            event.service_longitude,
            row.latitude,
            row.longitude
        )
        for row in candidates.itertuples(index=False)
    ]

    np.testing.assert_allclose(
        distances,
        candidates.distance_km.to_numpy(),
        atol=1e-6,
        rtol=0
    )


def stable_seed(interaction_id, mode, repetition):

    value = (
        f"42|{interaction_id}|{mode}|{repetition}"
    )

    return int.from_bytes(
        hashlib.sha256(value.encode()).digest()[:8],
        byteorder="big"
    )


def segment_name(client_id, target, users, items):

    return (
        ("warm" if client_id in users else "cold")
        + "_"
        + ("warm" if target in items else "cold")
    )


def random_metrics(
    ids,
    target,
    distances,
    interaction_id,
    mode,
    k,
    repetitions
):

    results = []

    for repetition in range(repetitions):

        rng = np.random.default_rng(
            stable_seed(
                interaction_id,
                mode,
                repetition
            )
        )

        ranking = rng.permutation(ids).tolist()

        results.append(
            metrics(ranking, target, distances, k)
        )

    output = {}

    for key in results[0]:

        values = np.asarray(
            [row[key] for row in results],
            dtype=float
        )

        output[key] = (
            float(np.nanmean(values))
            if np.isfinite(values).any()
            else np.nan
        )

    return output


def main():

    destination = FINAL_EVAL / "test_details.csv"

    if destination.exists():

        raise FileExistsError(destination)

    protocol = load_protocol()

    preparation = read_json(
        FINAL_EVAL / "preparation_report.json"
    )

    for filename, digest in (
        preparation["artifact_sha256"].items()
    ):

        require(
            sha(FINAL_EVAL / filename) == digest,
            f"Development artifact changed: {filename}"
        )

    radius = protocol["search_radius_km"]

    development = pd.read_csv(
        FINAL_EVAL / "development_processed.csv"
    )

    history = development.groupby(
        "client_id"
    ).professional_id.apply(set).to_dict()

    popularity = development.groupby(
        "professional_id"
    ).total_weight.sum().to_dict()

    users = set(development.client_id)

    items = set(development.professional_id)

    service = CandidateService()

    selected = FinalRanker(service)

    hybrid = build_final_hybrid(service)

    feature_models = {
        name: FinalFeatureRanker(name, service)
        for name in ("M1", "M2", "M3")
    }

    # Test is opened only after loading the locked models.

    test = load_test()

    details = []

    contexts = []

    start = time.perf_counter()

    for number, event in enumerate(
        test.itertuples(index=False),
        start=1
    ):

        candidate_start = time.perf_counter()

        candidates, metadata = (
            service.get_candidates(
                client_id=event.client_id,
                category_id=event.category_id,
                latitude=float(event.service_latitude),
                longitude=float(event.service_longitude),
                search_radius_km=radius,
                limit=5,
                as_of=event.interaction_date
            )
        )

        candidate_ms = (
            time.perf_counter() - candidate_start
        ) * 1000

        require(
            not metadata["radius_expanded"],
            "Unexpected radius expansion"
        )

        validate_candidates(
            candidates,
            event,
            radius
        )

        segment = segment_name(
            event.client_id,
            event.professional_id,
            users,
            items
        )

        seen = history.get(event.client_id, set())

        for mode in ("general", "discovery"):

            if mode == "discovery":

                if event.professional_id in seen:
                    continue

                pool = candidates[
                    ~candidates.professional_id.isin(seen)
                ].copy()

            else:

                pool = candidates.copy()

            pool = pool.sort_values(
                "professional_id"
            ).reset_index(drop=True)

            ids = pool.professional_id.tolist()

            distances = dict(zip(
                ids,
                pool.distance_km
            ))

            eligible = event.professional_id in ids

            context = {
                "interaction_id": event.interaction_id,
                "client_id": event.client_id,
                "target_id": event.professional_id,
                "category_id": event.category_id,
                "mode": mode,
                "segment": segment,
                "candidate_count": len(pool),
                "target_eligible": eligible,
                "candidate_filter_ms": candidate_ms
            }

            contexts.append(context)

            rankings = {}

            times = {}

            coverages = {}

            ranking_modes = {}

            begin = time.perf_counter()

            rankings["Nearest"] = pool.sort_values(
                ["distance_km", "professional_id"]
            ).professional_id.tolist()

            times["Nearest"] = (
                time.perf_counter() - begin
            ) * 1000

            begin = time.perf_counter()

            rankings["Popularity"] = sorted(
                ids,
                key=lambda pid: (
                    -popularity.get(pid, 0),
                    pid
                )
            )

            times["Popularity"] = (
                time.perf_counter() - begin
            ) * 1000

            if pool.empty:

                for method in (
                    "LightFM_EXP020",
                    "HYB283",
                    "Stage13",
                    "M1_Hybrid",
                    "M2_Hybrid",
                    "M3_Hybrid"
                ):

                    rankings[method] = []

                    times[method] = 0.0

                    coverages[method] = np.nan

                    ranking_modes[method] = (
                        "no_candidates"
                    )

            else:

                begin = time.perf_counter()

                stage13 = selected.score_candidates(
                    pool,
                    event.client_id
                )

                times["Stage13"] = (
                    time.perf_counter() - begin
                ) * 1000

                rankings["Stage13"] = (
                    stage13.professional_id.tolist()
                )

                coverages["Stage13"] = float(
                    stage13.raw_ml_score.notna().mean()
                )

                ranking_modes["Stage13"] = str(
                    stage13.ranking_mode.iloc[0]
                )

                begin = time.perf_counter()

                # Reuse the raw collaborative predictions.

                raw_only = stage13.dropna(
                    subset=["raw_ml_score"]
                ).sort_values(
                    ["raw_ml_score", "professional_id"],
                    ascending=[False, True]
                )

                rankings["LightFM_EXP020"] = (
                    raw_only.professional_id.tolist()
                )

                times["LightFM_EXP020"] = np.nan

                coverages["LightFM_EXP020"] = (
                    coverages["Stage13"]
                )

                ranking_modes["LightFM_EXP020"] = (
                    "ml_only"
                )

                begin = time.perf_counter()

                scored = hybrid.score_candidates(
                    pool,
                    event.client_id
                )

                times["HYB283"] = (
                    time.perf_counter() - begin
                ) * 1000

                rankings["HYB283"] = (
                    scored.professional_id.tolist()
                )

                coverages["HYB283"] = float(
                    scored.raw_ml_score.notna().mean()
                )

                ranking_modes["HYB283"] = str(
                    scored.ranking_mode.iloc[0]
                )

                for name, ranker in (
                    feature_models.items()
                ):

                    method = f"{name}_Hybrid"

                    begin = time.perf_counter()

                    scored = ranker.score_candidates(
                        pool,
                        event.client_id
                    )

                    times[method] = (
                        time.perf_counter() - begin
                    ) * 1000

                    rankings[method] = (
                        scored.professional_id.tolist()
                    )

                    coverages[method] = float(
                        scored.raw_ml_score.notna().mean()
                    )

                    ranking_modes[method] = str(
                        scored.ranking_mode.iloc[0]
                    )

            for method, ranking in rankings.items():

                require(
                    len(ranking) == len(set(ranking)),
                    "Duplicate recommendation"
                )

                require(
                    set(ranking).issubset(ids),
                    "Ineligible recommendation"
                )

                if method != "LightFM_EXP020":

                    require(
                        set(ranking) == set(ids),
                        "Incomplete hybrid ranking"
                    )

                for k in protocol["k_values"]:

                    details.append({
                        **context,
                        "method": method,
                        "k": k,
                        "returned_count": min(
                            len(ranking),
                            k
                        ),
                        "ml_score_coverage": (
                            coverages.get(method, np.nan)
                        ),
                        "ranking_mode": (
                            ranking_modes.get(
                                method,
                                "baseline"
                            )
                        ),
                        "ranking_ms": times[method],
                        "top_k_ids": "|".join(
                            ranking[:k]
                        ),
                        **metrics(
                            ranking,
                            event.professional_id,
                            distances,
                            k
                        )
                    })

            for k in protocol["k_values"]:

                details.append({
                    **context,
                    "method": "Random",
                    "k": k,
                    "returned_count": min(len(ids), k),
                    "ml_score_coverage": np.nan,
                    "ranking_mode": "random_average",
                    "ranking_ms": np.nan,
                    "top_k_ids": "",
                    **random_metrics(
                        ids,
                        event.professional_id,
                        distances,
                        event.interaction_id,
                        mode,
                        k,
                        protocol["random_repetitions"]
                    )
                })

        if number % 250 == 0:

            print(
                f"Test evaluated: {number}/{len(test)}"
            )

    details = pd.DataFrame(details)

    contexts = pd.DataFrame(contexts)

    require(
        not contexts.duplicated(
            ["interaction_id", "mode"]
        ).any(),
        "Duplicate evaluation context"
    )

    require(
        not details.duplicated(
            ["interaction_id", "mode", "method", "k"]
        ).any(),
        "Duplicate metric row"
    )

    require(
        len(details)
        == len(contexts)
        * len(protocol["methods"])
        * len(protocol["k_values"]),
        "Unexpected metric row count"
    )

    require(
        set(details.method) == set(protocol["methods"]),
        "Missing evaluation method"
    )

    for column in (
        "precision",
        "recall",
        "ndcg",
        "mrr"
    ):

        require(
            np.isfinite(details[column]).all(),
            f"Non-finite metric: {column}"
        )

        require(
            details[column].between(0, 1).all(),
            f"Invalid metric: {column}"
        )

        require(
            details.loc[
                ~details.target_eligible,
                column
            ].eq(0).all(),
            "Ineligible target received credit"
        )

    details.to_csv(
        destination,
        index=False
    )

    contexts.to_csv(
        FINAL_EVAL / "test_contexts.csv",
        index=False
    )

    general = contexts[
        contexts["mode"].eq("general")
    ]

    require(
        len(general) == 2352,
        "Missing general contexts"
    )

    report = {
        "stage": "15.4",
        "test_events": len(test),
        "general_contexts": len(general),
        "discovery_contexts": int(
            contexts["mode"].eq("discovery").sum()
        ),
        "metric_rows": len(details),
        "methods": protocol["methods"],
        "segments": {
            name: int(count)
            for name, count in (
                general.segment.value_counts().items()
            )
        },
        "geo_violations": 0,
        "test_used_for_training": False,
        "test_used_for_selection": False,
        "test_evaluated": True,
        "duration_seconds": (
            time.perf_counter() - start
        ),
        "artifact_sha256": {
            name: sha(FINAL_EVAL / name)
            for name in (
                "test_details.csv",
                "test_contexts.csv"
            )
        }
    }

    write_json(
        FINAL_EVAL / "test_evaluation_report.json",
        report
    )

    print("\n========== FINAL TEST REPORT ==========")

    print(report)

    print("\nIndependent Test evaluation completed.")


if __name__ == "__main__":
    main()

