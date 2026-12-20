"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ArrowUpRight, CalendarDays, CheckCheck, ChevronLeft, ChevronRight, ClipboardList,
  Clock3, Download, Droplets, FileText, Flame, Hammer, Hourglass, Leaf, LockKeyhole,
  MapPin, MessageCircle, PaintRoller, Plug, RotateCcw, Search, Shapes, Snowflake,
  Sparkles, Wrench, Zap, type LucideIcon,
} from "lucide-react";
import type { WorkspaceData } from "@/app/lib/client-workspace";
import { tunisDay } from "@/lib/availability";
import { quoteLabel } from "@/lib/intervention-rules";
import { dateLabel, money, statusLabels } from "@/lib/client-domain";
import { getInterventionProgress, interventionSteps } from "@/lib/intervention-progress";
import { requestsForTracking } from "@/lib/request-list";
import { normalizeCategoryName, type CategoryIconName } from "@/lib/service-categories";
import WorkspaceForm from "./WorkspaceForm";
import styles from "./RequestTracking.module.css";

type RequestItem = WorkspaceData["requests"][number];
type Props = Pick<WorkspaceData, "requests" | "categories"> & {
  info: { title: string; description: string; eyebrow: string };
};
const icons: Record<CategoryIconName, LucideIcon> = {
  wrench: Wrench, droplets: Droplets, zap: Zap, snowflake: Snowflake, flame: Flame,
  key: LockKeyhole, hammer: Hammer, paintbrush: PaintRoller, sparkles: Sparkles,
  plug: Plug, leaf: Leaf, shapes: Shapes,
};
const groups = [
  { value: "", label: "Total des demandes", icon: ClipboardList, statuses: [] },
  { value: "ongoing", label: "En cours", icon: Wrench, statuses: ["BOOKED", "EN_ROUTE", "IN_PROGRESS"] },
  { value: "waiting", label: "En attente", icon: Hourglass, statuses: ["SENT", "QUOTED", "PRICE_ACCEPTED"] },
  { value: "COMPLETED", label: "Terminées", icon: CheckCheck, statuses: ["COMPLETED"] },
];
const pageSize = 4;

function Progress({ request }: { request: RequestItem }) {
  const progress = getInterventionProgress(request);
  if (progress.stopped || !groups.some(group => group.statuses.includes(request.status))) return null;
  return <div className={styles.progress} role="progressbar" aria-label="Progression de la demande"
    aria-valuenow={progress.index + 1} aria-valuemax={interventionSteps.length} aria-valuetext={progress.label}>
    {interventionSteps.map((label, index) => <span key={label} title={label}
      data-step={index < progress.index || progress.finished ? "done" : index === progress.index ? "current" : undefined}/>)}
    <small>Étape {progress.index + 1}/{interventionSteps.length}</small>
  </div>;
}

function RequestCard({ r, icon: Icon }: { r: RequestItem; icon: LucideIcon }) {
  const quote = r.quotes[0];
  const pro = r.professional;
  const name = pro?.businessName || pro?.name;
  return <article className={styles.card}>
    <div className={styles.top}>
      <span className={styles.tile}><Icon size={21}/></span>
      <div className={styles.title}><small>{r.category}</small><h2>{r.title}</h2></div>
      <span className={styles.badge} data-status={r.status}>{quoteLabel(r.status, quote) ?? statusLabels[r.status] ?? r.status}</span>
    </div>
    <Progress request={r}/>
    <p className={styles.message}>{r.message}</p>
    <div className={styles.meta}>
      <span><MapPin size={14}/>{r.address || "Adresse à préciser"}</span>
      <span><Clock3 size={14}/><time dateTime={r.createdAt}>{dateLabel(r.createdAt)}</time></span>
      <span data-urgency={r.urgency}>Urgence · {statusLabels[r.urgency] || r.urgency}</span>
      {r.preferredDates && <span><CalendarDays size={14}/>{r.preferredDates}</span>}
    </div>
    {(r.booking || quote) && <div className={styles.details}>
      {r.booking && <div><span><CalendarDays size={15}/>Rendez-vous</span>
        <strong>{dateLabel(r.booking.startsAt)}</strong>
        <small>{statusLabels[r.booking.status] || r.booking.status}</small>
      </div>}
      {quote && <div><span><FileText size={15}/>Dernier devis</span>
        <strong>{money(quote.amountMillimes)}</strong>
        <small>{statusLabels[quote.status] || quote.status}</small>
      </div>}
    </div>}
    {r.attachments.length > 0 && <div className={styles.files}>
      {r.attachments.map(a => <a href={`/api/client/fichiers/${a.id}`} key={a.id}><Download size={14}/>{a.name}</a>)}
    </div>}
    <div className={styles.footer}>
      <div className={styles.person}>
        {pro && <span className={styles.avatar} aria-hidden="true">{name?.[0]}
          {pro.profilePhotoMime && <span style={{ backgroundImage: `url(/api/client/professionnels/${pro.id}/photo)` }}/>}
        </span>}
        <strong>{name || "Aucun professionnel sélectionné"}</strong>
      </div>
      <div className={styles.actions}>
        {["SENT", "QUOTED"].includes(r.status) && <WorkspaceForm action="request.cancel" values={{ requestId: r.id }}
          label="Annuler la demande" className={styles.cancel} confirm="Annuler cette demande ?"/>}
        <Link href={r.professionalId ? `/dashboard/messagerie?demande=${r.conversationId ?? r.id}` : "/dashboard/professionnels"}>
          {r.professionalId ? <><MessageCircle size={15}/>Échanger</> : <>Choisir un pro<ArrowUpRight size={15}/></>}
        </Link>
      </div>
    </div>
  </article>;
}

export default function RequestTracking({ requests: allRequests, categories, info }: Props) {
  const requests = requestsForTracking(allRequests);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [professionalId, setProfessionalId] = useState("");
  const [day, setDay] = useState("");
  const [page, setPage] = useState(1);
  const professionals = new Map(requests.flatMap(r => r.professional ? [[r.professional.id, r.professional] as const] : []));
  const categoryIcons = new Map(categories.map(c => [normalizeCategoryName(c.name),
    Object.hasOwn(icons, c.icon) ? icons[c.icon as CategoryIconName] : Wrench]));
  const selected = groups.find(group => group.value === status);
  const exactStatuses = new Set(requests.map(r => r.status));
  if (status && (!selected || selected.statuses.length === 1)) exactStatuses.add(status);
  const search = query.toLocaleLowerCase("fr");
  const filtered = requests.filter(r =>
    (!query || `${r.title} ${r.message}`.toLocaleLowerCase("fr").includes(search)) &&
    (!status || (selected ? selected.statuses.includes(r.status) : r.status === status)) &&
    (!professionalId || r.professionalId === Number(professionalId)) &&
    (!day || (r.booking && tunisDay(r.booking.startsAt) === day)));
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  function reset() {
    setQuery(""); setStatus(""); setProfessionalId(""); setDay(""); setPage(1);
  }
  function selectStatus(value: string) {
    setStatus(value); setPage(1);
  }

  return <div className={styles.tracker}>
    <header className={styles.hero}>
      <div><span>{info.eyebrow}</span><h1>{info.title}</h1><p>{info.description}</p></div>
    </header>
    <div className={styles.stats} role="group" aria-label="Filtrer les demandes de cette liste">
      {groups.map(({ value, label, icon: Icon, statuses }) => {
        const count = statuses.length ? requests.filter(r => statuses.includes(r.status)).length : requests.length;
        return <button type="button" key={label} aria-pressed={status === value} onClick={() => selectStatus(value)}
          title={statuses.length ? statuses.map(s => statusLabels[s]).join(" · ") : "Tous les statuts"}>
          <Icon size={19}/><strong>{count}</strong><span>{label}</span>
        </button>;
      })}
    </div>
    {requests.length > 0 && <>
      <div className={styles.filters} role="search" aria-label="Filtrer mes demandes">
        <label><Search size={17}/><input type="search" value={query} aria-label="Rechercher dans les titres et descriptions"
          onChange={e => { setQuery(e.target.value); setPage(1); }} placeholder="Titre ou description…"/></label>
        <select aria-label="Statut" value={status} onChange={e => selectStatus(e.target.value)}>
          <option value="">Tous les statuts</option>
          <optgroup label="Groupes">
            {groups.filter(group => group.statuses.length > 1).map(group =>
              <option key={group.value} value={group.value}>Groupe · {group.label}</option>)}
          </optgroup>
          <optgroup label="Statuts précis">
            {[...exactStatuses].map(s =>
              <option key={s} value={s}>{statusLabels[s] || s}</option>)}
          </optgroup>
        </select>
        <select aria-label="Professionnel" value={professionalId} onChange={e => { setProfessionalId(e.target.value); setPage(1); }}>
          <option value="">Tous les professionnels</option>
          {[...professionals.values()].map(p => <option key={p.id} value={p.id}>{p.businessName || p.name}</option>)}
        </select>
        <input type="date" title="Date proposée" aria-label="Date proposée" value={day} onChange={e => { setDay(e.target.value); setPage(1); }}/>
        <button type="button" onClick={reset} title="Réinitialiser les filtres" aria-label="Réinitialiser les filtres"><RotateCcw size={16}/></button>
      </div>
      <p className={styles.results} role="status">{filtered.length} demande{filtered.length !== 1 && "s"} dans cette liste</p>
    </>}
    {visible.length > 0 ? <div className={styles.list}>
      {visible.map(r => <RequestCard key={r.id} r={r} icon={categoryIcons.get(normalizeCategoryName(r.category)) || Wrench}/>)}
    </div> : <div className={styles.empty}>
      <ClipboardList size={32}/>
      {requests.length ? <>
        <h2>Aucune demande ne correspond aux filtres.</h2>
        <button type="button" onClick={reset}>Réinitialiser les filtres</button>
      </> : <>
        <h2>Aucune demande pour le moment.</h2>
        <p>Consultez le profil d’un professionnel pour choisir un créneau, ou discutez avec lui avant de demander une intervention.</p>
        <Link href="/dashboard/professionnels">Trouver un professionnel<ArrowUpRight size={15}/></Link>
      </>}
    </div>}
    {pageCount > 1 && <nav className={styles.pages} aria-label="Pagination des demandes">
      <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16}/>Précédent</button>
      <span aria-live="polite">Page {currentPage} sur {pageCount}</span>
      <button type="button" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Suivant<ChevronRight size={16}/></button>
    </nav>}
  </div>;
}
