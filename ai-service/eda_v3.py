
import json
from pathlib import Path

import numpy as np
import pandas as pd

from geo_utils import haversine


# ==========================================
# 1. CONFIGURATION
# ==========================================

BASE = Path(__file__).resolve().parent
DATA = BASE / "data" / "v3"
OUT = BASE / "evaluation" / "v3"


def require(condition, message):

    if not condition:
        raise ValueError(message)


def main():

    # ======================================
    # 2. CHARGEMENT DES DONNEES
    # ======================================

    print("========== CHARGEMENT ==========")

    c = pd.read_csv(DATA / "clients_v3.csv")
    p = pd.read_csv(DATA / "professionals_v3.csv")
    e = pd.read_csv(DATA / "interactions_v3.csv")
    cat = pd.read_csv(DATA / "categories_v3.csv")

    meta = json.loads(
        (DATA / "generation_metadata.json").read_text()
    )

    print("Clients :", len(c))
    print("Professionnels :", len(p))
    print("Interactions :", len(e))
    print("Categories :", len(cat))

    # ======================================
    # 3. VALIDATION DES IDENTIFIANTS
    # ======================================

    for frame, key in [
        (c, "client_id"),
        (p, "professional_id"),
        (e, "interaction_id"),
        (cat, "category_id")
    ]:

        require(
            frame[key].notna().all()
            and frame[key].is_unique,
            f"Identifiant invalide : {key}"
        )

    print("Identifiants : OK")

    # ======================================
    # 4. VALIDATION DES COORDONNEES GPS
    # ======================================

    for frame, lat, lon in [
        (c, "latitude", "longitude"),
        (p, "latitude", "longitude"),
        (e, "service_latitude", "service_longitude")
    ]:

        require(
            frame[lat].between(-90, 90).all()
            and frame[lon].between(-180, 180).all(),
            "Coordonnees GPS invalides"
        )

    require(
        np.isfinite(p.service_radius_km).all()
        and p.service_radius_km.gt(0).all(),
        "Rayon d'intervention invalide"
    )

    print("Coordonnees GPS : OK")

    # ======================================
    # 5. INTEGRITE REFERENTIELLE
    # ======================================

    for frame, col, valid in [
        (e, "client_id", c.client_id),
        (e, "professional_id", p.professional_id),
        (e, "category_id", cat.category_id),
        (p, "category_id", cat.category_id),
        (c, "preferred_category_1", cat.category_id),
        (c, "preferred_category_2", cat.category_id)
    ]:

        require(
            frame[col].isin(valid).all(),
            f"Reference invalide : {col}"
        )

    print("Integrite referentielle : OK")

    # ======================================
    # 6. VALIDATION DES INTERACTIONS
    # ======================================

    require(
        np.isfinite(e.weight).all()
        and e.weight.ge(0).all(),
        "Poids invalides"
    )

    require(
        e.interaction_type.isin([
            "FAVORITE",
            "REQUEST",
            "COMPLETED",
            "REVIEW"
        ]).all(),
        "Type d'interaction invalide"
    )

    reviews = e.interaction_type.eq("REVIEW")

    require(
        e.loc[reviews, "rating"].isin(
            [1, 2, 3, 4, 5]
        ).all()
        and e.loc[~reviews, "rating"].isna().all(),
        "Notes invalides"
    )

    expected = e.interaction_type.map({
        "FAVORITE": 1,
        "REQUEST": 2,
        "COMPLETED": 3,
        "REVIEW": 3
    }).astype(float)

    expected.loc[reviews] = (
        e.loc[reviews, "rating"].map({
            1: 0,
            2: 0,
            3: 1.5,
            4: 3,
            5: 3
        })
    )

    require(
        np.allclose(e.weight, expected),
        "Poids incoherents"
    )

    print("Types et poids : OK")

    # ======================================
    # 7. FUSION DES DONNEES
    # ======================================

    m = e.merge(
        p,
        on="professional_id",
        suffixes=("", "_pro"),
        validate="many_to_one"
    )

    m = m.merge(
        c[["client_id", "registered_date"]],
        on="client_id",
        suffixes=("", "_client"),
        validate="many_to_one"
    )

    require(
        len(m) == len(e),
        "Perte d'interactions pendant la fusion"
    )

    require(
        m.category_id.eq(m.category_id_pro).all(),
        "Categorie incoherente"
    )

    require(
        m.approved.astype(str)
        .str.lower()
        .eq("true")
        .all(),
        "Professionnel non approuve"
    )

    print("Categories et approbation : OK")

    # ======================================
    # 8. VALIDATION TEMPORELLE
    # ======================================

    dates = pd.to_datetime(
        m.interaction_date,
        errors="raise"
    )

    require(
        dates.notna().all()
        and dates.ge(
            pd.to_datetime(m.registered_date)
        ).all()
        and dates.ge(
            pd.to_datetime(m.registered_date_client)
        ).all(),
        "Interaction avant inscription"
    )

    require(
        dates.between(
            pd.Timestamp(meta["start"]),
            pd.Timestamp(meta["end"])
        ).all(),
        "Date hors periode"
    )

    print("Coherence temporelle : OK")

    # ======================================
    # 9. RECALCUL DES DISTANCES
    # ======================================

    print("\n========== GEOGRAPHIE ==========")

    distances = np.array([
        haversine(
            r.service_latitude,
            r.service_longitude,
            r.latitude,
            r.longitude
        )
        for r in m.itertuples(index=False)
    ])

    require(
        np.allclose(
            distances,
            m.distance_km,
            rtol=0,
            atol=1e-6
        ),
        "Distance enregistree incorrecte"
    )

    violations = int(
        (
            distances
            > m.service_radius_km.to_numpy()
        ).sum()
    )

    print("Distances verifiees :", len(distances))
    print("Violations geographiques :", violations)

    require(
        violations == 0,
        "Violation geographique detectee"
    )

    # ======================================
    # 10. ANALYSE TEMPORELLE ET COLD START
    # ======================================

    positive = m[m.weight > 0]

    cutoff = pd.Timestamp(meta["cutoff_date"])

    train = positive[
        pd.to_datetime(
            positive.interaction_date
        ) <= cutoff
    ]

    test = positive[
        pd.to_datetime(
            positive.interaction_date
        ) > cutoff
    ]

    require(
        not train.empty and not test.empty,
        "Train ou Test vide"
    )

    cold_clients = sorted(
        set(test.client_id)
        - set(train.client_id)
    )

    cold_professionals = sorted(
        set(test.professional_id)
        - set(train.professional_id)
    )

    # ======================================
    # 11. CONSTRUCTION DU RAPPORT
    # ======================================

    report = {
        "clients": len(c),
        "professionals": len(p),
        "categories": len(cat),
        "interactions": len(e),
        "positive_interactions": len(positive),

        "train_positive": len(train),
        "test_positive": len(test),

        "cold_clients": cold_clients,
        "cold_professionals": cold_professionals,

        "newly_registered_test_clients": int(
            (
                pd.to_datetime(c.registered_date)
                > cutoff
            ).sum()
        ),

        "newly_registered_test_professionals": int(
            (
                pd.to_datetime(p.registered_date)
                > cutoff
            ).sum()
        ),

        "geo_violations": violations,

        "mean_distance_km": float(
            distances.mean()
        ),

        "median_distance_km": float(
            np.median(distances)
        ),

        "p95_distance_km": float(
            np.quantile(distances, 0.95)
        ),

        "max_distance_km": float(
            distances.max()
        ),

        "cutoff_date": meta["cutoff_date"]
    }

    # ======================================
    # 12. SAUVEGARDE DES RAPPORTS
    # ======================================

    OUT.mkdir(
        parents=True,
        exist_ok=True
    )

    (OUT / "eda_report.json").write_text(
        json.dumps(report, indent=2),
        encoding="utf-8"
    )

    p.groupby([
        "city",
        "category_id"
    ]).size().unstack(
        fill_value=0
    ).to_csv(
        OUT / "professional_coverage.csv"
    )

    e.groupby(
        "interaction_type"
    ).size().to_csv(
        OUT / "interaction_types.csv",
        header=["count"]
    )

    print("\n========== RAPPORT ==========")

    print(json.dumps(report, indent=2))

    print("\nRapports sauvegardes dans :", OUT)

    print("Validation V3 reussie !")


if __name__ == "__main__":
    main()

