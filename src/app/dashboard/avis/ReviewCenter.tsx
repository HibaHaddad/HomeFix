"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, CircleCheck, MessageSquareText, RotateCcw, Search, Star } from "lucide-react";
import type { clientReviewHistory } from "@/app/lib/client-workspace";
import ReviewEditor from "@/components/client/ReviewEditor";
import { dateLabel } from "@/lib/client-domain";
import styles from "./ReviewCenter.module.css";

type Review = Awaited<ReturnType<typeof clientReviewHistory>>["reviews"][number];
const pageSize = 6;
const normalize = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr").trim();

function Avatar({ professional, name }: { professional: Review["professional"]; name: string }) {
  const [failed, setFailed] = useState(false);
  return <span className={styles.avatar} aria-hidden="true">
    {name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toLocaleUpperCase("fr")}
    {professional.profilePhotoMime && !failed &&
      <Image unoptimized width={46} height={46} src={`/api/client/professionnels/${professional.id}/photo`} alt="" onError={() => setFailed(true)}/>}
  </span>;
}

export default function ReviewCenter({ reviews, before }: { reviews: Review[]; before?: number }) {
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(() => {
    const index = before ? reviews.findIndex(review => review.id < before) : 0;
    return Math.floor(Math.max(0, index) / pageSize) + 1;
  });
  const search = normalize(query);
  const filtered = reviews.filter(({ professional, published, rating, comment }) =>
    (!search || normalize([professional.businessName, professional.name].join(" ")).includes(search)) &&
    (!status || published === (status === "published")) &&
    (!type || (type === "rated" && rating !== null) || (type === "unrated" && rating === null) ||
      (type === "written" && comment.trim()) || (type === "noComment" && !comment.trim())));
  const pages = Math.ceil(filtered.length / pageSize);
  const current = Math.max(1, Math.min(page, pages));
  const start = (current - 1) * pageSize;
  const visible = filtered.slice(start, start + pageSize);
  const stats = [
    { label: "Total des avis", value: reviews.length, icon: MessageSquareText },
    { label: "Avis publiés", value: reviews.filter(r => r.published).length, icon: CircleCheck },
    { label: "Avis avec note", value: reviews.filter(r => r.rating !== null).length, icon: Star },
  ];
  function reset() {
    setQuery(""); setStatus(""); setType(""); setPage(1);
  }

  return <div className={styles.center}>
    <header className={styles.hero}>
      <div><span>Votre expérience</span><h1>Mes avis</h1><p>Retrouvez les avis que vous avez laissés aux professionnels.</p></div>
    </header>
    <dl className={styles.stats}>
      {stats.map(({ icon: Icon, label, value }) => <div key={label}><dt><Icon size={18}/>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    {reviews.length > 0 && <>
      <div role="search" aria-label="Filtrer mes avis" className={styles.filters}>
        <label><Search size={17}/><input type="search" value={query} aria-label="Rechercher un professionnel"
          placeholder="Rechercher un professionnel…" onChange={e => { setQuery(e.target.value); setPage(1); }}/></label>
        <select value={type} aria-label="Type d’avis" onChange={e => { setType(e.target.value); setPage(1); }}>
          <option value="">Tous les types</option>
          <option value="rated">Avec note</option>
          <option value="unrated">Sans note</option>
          <option value="written">Avec commentaire</option>
          <option value="noComment">Sans commentaire</option>
        </select>
        <select value={status} aria-label="Statut de publication" onChange={e => { setStatus(e.target.value); setPage(1); }}>
          <option value="">Tous les statuts</option>
          <option value="published">Publiés</option>
          <option value="unpublished">Non publiés</option>
        </select>
        <button type="button" title="Réinitialiser les filtres" aria-label="Réinitialiser les filtres" onClick={reset}><RotateCcw size={16}/></button>
      </div>
      <p role="status" className={styles.count}>{filtered.length ? `${start + 1}–${start + visible.length} sur ${filtered.length} avis` : "0 avis"}</p>
    </>}
    {visible.length ? <div className={styles.grid}>
      {visible.map(review => {
        const pro = review.professional;
        const name = pro.businessName || pro.name;
        return <article key={review.id} id={`avis-${review.id}`} className={styles.card}>
          <Link href={`/dashboard/professionnels/${pro.id}#avis`} className={styles.profile}>
            <Avatar professional={pro} name={name}/>
            <div><h2>{name}</h2><time dateTime={review.createdAt}>{dateLabel(review.createdAt)}</time></div>
            <ArrowUpRight size={17}/>
          </Link>
          <ReviewEditor review={review} editable={review.editable}/>
        </article>;
      })}
    </div> : <section className={styles.empty}>
      <MessageSquareText size={28}/>
      {reviews.length ? <>
        <h2>Aucun avis ne correspond à votre recherche.</h2>
        <button type="button" onClick={reset}>Réinitialiser les filtres</button>
      </> : <>
        <h2>Vous n’avez pas encore laissé d’avis</h2>
        <p>Choisissez un professionnel et déposez votre avis depuis son profil.</p>
        <Link href="/dashboard/professionnels">Voir les professionnels<ArrowUpRight size={15}/></Link>
      </>}
    </section>}
    {pages > 1 && <nav className={styles.pages} aria-label="Pagination de mes avis">
      <button type="button" disabled={current === 1} onClick={() => setPage(current - 1)}><ChevronLeft size={16}/>Précédent</button>
      <div>
        {Array.from({ length: pages }, (_, i) => {
          const number = i + 1;
          if (pages > 7 && number !== 1 && number !== pages && Math.abs(number - current) > 1) {
            return Math.abs(number - current) === 2 ? <span key={number}>…</span> : null;
          }
          return <button key={number} type="button" aria-current={number === current ? "page" : undefined}
            aria-label={`Page ${number}`} onClick={() => setPage(number)}>{number}</button>;
        })}
      </div>
      <button type="button" disabled={current === pages} onClick={() => setPage(current + 1)}>Suivant<ChevronRight size={16}/></button>
    </nav>}
  </div>;
}
