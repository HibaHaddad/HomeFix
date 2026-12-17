"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  ShieldCheck, Flag, CircleX, ArrowUpRight, CheckCheck, ChevronDown, CircleCheck, Clock3, Headset, Inbox,
  MessageCircle, MessageSquareText, RotateCcw, Search, SearchX, SlidersHorizontal, X,
} from "lucide-react";
import type { getAdminComplaintList } from "@/app/lib/admin-complaints";
import {
  complaintInboxHref, complaintPriorities, complaintRoles, complaintStatuses, resolvedFilter,
  type AdminComplaintFilters,
} from "@/lib/admin-complaint-filters";
import { reportReasons, reportStatuses } from "@/lib/support-complaints";
import AdminReportCards from "./AdminReportCards";
import AdminReviewAvatar from "./AdminReviewAvatar";
import AdminComplaintDrawer from "./AdminComplaintDrawer";
import DirectoryPagination from "./DirectoryPagination";
import s from "./AdminUsersList.module.css";

type Result = Awaited<ReturnType<typeof getAdminComplaintList>>;
const number = new Intl.NumberFormat("fr-FR");
const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "Africa/Tunis" });
const statuses: Record<string, string> = { ...complaintStatuses, [resolvedFilter]: "Résolues et clôturées" };
const label = (labels: Record<string, string>, key: string) => labels[key] ?? key;
const defaults = { reason: "ALL", professional: "", status: "ALL", priority: "ALL", role: "ALL", from: "", to: "" };

function FilterPanel({ result, apply }: { result: Result; apply: (patch: Partial<AdminComplaintFilters>) => void }) {
  const { filters } = result;
  const dialog = useRef<HTMLDialogElement>(null);
  const fields = filters.view ? [
    { name: "status", title: "Statut", options: result.statuses, labels: reportStatuses },
    { name: "reason", title: "Motif", options: Object.keys(reportReasons), labels: reportReasons },
  ] as const : [
    { name: "status", title: "Statut", options: [resolvedFilter, ...result.statuses], labels: statuses },
    { name: "priority", title: "Priorité", options: Object.keys(complaintPriorities), labels: complaintPriorities },
    { name: "role", title: "Rôle utilisateur", options: Object.keys(complaintRoles), labels: complaintRoles },
  ] as const;
  const count = fields.filter(field => filters[field.name] !== "ALL").length + Number(!!filters.from) + Number(!!filters.to) + Number(!!filters.professional);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    apply(Object.fromEntries(values));
    dialog.current?.close();
  }
  return <>
    <button className="sp-filter" type="button" aria-haspopup="dialog" onClick={() => {
      dialog.current?.querySelector("form")?.reset();
      dialog.current?.showModal();
    }}><SlidersHorizontal size={16} />Filtres{count > 0 && <b>{count}</b>}</button>
    <dialog ref={dialog} className="sp-panel" aria-labelledby="sp-filter-title">
      <form key={complaintInboxHref({ ...filters, q: "", sort: "newest" })} onSubmit={submit}>
        <header><h2 id="sp-filter-title"><SlidersHorizontal size={19} />Filtres</h2>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Fermer les filtres"><X size={18} /></button>
        </header>
        {fields.map(field => <label key={field.name}>{field.title}
          <select name={field.name} defaultValue={filters[field.name]}>
            <option value="ALL">Tous</option>
            {field.options.map(value => <option key={value} value={value}>{label(field.labels, value)}</option>)}
          </select>
        </label>)}
        <div className="sp-range">
          <label>Date de début<input type="date" name="from" defaultValue={filters.from} /></label>
          <label>Date de fin<input type="date" name="to" defaultValue={filters.to} /></label>
        </div>
        <footer>
          <button type="button" onClick={() => { apply(defaults); dialog.current?.close(); }}><RotateCcw size={15} />Réinitialiser</button>
          <button type="submit">Appliquer</button>
        </footer>
      </form>
    </dialog>
  </>;
}

export default function ComplaintInbox({ result }: { result: Result }) {
  const { complaints, filters, stats, matching, page, pageCount, pageSize } = result;
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const search = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function restore() {
      clearTimeout(timer.current);
      if (search.current) search.current.value = new URLSearchParams(location.search).get("q") ?? "";
    }
    window.addEventListener("popstate", restore);
    return () => { clearTimeout(timer.current); window.removeEventListener("popstate", restore); };
  }, []);

  function apply(patch: Partial<AdminComplaintFilters>) {
    clearTimeout(timer.current);
    if (search.current && patch.q !== undefined) search.current.value = patch.q;
    const href = complaintInboxHref({ ...filters, q: search.current?.value.trim() ?? filters.q, ...patch });
    startTransition(() => router.replace(href, { scroll: false }));
  }

  const reports = filters.view === "signalements";
  const groups = reports ? [
    { key: "ALL", title: "Signalements", tab: "Tous", value: stats.total, icon: Flag },
    { key: "OPEN", title: "En attente", tab: "En attente", value: stats.pending, icon: Clock3 },
    { key: "IN_PROGRESS", title: "En cours", tab: "En cours", value: stats.inProgress, icon: MessageSquareText },
    { key: "RESOLVED", title: "Résolus", tab: "Résolus", value: stats.resolved, icon: CircleCheck },
    { key: "REJECTED", title: "Rejetés", tab: "Rejetés", value: stats.rejected, icon: CircleX },
  ] : [
    { key: "ALL", title: "Total des réclamations", tab: "Toutes", value: stats.total, icon: Inbox },
    { key: "OPEN", title: "En attente", tab: "En attente", value: stats.pending, icon: Clock3 },
    { key: "IN_PROGRESS", title: "En cours de traitement", tab: "En cours", value: stats.inProgress, icon: MessageSquareText },
    { key: resolvedFilter, title: "Résolues", tab: "Résolues", value: stats.resolved, icon: CircleCheck },
  ];
  const group = !reports && ["RESOLVED", "CLOSED"].includes(filters.status) ? resolvedFilter : filters.status;
  const chips = [
    { name: "reason", value: filters.reason && filters.reason !== "ALL" && label(reportReasons, filters.reason), reset: "ALL" },
    { name: "professional", value: filters.professional && `Professionnel n°${filters.professional}`, reset: "" },
    { name: "q", value: filters.q, reset: "" },
    { name: "status", value: filters.status !== "ALL" && label(reports ? reportStatuses : statuses, filters.status), reset: "ALL" },
    { name: "priority", value: filters.priority !== "ALL" && label(complaintPriorities, filters.priority), reset: "ALL" },
    { name: "role", value: filters.role !== "ALL" && label(complaintRoles, filters.role), reset: "ALL" },
    { name: "from", value: filters.from && `Du ${filters.from.split("-").reverse().join("/")}`, reset: "" },
    { name: "to", value: filters.to && `Au ${filters.to.split("-").reverse().join("/")}`, reset: "" },
  ].filter(chip => chip.value);
  const href = complaintInboxHref(filters, page);
  const suffix = href.slice("/admin/reclamations".length);

  return <div className={`admin-content ${s.directory} sp-inbox ${reports ? "rp-inbox" : ""}`}>
    <header className={`${s.hero} sp-hero`}>
      {reports ? <>
        <div><span>Modération</span><h1>Centre de signalements</h1>
          <p><strong>{number.format(stats.pending)}</strong> dossier{stats.pending > 1 ? "s" : ""} en attente d’examen</p>
        </div>
        <div className={s.art} aria-hidden="true">
          <ShieldCheck size={56} strokeWidth={1.4} /><i><Flag size={17} /></i><i><Search size={19} /></i>
        </div>
      </> : <>
      <div><span>Centre de support</span><h1>Réclamations</h1>
        <p>Suivez les demandes d’aide et les réclamations des clients et des professionnels.</p>
      </div>
      <div className={s.art} aria-hidden="true">
        <Headset size={50} strokeWidth={1.4} /><i><MessageCircle size={18} /></i><i><CheckCheck size={21} /></i>
      </div>
      </>}
    </header>
    <section className="sp-stats" aria-label={reports ? "Statistiques des signalements" : "Statistiques des réclamations"}>
      {groups.map(({ key, title, value, icon: Icon }) => <button type="button" key={key} className="cc-kpi sp-metric"
        aria-pressed={group === key} onClick={() => apply({ status: key })}>
        <i><Icon size={22} strokeWidth={1.7} /></i><span>{title}</span><strong>{number.format(value)}</strong>
      </button>)}
    </section>

    <section className={`${s.panel} sp-box`} aria-labelledby="sp-title">
      <div className={s.heading}><Inbox size={20} /><h2 id="sp-title">{reports ? "Dossiers de signalement" : "Boîte de réception"}</h2>
        <span role="status">{pending ? "Mise à jour…" : `${number.format(matching)} résultat${matching > 1 ? "s" : ""}`}</span>
      </div>
      <div className="sp-tabs" role="group" aria-label="Filtrer par statut">
        {groups.map(({ key, tab, value }) => <button key={key} aria-pressed={group === key}
          onClick={() => apply({ status: key })}>{tab}<b>{number.format(value)}</b></button>)}
      </div>
      <div className="sp-tools">
        <label><Search size={18} /><input ref={search} name="q" type="search" defaultValue={filters.q}
          maxLength={120} aria-label={reports ? "Rechercher un signalement" : "Rechercher une réclamation"} placeholder={reports ? "Référence, motif, client ou professionnel…" : "Référence, sujet, nom ou e-mail…"}
          onKeyDown={event => { if (event.key === "Enter") apply({}); }}
          onChange={() => { clearTimeout(timer.current); timer.current = setTimeout(() => apply({}), 350); }} /></label>
        <FilterPanel result={result} apply={apply} />
        <label><select aria-label="Trier par date" value={filters.sort}
          onChange={event => apply({ sort: event.target.value === "oldest" ? "oldest" : "newest" })}>
          <option value="newest">{reports ? "Plus récents" : "Plus récentes"}</option><option value="oldest">{reports ? "Plus anciens" : "Plus anciennes"}</option>
        </select><ChevronDown size={15} /></label>
      </div>
      {chips.length > 0 && <div className="sp-chips">
        {chips.map(chip => <button key={chip.name} aria-label={`Retirer le filtre ${chip.value}`}
          onClick={() => apply({ [chip.name]: chip.reset })}>{chip.value}<X size={13} /></button>)}
        <button onClick={() => apply({ ...defaults, q: "" })}>Tout effacer</button>
      </div>}

      {!complaints.length ? <div className={s.empty}>
        {stats.total ? <SearchX size={32} /> : <Inbox size={32} />}
        <h3>{reports ? (stats.total ? "Aucun signalement correspondant" : "Aucun signalement reçu") : stats.total ? "Aucune réclamation correspondante" : "Aucune réclamation reçue"}</h3>
        <p>{stats.total ? "Essayez un autre terme ou ajustez les filtres." : "Les nouvelles demandes apparaîtront ici dès leur envoi."}</p>
        {stats.total > 0 && <button className={s.action} onClick={() => apply({ ...defaults, q: "" })}>{reports ? "Afficher tous les signalements" : "Afficher toutes les réclamations"}</button>}
      </div> : reports ? <AdminReportCards key={href} reports={complaints} examine={setSelectedId} pending={pending} /> : <table className={`${s.table} sp-table`} aria-labelledby="sp-title" aria-busy={pending}>
        <thead><tr>{["Référence", "Utilisateur", "Rôle", "Sujet", "Date", "Priorité", "Statut", "Actions"].map(title => <th key={title}>{title}</th>)}</tr></thead>
        <tbody key={href}>{complaints.map(ticket => {
          const ref = `REC-${String(ticket.id).padStart(4, "0")}`;
          const user = ticket.client;
          return <tr key={ticket.id} data-urgent={ticket.priority === "URGENT"} onClick={event => {
            if (!event.ctrlKey && !event.shiftKey && !event.metaKey && !window.getSelection()?.toString()) setSelectedId(ticket.id);
          }}>
            <td><a href={`/admin/reclamations/${ticket.id}${suffix}`} onClick={event => {
              if (!event.ctrlKey && !event.shiftKey && !event.metaKey) {
                event.preventDefault(); setSelectedId(ticket.id);
              }
            }}>{ref}</a></td>
            <td><div className={s.identity}>
              <AdminReviewAvatar className={s.avatar} userId={user.id} name={user.name} hasPhoto={Boolean(user.profilePhotoMime)} />
              <div><strong>{user.name}</strong><small>{user.email}</small></div>
            </div></td>
            <td><span className={s.role} data-role={user.role}>{label(complaintRoles, user.role)}</span></td>
            <td><strong>{ticket.subject}</strong>
              {ticket.response?.trim() ? <small><CheckCheck size={13} />Réponse envoyée</small>
                : <small className="sp-unanswered"><MessageCircle size={12} />Sans réponse</small>}
            </td>
            <td>{date.format(new Date(ticket.createdAt))}</td>
            <td><span className={`cc-priority priority-${ticket.priority.toLowerCase()}`}><i />{label(complaintPriorities, ticket.priority)}</span></td>
            <td><span className={`cc-status status-${ticket.status.toLowerCase()}`}>
              {ticket.status === "IN_PROGRESS" ? "En cours" : label(complaintStatuses, ticket.status)}</span>
              {ticket.closedAt && <small>Clôturé</small>}
            </td>
            <td><button className={s.action} aria-haspopup="dialog" aria-label={`Consulter ${ref}`}
              onClick={() => setSelectedId(ticket.id)}>Consulter<ArrowUpRight size={14} /></button></td>
          </tr>;
        })}</tbody>
      </table>}
      <DirectoryPagination label={reports ? "Pagination des signalements" : "Pagination des réclamations"} page={page} pageCount={pageCount} matching={matching}
        pageSize={pageSize} href={target => complaintInboxHref(filters, target)} />
    </section>
    {selectedId !== null && <AdminComplaintDrawer key={selectedId} complaintId={selectedId} onClose={() => setSelectedId(null)} />}
  </div>;
}
