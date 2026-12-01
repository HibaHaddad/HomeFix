
#!/usr/bin/env bash

set -euo pipefail

cd "$(dirname "$0")"

echo "========== HOMEFIX - STAGE 15 =========="

verify_previous_artifacts() {

    sha256sum -c \
        /tmp/homefix_v2_checksums.sha256

    sha256sum -c \
        evaluation/v3/dataset_checksums.sha256

    sha256sum -c \
        evaluation/v3/split_checksums.sha256

    sha256sum -c \
        evaluation/v3/preprocess_checksums.sha256

    sha256sum -c \
        models/v3/development/matrix_checksums.sha256

    sha256sum -c \
        models/v3/development/baseline/training_checksums.sha256

    sha256sum -c \
        evaluation/v3/validation_baseline/validation_checksums.sha256

    sha256sum -c \
        evaluation/v3/hyperparameter_tuning/tuning_checksums.sha256

    sha256sum -c \
        evaluation/v3/stage12_final/stage12_checksums.sha256

    sha256sum -c \
        evaluation/v3/stage13_checksums.sha256

    sha256sum -c \
        evaluation/v3/stage14_checksums.sha256
}

echo "========== 1. PREVIOUS ARTIFACTS =========="

verify_previous_artifacts

for folder in \
    models/v3/final \
    evaluation/v3/final
do

    if [ -e "$folder" ]; then

        echo "Output already exists: $folder"

        echo "Inspect existing results before restarting."

        exit 1

    fi

done

echo "========== 2. COMPILE =========="

python -m py_compile \
    prepare_final_data_v3.py \
    train_final_models_v3.py \
    final_ranker.py \
    evaluate_final_v3.py \
    analyze_final_results.py \
    test_final_ranker.py \
    finalize_stage15.py

echo "========== 3. FINAL DATA PREPARATION =========="

python prepare_final_data_v3.py

echo "========== 4. FINAL MODEL TRAINING =========="

python train_final_models_v3.py

echo "========== 5. DEMONSTRATION =========="

python final_ranker.py

echo "========== 6. PRE-TEST REGRESSION SUITE =========="

python - <<'PY'
import json
import unittest

from pathlib import Path

modules = [
    "test_geo_utils",
    "test_geo_filter",
    "test_candidate_service",
    "test_scoring_utils",
    "test_hybrid_ranker",
    "test_cold_start_ranker",
    "test_feature_ranker",
    "test_final_ranker"
]

suite = (
    unittest.defaultTestLoader
    .loadTestsFromNames(modules)
)

result = unittest.TextTestRunner(
    verbosity=2
).run(suite)

report = {
    "executed": result.testsRun,
    "failures": len(result.failures),
    "errors": len(result.errors),
    "skipped": len(result.skipped),
    "expected_failures": len(
        result.expectedFailures
    ),
    "unexpected_successes": len(
        result.unexpectedSuccesses
    )
}

path = Path(
    "evaluation/v3/final/test_report.json"
)

with path.open("x") as file:

    json.dump(report, file, indent=2)

if (
    not result.wasSuccessful()
    or result.testsRun < 190
    or result.skipped
    or result.expectedFailures
    or result.unexpectedSuccesses
):

    raise SystemExit(
        "Regression tests failed. Test evaluation blocked."
    )

print("All regression tests passed.")
PY

echo "========== 7. LOCK FINAL MODELS =========="

find models/v3/final \
    -type f -print0 \
    | sort -z \
    | xargs -0 sha256sum \
    > evaluation/v3/final/model_lock.sha256

sha256sum \
    evaluation/v3/final/locked_protocol.json \
    evaluation/v3/final/development_interactions.csv \
    evaluation/v3/final/development_processed.csv \
    >> evaluation/v3/final/model_lock.sha256

sha256sum -c \
    evaluation/v3/final/model_lock.sha256

echo "========== 8. INDEPENDENT TEST EVALUATION =========="

python evaluate_final_v3.py

echo "========== 9. STATISTICAL ANALYSIS =========="

python analyze_final_results.py

echo "========== 10. FINAL VALIDATION =========="

python finalize_stage15.py

echo "========== 11. NON-REGRESSION =========="

verify_previous_artifacts

sha256sum -c \
    evaluation/v3/final/model_lock.sha256

echo "========== 12. FINAL CHECKSUMS =========="

find \
    models/v3/final \
    evaluation/v3/final \
    -type f -print0 \
    | sort -z \
    | xargs -0 sha256sum \
    > evaluation/v3/stage15_checksums.sha256

sha256sum \
    prepare_final_data_v3.py \
    train_final_models_v3.py \
    final_ranker.py \
    evaluate_final_v3.py \
    analyze_final_results.py \
    test_final_ranker.py \
    finalize_stage15.py \
    finish_stage15.sh \
    >> evaluation/v3/stage15_checksums.sha256

sha256sum -c \
    evaluation/v3/stage15_checksums.sha256

echo "========== STAGE 15 COMPLETED =========="

