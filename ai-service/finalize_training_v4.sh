#!/usr/bin/env bash

set -euo pipefail

cd "$(dirname "$0")"

echo "=========================================="
echo "HOMEFIX V4 - FINALIZE TRAINING"
echo "=========================================="

echo
echo "=== 1. Verify V3 historical artifacts ==="

manifests=(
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
    echo "OK: $manifest"
done

echo
echo "=== 2. Permanent V2 integrity reference ==="

mkdir -p evaluation/v2

V2_MANIFEST="evaluation/v2/v2_checksums.sha256"

v2_files=(
    data/v2/categories_v2.csv
    data/v2/clients_v2.csv
    data/v2/interactions_v2.csv
    data/v2/processed_interactions.csv
    data/v2/professionals_v2.csv
    models/lightfm_dataset.pkl
    models/lightfm_model.pkl
)

if [ -f "$V2_MANIFEST" ]; then

    sha256sum --check "$V2_MANIFEST"

elif [ -f /tmp/homefix_v2_checksums.sha256 ]; then

    sha256sum --check /tmp/homefix_v2_checksums.sha256

    cp /tmp/homefix_v2_checksums.sha256 "$V2_MANIFEST"

else

    echo "Original temporary V2 manifest unavailable."
    echo "Creating a new permanent integrity reference."

    for file in "${v2_files[@]}"; do
        test -s "$file"
    done

    sha256sum "${v2_files[@]}" > "$V2_MANIFEST"

    python - <<'PY'
import json
from pathlib import Path
from datetime import datetime, timezone

report = {
    "version": "V2",
    "status": "integrity_reference_recreated",
    "original_manifest_available": False,
    "original_hashes_verified_in_current_run": False,
    "new_reference_created": True,
    "files_count": 7,
    "reason": "Original temporary manifest unavailable",
    "created_at": datetime.now(timezone.utc).isoformat(),
}

path = Path("evaluation/v2/integrity_reference_report.json")

with path.open("x", encoding="utf-8") as file:
    json.dump(report, file, indent=2)

print(json.dumps(report, indent=2))
PY

fi

sha256sum --check "$V2_MANIFEST"

echo
echo "=== 3. Validate existing V4 artifacts ==="

python - <<'PY'
from pathlib import Path
import hashlib
import json
import pickle

import numpy as np
from scipy.sparse import load_npz


def sha256(path):
    return path_sha(path)


def path_sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


evaluation = Path("evaluation/v4")
models = Path("models/v4/development")

extraction = read_json(
    evaluation / "extraction_report.json"
)

preprocessing = read_json(
    evaluation / "preprocessing_report.json"
)

training = read_json(
    models / "training_report.json"
)

assert extraction["status"] == "extraction_validated"

assert preprocessing["status"] == "preprocessing_validated"

assert training["status"] == "development_model_trained"

assert sha256(
    Path("data/v4/postgresql_export_v4.json")
) == extraction["export_sha256"]

for filename, expected in preprocessing["output_sha256"].items():

    assert sha256(Path(filename)) == expected, filename

    print("OK:", filename)

for filename, expected in training["artifact_sha256"].items():

    assert sha256(models / filename) == expected, filename

    print("OK:", filename)

assert training["test_used_for_training"] is False

assert training["test_evaluated"] is False

assert training["validation_used_for_training"] is False

interactions = load_npz(
    models / "train_interactions.npz"
).tocoo()

weights = load_npz(
    models / "train_weights.npz"
).tocoo()

assert interactions.shape == (475, 138)

assert interactions.nnz == 3648

assert weights.nnz == 3648

assert np.isclose(weights.data.sum(), 11835.0)

assert np.array_equal(interactions.row, weights.row)

assert np.array_equal(interactions.col, weights.col)

with (models / "lightfm_model_v4.pkl").open("rb") as file:
    model = pickle.load(file)

users = np.repeat(
    np.arange(475, dtype=np.int32), 138
)

items = np.tile(
    np.arange(138, dtype=np.int32), 475
)

scores = model.predict(
    users,
    items,
    num_threads=1,
)

assert len(scores) == 65550

assert np.isfinite(scores).all()

print("Matrix shape:", interactions.shape)
print("Matrix pairs:", interactions.nnz)
print("Total weight:", weights.data.sum())
print("Finite predictions:", len(scores))

print("EXISTING V4 MODEL VALIDATED")
PY

echo
echo "=== 4. Regression tests ==="

python -m unittest discover -p 'test_*.py' -q

echo
echo "=== 5. Permanent V4 checksums ==="

test ! -e evaluation/v4/training_checksums.sha256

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
        finalize_training_v4.sh \
        ../scripts/seed-recommendation-v4.mjs \
        ../scripts/export-recommendation-v4.mjs

} | sort -z | xargs -0 sha256sum \
    > evaluation/v4/training_checksums.sha256

sha256sum --check \
    evaluation/v4/training_checksums.sha256

echo
echo "=== 6. Final summary ==="

echo "V3 protected files:"
cat "${manifests[@]}" | wc -l

echo "V2 permanent reference files:"
wc -l < "$V2_MANIFEST"

echo "V4 protected files:"
wc -l < evaluation/v4/training_checksums.sha256

echo
echo "=========================================="
echo "STAGES 17.3 AND 17.4 COMPLETED"
echo "READY FOR STAGE 17.5"
echo "=========================================="
