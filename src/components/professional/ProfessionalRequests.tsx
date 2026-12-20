"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ArrowUpRight, CalendarDays, CheckCheck, ChevronDown, ChevronLeft, ChevronRight,
  ClipboardList, Clock3, FileText, Hourglass, Inbox, MapPin, MessageSquare,
  RotateCcw, Search, SlidersHorizontal, UserRound,
} from "lucide-react";
import { InterventionCard, type Intervention } from "@/components/client/ConversationInterventions";
import { tunisDay, tunisTime } from "@/lib/availability";
import { quoteLabel } from "@/lib/intervention-rules";
import { money, statusLabels } from "@/lib/client-domain";
import { reservationStatus } from "@/lib/reservation-status";
import { normalizeCategoryName } from "@/lib/service-categories";
import TrackerCard, { stages } from "./TrackerCard";
import styles from "./ProfessionalRequests.module.css";

export type ProfessionalRequest = Intervention & { client: { id: number; name: string } };
const requestDate = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Africa/Tunis", dateStyle: "medium", timeStyle: "short", hourCycle: "h23",
});
const dateLabel = (value: string) => requestDate.format(new Date(value));
const emptyFilters = { query: "", status: "", client: "", date: "" };
const labels: Record<string, string> = { ...statusLabels, SENT: "Demande reçue", QUOTED: "Devis envoyé", REJECTED: "Refusée" };
const counters = [
  { value: "", label: "Total des demandes", icon: ClipboardList },
  { value: "todo", label: "À traiter", icon: Hourglass },
  { value: "COMPLETED", label: "Terminées", icon: CheckCheck },
  { value: "EXPIRED", label: "Expirées", icon: Clock3 },
];

function describe(request: ProfessionalRequest, now: number) {
  const { status, booking, quotes: [quote] } = request;
  const state = booking && reservationStatus(status, booking, now);
  // Same pending criteria as the professional overview, including client-side decisions.
  const pending = ["SENT", "QUOTED", "PRICE_ACCEPTED"].includes(status)
    && state !== "EXPIRED" && state !== "CONFIRMED"
    && (state === "PROPOSED" || quote?.status === "NEGOTIATING" ||
      (state !== "COUNTER_PROPOSED" && !(status === "QUOTED" && quote?.status === "PENDING" && +new Date(quote.validUntil) > now)));
  return { request, state, status: state === "EXPIRED" ? state : status, pending };
}

type Row = ReturnType<typeof describe>;
const matches = (row: Row, status: string) => !status || (status === "todo" ? row.pending : row.status === status);

function RequestCard({ row, selected }: { row: Row; selected: boolean }) {
  const { request: r, status, state } = row;
  const [expanded, setExpanded] = useState(selected);
  const [visited, setVisited] = useState(selected);
  const quote = r.quotes[0];
  const initials = r.client.name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toLocaleUpperCase("fr");
  const detailsId = `request-details-${r.id}`;

  return <article className={styles.card} id={`intervention-${r.id}`}>
    <header className={styles.cardHead}>
      <span className={styles.avatar} aria-hidden="true">{initials}</span>
      <div>
        <div className={styles.client}>{r.client.name}<time dateTime={r.createdAt}>{dateLabel(r.createdAt)}</time></div>
        <h2>{r.title}</h2>
      </div>
      <span className={styles.badge} data-status={status}>{quoteLabel(status, quote) ?? labels[status] ?? status}</span>
    </header>
    <p className={styles.address}><MapPin size={15}/>{r.address || "Adresse à préciser"}</p>
    <div className={styles.summary}>
      <div>
        <CalendarDays size={18}/>
        <div><span>Rendez-vous</span>
          {r.booking ? <>
            <strong>{dateLabel(r.booking.startsAt)} – {tunisDay(r.booking.startsAt) === tunisDay(r.booking.endsAt)
              ? tunisTime(r.booking.endsAt) : dateLabel(r.booking.endsAt)}</strong>
            <small>{statusLabels[state || r.booking.status] || r.booking.status}</small>
          </> : <p>Aucun créneau proposé</p>}
        </div>
      </div>
      <div>
        <FileText size={18}/>
        <div><span>Dernier devis</span>
          {quote ? <>
            <strong>{money(quote.amountMillimes)}</strong>
            <small>{statusLabels[quote.status] || quote.status} · Valable jusqu’au {dateLabel(quote.validUntil)}</small>
          </> : <p>Aucun devis envoyé</p>}
        </div>
      </div>
    </div>
    <div className={styles.controls}>
      <button type="button" aria-expanded={expanded} aria-controls={detailsId}
        onClick={() => { setVisited(true); setExpanded(!expanded); }}>
        {expanded ? "Masquer les détails" : "Détails et actions"}<ChevronDown size={16}/>
      </button>
      <Link href={`/professionnel/messagerie?demande=${r.conversationId ?? r.id}`}>
        <MessageSquare size={16}/>Ouvrir la conversation<ArrowUpRight size={15}/>
      </Link>
    </div>
    <div id={detailsId} className={styles.details} inert={!expanded} data-open={expanded}>
      <div>{visited && <InterventionCard r={r} professional bodyOnly/>}</div>
    </div>
  </article>;
}

type Props = { tracking?: boolean; initialRequests: ProfessionalRequest[]; selected?: number };

export default function ProfessionalRequests({ initialRequests, selected, tracking = false }: Props) {
  const pageSize = tracking ? 2 : 5;
  const [records, setRecords] = useState(initialRequests);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(initialRequests.length >= 100);
  const [filters, setFilters] = useState(emptyFilters);
  const [requestedPage, setPage] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let running = false;
    async function refresh(initial?: ProfessionalRequest[]) {
      if (running || (!initial && document.visibilityState !== "visible")) return;
      running = true;
      try {
        // A direct link can prepend a request from an older batch.
        const all = new Map(initial?.map(r => [r.id, r]));
        let cursor = initial && initial.length >= 100 ? initial.at(-1)?.id : undefined;
        if (!initial || cursor) {
          do {
            const response = await fetch(`/api/interactions${cursor ? `?before=${cursor}` : ""}`, {
              signal: controller.signal, cache: "no-store",
            });
            if (!response.ok) throw new Error();
            const data: { requests: ProfessionalRequest[]; nextCursor: number | null } = await response.json();
            for (const request of data.requests) all.set(request.id, request);
            cursor = data.nextCursor ?? undefined;
          } while (cursor && !controller.signal.aborted);
        }
        if (controller.signal.aborted) return;
        setRecords([...all.values()].sort((a, b) => b.id - a.id));
        setNow(Date.now());
        setError(false);
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        running = false;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void refresh(initialRequests);
    const timer = setInterval(() => void refresh(), 5000);
    return () => { clearInterval(timer); controller.abort(); };
  }, [initialRequests]);

  function update(changes: Partial<typeof emptyFilters>) {
    setFilters(current => ({ ...current, ...changes }));
    setPage(1);
  }

  const counts = tracking ? stages : counters;
  const rows = records.filter(r => r.kind !== "MESSAGE" && (!tracking || stages.some(stage => stage.value === r.status)))
    .map(request => tracking ? { request, status: request.status, pending: false, state: null } : describe(request, now));
  const clients = [...new Map(rows.map(({ request: r }) => [r.client.id, r.client.name])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], "fr"));
  const statuses = new Set(rows.map(row => row.status));
  if (filters.status && filters.status !== "todo") statuses.add(filters.status);
  const query = normalizeCategoryName(filters.query);
  const results = rows.filter(row => {
    const r = row.request;
    return matches(row, filters.status)
      && (!filters.client || filters.client === String(r.client.id))
      && (!filters.date || (tracking ? r.booking && tunisDay(r.booking.startsAt) === filters.date : tunisDay(r.createdAt) === filters.date))
      && (!query || normalizeCategoryName([r.title, r.client.name, r.category, r.address, r.message].join(" ")).includes(query));
  });
  const selectedIndex = results.findIndex(row => row.request.id === selected);
  const pages = Math.ceil(results.length / pageSize);
  const page = Math.max(1, Math.min(pages, requestedPage ?? Math.floor(Math.max(0, selectedIndex) / pageSize) + 1));
  const start = Math.max(1, Math.min(page - 2, pages - 4));
  const filtered = Object.values(filters).some(Boolean);

  return <div className={`cx-app cx-professional-content ${styles.manager}`}>
    <header className={styles.hero}>
      <div><span>Votre activité</span><h1>{tracking ? "Suivi des interventions" : "Demandes d’intervention"}</h1>
        <p>{tracking ? "Suivez chaque rendez-vous, du départ à la fin de l’intervention." : "Demandes, devis et rendez-vous synchronisés avec vos conversations."}</p></div>
      <ClipboardList size={52} strokeWidth={1.4} aria-hidden="true"/>
    </header>
    <div className={styles.counters} data-tracking={tracking} role="group" aria-label={tracking ? "Filtrer les interventions" : "Filtrer les demandes"}>
      {counts.map(({ value, label, icon: Icon }) => <button key={value} type="button"
        aria-pressed={filters.status === value} onClick={() => update({ status: tracking && filters.status === value ? "" : value })}>
        <Icon/><strong>{loading ? "…" : rows.filter(row => matches(row, value)).length}</strong><span>{label}</span>
      </button>)}
    </div>
    <div className={styles.filters} role="search" aria-label={tracking ? "Rechercher des interventions" : "Rechercher des demandes"}>
      <label><Search size={16}/><input type="search" aria-label={tracking ? "Rechercher une intervention" : "Rechercher une demande"} placeholder="Titre, client, adresse…" value={filters.query} onChange={e => update({ query: e.target.value })}/></label>
      <label><SlidersHorizontal size={16}/><select aria-label="Statut" value={filters.status} onChange={e => update({ status: e.target.value })}>
        <option value="">Tous les statuts</option>{!tracking && <option value="todo">À traiter</option>}
        {tracking ? stages.map(stage => <option key={stage.value} value={stage.value}>{stage.label}</option>) : [...statuses].map(status => <option key={status} value={status}>{labels[status] || status}</option>)}
      </select></label>
      <label><UserRound size={16}/><select aria-label="Client" value={filters.client} onChange={e => update({ client: e.target.value })}>
        <option value="">Tous les clients</option>
        {clients.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label><CalendarDays size={16}/><input type="date" aria-label={tracking ? "Date du rendez-vous" : "Date de la demande"} title={tracking ? "Date du rendez-vous" : "Date de la demande"} value={filters.date} onChange={e => update({ date: e.target.value })}/></label>
      <button type="button" disabled={!filtered} title="Réinitialiser les filtres" aria-label="Réinitialiser les filtres" onClick={() => update(emptyFilters)}><RotateCcw size={16}/></button>
    </div>
    {error && <p role="alert" className="cx-feedback is-error">L’actualisation est interrompue. Vos modifications restent enregistrées.</p>}
    <div className={styles.list} aria-busy={loading}>
      {results.slice((page - 1) * pageSize, page * pageSize).map(row =>
        tracking ? <TrackerCard key={row.request.id} request={row.request} selected={row.request.id === selected}/> :
        <RequestCard key={row.request.id} row={row} selected={row.request.id === selected}/>)}
      {!results.length && <div className={styles.empty} role="status"><Inbox size={30}/>
        <h2>{tracking ? (loading ? "Chargement des interventions…" : filtered ? "Aucune intervention correspondante" : "Aucune intervention pour le moment") : loading ? "Chargement des demandes…" : filtered ? "Aucune demande correspondante" : "Aucune demande pour le moment"}</h2>
        {!loading && (filtered ? <button type="button" onClick={() => update(emptyFilters)}>Effacer les filtres</button>
          : <p>{tracking ? "Vos interventions apparaîtront ici dès la confirmation du rendez-vous." : "Les demandes créées depuis votre profil ou votre messagerie apparaîtront ici."}</p>)}
      </div>}
    </div>
    {pages > 1 && <nav className={styles.pages} aria-label={tracking ? "Pagination des interventions" : "Pagination des demandes"}>
      <button type="button" aria-label="Précédent" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft size={17}/></button>
      {Array.from({ length: Math.min(5, pages) }, (_, i) => start + i).map(number =>
        <button type="button" key={number} aria-label={`Page ${number} sur ${pages}`} aria-current={page === number ? "page" : undefined} onClick={() => setPage(number)}>{number}</button>)}
      <button type="button" aria-label="Suivant" disabled={page === pages} onClick={() => setPage(page + 1)}><ChevronRight size={17}/></button>
    </nav>}
  </div>;
}
