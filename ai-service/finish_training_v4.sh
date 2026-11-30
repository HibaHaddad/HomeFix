#!/usr/bin/env bash

set -euo pipefail

cd "$(dirname "$0")"

echo "=========================================="
echo "HOMEFIX V4 - POSTGRESQL ML PIPELINE"
echo "=========================================="

echo
echo "=== 1. Environment ==="

python --version

python -c "import lightfm, numpy, pandas, scipy; print('ML environment OK')"

echo
echo "=== 2. Verify PostgreSQL export ==="

test -f data/v4/postgresql_export_v4.json
test -f evaluation/v4/extraction_report.json

echo
echo "=== 3. Python syntax ==="

python -m py_compile \
    preprocess_v4.py \
    train_model_v4.py

echo
echo "=== 4. Preprocessing ==="

python preprocess_v4.py

echo
echo "=== 5. Train LightFM V4 ==="

python train_model_v4.py

echo
echo "=== 6. Existing regression tests ==="

python -m unittest discover -p 'test_*.py' -q

echo
echo "=== 7. Preserve previous versions ==="

manifests=(
    /tmp/homefix_v2_checksums.sha256
    evaluation/v3/dataset_checksums.sha256
    evaluation/v3/split_checksums.sha256
    evaluation/v3/preprocess_checksums.sha256
    models/v3/development/matrix_checksums.sha256
    models/v3/development/baseline/training_checksums.sha256
    evaluation/v3/validation_baseline/validation_checksums.sha256
    evaluation/v3/hyperparameter_tuning/tuning_checksums.sha256
    evaluation/v3/stage12_final/stage12_checksums.sha256
    evaluation/v3/stage13_checksums.sha256
    evaluation/v3/stage14_checksums.sha256
    evaluation/v3/stage15_checksums.sha256
)

for manifest in "${manifests[@]}"; do
    sha256sum --check --quiet "$manifest"
done

echo "Previous V2/V3 artifacts preserved"

echo
echo "=== 8. V4 checksums ==="

{
    find data/v4 evaluation/v4 models/v4/development \
        -type f \
        ! -name '*.sha256' \
        -print0

    printf '%s\0' \
        prepare_seed_v4.py \
        preprocess_v4.py \
        train_model_v4.py \
        finish_training_v4.sh \
        ../scripts/seed-recommendation-v4.mjs \
        ../scripts/export-recommendation-v4.mjs

} | sort -z | xargs -0 sha256sum \
    > evaluation/v4/training_checksums.sha256

sha256sum --check --quiet \
    evaluation/v4/training_checksums.sha256

echo
echo "=========================================="
echo "STAGES 17.3 AND 17.4 COMPLETED"
echo "=========================================="
