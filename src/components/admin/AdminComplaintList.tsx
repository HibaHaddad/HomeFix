"use client";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ArrowRight, CheckCheck, CircleX, ClipboardList, Clock3, Eye, Inbox, MessageSquareText, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import type { getAdminComplaintList } from "@/app/lib/admin-complaints";
import { complaintStatuses, complaintPriorities, complaintRoles } from "@/lib/admin-complaint-filters";
import { reportReasons, reportStatuses } from "@/lib/support-complaints";
import AdminAutoFiltersForm from "./AdminAutoFiltersForm";
import AdminComplaintDrawer from "./AdminComplaintDrawer";

type Result = Awaited<ReturnType<typeof getAdminComplaintList>>;
const number = new Intl.NumberFormat("fr-FR");
const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "Africa/Tunis" });
const text = (labels: Record<string, string>, value: string) => labels[value] ?? value;
function pageHref(path: string, filters: Result["filters"], page: number) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) if (name !== "page" && name !== "view" && value && value !== "ALL") params.set(name, String(value));
  params.set("page", String(page));
  return `${path}?${params}`;
}

export default function AdminComplaintList({ result }: { result: Result }) {
  const { complaints, statuses, stats, matching, page, pageCount, pageSize, filters } = result;
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const reports = filters.view === "signalements";
  const statusLabels = reports ? reportStatuses : complaintStatuses;
  const resetHref = reports ? "/admin/signalements" : "/admin/reclamations";
  const hasFilters = Boolean(filters.q || filters.status !== "ALL" || filters.priority !== "ALL" || filters.role !== "ALL" || filters.from || filters.to || filters.professional || (filters.reason && filters.reason !== "ALL"));
  const cards = [
    { label: "Total", detail: reports ? "Tous les signalements" : "Toutes les réclamations", value: stats.total, icon: ClipboardList, tone: "forest" },
    { label: "En attente", detail: "À prendre en charge", value: stats.pending, icon: Clock3, tone: "amber" },
    { label: reports ? "En cours" : "En cours de traitement", detail: "Dossiers pris en charge", value: stats.inProgress, icon: MessageSquareText, tone: "blue" },
    { label: reports ? "Résolus" : "Résolues", detail: reports ? "Dossiers résolus" : "Dossiers résolus et clôturés", value: stats.resolved, icon: CheckCheck, tone: "green" },
    ...(reports ? [{ label: "Rejetés", detail: "Dossiers rejetés", value: stats.rejected, icon: CircleX, tone: "rose" }] : []),
  ];
  return <div className="admin-content admin-complaints-page">
    <header className="admin-page-heading cc-page-heading"><div><div className="admin-eyebrow"><span/>RELATION & CONFIANCE</div><h1>{reports ? "Signalements" : "Réclamations"}</h1><p>{reports ? "Examinez les signalements de professionnels et communiquez vos décisions aux clients." : "Écoutez, répondez et accompagnez chaque demande jusqu’à sa résolution."}</p></div></header>
    <section className={`admin-complaint-stat-grid${reports ? " cc-report-stat-grid" : ""}`} aria-label={reports ? "Statistiques des signalements" : "Statistiques des réclamations"}>{cards.map(({ label, detail, value, icon: Icon, tone }) => <article className={`cc-kpi cc-tone-${tone}`} key={label}><span className="cc-kpi-icon"><Icon size={21} strokeWidth={1.8}/></span><div><span className="cc-kpi-label">{label}</span><strong>{number.format(value)}</strong><small>{detail}</small></div></article>)}</section>
    <section className="admin-card cc-list-card">
      <div className="cc-list-heading"><div><span className="cc-section-icon"><MessageSquareText size={17}/></span><h2>{reports ? "Signalements reçus" : "Suivi des réclamations"}</h2></div><span role="status">{number.format(matching)} résultat{matching > 1 ? "s" : ""}</span></div>
      <AdminAutoFiltersForm action={resetHref} className="cc-filters">
        {filters.professional && <input type="hidden" name="professional" value={filters.professional}/>}
        <label className="cc-search"><Search size={17} aria-hidden="true"/><input name="q" type="search" defaultValue={filters.q} maxLength={120} placeholder={reports ? "Référence, client ou professionnel…" : "Référence, sujet, nom ou e-mail…"} aria-label={reports ? "Rechercher un signalement" : "Rechercher une réclamation"}/></label>
        <label><span>Statut</span><select name="status" defaultValue={filters.status}><option value="ALL">Tous les statuts</option>{statuses.map(status => <option value={status} key={status}>{text(statusLabels, status)}</option>)}</select></label>
        {reports ? <label><span>Motif</span><select name="reason" defaultValue={filters.reason}><option value="ALL">Tous les motifs</option>{Object.entries(reportReasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label> : <>
          <label><span>Priorité</span><select name="priority" defaultValue={filters.priority}><option value="ALL">Toutes les priorités</option>{Object.entries(complaintPriorities).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label><span>Rôle utilisateur</span><select name="role" defaultValue={filters.role}><option value="ALL">Tous les rôles</option>{Object.entries(complaintRoles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        </>}
        <label><span>Du</span><input name="from" type="date" defaultValue={filters.from} max={filters.to || undefined} onChange={event => event.currentTarget.form?.requestSubmit()}/></label>
        <label><span>Au</span><input name="to" type="date" defaultValue={filters.to} min={filters.from || undefined} onChange={event => event.currentTarget.form?.requestSubmit()}/></label>
        <label><span>Trier</span><select name="sort" defaultValue={filters.sort}><option value="newest">Plus récentes</option><option value="oldest">Plus anciennes</option></select></label>
        {hasFilters && <Link className="cc-filter-reset" href={resetHref}><RotateCcw size={14}/>Réinitialiser</Link>}
      </AdminAutoFiltersForm>
      {complaints.length === 0 ? <div className="cc-empty"><span><Inbox size={30} strokeWidth={1.5}/></span><h2>{hasFilters ? reports ? "Aucun signalement correspondant" : "Aucune réclamation correspondante" : reports ? "Aucun signalement reçu" : "Tout est calme pour le moment"}</h2><p>{hasFilters ? "Essayez un autre terme ou ajustez vos filtres pour retrouver un dossier." : reports ? "Les signalements envoyés par les clients apparaîtront ici." : "Les réclamations apparaîtront ici dès leur envoi par les utilisateurs."}</p>{hasFilters && <Link href={resetHref} className="admin-button admin-button-light"><SlidersHorizontal size={15}/>{reports ? "Afficher tous les signalements" : "Afficher toutes les réclamations"}</Link>}</div> : <div className="cc-table-scroll"><table className="cc-table"><thead><tr><th>Référence</th><th>{reports ? "Client" : "Utilisateur"}</th><th>{reports ? "Professionnel signalé" : "Rôle"}</th><th>{reports ? "Motif" : "Sujet"}</th><th>Date</th>{!reports && <th>Priorité</th>}<th>Statut</th><th>Actions</th></tr></thead><tbody>{complaints.map(complaint => <tr key={complaint.id} onClick={event => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey) setSelectedId(complaint.id); }}>
        <td><a className="cc-reference" href={`${resetHref}/${complaint.id}`} onClick={event => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey) { event.preventDefault(); setSelectedId(complaint.id); } }}>REC-{String(complaint.id).padStart(4, "0")}</a></td>
        <td><div className="cc-user-cell"><span className="cc-avatar">{complaint.client.name.split(/\s+/).slice(0, 2).map(part => part[0]).join("")}</span><div><strong>{complaint.client.name}</strong><small>{complaint.client.email}</small></div></div></td>
        <td>{reports ? complaint.reportedName : <span className={`cc-role role-${complaint.client.role.toLowerCase()}`}>{text(complaintRoles, complaint.client.role)}</span>}</td>
        <td className="cc-subject-cell"><strong title={complaint.subject}>{complaint.subject}</strong><small>{complaint.response ? "Réponse envoyée" : "Sans réponse"}</small></td>
        <td className="cc-date-cell">{date.format(new Date(complaint.createdAt))}</td>
        {!reports && <td><span className={`cc-priority priority-${complaint.priority.toLowerCase()}`}><i/>{text(complaintPriorities, complaint.priority)}</span></td>}
        <td><span className={`cc-status status-${complaint.status.toLowerCase()}`}>{text(statusLabels, complaint.status)}</span>{complaint.closedAt && <small className="cc-closed-label">Clôturé</small>}</td>
        <td><button className="cc-open-button" onClick={() => setSelectedId(complaint.id)} aria-label={`Consulter ${reports ? "le signalement" : "la réclamation"} ${complaint.subject}`}><Eye size={15}/><span>Consulter</span></button></td>
      </tr>)}</tbody></table></div>}
      {matching > 0 && <footer className="cc-pagination"><span>{(page - 1) * pageSize + 1}–{Math.min(page * pageSize, matching)} sur {number.format(matching)} {reports ? "signalement" : "réclamation"}{matching > 1 ? "s" : ""}</span><nav aria-label={reports ? "Pagination des signalements" : "Pagination des réclamations"}><Link aria-disabled={page <= 1} tabIndex={page <= 1 ? -1 : undefined} className={page <= 1 ? "is-disabled" : ""} href={pageHref(resetHref, filters, Math.max(1, page - 1))}><ArrowLeft size={14}/><span>Précédent</span></Link><span className="cc-page-number">{page} <small>/ {pageCount}</small></span><Link aria-disabled={page >= pageCount} tabIndex={page >= pageCount ? -1 : undefined} className={page >= pageCount ? "is-disabled" : ""} href={pageHref(resetHref, filters, Math.max(1, Math.min(pageCount, page + 1)))}><span>Suivant</span><ArrowRight size={14}/></Link></nav></footer>}
    </section>
    {selectedId !== null && <AdminComplaintDrawer key={selectedId} complaintId={selectedId} onClose={() => setSelectedId(null)}/>}
  </div>;
}
