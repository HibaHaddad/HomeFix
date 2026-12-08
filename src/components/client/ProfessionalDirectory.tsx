"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, Search, ShieldCheck, SlidersHorizontal, X } from "lucide-react";
import styles from "./Marketplace.module.css";
import ProfessionalCard from "./ProfessionalCard";
import DirectorySkeleton from "./DirectorySkeleton";
import RecommendationPanel from "./RecommendationPanel";
import type { DirectoryResponse } from "@/app/lib/professional-directory";
import { availabilityLabels, sortLabels, tunisianGovernorates } from "@/lib/directory-filters";

const filterLabels = {
  q: "Recherche",
  specialty: "Spécialité",
  location: "Gouvernorat",
  minExperience: "Exp. minimale",
  maxExperience: "Exp. maximale",
  minRating: "Note minimale",
  minPrice: "Budget minimum",
  maxPrice: "Budget maximum",
  availability: "Disponibilité",
  verified: "Profils vérifiés",
};

function filterLabel(key: keyof typeof filterLabels, value: string) {
  if (key === "verified") return filterLabels.verified;
  if (key === "availability") return availabilityLabels[value] || value;
  if (key === "minPrice" || key === "maxPrice") return `${filterLabels[key]} · ${value} TND`;
  if (key === "minExperience" || key === "maxExperience") return `${filterLabels[key]} · ${value} ans`;
  if (key === "minRating") return `${filterLabels[key]} · ${value}/5`;
  return value;
}

export default function ProfessionalDirectory() {
  const params = useSearchParams();
  const pathname = usePathname();
  const query = params.toString();
  const committedSearch = params.get("q") || "";
  const [search, setSearch] = useState(committedSearch);
  const [previousSearch, setPreviousSearch] = useState(committedSearch);
  const [data, setData] = useState<DirectoryResponse | null>(null);
  const [retry, setRetry] = useState(0);
  const requestKey = JSON.stringify([pathname, query, retry]);
  const [requestStatus, setRequestStatus] = useState({ key: requestKey, busy: true, error: "" });
  const { busy, error } = requestStatus;
  const dialog = useRef<HTMLDialogElement>(null);
  const filterTrigger = useRef<HTMLButtonElement>(null);
  const currentQuery = useRef(query);

  if (previousSearch !== committedSearch) {
    setPreviousSearch(committedSearch);
    setSearch(committedSearch);
  }
  if (requestStatus.key !== requestKey) {
    setRequestStatus({ key: requestKey, busy: true, error: "" });
  }

  useEffect(() => { currentQuery.current = query; }, [query]);

  function change(key: string, value: string) {
    const next = new URLSearchParams(currentQuery.current);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== "page") next.delete("page");
    currentQuery.current = next.toString();
    window.history.replaceState(null, "", `${pathname}${next.size ? `?${next}` : ""}`);
  }
  function reset() { setSearch(""); currentQuery.current = ""; window.history.replaceState(null, "", pathname); }
  useEffect(() => {
    if (search === (new URLSearchParams(currentQuery.current).get("q") || "")) return;
    const timer = setTimeout(() => {
      const next = new URLSearchParams(currentQuery.current);
      if (search.trim()) next.set("q", search.trim()); else next.delete("q");
      next.delete("page");
      currentQuery.current = next.toString();
      window.history.replaceState(null, "", `${pathname}${next.size ? `?${next}` : ""}`);
    }, 350);
    return () => clearTimeout(timer);
  }, [search, pathname]);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/client/professionnels?${query}`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => { const result = await response.json(); if (!response.ok) throw new Error(result.error || "La recherche a échoué."); return result as DirectoryResponse; })
      .then((result) => {
        if (controller.signal.aborted) return;
        setData(result);
        setRequestStatus({ key: requestKey, busy: false, error: "" });
        const requested = Number(new URLSearchParams(query).get("page") || 1);
        if (result.page !== requested) {
          const next = new URLSearchParams(query);
          if (result.page === 1) next.delete("page"); else next.set("page", String(result.page));
          window.history.replaceState(null, "", `${pathname}${next.size ? `?${next}` : ""}`);
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setRequestStatus({ key: requestKey, busy: false, error: error instanceof Error ? error.message : "Connexion impossible." });
        }
      });
    return () => controller.abort();
  }, [query, pathname, requestKey]);

  const active = (Object.keys(filterLabels) as (keyof typeof filterLabels)[]).flatMap((key) => {
    const value = params.get(key);
    return value ? [{ key, label: filterLabel(key, value) }] : [];
  });
  const activeFilters = active.filter(({ key }) => key !== "q").length;
  const specialties = data?.specialties || [];
  const returnTo = `/dashboard/professionnels${query ? `?${query}` : ""}`;
  const totalPages = data ? Math.ceil(data.total / data.pageSize) : 0;
  const total = data?.total ?? 0;

  function filters() {
    return <div className={styles.filters}>
      <div className={styles.filterHeading}>
        <h2><SlidersHorizontal size={18} aria-hidden="true"/> Filtres</h2>
        <button type="button" className={styles.textButton} onClick={reset}>Réinitialiser</button>
      </div>
      <label className={styles.field}>
        <span>Spécialité</span>
        <select value={params.get("specialty") || ""} onChange={(event) => change("specialty", event.target.value)}>
          <option value="">Tous les métiers</option>
          {specialties.map((specialty) => <option key={specialty}>{specialty}</option>)}
        </select>
      </label>
      <label className={styles.field}>
        <span>Localisation · Gouvernorat</span>
        <select value={params.get("location") || ""} onChange={(event) => change("location", event.target.value)}>
          <option value="">Tous les gouvernorats</option>
          {tunisianGovernorates.map((governorate) => <option key={governorate}>{governorate}</option>)}
        </select>
      </label>
      <fieldset className={styles.field}>
        <legend>Années d’expérience</legend>
        <div className={styles.range}>
          <input aria-label="Expérience minimale" type="number" min="0" max="80" placeholder="Min." value={params.get("minExperience") || ""} onChange={(event) => change("minExperience", event.target.value)} />
          <span aria-hidden="true">–</span>
          <input aria-label="Expérience maximale" type="number" min="0" max="80" placeholder="Max." value={params.get("maxExperience") || ""} onChange={(event) => change("maxExperience", event.target.value)} />
        </div>
      </fieldset>
      <label className={styles.field}>
        <span>Note minimale</span>
        <select value={params.get("minRating") || ""} onChange={(event) => change("minRating", event.target.value)}>
          <option value="">Toutes les notes</option>
          {[4.5, 4, 3, 2, 1].map((note) => <option key={note} value={note}>{note} ★ et plus</option>)}
        </select>
      </label>
      <fieldset className={styles.field}>
        <legend>Budget indicatif <small>TND</small></legend>
        <div className={styles.range}>
          <input type="number" min="0" max="100000" aria-label="Prix minimum en TND" placeholder="Min." value={params.get("minPrice") || ""} onChange={(event) => change("minPrice", event.target.value)} />
          <span aria-hidden="true">–</span>
          <input type="number" min="0" max="100000" aria-label="Prix maximum en TND" placeholder="Max." value={params.get("maxPrice") || ""} onChange={(event) => change("maxPrice", event.target.value)} />
        </div>
        <small>Le montant final se discute avec le professionnel.</small>
      </fieldset>
      <label className={styles.field}>
        <span>Disponibilité</span>
        <select value={params.get("availability") || ""} onChange={(event) => change("availability", event.target.value)}>
          <option value="">Toutes les disponibilités</option>
          {Object.entries(availabilityLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <label className={styles.verifiedFilter}>
        <input type="checkbox" checked={params.get("verified") === "true"} onChange={(event) => change("verified", event.target.checked ? "true" : "")} />
        <span>Profils vérifiés uniquement</span>
      </label>
      <p className={styles.filterNote}>Les filtres s’appliquent aux informations renseignées. Les profils sans note restent visibles sans filtre de note.</p>
    </div>;
  }

  return <div className={styles.market}>
    <nav aria-label="Fil d’Ariane" className={styles.breadcrumb}>
      <Link href="/dashboard">Mon espace</Link><ChevronRight size={13} aria-hidden="true"/><span aria-current="page">Trouver un professionnel</span>
    </nav>
    <section className={styles.hero} aria-labelledby="marketplace-title">
      <div className={styles.heroCopy}>
        <p className={styles.kicker}>L’annuaire HomeFix</p>
        <h1 id="marketplace-title">Le bon professionnel.<br/><em>Tout près de chez vous.</em></h1>
        <p>Du dépannage à la rénovation, trouvez le savoir-faire qu’il vous faut.</p>
        <span className={styles.trust}><ShieldCheck size={16} aria-hidden="true"/> Professionnels approuvés par HomeFix</span>
      </div>
      <div className={styles.heroPhoto} aria-hidden="true"/>
    </section>

    <section className={styles.searchPanel} aria-label="Recherche de professionnels">
      <form role="search" className={styles.search} onSubmit={(event) => { event.preventDefault(); change("q", search.trim()); }}>
        <label className={styles.searchInput}>
          <Search size={21} aria-hidden="true"/>
          <span className="sr-only">Nom, métier ou spécialité</span>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nom ou métier…" />
        </label>
        <button className={styles.primary} type="submit">Rechercher <ArrowRight size={17} aria-hidden="true"/></button>
      </form>
      {specialties.length > 0 && <div className={styles.quick}>
        <span>Métiers à explorer</span>
        {specialties.slice(0, 5).map((specialty) => {
          const selected = params.get("specialty") === specialty;
          return <button key={specialty} type="button" className={styles.chip} aria-pressed={selected} onClick={() => change("specialty", selected ? "" : specialty)}>{specialty}</button>;
        })}
      </div>}
    </section>

    <RecommendationPanel/>

    <div className={styles.layout}>
      <aside className={styles.sidebar} aria-label="Filtres de l’annuaire">{filters()}</aside>
      <section className={styles.results} aria-labelledby="marketplace-results">
        <div className={styles.resultBar}>
          <div>
            <h2 id="marketplace-results">Nos professionnels</h2>
            <p role="status">{busy ? (data ? "Recherche en cours…" : "Chargement des professionnels…") : error ? "Recherche indisponible" : `${total} professionnel${total === 1 ? "" : "s"} trouvé${total === 1 ? "" : "s"}`}</p>
          </div>
          <div className={styles.resultTools}>
            <button ref={filterTrigger} type="button" className={styles.mobileFilter} aria-haspopup="dialog" aria-controls="marketplace-filters" onClick={() => dialog.current?.showModal()}>
              <SlidersHorizontal size={17} aria-hidden="true"/> Filtres {activeFilters > 0 && <span>{activeFilters}</span>}
            </button>
            <label className={styles.sort}>
              <span>Trier par</span>
              <select aria-label="Trier les professionnels" value={params.get("sort") || "recent"} onChange={(event) => change("sort", event.target.value)}>
                {Object.entries(sortLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
          </div>
        </div>

        {active.length > 0 && <div className={styles.active} aria-label="Critères actifs">
          {active.map(({ key, label }) => <button key={key} type="button" className={styles.chip} aria-label={`Retirer ${filterLabels[key]} · ${label}`} onClick={() => change(key, "")}>{label}<X size={14} aria-hidden="true"/></button>)}
          <button className={styles.textButton} type="button" onClick={reset}>Tout effacer</button>
        </div>}

        <div aria-busy={busy}>
          {busy ? <DirectorySkeleton/> : error ? <div className={styles.empty} role="alert">
            <span><Search size={26} aria-hidden="true"/></span>
            <h3>La recherche est momentanément indisponible.</h3>
            <p>{error}</p>
            <div className={styles.emptyActions}>
              <button className={styles.primary} type="button" onClick={() => setRetry((value) => value + 1)}>Réessayer</button>
              <button className={styles.textButton} type="button" onClick={reset}>Réinitialiser la recherche</button>
            </div>
          </div> : data?.professionals.length ? <>
            <div className={styles.cards}>
              {data.professionals.map((professional) => <ProfessionalCard key={professional.id} marketplace professional={professional} returnTo={returnTo} favorite={data.favoriteIds?.includes(professional.id) ?? false}
                onFavoriteChange={(favorite) => setData((current) => current ? {
                  ...current,
                  favoriteIds: favorite ? [...new Set([...(current.favoriteIds || []), professional.id])] : (current.favoriteIds || []).filter((id) => id !== professional.id),
                } : current)}/>)}
            </div>
            {totalPages > 1 && <nav className={styles.pagination} aria-label="Pagination">
              <button type="button" disabled={data.page === 1} onClick={() => change("page", String(data.page - 1))}><ChevronLeft size={17} aria-hidden="true"/> Précédent</button>
              <span>Page <strong>{data.page}</strong> sur {totalPages}</span>
              <button type="button" disabled={data.page === totalPages} onClick={() => change("page", String(data.page + 1))}>Suivant <ChevronRight size={17} aria-hidden="true"/></button>
            </nav>}
          </> : <div className={styles.empty}>
            <span><Search size={26} aria-hidden="true"/></span>
            <h3>{active.length ? "Aucun profil ne correspond à vos critères." : "Aucun professionnel à afficher pour le moment."}</h3>
            <p>{active.length ? "Essayez un autre métier, un autre gouvernorat ou élargissez vos critères." : "Les professionnels approuvés et visibles apparaîtront ici dès qu’ils seront disponibles."}</p>
            {active.length > 0 && <button className={styles.primary} type="button" onClick={reset}>Réinitialiser la recherche</button>}
          </div>}
        </div>
        <p className={styles.privacy}><ShieldCheck size={15} aria-hidden="true"/> Vos coordonnées restent privées.</p>
      </section>
    </div>

    <dialog id="marketplace-filters" ref={dialog} className={styles.drawer} aria-labelledby="marketplace-filter-title"
      onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}
      onClose={() => filterTrigger.current?.focus()}>
      <div>
        <div className={styles.drawerHeader}>
          <h2 id="marketplace-filter-title">Affiner la recherche</h2>
          <button className={styles.iconButton} type="button" autoFocus aria-label="Fermer les filtres" onClick={() => dialog.current?.close()}><X size={20} aria-hidden="true"/></button>
        </div>
        {filters()}
        <div className={styles.drawerFooter}>
          <button type="button" className={styles.primary} onClick={() => dialog.current?.close()}>Voir les résultats <ArrowRight size={17} aria-hidden="true"/></button>
        </div>
      </div>
    </dialog>
  </div>;
}
