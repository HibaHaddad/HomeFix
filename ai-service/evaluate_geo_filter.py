
import json
from pathlib import Path
from time import perf_counter

import pandas as pd
import numpy as np

from geo_utils import haversine
from geo_filter import (
    load_professionals,
    filter_professionals
)


# ==========================================
# 1. CONFIGURATION
# ==========================================

BASE = Path(__file__).resolve().parent
DATA = BASE / "data" / "v3"
OUT = BASE / "evaluation" / "v3"

CITIES = {
    "Tunis": (36.8065, 10.1815),
    "Ariana": (36.8625, 10.1956),
    "Ben Arous": (36.7531, 10.2189),
    "Manouba": (36.8080, 10.0972),
    "Nabeul": (36.4513, 10.7357),
    "Sousse": (35.8256, 10.6369),
    "Monastir": (35.7643, 10.8113),
    "Sfax": (34.7406, 10.7603)
}

RADII = [5, 10, 15, 20, 30]

TOP_K = 5

AS_OF = "2026-11-22"


# ==========================================
# 2. VALIDATION DES RESULTATS
# ==========================================

def validate_results(
    results,
    category_id,
    latitude,
    longitude,
    radius
):

    if results.empty:
        return 0

    # Recalcul independant des distances

    distances = np.array([
        haversine(
            latitude,
            longitude,
            row.latitude,
            row.longitude
        )
        for row in results.itertuples(index=False)
    ])

    # Verification de toutes les contraintes

    valid = (
        results["approved"]
        .astype(str)
        .str.lower()
        .eq("true")
        .to_numpy()

        & results["category_id"]
        .eq(category_id)
        .to_numpy()

        & (
            pd.to_datetime(
                results["registered_date"]
            ) <= pd.Timestamp(AS_OF)
        ).to_numpy()

        & (distances <= radius)

        & (
            distances
            <= results["service_radius_km"].to_numpy()
        )

        & np.isclose(
            distances,
            results["distance_km"].to_numpy(),
            rtol=0,
            atol=1e-6
        )
    )

    violations = int((~valid).sum())

    if not results["distance_km"].is_monotonic_increasing:
        raise ValueError("Tri par distance incorrect")

    if not results["professional_id"].is_unique:
        raise ValueError("Professionnels dupliques")

    return violations


# ==========================================
# 3. EVALUATION DES SCENARIOS
# ==========================================

def evaluate():

    professionals = load_professionals()

    categories = pd.read_csv(
        DATA / "categories_v3.csv"
    )

    records = []

    print("========== EVALUATION GEOGRAPHIQUE ==========")

    print("Professionnels :", len(professionals))
    print("Villes :", len(CITIES))
    print("Categories :", len(categories))
    print("Rayons :", RADII)

    for city, coordinates in CITIES.items():

        latitude, longitude = coordinates

        for category in categories.itertuples(index=False):

            previous_ids = set()

            for radius in RADII:

                start = perf_counter()

                results = filter_professionals(
                    professionals=professionals,
                    category_id=category.category_id,
                    latitude=latitude,
                    longitude=longitude,
                    search_radius_km=radius,
                    as_of=AS_OF
                )

                latency_ms = (
                    perf_counter() - start
                ) * 1000

                count = len(results)

                violations = validate_results(
                    results,
                    category.category_id,
                    latitude,
                    longitude,
                    radius
                )

                current_ids = set(
                    results["professional_id"]
                )

                # Agrandir le rayon ne doit pas
                # supprimer un candidat deja eligible.

                if not previous_ids.issubset(current_ids):

                    raise ValueError(
                        "Incoherence entre les rayons : "
                        f"{city}, {category.category_id}"
                    )

                previous_ids = current_ids

                # Baseline geographique : Top 5
                # des professionnels les plus proches.

                top_k = results.head(TOP_K)

                records.append({
                    "city": city,

                    "category_id":
                        category.category_id,

                    "search_radius_km":
                        radius,

                    "candidate_count":
                        count,

                    "has_results":
                        int(count > 0),

                    "has_top5":
                        int(count >= TOP_K),

                    "returned_top5":
                        len(top_k),

                    "nearest_distance_km":
                        float(results["distance_km"].min())
                        if count > 0 else np.nan,

                    "mean_top5_distance_km":
                        float(top_k["distance_km"].mean())
                        if count > 0 else np.nan,

                    "max_distance_km":
                        float(results["distance_km"].max())
                        if count > 0 else np.nan,

                    "geo_violations":
                        violations,

                    "latency_ms":
                        latency_ms
                })

    return pd.DataFrame(records)


# ==========================================
# 4. RESUME PAR RAYON
# ==========================================

def summarize_by_radius(details):

    rows = []

    for radius, group in details.groupby(
        "search_radius_km"
    ):

        rows.append({

            "radius_km": int(radius),

            "scenarios": len(group),

            "mean_candidates":
                group["candidate_count"].mean(),

            "min_candidates":
                int(group["candidate_count"].min()),

            "max_candidates":
                int(group["candidate_count"].max()),

            "empty_searches":
                int(group["has_results"].eq(0).sum()),

            "empty_rate_pct":
                group["has_results"].eq(0).mean() * 100,

            "coverage_pct":
                group["has_results"].mean() * 100,

            "top5_coverage_pct":
                group["has_top5"].mean() * 100,

            "mean_top5_distance_km":
                group["mean_top5_distance_km"].mean(),

            "geo_violations":
                int(group["geo_violations"].sum()),

            "mean_latency_ms":
                group["latency_ms"].mean(),

            "p95_latency_ms":
                group["latency_ms"].quantile(0.95)
        })

    return pd.DataFrame(rows)


# ==========================================
# 5. RESUME PAR VILLE
# ==========================================

def summarize_by_city(details):

    summary = details.groupby([
        "city",
        "search_radius_km"
    ]).agg(

        scenarios=("candidate_count", "size"),

        mean_candidates=("candidate_count", "mean"),

        min_candidates=("candidate_count", "min"),

        coverage_pct=("has_results", "mean"),

        top5_coverage_pct=("has_top5", "mean"),

        geo_violations=("geo_violations", "sum")

    ).reset_index()

    summary["coverage_pct"] *= 100
    summary["top5_coverage_pct"] *= 100

    return summary


# ==========================================
# 6. RAPPORT GLOBAL
# ==========================================

def main():

    details = evaluate()

    summary_radius = summarize_by_radius(details)

    summary_city = summarize_by_city(details)

    categories = pd.read_csv(
        DATA / "categories_v3.csv"
    )

    expected = (
        len(CITIES)
        * len(categories)
        * len(RADII)
    )

    if len(details) != expected:

        raise ValueError(
            "Nombre de scenarios incorrect"
        )

    report = {
        "synthetic": True,
        "as_of": AS_OF,
        "cities": len(CITIES),
        "categories": len(categories),
        "search_radii_km": RADII,
        "total_scenarios": len(details),

        "total_candidates_returned":
            int(details["candidate_count"].sum()),

        "total_geo_violations":
            int(details["geo_violations"].sum()),

        "empty_searches":
            int(details["has_results"].eq(0).sum()),

        "overall_coverage_pct":
            float(details["has_results"].mean() * 100),

        "overall_top5_coverage_pct":
            float(details["has_top5"].mean() * 100),

        "mean_latency_ms":
            float(details["latency_ms"].mean()),

        "p95_latency_ms":
            float(details["latency_ms"].quantile(0.95)),

        "model_trained": False
    }

    # ======================================
    # 7. SAUVEGARDE
    # ======================================

    OUT.mkdir(
        parents=True,
        exist_ok=True
    )

    details.to_csv(
        OUT / "geo_evaluation_details.csv",
        index=False
    )

    summary_radius.to_csv(
        OUT / "geo_summary_by_radius.csv",
        index=False
    )

    summary_city.to_csv(
        OUT / "geo_summary_by_city.csv",
        index=False
    )

    (OUT / "geo_evaluation_report.json").write_text(
        json.dumps(report, indent=2),
        encoding="utf-8"
    )

    # ======================================
    # 8. AFFICHAGE
    # ======================================

    print("\n========== RESULTATS PAR RAYON ==========")

    print(
        summary_radius.round(3).to_string(
            index=False
        )
    )

    print("\n========== RAPPORT GLOBAL ==========")

    print(json.dumps(report, indent=2))

    print("\nRapports sauvegardes dans :", OUT)

    if report["total_geo_violations"] != 0:

        raise ValueError(
            "Des violations ont ete detectees"
        )

    print("\nEvaluation geographique reussie !")


if __name__ == "__main__":
    main()

