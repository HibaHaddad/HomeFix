"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BadgeCheck, CheckCheck, ChevronDown, Clock3, EyeOff, Flag, MessageSquareText, RotateCcw, Search, SearchX, ShieldCheck, SlidersHorizontal, Star, X } from "lucide-react";
import type { adminReviews, reviewFilters } from "@/app/lib/admin-operations";
import DirectoryPagination from "./DirectoryPagination";
import { ReviewCard, ReviewDrawer } from "./ReviewCase";
import s from "./AdminUsersList.module.css";

type Filters = ReturnType<typeof reviewFilters>;
type Props = { data: Awaited<ReturnType<typeof adminReviews>>; filters: Filters; reviewId?: number };
const labels: Record<string, string> = {
  ALL: "Tous", PUBLISHED: "Publiés", PENDING: "En attente", REPORTED: "Signalés", HIDDEN: "Masqués", UNPUBLISHED: "Non publiés",
};
const ratings = ["5", "4", "3", "2", "1", "none"];
const ratingLabel = (rating: string) => rating === "none" ? "Sans note" : `${rating} / 5`;
const number = new Intl.NumberFormat("fr-FR");
const reset = { status: "ALL", rating: "", q: "", oldest: false };

function href(filters: Filters, page = 1, reviewId?: number) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.status !== "ALL") params.set("status", filters.status);
  if (filters.rating) params.set("rating", filters.rating);
  if (filters.oldest) params.set("sort", "oldest");
  if (reviewId) params.set("reviewId", String(reviewId));
  if (page > 1) params.set("page", String(page));
  return params.size ? `/admin/avis?${params}` : "/admin/avis";
}

export default function ReviewInbox({ data, filters, reviewId }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [selected, select] = useState(reviewId);
  const [saved, setSaved] = useState<number>();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const search = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const current = data.rows.find(row => row.id === selected);
  useEffect(() => {
    function restore() {
      clearTimeout(timer.current);
      if (search.current) search.current.value = new URLSearchParams(location.search).get("q") ?? "";
    }
    window.addEventListener("popstate", restore);
    return () => { clearTimeout(timer.current); window.removeEventListener("popstate", restore); };
  }, []);
  useEffect(() => {
    if (!saved) return;
    const id = setTimeout(() => setSaved(undefined), 4500);
    return () => clearTimeout(id);
  }, [saved]);

  function apply(patch: Partial<Filters>) {
    clearTimeout(timer.current);
    select(undefined);
    const next = { ...filters, q: search.current?.value.trim() ?? filters.q, ...patch };
    if (search.current) search.current.value = next.q;
    startTransition(() => router.replace(href(next), { scroll: false }));
  }

  const metrics = [
    { key: "PUBLISHED", label: "Avis publiés", count: data.published, icon: BadgeCheck },
    { key: "PENDING", label: "En attente", count: data.pending, icon: Clock3 },
    { key: "REPORTED", label: "Signalements à examiner", count: data.reported, icon: Flag },
    { key: "HIDDEN", label: "Avis masqués", count: data.hidden, icon: EyeOff },
  ];
  const tabs = [{ key: "ALL", count: data.all }, ...metrics.map(m => ({ key: m.key, count: m.key === "REPORTED" ? data.flagged : m.count }))];
  const count = Number(filters.status !== "ALL") + Number(!!filters.rating);
  const filtered = count || filters.q || reviewId;
  const url = href(filters, data.page, reviewId);
  function success(id: number) { select(undefined); setSaved(id); }

  return <div className={`admin-content ${s.directory} sp-inbox ar-inbox`}>
    <header className={`${s.hero} sp-hero`}>
      <div><span>Confiance et qualité</span><h1>Avis et modération</h1>
        <p>Examinez les retours des clients et les signalements de la communauté.</p>
      </div>
      <div className={s.art} aria-hidden="true"><ShieldCheck size={54} strokeWidth={1.4} />
        <i><MessageSquareText size={17} /></i><i><Star size={20} fill="currentColor" /></i>
      </div>
    </header>
    <section className="sp-stats" aria-label="Statistiques des avis">
      {metrics.map(({ key, icon: Icon, count, label }) => <button key={key} className="cc-kpi sp-metric" data-scope={key}
        aria-pressed={filters.status === key} onClick={() => apply({ status: filters.status === key ? "ALL" : key })}>
        <i><Icon size={22} /></i><span>{label}</span><strong>{number.format(count)}</strong>
      </button>)}
    </section>
    <section className={`${s.panel} sp-box`} aria-labelledby="ar-list-title">
      <div className={s.heading}><MessageSquareText size={20} /><h2 id="ar-list-title">Avis de la communauté</h2>
        <span role="status">{pending ? "Mise à jour…" : `${number.format(data.total)} résultat${data.total > 1 ? "s" : ""}`}</span>
      </div>
      <div className="sp-tabs" role="group" aria-label="Filtrer les avis">
        {tabs.map(({ key, count }) => <button key={key} data-scope={key} aria-pressed={filters.status === key}
          onClick={() => apply({ status: key })}>{labels[key]}<b>{number.format(count)}</b></button>)}
      </div>
      <div className="sp-tools">
        <label><Search size={17} /><input type="search" ref={search} defaultValue={filters.q} maxLength={100}
          aria-label="Rechercher un avis" placeholder="Commentaire, client ou professionnel…"
          onKeyDown={e => { if (e.key === "Enter") apply({}); }}
          onChange={() => { clearTimeout(timer.current); timer.current = setTimeout(() => apply({}), 350); }} /></label>
        <button className="sp-filter" aria-haspopup="dialog" onClick={() => {
          panel.current?.querySelector("form")?.reset();
          panel.current?.showModal();
        }}><SlidersHorizontal size={16} />Filtres{count > 0 && <b>{count}</b>}</button>
        <label><select aria-label="Trier les avis" value={filters.oldest ? "oldest" : "newest"}
          onChange={e => apply({ oldest: e.target.value === "oldest" })}>
          <option value="newest">Plus récents</option><option value="oldest">Plus anciens</option>
        </select><ChevronDown size={15} /></label>
      </div>
      <dialog ref={panel} className="sp-panel" aria-labelledby="ar-filter-title">
        <form key={url} onSubmit={event => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          apply({ status: String(values.get("status")), rating: String(values.get("rating")) });
          panel.current?.close();
        }}>
          <header><h2 id="ar-filter-title"><SlidersHorizontal size={18} />Filtres avancés</h2>
            <button type="button" aria-label="Fermer" onClick={() => panel.current?.close()}><X size={17} /></button>
          </header>
          <label>Statut de l’avis<select name="status" defaultValue={filters.status}>
            {Object.entries(labels).map(([key, value]) => <option value={key} key={key}>{value}</option>)}
          </select></label>
          <label>Note du client<select name="rating" defaultValue={filters.rating}><option value="">Toutes les notes</option>
            {ratings.map(r => <option key={r} value={r}>{ratingLabel(r)}</option>)}
          </select></label>
          <footer><button type="button" onClick={() => { apply(reset); panel.current?.close(); }}><RotateCcw size={14} />Réinitialiser</button>
            <button type="submit">Appliquer</button></footer>
        </form>
      </dialog>
      {!!filtered && <div className="sp-chips">
        {reviewId && <button aria-label="Retirer le filtre par avis" onClick={() => apply({})}>Avis n° {reviewId}<X size={13} /></button>}
        {filters.q && <button aria-label="Retirer la recherche" onClick={() => apply({ q: "" })}>{filters.q}<X size={13} /></button>}
        {filters.status !== "ALL" && <button aria-label="Retirer le statut" onClick={() => apply({ status: "ALL" })}>{labels[filters.status]}<X size={13} /></button>}
        {filters.rating && <button aria-label="Retirer la note" onClick={() => apply({ rating: "" })}>{ratingLabel(filters.rating)}<X size={13} /></button>}
        <button onClick={() => apply(reset)}>Tout effacer</button>
      </div>}
      {data.rows.length ? <div className="ar-cards" aria-busy={pending} key={url}>
        {data.rows.map(review => <ReviewCard key={review.id} review={review} open={() => { clearTimeout(timer.current); select(review.id); }} onSuccess={() => success(review.id)} />)}
      </div> : <div className={s.empty}>
        {filtered ? <SearchX size={32} /> : <Star size={32} />}
        <h3>{filtered ? "Aucun avis correspondant" : "Aucun avis reçu"}</h3>
        <p>{filtered ? "Essayez un autre mot-clé ou retirez un filtre." : "Les avis des clients apparaîtront ici."}</p>
        {!!filtered && <button className={s.action} onClick={() => apply(reset)}>Afficher tous les avis</button>}
      </div>}
      <DirectoryPagination label="Pagination des avis" matching={data.total} page={data.page}
        pageSize={data.take} pageCount={Math.ceil(data.total / data.take)} href={page => href(filters, page)} />
    </section>
    {current && <ReviewDrawer review={current} close={() => select(undefined)} onSuccess={() => success(current.id)} />}
    {saved && <div className="ar-toast" role="status"><CheckCheck size={17} />Avis n° {saved} · Action enregistrée
      <button aria-label="Masquer la notification" onClick={() => setSaved(undefined)}><X size={15} /></button></div>}
  </div>;
}
