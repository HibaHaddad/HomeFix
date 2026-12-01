#!/usr/bin/env bash

set -euo pipefail

cd "$(dirname "$0")"

echo "=========================================="
echo "HOMEFIX V4 - FASTAPI INTEGRATION"
echo "=========================================="

echo
echo "=== 1. Verify protected V4 artifacts ==="

sha256sum --check --quiet \
    evaluation/v4/training_checksums.sha256

sha256sum --check --quiet \
    evaluation/v4/stage17_checksums.sha256

sha256sum --check --quiet \
    evaluation/v4/final_model_lock.sha256

echo "V4 artifacts preserved"

echo
echo "=== 2. Dependency validation ==="

python -m pip check

echo
echo "=== 3. Syntax validation ==="

python -m py_compile \
    api_schemas_v4.py \
    api_v4.py \
    test_api_v4.py

echo
echo "=== 4. Ranker compatibility ==="

python - <<'PY'
import inspect

from ranker_v4 import RankerV4

signature = inspect.signature(
    RankerV4.recommend
)

print("Ranker signature:", signature)

required = {
    "radius",
    "limit",
    "as_of",
}

missing = required - set(
    signature.parameters
)

if missing:
    raise RuntimeError(
        f"Missing ranker parameters: {missing}"
    )

print("Ranker signature compatible")
PY

echo
echo "=== 5. FastAPI integration tests ==="

python -m unittest test_api_v4 -v

echo
echo "=== 6. Complete regression tests ==="

python -m unittest discover \
    -p 'test_*.py' -q

echo
echo "=== 7. Verify model unchanged ==="

sha256sum --check --quiet \
    evaluation/v4/stage17_checksums.sha256

sha256sum --check --quiet \
    evaluation/v4/final_model_lock.sha256

echo
echo "=========================================="
echo "FASTAPI V4 AUTOMATED TESTS COMPLETED"
echo "READY FOR LIVE HTTP VALIDATION"
echo "=========================================="
