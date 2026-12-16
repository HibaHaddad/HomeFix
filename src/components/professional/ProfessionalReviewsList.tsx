"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, MessageSquare, RotateCcw, Star, Wrench } from "lucide-react";
import styles from "./ProfessionalReviews.module.css";
import ReportReview from "./ReportReview";

type Review = {
  id: number;
  rating: number | null;
  comment: string;
  createdAt: string;
  client: { name: string; photo?: string };
  request: { id: number; title: string } | null;
};

const PAGE_SIZE = 6;
const dateLabel = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "Africa/Tunis" });

function Stars({ rating }: { rating: number }) {
  return <span className={styles.stars} role="img" aria-label={`${rating.toLocaleString("fr-FR")} sur 5`}>
    {[0, 1, 2, 3, 4].map(index => <span key={index}>
      <Star aria-hidden="true"/>
      <span style={{ width: `${Math.min(1, Math.max(0, rating - index)) * 100}%` }}><Star fill="currentColor" aria-hidden="true"/></span>
    </span>)}
  </span>;
}

export default function ProfessionalReviewsList({ reviews }: { reviews: Review[] }) {
  const [selectedDate, setSelectedDate] = useState("");
  const [intervention, setIntervention] = useState("");
  const [page, setPage] = useState(1);
  const rated = reviews.filter((review) => review.rating !== null);
  const average = rated.length ? (rated.reduce((sum, review) => sum + review.rating!, 0) / rated.length).toFixed(1) : "—";
  const interventions = Array.from(new Map(reviews.flatMap((review) => review.request ? [[review.request.id, review.request] as const] : [])).values());
  const filtered = reviews.filter((review) => {
    // Match the selected calendar day in Tunisia.
    const date = new Date(new Date(review.createdAt).getTime() + 3600000).toISOString().slice(0, 10);
    return (!selectedDate || date === selectedDate)
      && (!intervention || (intervention === "none" ? !review.request : String(review.request?.id) === intervention));
  });
  const hasFilters = Boolean(selectedDate || intervention);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const reset = () => { setSelectedDate(""); setIntervention(""); setPage(1); };

  const panel = useRef<HTMLElement>(null);
  function navigate(next: number) {
    setPage(next);
    if (panel.current && panel.current.getBoundingClientRect().top < 75) {
      panel.current.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }
  }

  return <>
    <header className={styles.hero}>
      <div className={styles.intro}>
        <span><Star size={23} aria-hidden="true"/></span>
        <div><h1>Avis clients</h1><p>Les retours de vos interventions, au même endroit.</p></div>
      </div>
      <div className={styles.summary}>
        <div><span>Note moyenne des avis publiés</span>
          <strong>{average.replace(".", ",")}<small> / 5</small></strong>
        </div>
        <div>
          {rated.length ? <Stars rating={Number(average)}/> : <span>Aucune note publiée</span>}
          <p>{reviews.length} avis publié{reviews.length > 1 ? "s" : ""}</p>
        </div>
      </div>
    </header>
    <section ref={panel} className={styles.panel} aria-labelledby="review-list-title">
      <h2 id="review-list-title">Les avis de vos clients</h2>
      <div className={styles.filters}>
        <label><span><CalendarDays size={13} />Date</span><input type="date" value={selectedDate} onChange={(event) => { setSelectedDate(event.target.value); setPage(1); }} /></label>
        <label className={styles.intervention}><span><Wrench size={13} />Intervention</span><select value={intervention} onChange={(event) => { setIntervention(event.target.value); setPage(1); }}><option value="">Toutes les interventions</option>{interventions.map((request) => <option key={request.id} value={request.id}>{request.title}</option>)}{reviews.some((review) => !review.request) && <option value="none">Sans intervention associée</option>}</select></label>
        {hasFilters && <button className={styles.reset} type="button" onClick={reset}><RotateCcw size={13} />Réinitialiser</button>}
      </div>
      <p className={styles.count} role="status">{filtered.length} avis{hasFilters ? " correspondant aux filtres" : " au total"}{filtered.length > PAGE_SIZE && ` · Avis ${startIndex + 1} à ${Math.min(startIndex + PAGE_SIZE, filtered.length)}`}</p>
      <div className={styles.list} key={`${currentPage}-${selectedDate}-${intervention}`}>
        {filtered.slice(startIndex, startIndex + PAGE_SIZE).map(review => {
          const initials = review.client.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase();
          return <article key={review.id} className={styles.review}>
            <header>
              <span className={styles.avatar} aria-hidden="true" style={review.client.photo ? { backgroundImage: `url(${review.client.photo})` } : undefined}>
                {!review.client.photo && initials}
              </span>
              <div><h3>{review.client.name}</h3>{review.request && <p>{review.request.title}</p>}</div>
              <time dateTime={review.createdAt}>{dateLabel.format(new Date(review.createdAt))}</time>
            </header>
            {review.comment && <p className={styles.comment}>{review.comment}</p>}
            <footer>
              {review.rating !== null ? <Stars rating={review.rating}/> : <span className={styles.written}><MessageSquare size={14}/>Avis écrit</span>}
              <ReportReview id={review.id}/>
            </footer>
          </article>;
        })}
      </div>
      {!filtered.length && <div className={styles.empty}>
        <MessageSquare size={23}/>
        <p>{hasFilters ? "Aucun avis ne correspond à ces filtres." : "Les avis apparaîtront après le paiement confirmé des interventions."}</p>
        {hasFilters && <button type="button" onClick={reset}>Afficher tous les avis</button>}
      </div>}
    {pageCount > 1 && <nav className={styles.pagination} aria-label="Pagination des avis">
      <button type="button" disabled={currentPage === 1} onClick={() => navigate(currentPage - 1)}><ChevronLeft size={14} />Précédent</button>
      <span aria-live="polite">Page {currentPage} sur {pageCount}</span>
      <button type="button" disabled={currentPage === pageCount} onClick={() => navigate(currentPage + 1)}>Suivant<ChevronRight size={14} /></button>
    </nav>}
    </section>
  </>;
}

export function ReviewsError({ penalties = false }: { penalties?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <div role="alert" className={styles.empty}>
    <p>{penalties ? "Les pénalités de notation sont indisponibles." : "Impossible de charger vos avis clients."}</p>
    <button disabled={pending} type="button" onClick={() => start(() => router.refresh())}>
      {pending ? "Chargement…" : "Réessayer"}
    </button>
  </div>;
}
