
#!/usr/bin/env bash

set -euo pipefail

cd "$(dirname "$0")"

echo "========== HOMEFIX - STAGE 12 =========="

verify_previous_artifacts() {

    sha256sum -c /tmp/homefix_v2_checksums.sha256

    sha256sum -c evaluation/v3/dataset_checksums.sha256

    sha256sum -c evaluation/v3/split_checksums.sha256

    sha256sum -c evaluation/v3/preprocess_checksums.sha256

    sha256sum -c models/v3/development/matrix_checksums.sha256

    sha256sum -c \
      models/v3/development/baseline/training_checksums.sha256

    sha256sum -c \
      evaluation/v3/validation_baseline/validation_checksums.sha256

    sha256sum -c \
      evaluation/v3/hyperparameter_tuning/tuning_checksums.sha256
}

echo "========== 1. INTEGRITY CHECK =========="

verify_previous_artifacts

echo "========== 2. COMPILE =========="

python -m py_compile \
  tune_hybrid_v3.py \
  hybrid_ranker.py \
  test_hybrid_ranker.py \
  finalize_stage12.py

echo "========== 3. HYBRID TUNING =========="

if [ ! -d evaluation/v3/hybrid_tuning ]; then

    python tune_hybrid_v3.py

else

    echo "Tuning directory already exists."

    test -f evaluation/v3/hybrid_tuning/hybrid_config.json

    test -f evaluation/v3/hybrid_tuning/hybrid_tuning_report.json

    test -f evaluation/v3/hybrid_tuning/hybrid_leaderboard.csv

fi

echo "========== 4. HYBRID DEMONSTRATION =========="

python hybrid_ranker.py

echo "========== 5. FINAL VALIDATION =========="

python finalize_stage12.py

echo "========== 6. NON-REGRESSION =========="

verify_previous_artifacts

echo "========== 7. NEW CHECKSUMS =========="

sha256sum \
  evaluation/v3/scoring_analysis/*.csv \
  evaluation/v3/scoring_analysis/*.json \
  evaluation/v3/hybrid_tuning/*.csv \
  evaluation/v3/hybrid_tuning/*.json \
  evaluation/v3/stage12_final/*.csv \
  evaluation/v3/stage12_final/*.json \
  scoring_utils.py \
  hybrid_ranker.py \
  tune_hybrid_v3.py \
  test_hybrid_ranker.py \
  finalize_stage12.py \
  finish_stage12.sh \
  > evaluation/v3/stage12_final/stage12_checksums.sha256

sha256sum -c \
  evaluation/v3/stage12_final/stage12_checksums.sha256

echo "========== STAGE 12 COMPLETED =========="

