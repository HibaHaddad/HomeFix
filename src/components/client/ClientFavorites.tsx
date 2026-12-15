"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Heart, RotateCcw, Search } from "lucide-react";
import type { WorkspaceData } from "@/app/lib/client-workspace";
import { normalizeCategoryName } from "@/lib/service-categories";
import ProfessionalCard from "./ProfessionalCard";
import WorkspaceForm from "./WorkspaceForm";
import styles from "./ClientFavorites.module.css";

type Props = Pick<WorkspaceData, "favorites"> & {
  info: { title: string; eyebrow: string; description: string };
};
const pageSize = 6;
const specialtyOf = (professional: Props["favorites"][number]["professional"]) =>
  professional ? professional.specialty || "Services à domicile" : "";

export default function ClientFavorites({ favorites, info }: Props) {
  const [query, setQuery] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [page, setPage] = useState(1);
  const options = new Map<string, string>();
  for (const { professional } of favorites) {
    const label = specialtyOf(professional);
    if (label) options.set(normalizeCategoryName(label), label);
  }
  const search = normalizeCategoryName(query);
  const selected = options.has(specialty) ? specialty : "";
  const results = favorites.filter(({ professional }) => {
    if (!professional) return !search && !selected;
    return (!selected || normalizeCategoryName(specialtyOf(professional)) === selected) &&
      (!search || [professional.name, professional.businessName].some(name => name && normalizeCategoryName(name).includes(search)));
  });
  const pages = Math.ceil(results.length / pageSize);
  const current = Math.max(1, Math.min(page, pages));
  const start = (current - 1) * pageSize;
  const visible = results.slice(start, start + pageSize);
  function reset() {
    setQuery(""); setSpecialty(""); setPage(1);
  }

  return <>
    <header className={styles.hero}>
      <span className={styles.heart}><Heart size={25} aria-hidden="true"/></span>
      <div><span>{info.eyebrow}</span><h1>{info.title}</h1><p>{info.description}</p></div>
      <p className={styles.total}><strong>{favorites.length}</strong>
        {favorites.length === 100 ? "favoris les plus récents" : favorites.length === 1 ? "professionnel enregistré" : "professionnels enregistrés"}
      </p>
    </header>
    {favorites.length > 0 && <div className={styles.toolbar}>
      <div role="search" aria-label="Filtrer mes favoris" className={styles.filters}>
        <label><Search size={17}/><input type="search" aria-label="Rechercher par nom" placeholder="Rechercher un professionnel…"
          value={query} onChange={e => { setQuery(e.target.value); setPage(1); }}/></label>
        <select aria-label="Spécialité" value={selected} onChange={e => { setSpecialty(e.target.value); setPage(1); }}>
          <option value="">Toutes les spécialités</option>
          {[...options].sort((a, b) => a[1].localeCompare(b[1], "fr")).map(([key, label]) =>
            <option key={key} value={key}>{label}</option>)}
        </select>
        <button type="button" aria-label="Réinitialiser les filtres" title="Réinitialiser les filtres"
          disabled={!query && !selected} onClick={reset}><RotateCcw size={16}/></button>
      </div>
      <p role="status">{results.length ? `${start + 1}–${start + visible.length} sur ${results.length}` : "0"} résultat{results.length !== 1 && "s"}</p>
    </div>}

    {visible.length ? <div className="directory-cards">
      {visible.map(({ professionalId, professional }) => professional ?
        <ProfessionalCard key={professionalId} professional={professional} favorite returnTo="/dashboard/favoris"/> :
        <article className="directory-card" key={professionalId}>
          <h2>Professionnel indisponible</h2>
          <p className="directory-description">Ce profil n’est actuellement plus visible dans l’annuaire.</p>
          <WorkspaceForm action="favorite.remove" values={{ professionalId }} label="Retirer des favoris" className="secondary"/>
        </article>)}
    </div> : <section className={styles.empty}>
      <span className={styles.heart}><Heart size={25}/></span>
      {favorites.length ? <>
        <h2>Aucun favori ne correspond à votre recherche.</h2>
        <button type="button" onClick={reset}>Réinitialiser les filtres</button>
      </> : <>
        <h2>Vous n’avez pas encore de favoris</h2>
        <p>Utilisez le cœur sur la fiche d’un professionnel pour le retrouver ici.</p>
      </>}
    </section>}

    {pages > 1 && <nav className={styles.pages} aria-label="Pagination de mes favoris">
      <button type="button" disabled={current === 1} onClick={() => setPage(current - 1)}><ChevronLeft size={16}/>Précédent</button>
      <div>
        {Array.from({ length: pages }, (_, i) => {
          const number = i + 1;
          if (pages > 7 && number !== 1 && number !== pages && Math.abs(number - current) > 1) {
            return Math.abs(number - current) === 2 ? <span key={number}>…</span> : null;
          }
          return <button key={number} type="button" aria-label={`Page ${number}`} aria-current={number === current ? "page" : undefined}
            onClick={() => setPage(number)}>{number}</button>;
        })}
      </div>
      <button type="button" disabled={current === pages} onClick={() => setPage(current + 1)}>Suivant<ChevronRight size={16}/></button>
    </nav>}
  </>;
}
