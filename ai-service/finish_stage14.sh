
#!/usr/bin/env bash

set -euo pipefail

cd "$(dirname "$0")"

echo "========== HOMEFIX - STAGE 14 =========="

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
}

echo "========== 1. PREVIOUS ARTIFACTS =========="

verify_previous_artifacts

for folder in \
    models/v3/development/features \
    evaluation/v3/feature_evaluation
do

    if [ -e "$folder" ]; then

        echo "Output already exists: $folder"

        echo "Inspect existing results before restarting."

        exit 1

    fi

done

echo "========== 2. COMPILE =========="

python -m py_compile \
    build_features_v3.py \
    train_feature_model_v3.py \
    feature_ranker.py \
    evaluate_feature_model_v3.py \
    evaluate_feature_cold_start.py \
    test_feature_ranker.py \
    finalize_stage14.py

echo "========== 3. FEATURE ENGINEERING =========="

python build_features_v3.py

echo "========== 4. MODEL TRAINING =========="

python train_feature_model_v3.py

echo "========== 5. VALIDATION COMPARISON =========="

python evaluate_feature_model_v3.py

echo "========== 6. COLD START BENCHMARK =========="

python evaluate_feature_cold_start.py

echo "========== 7. DEMONSTRATION =========="

python feature_ranker.py

echo "========== 8. TESTS AND SELECTION =========="

python finalize_stage14.py

echo "========== 9. NON-REGRESSION =========="

verify_previous_artifacts

echo "========== 10. NEW CHECKSUMS =========="

find \
    models/v3/development/features \
    evaluation/v3/feature_evaluation \
    -type f -print0 \
    | sort -z \
    | xargs -0 sha256sum \
    > evaluation/v3/stage14_checksums.sha256

sha256sum \
    build_features_v3.py \
    train_feature_model_v3.py \
    feature_ranker.py \
    evaluate_feature_model_v3.py \
    evaluate_feature_cold_start.py \
    test_feature_ranker.py \
    finalize_stage14.py \
    finish_stage14.sh \
    >> evaluation/v3/stage14_checksums.sha256

sha256sum -c \
    evaluation/v3/stage14_checksums.sha256

echo "========== STAGE 14 COMPLETED =========="

