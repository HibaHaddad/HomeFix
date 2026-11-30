
#!/usr/bin/env bash

set -euo pipefail

cd "$(dirname "$0")"

echo "========== HOMEFIX - STAGE 13 =========="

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
}

echo "========== 1. PREVIOUS ARTIFACTS =========="

verify_previous_artifacts

if [ -e evaluation/v3/cold_start ]; then

    echo "Cold Start output already exists."

    echo "Inspect the existing files before restarting."

    exit 1

fi

echo "========== 2. COMPILE =========="

python -m py_compile \
    prepare_cold_start_v3.py \
    cold_start_ranker.py \
    tune_cold_start_v3.py \
    test_cold_start_ranker.py \
    finalize_stage13.py

echo "========== 3. COLD START SIMULATIONS =========="

python prepare_cold_start_v3.py

echo "========== 4. POLICY OPTIMIZATION =========="

python tune_cold_start_v3.py

echo "========== 5. DEMONSTRATION =========="

python cold_start_ranker.py

echo "========== 6. TESTS AND FINAL VALIDATION =========="

python finalize_stage13.py

echo "========== 7. NON-REGRESSION =========="

verify_previous_artifacts

echo "========== 8. NEW CHECKSUMS =========="

sha256sum \
    evaluation/v3/cold_start/*.csv \
    evaluation/v3/cold_start/*.json \
    evaluation/v3/cold_start/*.jsonl \
    prepare_cold_start_v3.py \
    cold_start_ranker.py \
    tune_cold_start_v3.py \
    test_cold_start_ranker.py \
    finalize_stage13.py \
    finish_stage13.sh \
    > evaluation/v3/stage13_checksums.sha256

sha256sum -c \
    evaluation/v3/stage13_checksums.sha256

echo "========== STAGE 13 COMPLETED =========="

