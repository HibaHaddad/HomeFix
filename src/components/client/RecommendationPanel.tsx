"use client";

import {
  useEffect,
  useState,
  type FormEvent,
} from "react";

import {
  Sparkles,
  Search,
  MapPin,
  ChevronDown,
  LoaderCircle,
} from "lucide-react";

import GeographicFields, {
  type GeographicFormValue,
} from "@/components/GeographicFields";

import ProfessionalCard from "./ProfessionalCard";
import DirectorySkeleton from "./DirectorySkeleton";
import market from "./Marketplace.module.css";

import {
  recommendationRequestSchema,
  type FastApiRecommendation,
} from "@/lib/recommendation-contract";

import type {
  DirectoryProfessional,
} from "@/app/lib/professional-directory";

import styles from "./RecommendationPanel.module.css";


type Category = {
  id: number;
  name: string;
};

type RecommendedProfessional = {
  rank: number;
  distance_km: number;
  personalized: boolean;
  professional: DirectoryProfessional;
};

type RecommendationResult = {
  metadata: FastApiRecommendation["metadata"];
  recommendations: RecommendedProfessional[];
  favoriteIds: number[];
};


export default function RecommendationPanel() {
  const [open, setOpen] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [categoryId, setCategoryId] = useState("");

  const [geo, setGeo] = useState<GeographicFormValue>({
    latitude: "",
    longitude: "",
    radius: "",
  });

  const [radius, setRadius] = useState("15");
  const [limit, setLimit] = useState("5");

  const [loadingCategories, setLoadingCategories] = useState(false);
  const [categoryError, setCategoryError] = useState("");
  const [retry, setRetry] = useState(0);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [result, setResult] =
    useState<RecommendationResult | null>(null);


  useEffect(() => {
    if (!open) return;

    const controller = new AbortController();

    async function loadCategories() {
      setLoadingCategories(true);
      setCategoryError("");

      try {
        const response = await fetch(
          "/api/client/recommendations",
          {
            cache: "no-store",
            signal: controller.signal,
          },
        );

        if (!response.ok) {
          throw new Error("Categories unavailable");
        }

        const data = await response.json();

        if (!controller.signal.aborted) {
          setCategories(data.categories);
        }

      } catch {
        if (!controller.signal.aborted) {
          setCategoryError(
            "Impossible de charger les catégories."
          );
        }

      } finally {
        if (!controller.signal.aborted) {
          setLoadingCategories(false);
        }
      }
    }

    void loadCategories();

    return () => controller.abort();

  }, [open, retry]);


  function clearResult() {
    setResult(null);
    setError("");
  }


  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy) return;

    clearResult();

    if (
      !categoryId ||
      !geo.latitude.trim() ||
      !geo.longitude.trim()
    ) {
      setError(
        "Sélectionnez un service et utilisez le bouton « Utiliser ma position actuelle »."
      );

      return;
    }

    const parsed = recommendationRequestSchema.safeParse({
      category_id: Number(categoryId),
      latitude: Number(geo.latitude),
      longitude: Number(geo.longitude),
      search_radius_km: Number(radius),
      limit: Number(limit),
    });

    if (!parsed.success) {
      setError("Veuillez vérifier les paramètres de recherche.");
      return;
    }

    setBusy(true);

    try {
      const response = await fetch(
        "/api/client/recommendations",
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          body: JSON.stringify(parsed.data),

          cache: "no-store",
          signal: AbortSignal.timeout(90000),
        },
      );

      const data = await response.json();

      if (response.status === 429) {
        const retryAfter = Number(
          response.headers.get("Retry-After")
        );

        setError(
          Number.isFinite(retryAfter) && retryAfter > 0
            ? `Trop de recherches. Réessayez dans ${retryAfter} seconde(s).`
            : "Trop de recherches. Veuillez patienter."
        );

        return;
      }

      if (!response.ok) {
        setError(
          data.error ||
          "Impossible de générer les recommandations."
        );

        return;
      }

      setResult(data as RecommendationResult);

    } catch {
      setError(
        "Le service est temporairement indisponible. " +
        "Vous pouvez continuer à utiliser l’annuaire."
      );

    } finally {
      setBusy(false);
    }
  }


  function updateFavorite(
    professionalId: number,
    favorite: boolean,
  ) {
    setResult(current => {
      if (!current) return current;

      return {
        ...current,

        favoriteIds: favorite
          ? [...new Set([
              ...current.favoriteIds,
              professionalId,
            ])]
          : current.favoriteIds.filter(
              id => id !== professionalId
            ),
      };
    });
  }


  return (
    <section
      className={styles.panel}
      aria-label="Recommandations intelligentes"
    >
      <button
        type="button"
        className={styles.heading}
        aria-expanded={open}
        aria-controls="homefix-recommendation-content"
        disabled={busy}
        onClick={() => setOpen(value => !value)}
      >
        <span className={styles.headingIcon}>
          <Sparkles size={24} aria-hidden="true"/>
        </span>

        <span className={styles.headingText}>
          <span className={styles.kicker}>Recommandation intelligente</span>
          <strong>Professionnels recommandés pour vous</strong>
          <small>Affinez votre recherche autour du lieu de l’intervention.</small>
        </span>

        <span className={styles.toggle}>
          <span>{open ? "Fermer" : "Ouvrir"}</span>
          <ChevronDown size={18} className={open ? styles.rotated : ""} aria-hidden="true"/>
        </span>
      </button>

      <div id="homefix-recommendation-content" hidden={!open}>
        {open && <div className={styles.content}>
          <p className={styles.description}>
            Notre moteur de recommandation combine vos
            interactions, la proximité géographique et
            la qualité des avis disponibles.
          </p>

          <form
            className={styles.form}
            onSubmit={submit}
          >
            <label className={styles.field}>
              <span>Service recherché</span>

              <select
                required
                value={categoryId}
                disabled={busy || loadingCategories}
                onChange={event => {
                  setCategoryId(event.target.value);
                  clearResult();
                }}
              >
                <option value="">
                  {loadingCategories
                    ? "Chargement…"
                    : "Sélectionner un service"}
                </option>

                {categories.map(category => (
                  <option
                    key={category.id}
                    value={category.id}
                  >
                    {category.name}
                  </option>
                ))}
              </select>
            </label>

            {categoryError && (
              <div role="alert" className={styles.error}>
                <p>{categoryError}</p>

                <button
                  type="button"
                  className={market.textButton}
                  onClick={() => setRetry(value => value + 1)}
                >
                  Réessayer
                </button>
              </div>
            )}

            <div className={styles.location}>
              <GeographicFields
                required
                showManualCoordinates={false}
                value={geo}
                disabled={busy}
                onChange={value => {
                  setGeo(value);
                  clearResult();
                }}
              />
            </div>

            <div className={styles.fields}>
              <label className={styles.field}>
                <span>Rayon de recherche</span>

                <select
                  value={radius}
                  disabled={busy}
                  onChange={event => {
                    setRadius(event.target.value);
                    clearResult();
                  }}
                >
                  {[5, 10, 15, 20, 30].map(value => (
                    <option key={value} value={value}>
                      {value} km
                    </option>
                  ))}
                </select>
              </label>

              <label className={styles.field}>
                <span>Nombre de résultats</span>

                <select
                  value={limit}
                  disabled={busy}
                  onChange={event => {
                    setLimit(event.target.value);
                    clearResult();
                  }}
                >
                  {[3, 5, 10, 20].map(value => (
                    <option key={value} value={value}>
                      {value} professionnels
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <button
              type="submit"
              className={`${market.primary} ${styles.submit}`}
              disabled={
                busy ||
                loadingCategories ||
                Boolean(categoryError)
              }
            >
              {busy ? <LoaderCircle size={17} className={styles.spinner} aria-hidden="true"/> : <Search size={17} aria-hidden="true"/>}

              {busy
                ? "Recherche en cours…"
                : "Trouver des professionnels"}
            </button>
          </form>

          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}

          <div role="status" className={busy ? styles.progress : "sr-only"}>
            {busy && "Analyse des professionnels éligibles…"}
            {result && `${result.metadata.returned_count} résultat${result.metadata.returned_count === 1 ? "" : "s"}`}
          </div>
          {busy && <DirectorySkeleton count={2}/>}

          {result && (
            <div className={styles.results}>
              <h3>
                {result.metadata.returned_count}
                {" "}
                {result.metadata.returned_count === 1
                  ? "professionnel recommandé"
                  : "professionnels recommandés"}
              </h3>

              {result.recommendations.length > 0 && <p className={styles.description}>
                {result.metadata.ranking_mode === "hybrid"
                  ? "Classement personnalisé selon vos interactions, la proximité et les avis."
                  : "Classement selon la proximité et les avis disponibles."}
              </p>}

              {result.recommendations.length === 0 && (
                <div className={styles.noResult}>
                  <MapPin size={23} aria-hidden="true"/>
                  <p>Aucun professionnel éligible dans ce rayon. Vous pouvez modifier votre recherche.</p>
                </div>
              )}

              {result.metadata.returned_count <
                result.metadata.requested_limit &&
                result.metadata.can_expand_radius && (
                  <p className={styles.description}>
                    Essayez un rayon plus large pour découvrir
                    davantage de professionnels.
                  </p>
              )}

              {result.recommendations.length > 0 && (
                <p className={styles.description}>
                  Les distances sont indicatives et calculées
                  à vol d’oiseau. La disponibilité reste à confirmer.
                </p>
              )}

              <div className={market.cards}>
                {result.recommendations.map(item => (
                  <div
                    className={styles.result}
                    key={item.professional.id}
                  >
                    <div className={styles.resultHeader}>
                      <strong>#{item.rank}</strong>

                      <span>
                        <MapPin size={15} aria-hidden="true"/>
                        {item.distance_km === 0
                          ? "Moins de 250 m"
                          : `Environ ${item.distance_km.toLocaleString("fr-FR", {
                              maximumFractionDigits: 1,
                            })} km`}
                      </span>

                      {item.personalized && (
                        <span className={styles.personalized}>
                          <Sparkles size={14} aria-hidden="true"/>
                          Personnalisé
                        </span>
                      )}
                    </div>

                    <ProfessionalCard
                      marketplace
                      professional={item.professional}
                      returnTo="/dashboard/professionnels"
                      favorite={result.favoriteIds.includes(
                        item.professional.id
                      )}
                      onFavoriteChange={favorite =>
                        updateFavorite(
                          item.professional.id,
                          favorite,
                        )
                      }
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>}
      </div>
    </section>
  );
}
