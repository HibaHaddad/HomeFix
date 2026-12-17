"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Activity, CalendarDays, ChevronLeft, ChevronRight, FileSearch, Fingerprint, LockKeyhole, RotateCcw, Search, Settings2, ShieldCheck, SlidersHorizontal, X } from "lucide-react";
import type { adminAudit } from "@/app/lib/admin-operations";
import { actionLabel, category, targetLabel } from "@/lib/admin-audit-view";
import AdminAutoFiltersForm from "./AdminAutoFiltersForm";
import AdminReviewAvatar from "./AdminReviewAvatar";

type Data = Awaited<ReturnType<typeof adminAudit>>;
type AuditEvent = Data["rows"][number];
type Query = { q: string; status: string; category: string; actor: string; from: string; to: string };
type Props = {
  data: Data;
  query: Query;
  actors: { actorId: number; actorName: string }[];
  actions: string[];
};
const route = "/admin/activites";
const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Tunis" });
const time = new Intl.DateTimeFormat("fr-FR", { timeStyle: "medium", timeZone: "Africa/Tunis" });
const badges = {
  consultation: { name: "Consultation", icon: FileSearch, tone: "blue" },
  decision: { name: "Décision", icon: ShieldCheck, tone: "rose" },
  configuration: { name: "Configuration", icon: Settings2, tone: "peach" },
  gestion: { name: "Gestion", icon: Activity, tone: "green" },
};

function Actor({ event }: { event: AuditEvent }) {
  return <div className="au-actor">
    <AdminReviewAvatar userId={event.actorId} name={event.actorName} hasPhoto={false} className="au-avatar"/>
    <span>{event.actorName}</span>
  </div>;
}

function Action({ action }: { action: string }) {
  const { icon: Icon, name, tone } = badges[category(action)];
  return <div className="au-action">
    <span className={`au-badge au-${tone}`}><Icon size={13}/>{name}</span>
    <strong>{actionLabel(action)}</strong>
  </div>;
}

function EventDrawer({ event, close }: { event: AuditEvent; close: () => void }) {
  const drawer = useRef<HTMLDialogElement>(null);
  useEffect(() => { drawer.current?.showModal(); }, []);
  const context = JSON.stringify(event.details, null, 2);
  return <dialog className="au-drawer" ref={drawer} aria-labelledby="au-details" onClose={close}
    onClick={e => { if (e.target === e.currentTarget && e.clientX < e.currentTarget.getBoundingClientRect().left) drawer.current?.close(); }}>
    <header><Fingerprint size={21}/><h2 id="au-details">Événement n° {event.id}</h2>
      <button aria-label="Fermer les détails" className="au-btn" onClick={() => drawer.current?.close()}><X size={18}/></button>
    </header>
    <div className="au-body">
      <section><Action action={event.action}/>
        <time dateTime={event.createdAt.toISOString()}>{date.format(event.createdAt)} · {time.format(event.createdAt)} à Tunis</time>
      </section>
      <section><h3>Traçabilité</h3><Actor event={event}/>
        <dl>
          <div><dt>Compte administrateur</dt><dd>#{event.actorId}</dd></div>
          <div><dt>Code d’action</dt><dd>{event.action}</dd></div>
          <div><dt>Horodatage UTC</dt><dd>{event.createdAt.toISOString()}</dd></div>
        </dl>
      </section>
      <section><h3>Dossier concerné</h3><strong>{targetLabel(event.target)}</strong>
        <code>{event.target}</code>
        <h3>Motif</h3><p>{event.reason || "Aucun motif renseigné."}</p>
      </section>
      <section><h3>Contexte enregistré</h3>
        {context === "{}" ? <p>Aucune donnée complémentaire.</p> : <pre>{context}</pre>}
      </section>
    </div>
    <footer><LockKeyhole size={14}/>Lecture seule</footer>
  </dialog>;
}

function Filters({ query, actors, actions }: Omit<Props, "data">) {
  const advancedCount = [query.from, query.to, query.actor, query.status !== "ALL" && query.status].filter(Boolean).length;
  const [open, setOpen] = useState(advancedCount > 0);
  return <AdminAutoFiltersForm action={route} className="au-filters" key={JSON.stringify(query)}>
    {query.category && <input type="hidden" name="category" value={query.category}/>}
    <label className="au-search"><Search size={16}/>
      <input name="q" type="search" maxLength={100} defaultValue={query.q} aria-label="Rechercher dans le journal"
        placeholder="Administrateur, action, dossier, motif…"/>
    </label>
    <button type="button" className="au-btn" aria-expanded={open} aria-controls="au-advanced" onClick={() => setOpen(!open)}>
      <SlidersHorizontal size={15}/>Filtres{advancedCount > 0 && <span>{advancedCount}</span>}
    </button>
    {(query.q || advancedCount > 0 || query.category) && <Link href={route} className="au-btn" aria-label="Réinitialiser tous les filtres"
      title="Réinitialiser tous les filtres" scroll={false}><RotateCcw size={15}/></Link>}
    <div id="au-advanced" hidden={!open}>
      <label>Du<input type="date" name="from" defaultValue={query.from}/></label>
      <label>Au<input type="date" name="to" defaultValue={query.to}/></label>
      <label>Administrateur<select name="actor" defaultValue={query.actor}>
        <option value="">Tous les administrateurs</option>
        {actors.map(a => <option key={a.actorId} value={a.actorId}>{a.actorName} · #{a.actorId}</option>)}
      </select></label>
      <label>Type d’action<select name="status" defaultValue={query.status}>
        <option value="ALL">Toutes les actions</option>
        {actions.map(action => <option key={action} value={action}>{actionLabel(action)}</option>)}
      </select></label>
      <button className="au-btn au-primary" type="submit">Appliquer</button>
    </div>
  </AdminAutoFiltersForm>;
}

function Pagination({ data, query }: Pick<Props, "data" | "query">) {
  const { page, total, take, skip, rows } = data;
  const pages = Math.max(1, Math.ceil(total / take));
  const start = Math.max(1, Math.min(page - 2, pages - 4));
  const href = (p: number) => `${route}?${new URLSearchParams({ ...query, page: String(p) })}`;
  return <footer className="au-pages">
    <span aria-live="polite">{skip+1}–{skip+rows.length} sur {total} résultat{total > 1 ? "s" : ""}</span>
    <nav aria-label="Pagination des événements">
      {page > 1 ? <Link className="au-btn" aria-label="Page précédente" href={href(page-1)} scroll={false} prefetch={false}>
        <ChevronLeft size={15}/><span>Précédent</span></Link> :
        <button className="au-btn" disabled aria-label="Page précédente"><ChevronLeft size={15}/><span>Précédent</span></button>}
      {Array.from({ length: Math.min(pages,5) }, (_, i) => start+i).map(p =>
        <Link className="au-btn" key={p} href={href(p)} aria-label={`Page ${p} sur ${pages}`} aria-current={page === p ? "page" : undefined}
          scroll={false} prefetch={false}>{p}</Link>)}
      {page < pages ? <Link className="au-btn" aria-label="Page suivante" href={href(page+1)} scroll={false} prefetch={false}>
        <span>Suivant</span><ChevronRight size={15}/></Link> :
        <button className="au-btn" disabled aria-label="Page suivante"><span>Suivant</span><ChevronRight size={15}/></button>}
    </nav>
  </footer>;
}

export default function AdminAuditHistory({ data, query, actors, actions }: Props) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = data.rows.find(event => event.id === selectedId);
  const days = new Map<string, AuditEvent[]>();
  for (const event of data.rows) {
    const day = date.format(event.createdAt);
    const group = days.get(day);
    if (group) group.push(event);
    else days.set(day, [event]);
  }
  const filtered = query.q || query.actor || query.category || query.from || query.to || query.status !== "ALL";
  return <>
    <Filters query={query} actors={actors} actions={actions}/>
    {!data.rows.length ? <div role="status" className="au-empty">
      <FileSearch size={33}/><h3>{filtered ? "Aucun événement correspondant" : "Le journal est vide"}</h3>
      {filtered ? <Link href={route} className="au-btn"><RotateCcw size={14}/>Réinitialiser les filtres</Link>
        : <p>Les premières actions enregistrées apparaîtront ici.</p>}
    </div> : <>
      <table className="au-table" aria-labelledby="au-title" key={JSON.stringify([query,data.page])}>
        <thead><tr>{["Heure","Administrateur","Action","Dossier","Motif","Détail"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
        {Array.from(days, ([day, events]) => <tbody key={day}>
          <tr className="au-day"><th scope="rowgroup" colSpan={6}><span><CalendarDays size={14}/>{day}</span></th></tr>
          {events.map(event => <tr key={event.id} className="au-event">
            <td><time dateTime={event.createdAt.toISOString()}>{time.format(event.createdAt)}</time></td>
            <td><Actor event={event}/></td>
            <td><Action action={event.action}/></td>
            <td><span>{targetLabel(event.target)}</span><small>{event.target}</small></td>
            <td><p>{event.reason || <span aria-label="Aucun motif">—</span>}</p></td>
            <td><button className="au-btn" aria-haspopup="dialog" aria-label={`Détails de l’événement ${event.id} · ${actionLabel(event.action)}`}
              onClick={() => setSelectedId(event.id)}><ChevronRight size={17}/></button></td>
          </tr>)}
        </tbody>)}
      </table>
      <Pagination data={data} query={query}/>
    </>}
    {selected && <EventDrawer event={selected} close={() => setSelectedId(null)}/>}
  </>;
}
