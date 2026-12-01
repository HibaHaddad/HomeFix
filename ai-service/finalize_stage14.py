
import json
import unittest

from datetime import datetime, timezone

import numpy as np
import pandas as pd

from build_features_v3 import (
    EVAL,
    sha
)


OUT = EVAL / "feature_evaluation"


def main():

    destination = OUT / "stage14_report.json"

    if destination.exists():
        raise FileExistsError(destination)

    modules = [
        "test_geo_utils",
        "test_geo_filter",
        "test_candidate_service",
        "test_scoring_utils",
        "test_hybrid_ranker",
        "test_cold_start_ranker",
        "test_feature_ranker"
    ]

    suite = (
        unittest.defaultTestLoader
        .loadTestsFromNames(modules)
    )

    result = unittest.TextTestRunner(
        verbosity=1
    ).run(suite)

    assert result.wasSuccessful()

    assert result.testsRun >= 170

    assert not result.skipped

    assert not result.expectedFailures

    assert not result.unexpectedSuccesses

    evaluation = json.loads(
        (OUT / "evaluation_report.json").read_text()
    )

    assert evaluation["test_evaluated"] is False

    for filename, digest in (
        evaluation["artifact_sha256"].items()
    ):

        assert sha(OUT / filename) == digest

    summary = pd.read_csv(
        OUT / "validation_summary.csv"
    )

    cold = pd.read_csv(
        OUT / "cold_feature_global.csv"
    )

    cold_segments = pd.read_csv(
        OUT / "cold_feature_summary.csv"
    )

    general = summary[
        summary["mode"].eq("general")
        & summary.k.eq(5)
    ]

    assert general.events.eq(1859).all()

    assert cold.events.eq(5577).all()

    for frame, column in (
        (general, "ndcg"),
        (cold, "ndcg_at_5")
    ):

        assert np.isfinite(frame[column]).all()

        assert frame[column].between(0, 1).all()

    # Verify that the stage 13 benchmark is reproduced.

    previous = pd.read_csv(
        EVAL / "cold_start/cold_global_summary.csv"
    )

    old_reference = previous[
        previous.method.eq("stage13")
    ].iloc[0]

    old_cold = cold[
        cold.method.eq("Stage13")
    ].iloc[0]

    np.testing.assert_allclose(
        old_cold.ndcg_at_5,
        old_reference.ndcg_at_5,
        atol=1e-8,
        rtol=0
    )

    old_general = float(
        general.loc[
            general.method.eq("Stage13"),
            "ndcg"
        ].iloc[0]
    )

    new_general = float(
        general.loc[
            general.method.eq("M3_Hybrid"),
            "ndcg"
        ].iloc[0]
    )

    old_cold_ndcg = float(
        old_cold.ndcg_at_5
    )

    new_cold_ndcg = float(
        cold.loc[
            cold.method.eq("M3_Features"),
            "ndcg_at_5"
        ].iloc[0]
    )

    # Conservative model selection:
    # only promote the fully evaluated feature model.

    selected = (
        "M3_Hybrid"
        if (
            new_general > old_general
            and new_cold_ndcg > old_cold_ndcg
        )
        else "Stage13"
    )

    selection = {
        "selected_method": selected,
        "selection_split": "validation",
        "selection_rule": (
            "M3 must improve general and simulated "
            "cold start NDCG@5"
        ),
        "general_stage13_ndcg": old_general,
        "general_m3_ndcg": new_general,
        "general_difference": (
            new_general - old_general
        ),
        "cold_stage13_ndcg": old_cold_ndcg,
        "cold_m3_ndcg": new_cold_ndcg,
        "cold_difference": (
            new_cold_ndcg - old_cold_ndcg
        ),
        "test_evaluated": False
    }

    (OUT / "locked_feature_selection.json").write_text(
        json.dumps(selection, indent=2)
    )

    report = {
        "version": "V3",
        "stage": "14",
        "status": "validated",
        "validated_at_utc": datetime.now(
            timezone.utc
        ).isoformat(),
        "synthetic_data": True,
        "architectures_evaluated": 4,
        "experimental_cold_models": 3,
        "validation_events": 1859,
        "cold_simulation_contexts": 5577,
        "tests": {
            "executed": result.testsRun,
            "failures": len(result.failures),
            "errors": len(result.errors),
            "skipped": len(result.skipped)
        },
        "stage13_benchmark_reproduced": True,
        "selection": selection,
        "cold_segment_results": (
            cold_segments.to_dict(orient="records")
        ),
        "validation_used_for_training": False,
        "test_used_for_training": False,
        "test_evaluated": False,
        "ready_for_stage15": True,
        "limitations": [
            "Synthetic data only",
            "Fixed feature discretization",
            "EXP020 hyperparameters reused",
            "Feature-specific hyperparameters not tuned",
            "Cold simulations reuse validation events",
            "Only M3 evaluated in cold simulations",
            "No independent final test",
            "Real profile availability not yet verified"
        ],
        "artifact_sha256": {
            p.name: sha(p)
            for p in OUT.iterdir()
            if p.is_file()
        }
    }

    destination.write_text(
        json.dumps(
            report,
            indent=2,
            allow_nan=False
        )
    )

    print("\n========== FINAL MODEL SELECTION ==========")

    print(json.dumps(selection, indent=2))

    print("\n========== STAGE 14 REPORT ==========")

    print(json.dumps(report, indent=2))

    print("\nStage 14 validated successfully.")


if __name__ == "__main__":
    main()

