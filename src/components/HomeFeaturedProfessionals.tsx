"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowUpRight, CircleCheck, MapPin, ShieldCheck, X } from "lucide-react";
import type { FeaturedProfessional } from "@/app/lib/featured-professionals";
import { normalizeSearchTerm } from "@/lib/directory-filters";
import { normalizeCategoryName } from "@/lib/service-categories";
import type { HomeSearch } from "./HomeDiscovery";
import styles from "@/app/HomePage.module.css";

const countFormatter = new Intl.NumberFormat("fr-TN");

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join("").toLocaleUpperCase("fr");
}

function ProfessionalCard({ professional, loadPhoto }: { professional: FeaturedProfessional; loadPhoto: boolean }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  return (
    <article className={styles.professional}>
      <div className={styles.professionalPhoto} aria-hidden="true">
        <span>{initials(professional.name)}</span>
        {professional.hasPhoto && loadPhoto && !photoFailed && (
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

const mobileQuery = "(max-width: 670px)";

function ProfessionalCarousel({ items }: { items: FeaturedProfessional[] }) {
  const [start, setStart] = useState(0);
  const [mobile, setMobile] = useState(() => window.matchMedia(mobileQuery).matches);
  const carousel = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const size = mobile ? 1 : 2;
  const last = Math.max(0, items.length - size);
  const first = Math.min(start, last);

  useEffect(() => {
    const media = window.matchMedia(mobileQuery);
    function resize() {
      setMobile(media.matches);
      setStart(current => Math.min(current, Math.max(0, items.length - (media.matches ? 1 : 2))));
    }
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, [items.length]);

  function move(direction: number) {
    const next = first + direction;
    if (next < 0 || next > last) return;
    const active = document.activeElement;
    if (active && carousel.current?.contains(active) &&
      (active.closest("a") || (next === 0 && active.matches("[data-previous]")) ||
       (next === last && active.matches("[data-next]")))) {
      carousel.current.focus({ preventScroll: true });
    }
    setStart(next);
  }

  return (
    <div ref={carousel} className={styles.carousel} role="group" aria-roledescription="carrousel"
      aria-label="Professionnels par spécialité" tabIndex={last ? 0 : -1} data-home-reveal="1"
      onKeyDown={event => {
        if (event.altKey || event.ctrlKey || event.metaKey || !last) return;
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          event.preventDefault();
          move(event.key === "ArrowRight" ? 1 : -1);
        }
      }}
      onTouchStart={event => {
        const point = event.touches[0];
        touch.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
      }}
      onTouchCancel={() => { touch.current = null; }}
      onTouchEnd={event => {
        if (!touch.current) return;
        const dx = event.changedTouches[0].clientX - touch.current.x;
        const dy = event.changedTouches[0].clientY - touch.current.y;
        touch.current = null;
        if (Math.abs(dx) >= 42 && Math.abs(dx) > Math.abs(dy) * 1.3) move(dx < 0 ? 1 : -1);
      }}>
      <div className={styles.professionalsGrid}>
        {items.map((professional, index) => {
          const offset = index - first;
          const visible = offset >= 0 && offset < size;
          return (
            <div key={professional.specialty + ":" + professional.id} className={styles.slide}
              inert={!visible} data-position={visible ? "visible" : offset < 0 ? "before" : "after"}
              style={{ "--offset": Math.max(-1, Math.min(offset, size)) } as CSSProperties}>
              <ProfessionalCard professional={professional} loadPhoto={offset >= -1 && offset <= size}/>
            </div>
          );
        })}
      </div>
      {first > 0 && <button type="button" data-previous className={styles.carouselArrow}
        aria-label="Professionnel précédent" onClick={() => move(-1)}><ArrowLeft aria-hidden="true"/></button>}
      {first < last && <button type="button" data-next className={styles.carouselArrow}
        aria-label="Professionnel suivant" onClick={() => move(1)}><ArrowRight aria-hidden="true"/></button>}
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {items.slice(first, first + size).map(item => item.name + ", " + item.specialty).join(" · ")}
      </span>
    </div>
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
      <div className={styles.professionalStage}>
        {visible?.length ? (
          <ProfessionalCarousel key={directoryHref} items={visible} />
        ) : (
          <div className={styles.status} role="status"><ShieldCheck size={26} strokeWidth={1.6} aria-hidden="true" />
            <p>{unavailable ? "Le classement est momentanément indisponible."
              : !professionals ? "Chargement du classement…"
                : search ? "Aucun profil en tête ne correspond à cette recherche. L’annuaire complet peut proposer d’autres profils."
                  : "Aucun professionnel disponible pour le moment."}</p>
          </div>
        )}
      </div>
    </section>
  );
}
