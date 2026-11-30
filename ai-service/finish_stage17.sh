#!/usr/bin/env bash

set -euo pipefail

cd "$(dirname "$0")"

echo "=========================================="
echo "HOMEFIX - FINAL STAGE 17"
echo "=========================================="

echo
echo "=== 1. Verify existing V4 artifacts ==="

sha256sum --check --quiet \
    evaluation/v4/training_checksums.sha256

echo "Existing V4 artifacts preserved"

echo
echo "=== 2. Check output directories ==="

test ! -e evaluation/v4/validation
test ! -e evaluation/v4/final
test ! -e models/v4/final
test ! -e evaluation/v4/stage17_report.json
test ! -e evaluation/v4/stage17_checksums.sha256

echo
echo "=== 3. Syntax validation ==="

python -m py_compile \
    ranker_v4.py \
    evaluate_v4.py \
    train_final_v4.py \
    evaluate_final_v4.py \
    test_ranker_v4.py

echo
echo "=== 4. All regression and V4 tests ==="

python -m unittest discover -p 'test_*.py' -q

echo
echo "=== 5. Validation and policy selection ==="

python evaluate_v4.py

echo
echo "=== 6. Final model training ==="

python train_final_v4.py

echo
echo "=== 7. Lock model before test ==="

find models/v4/final -type f -print0 \
    | sort -z \
    | xargs -0 sha256sum \
    > evaluation/v4/final_model_lock.sha256

sha256sum --check --quiet \
    evaluation/v4/final_model_lock.sha256

echo
echo "=== 8. Final test evaluation ==="

python evaluate_final_v4.py

echo
echo "=== 9. Verify final model unchanged ==="

sha256sum --check --quiet \
    evaluation/v4/final_model_lock.sha256

echo
echo "=== 10. Verify previous versions ==="

manifests=(
    evaluation/v2/v2_checksums.sha256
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
    evaluation/v4/training_checksums.sha256
)

for manifest in "${manifests[@]}"; do
    sha256sum --check --quiet "$manifest"
    echo "OK: $manifest"
done

echo
echo "=== 11. Stage 17 report ==="

python - <<'PY'
from pathlib import Path
import json
import pandas as pd

from ranker_v4 import read_json, RankerV4

base = Path("evaluation/v4")

training = read_json(
    Path("models/v4/final/training_report.json")
)

validation = read_json(
    base / "validation/locked_policy.json"
)

test = read_json(
    base / "final/test_report.json"
)

summary = pd.read_csv(
    base / "final/test_summary.csv"
)

general = summary.loc[
    (summary["scenario"] == "general")
    & (summary["k"] == 5)
]

hybrid = general.loc[
    general["method"] == "Hybrid"
].iloc[0]

geo = general.loc[
    general["method"] == "GeoQuality"
].iloc[0]

nearest = general.loc[
    general["method"] == "Nearest"
].iloc[0]

ranker = RankerV4(
    model_dir="models/v4/final",
    policy=validation["selected_genuine_hybrid"],
)

report = {
    "stage": 17,
    "status": "validated",
    "version": "V4",
    "completed_substeps": 5,
    "total_substeps": 5,
    "synthetic": True,
    "source": "PostgreSQL",
    "database_ids_used": True,
    "training_events": training["training_events"],
    "training_clients": len(ranker.users),
    "training_professionals": len(ranker.items),
    "test_events": test["test_geolocated_events"],
    "selected_policy": ranker.policy,
    "hybrid_ndcg_at_5": float(hybrid["ndcg"]),
    "hybrid_recall_at_5": float(hybrid["recall"]),
    "geo_quality_ndcg_at_5": float(geo["ndcg"]),
    "nearest_ndcg_at_5": float(nearest["ndcg"]),
    "hybrid_vs_geo_quality_ndcg_difference": float(
        hybrid["ndcg"] - geo["ndcg"]
    ),
    "test_used_for_training": False,
    "test_used_for_selection": False,
    "previous_versions_verified": True,
    "v2_integrity_reference_recreated": True,
    "fastapi_integration_completed": False,
    "ready_for_stage18": True,
    "roadmap_completed": 17,
    "roadmap_total": 19,
    "limitations": [
        "Synthetic data derived from V3",
        "No independent external evaluation dataset",
        "Favorites lack intervention coordinates",
        "Historical catalog reconstructed from seed snapshot",
        "Current business flags treated as historical constants",
        "Original V2 integrity reference unavailable",
        "No live HTTP or database latency measured",
        "Production model selection requires separate evidence",
    ],
}

with (
    base / "stage17_report.json"
).open("x", encoding="utf-8") as file:
    json.dump(report, file, indent=2)

print(json.dumps(report, indent=2))
PY

echo
echo "=== 12. Protect final artifacts ==="

{
    find \
        models/v4/final \
        evaluation/v4/validation \
        evaluation/v4/final \
        -type f -print0

    printf '%s\0' \
        ranker_v4.py \
        evaluate_v4.py \
        train_final_v4.py \
        evaluate_final_v4.py \
        test_ranker_v4.py \
        finish_stage17.sh \
        evaluation/v4/stage17_report.json \
        evaluation/v4/final_model_lock.sha256

} | sort -z | xargs -0 sha256sum \
    > evaluation/v4/stage17_checksums.sha256

sha256sum --check --quiet \
    evaluation/v4/stage17_checksums.sha256

echo
echo "=========================================="
echo "STAGE 17 COMPLETED"
echo "READY FOR STAGE 18"
echo "=========================================="
