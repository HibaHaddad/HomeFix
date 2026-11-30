import hashlib
import json
import subprocess

from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parent
APP_ROOT = ROOT.parent

OUTPUT = ROOT / "evaluation/v4/stage18"
OUTPUT.mkdir(parents=True, exist_ok=True)


def sha256(path):
    return hashlib.sha256(
        path.read_bytes()
    ).hexdigest()


# Verify protected model artifacts.

manifests = [
    "evaluation/v4/training_checksums.sha256",
    "evaluation/v4/stage17_checksums.sha256",
    "evaluation/v4/final_model_lock.sha256",
]

integrity = {}

for manifest in manifests:
    subprocess.run(
        [
            "sha256sum",
            "--check",
            "--quiet",
            manifest,
        ],
        cwd=ROOT,
        check=True,
    )

    integrity[manifest] = True


# Record integration source fingerprints.

source_files = [
    "src/app/api/client/recommendations/route.ts",
    "src/app/lib/recommendation-service.ts",
    "src/app/lib/recommendation-rate-limit.ts",
    "src/app/lib/recommendation-privacy.ts",
    "src/lib/recommendation-contract.ts",
    "src/components/GeographicFields.tsx",
    "src/components/GeographicFields.module.css",
    "src/components/client/RecommendationPanel.tsx",
    "src/components/client/RecommendationPanel.module.css",
    "tests/recommendation-service.test.mjs",
    "tests/recommendation-hardening.test.mjs",
    "tests/geographic-validation.test.mjs",
]

source_hashes = {}

for relative in source_files:
    path = APP_ROOT / relative

    if not path.is_file():
        raise FileNotFoundError(path)

    source_hashes[relative] = sha256(path)


# Results observed in previous test executions.
# These are recorded results, not newly executed tests.

tests = {
    "python_and_fastapi": 241,
    "typescript_and_node": 112,
    "authenticated_http": 15,
    "access_control": 3,
    "cold_start_end_to_end": 1,
    "fastapi_failure_handling": 1,
    "http_hardening_assertions": 16,
}

total = sum(tests.values())

assert total == 389


report = {
    "project": "HomeFix",
    "stage": 18,
    "stage_name": "FastAPI and Next.js integration",
    "generated_at": datetime.now(
        timezone.utc
    ).isoformat(),

    "status": "technical_integration_validated",
    "model_version": "V4",
    "algorithm": "LightFM",
    "architecture": "hybrid_recommendation",
    "training_source": "PostgreSQL",
    "synthetic_data": True,
    "deployment": "localhost",

    "architecture_components": {
        "frontend": "Next.js / React",
        "backend": "Next.js / Node.js",
        "database": "PostgreSQL / Prisma",
        "recommendation_api": "FastAPI",
        "ml_framework": "LightFM",
        "ml_environment": "WSL2",
    },

    "model": {
        "training_events": 7103,
        "known_clients": 475,
        "known_professionals": 138,
        "ml_weight": 0.1,
        "geo_weight": 0.8,
        "quality_weight": 0.1,
        "geo_tau_km": 10,
        "cold_geo_weight": 0.8,
        "cold_quality_weight": 0.2,
        "cold_tau_km": 15,
    },

    "recommendation_rules": {
        "default_search_radius_km": 15,
        "minimum_search_radius_km": 1,
        "maximum_search_radius_km": 30,
        "default_top_k": 5,
        "maximum_top_k": 20,
        "automatic_radius_expansion": False,
        "distance_method": "Haversine",
        "exact_internal_distance": True,
        "public_distance_step_km": 0.5,
    },

    "security": {
        "authenticated_client_required": True,
        "server_derived_client_identity": True,
        "origin_validation": True,
        "strict_request_validation": True,
        "fastapi_api_key": True,
        "fastapi_timeout_ms": 5000,
        "private_no_store_response": True,
        "private_fields_excluded_in_test": True,
        "rate_limit": {
            "requests": 20,
            "window_seconds": 60,
            "strategy": "sliding_window",
            "storage": "process_memory",
            "scope": "authenticated_client",
        },
    },

    "recorded_test_results": {
        "source": "previous_user_provided_test_logs",
        "executed_by_this_script": False,
        "successful_checks_by_suite": tests,
        "total_successful_checks": total,
        "typescript_compilation_passed": True,
        "typescript_suite_failed": 0,
        "typescript_suite_duration_ms": 913.2351,
    },

    "http_hardening": {
        "assertions_passed": 16,
        "assertions_total": 16,
        "accepted_requests": 20,
        "blocked_request_number": 21,
        "blocked_http_status": 429,
        "error_code": "RECOMMENDATION_RATE_LIMITED",
        "retry_after_seconds": 58,
        "recovery_wait_seconds": 60,
        "recovery_http_status": 200,
        "private_keys_exposed": [],
        "distance_rounding_validated": True,
        "model_operational_after_recovery": True,
    },

    "resilience": {
        "fastapi_unavailable_http_status": 503,
        "error_code": "RECOMMENDATION_UNAVAILABLE",
        "observed_failure_response_ms": 206,
        "fastapi_restart_ready": True,
        "model_loaded_after_restart": True,
    },

    "artifact_integrity": integrity,
    "integration_source_sha256": source_hashes,

    "limitations": [
        "Training and evaluation use synthetic data.",
        "Deployment is restricted to localhost.",
        "Rate limiting is local to one Node.js process.",
        "Rate limiting resets on server restart.",
        "Distance rounding does not guarantee anonymity.",
        "No exhaustive production security audit.",
        "HTTP timings are not load-test benchmarks.",
        "Final visual inspection remains to be confirmed.",
        "Directory availability during FastAPI outage "
        "remains to be confirmed.",
    ],

    "ready_for_stage19": True,
}


report_path = OUTPUT / "stage18_report.json"

report_path.write_text(
    json.dumps(
        report,
        indent=2,
        ensure_ascii=False,
    ) + "\n",
    encoding="utf-8",
)

manifest_path = OUTPUT / "stage18_checksums.sha256"

manifest_path.write_text(
    f"{sha256(report_path)}  "
    f"{report_path.relative_to(ROOT)}\n",
    encoding="utf-8",
)


print("\n" + "=" * 55)
print("HOMEFIX - STAGE 18 VALIDATION")
print("=" * 55)

print("Model version: V4")
print("Training source: PostgreSQL")
print("Synthetic data: True")
print("Recorded successful checks:", total)
print("HTTP hardening: 16/16")
print("Rate limiting: VALIDATED")
print("Distance privacy: VALIDATED")
print("FastAPI resilience: VALIDATED")
print("Model artifact integrity: VALIDATED")
print("Source files fingerprinted:", len(source_hashes))

print("\nReport:", report_path.relative_to(ROOT))
print("Checksum:", manifest_path.relative_to(ROOT))

print("\nTECHNICAL INTEGRATION VALIDATED")
print("READY FOR STAGE 19")
