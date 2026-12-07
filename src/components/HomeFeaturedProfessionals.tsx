"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, CircleCheck, MapPin, ShieldCheck, X } from "lucide-react";
import type { FeaturedProfessional } from "@/app/lib/featured-professionals";
import { normalizeSearchTerm } from "@/lib/directory-filters";
import { normalizeCategoryName } from "@/lib/service-categories";
import type { HomeSearch } from "./HomeDiscovery";
import styles from "@/app/HomePage.module.css";

const countFormatter = new Intl.NumberFormat("fr-TN");

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join("").toLocaleUpperCase("fr");
}

function ProfessionalCard({ professional, index }: { professional: FeaturedProfessional; index: number }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  return (
    <article className={styles.professional} data-home-reveal={index + 1}>
      <div className={styles.professionalPhoto} aria-hidden="true">
        <span>{initials(professional.name)}</span>
        {professional.hasPhoto && !photoFailed && (
          <Image src={`/api/accueil/professionnels/${professional.id}/photo`} alt="" fill unoptimized onError={() => setPhotoFailed(true)} />
        )}
      </div>
      <div className={styles.professionalInfo}>
        <p className={styles.specialty}>{professional.specialty}</p>
        <h3>{professional.name}</h3>
        {professional.serviceCity && <p className={styles.fact}><MapPin size={14} aria-hidden="true" />{professional.serviceCity}</p>}
        <p className={styles.fact}><CircleCheck size={14} aria-hidden="true" />{countFormatter.format(professional.completed)} {professional.completed === 1 ? "intervention terminée" : "interventions terminées"}</p>
        <Link href={`/dashboard/professionnels/${professional.id}`} prefetch={false} className={styles.textLink} aria-label={`Voir le profil de ${professional.name}`}>Voir le profil <ArrowUpRight size={15} aria-hidden="true" /></Link>
      </div>
    </article>
  );
}

export default function HomeFeaturedProfessionals({ search, directoryHref, onReset }: { search: HomeSearch | null; directoryHref: string; onReset: () => void }) {
  const [professionals, setProfessionals] = useState<FeaturedProfessional[]>();
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/accueil/professionnels", { signal: controller.signal });
        if (!response.ok) throw new Error();
        const result: { professionals: FeaturedProfessional[] } = await response.json();
        if (!controller.signal.aborted) setProfessionals(result.professionals);
      } catch {
        if (!controller.signal.aborted) setUnavailable(true);
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  const visible = search ? professionals?.filter(pro => (
    normalizeSearchTerm(pro.specialty).includes(normalizeSearchTerm(search.service))
    && normalizeCategoryName(pro.serviceCity ?? "").includes(normalizeCategoryName(search.location))
  )) : professionals;

  return (
    <section className={`${styles.shell} ${styles.professionals}`} id="trust" aria-labelledby="featured-title">
      <div className={styles.professionalCopy} data-home-reveal>
        <p className={styles.kicker}>Les professionnels HomeFix</p>
        <h2 id="featured-title" tabIndex={-1}>{search ? "Professionnels en tête correspondant à votre recherche" : <>Des experts de confiance,<br />près de chez vous.</>}</h2>
        {search ? <div className={styles.searchSummary}><p className={styles.lede}>{[search.service, search.location].filter(Boolean).join(" · ") || "Tous les services, partout en Tunisie"}. L’annuaire complet est accessible depuis votre espace client.</p><button type="button" className={styles.textLink} onClick={() => { onReset(); document.getElementById("featured-title")?.focus(); }}>Effacer les filtres <X size={15} aria-hidden="true" /></button></div>
          : <p className={styles.lede}>Retrouvez les professionnels en tête par spécialité. Le classement tient compte des interventions terminées et des gains nets, à parts égales.</p>}
        <Link href={directoryHref} prefetch={false} className={styles.primary}>{search ? "Ouvrir l’annuaire complet" : "Découvrir nos professionnels"} <ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
      {visible?.length ? (
        <div className={styles.professionalsGrid}>
          {visible.map((professional, index) => <ProfessionalCard key={professional.specialty + ":" + professional.id} professional={professional} index={index} />)}
        </div>
      ) : (
        <div className={styles.status} role="status"><ShieldCheck size={26} strokeWidth={1.6} aria-hidden="true" />
          <p>{unavailable ? "Le classement est momentanément indisponible."
            : !professionals ? "Chargement du classement…"
              : search ? "Aucun profil en tête ne correspond à cette recherche. L’annuaire complet peut proposer d’autres profils."
                : "Le classement sera disponible après les premières interventions terminées."}</p>
        </div>
      )}
    </section>
  );
}
