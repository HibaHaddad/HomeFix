"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowUpRight, BriefcaseBusiness, CalendarDays, Check, CheckCheck, Clock3, Download, Flag, History, Mail, MessageSquare, Paperclip, Save, ShieldCheck, UserRound } from "lucide-react";
import type { getAdminComplaintDetail } from "@/app/lib/admin-complaints";
import type { Serialized } from "@/app/lib/client-workspace";
import { complaintStatuses, complaintPriorities, complaintRoles } from "@/lib/admin-complaint-filters";
import { statusLabels } from "@/lib/client-domain";
import { reportCanReceiveInformation, reportStatuses } from "@/lib/support-complaints";
import AdminComplaintResponseForm from "./AdminComplaintResponseForm";

export type ComplaintCase = Serialized<NonNullable<Awaited<ReturnType<typeof getAdminComplaintDetail>>>>;
const date = (value: string) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Tunis" }).format(new Date(value));
const label = (values: Record<string, string>, value: string) => values[value] ?? value;

function ReportTimeline({ complaint }: { complaint: ComplaintCase }) {
  const statusEvents = complaint.history.filter(event => event.action === "COMPLAINT_STATUS");
  function statusDate(...statuses: string[]) {
    return statusEvents.find(event => {
      const details = event.details;
      return details && typeof details === "object" && !Array.isArray(details) && statuses.includes(String(details.status));
    })?.createdAt;
  }
  const stages = [
    { label: "Reçu", time: complaint.createdAt },
    { label: "En cours d’examen", time: statusDate("IN_PROGRESS") },
    { label: "Décision", time: statusDate("RESOLVED", "REJECTED") },
    { label: "Clôturé", time: complaint.closedAt },
  ];
  const current = complaint.closedAt ? 3 : complaint.status === "OPEN" ? 0 : complaint.status === "IN_PROGRESS" ? 1 : 2;
  return <section className="cc-case-section">
    <h3><Flag size={16}/>Suivi du signalement</h3>
    <ol className="cc-report-timeline">{stages.map(({ label, time }, index) => <li key={label} className={index <= current ? "is-reached" : undefined} aria-current={index === current ? "step" : undefined}>
      <span className="cc-step-icon" aria-hidden="true">{index <= current ? <Check size={14}/> : <Clock3 size={14}/>}</span>
      <strong>{label}</strong>{time && index <= current && <time dateTime={time}>{date(time)}</time>}
    </li>)}</ol>
  </section>;
}

export default function AdminComplaintCase({ complaint, onUpdated, onNavigate }: { complaint: ComplaintCase; onUpdated?: () => void | Promise<void>; onNavigate?: () => void }) {
  const router = useRouter();
  const [status, setStatus] = useState(complaint.status);
  const [priority, setPriority] = useState(complaint.priority);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const report = Boolean(complaint.reportReason);
  const statuses = report ? reportStatuses : complaintStatuses;
  const canDiscuss = reportCanReceiveInformation(complaint.status, complaint.closedAt);
  const awaitingInformation = complaint.informationRequests.some(question => !question.reply);
  const closing = report && !canDiscuss;
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError(""); setFeedback("");
    try {
      const payload = closing ? { status: complaint.status, reason, close: true } : { status, priority, reason };
      const response = await fetch(`/api/admin/reclamations/${complaint.id}/status`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Mise à jour impossible.");
      setReason(""); setFeedback("Suivi mis à jour et enregistré dans l’historique.");
      await onUpdated?.(); router.refresh();
    } catch (error) { setError(error instanceof Error ? error.message : "Connexion impossible."); }
    finally { setBusy(false); }
  }
  const attachments = [
    ...complaint.attachments.map(file => ({ ...file, source: "complaint" })),
    ...(complaint.request?.attachments ?? []).map(file => ({ ...file, source: "intervention" })),
  ];
  return <div className="admin-complaint-case">
    <div className="cc-case-summary"><span className={`cc-status status-${complaint.status.toLowerCase()}`}>{label(statuses, complaint.status)}</span>{complaint.closedAt && <span className="cc-status status-closed">Clôturé</span>}{!report && <span className={`cc-priority priority-${complaint.priority.toLowerCase()}`}>{label(complaintPriorities, complaint.priority)}</span>}<span className="cc-case-date"><CalendarDays size={13}/>{date(complaint.createdAt)}</span></div>
    {report && <ReportTimeline complaint={complaint}/>}
    <section className="cc-case-section"><h3><UserRound size={16}/>{report ? "Client" : "Utilisateur"}</h3><div className="cc-person"><span className="cc-avatar">{complaint.client.name.split(/\s+/).slice(0, 2).map(part => part[0]).join("")}</span><div><strong>{complaint.client.name}</strong><span>{label(complaintRoles, complaint.client.role)}</span></div></div><div className="cc-contact"><span><Mail size={13}/>{complaint.client.email}</span>{complaint.client.phone && <span>{complaint.client.phone}</span>}</div></section>
    {report && <section className="cc-case-section"><h3><BriefcaseBusiness size={16}/>Professionnel signalé</h3>
      {complaint.professional ? <>
        <Link className="cc-intervention" href={`/admin/professionnels/${complaint.professional.id}`}><div><strong>{complaint.professional.businessName || complaint.professional.name}</strong><span>{[complaint.professional.name, complaint.professional.specialty].filter(Boolean).join(" · ")}</span></div><ArrowUpRight size={17}/></Link>
        <div className="cc-contact"><span><Mail size={13}/>{complaint.professional.email}</span>{complaint.professional.phone && <span>{complaint.professional.phone}</span>}</div>
        <Link className="cc-report-history-link" onNavigate={onNavigate} href={`/admin/signalements?professional=${complaint.professional.id}`}>Signalements de ce professionnel ({complaint.previousReports} précédent{complaint.previousReports > 1 ? "s" : ""})<ArrowUpRight size={14}/></Link>
      </> : <p className="cc-muted">{complaint.reportedName} · Profil supprimé</p>}
    </section>}
    <section className="cc-case-section"><h3><MessageSquare size={16}/>{report ? "Description du signalement" : "Message de la réclamation"}</h3>{report && <p className="cc-muted">Motif · {complaint.subject}</p>}<p className="cc-message">{complaint.message}</p></section>
    <section className="cc-case-section"><h3><Paperclip size={16}/>Pièces jointes <span className="cc-section-count">{attachments.length}</span></h3>{attachments.length ? <ul className="cc-files">{attachments.map(file => <li key={`${file.source}-${file.id}`}><span><Paperclip size={16}/><span><strong>{file.name}</strong><small>{Math.ceil(file.size / 1024)} Ko · {file.source === "intervention" ? "Intervention associée" : "Réclamation"}</small></span></span><a href={`/api/admin/reclamations/${complaint.id}/attachments/${file.id}${file.source === "intervention" ? "?source=intervention" : ""}`} aria-label={`Télécharger ${file.name}`}><Download size={16}/></a></li>)}</ul> : <p className="cc-muted">Aucune pièce jointe enregistrée.</p>}</section>
    {!report && <section className="cc-case-section"><h3><ShieldCheck size={16}/>Intervention concernée</h3>{complaint.request ? <Link className="cc-intervention" href={`/admin/demandes/${complaint.request.id}`}><div><strong>{complaint.request.title}</strong><span>{complaint.request.category} · {statusLabels[complaint.request.status] ?? complaint.request.status}</span></div><ArrowUpRight size={17}/></Link> : <p className="cc-muted">Question générale, sans intervention associée.</p>}</section>}
    {report && <section className="cc-case-section cc-response-section"><h3><MessageSquare size={16}/>Informations complémentaires</h3>
      {complaint.informationRequests.map(question => <div className="cc-sent-response" key={question.id}>
        <span>Demande envoyée le {date(question.createdAt)}</span><p>{question.message}</p>
        {question.reply && question.repliedAt && <><span>Réponse du client · {date(question.repliedAt)}</span><p>{question.reply}</p></>}
      </div>)}
      {canDiscuss && (awaitingInformation ? <p className="cc-muted">En attente d’une réponse du client.</p> : <AdminComplaintResponseForm complaintId={complaint.id} information onSuccess={onUpdated}/>)}
      {!canDiscuss && complaint.informationRequests.length === 0 && <p className="cc-muted">Aucun échange complémentaire.</p>}
    </section>}
    <section className="cc-case-section cc-response-section"><h3><MessageSquare size={16}/>Réponse Admin</h3>{complaint.response?.trim() ? <div className="cc-sent-response"><span><CheckCheck size={15}/>Réponse envoyée</span><p>{complaint.response}</p></div> : <><p className="cc-muted">{report ? "Expliquez au client la suite donnée à son signalement." : "Votre réponse sera notifiée à l’utilisateur selon ses préférences de notification."}</p><AdminComplaintResponseForm complaintId={complaint.id} onSuccess={onUpdated}/></>}</section>
    <section className="cc-case-section"><h3><Clock3 size={16}/>{report ? "Traitement du signalement" : "Traitement de la réclamation"}</h3>
      {complaint.closedAt ? <p className="cc-muted">Dossier clôturé le {date(complaint.closedAt)}.</p> : <form className="cc-treatment" onSubmit={save}>
        <fieldset disabled={busy}>
          {!closing && <div className="cc-treatment-grid"><label><span>Statut</span><select value={status} onChange={event => setStatus(event.target.value)}>
            {Object.entries(statuses).map(([value, text]) => <option key={value} value={value} disabled={report && ["RESOLVED", "REJECTED"].includes(value) && (complaint.status !== "IN_PROGRESS" || !complaint.response)}>{text}</option>)}
          </select></label>{!report && <label><span>Priorité</span><select value={priority} onChange={event => setPriority(event.target.value)}>{Object.entries(complaintPriorities).map(([value, text]) => <option value={value} key={value}>{text}</option>)}</select></label>}</div>}
          <label><span>{closing ? "Note de clôture" : "Note de traitement"}</span><textarea value={reason} onChange={event => setReason(event.target.value)} rows={3} minLength={3} maxLength={1000} required placeholder="Précisez le motif de cette mise à jour…"/></label>
          {!closing && <p className="cc-muted">{report ? "Placez le dossier en cours d’examen et envoyez une réponse avant d’enregistrer une décision." : "Une réponse est nécessaire avant de résoudre ou de clôturer le dossier."}</p>}
          <div className="cc-treatment-actions"><button type="submit" disabled={busy || (!closing && status === complaint.status && priority === complaint.priority)} className="admin-button admin-button-primary"><Save size={14}/>{busy ? "Enregistrement…" : closing ? "Clôturer le signalement" : status === "REJECTED" ? "Rejeter le signalement" : status === "CLOSED" ? "Clôturer la réclamation" : "Enregistrer le suivi"}</button>{!report && complaint.status !== "CLOSED" && complaint.response?.trim() && <button type="button" className="admin-button admin-button-light" disabled={busy} onClick={() => setStatus("CLOSED")}><CheckCheck size={14}/>Clôturer</button>}</div>
        </fieldset>
      </form>}
      {error && <p className="admin-action-error" role="alert">{error}</p>}{feedback && <p className="cc-success" role="status">{feedback}</p>}
    </section>
    <section className="cc-case-section"><h3><History size={16}/>Historique du traitement</h3><ol className="cc-history"><li><span className="cc-history-dot"/><div><strong>{report ? "Signalement reçu" : "Réclamation créée"}</strong><span>{complaint.client.name} · {date(complaint.createdAt)}</span></div></li>{complaint.history.map(event => {
      const details = event.details && typeof event.details === "object" && !Array.isArray(event.details) ? event.details : {};
      const change = {
        COMPLAINT_RESPONSE: "Réponse envoyée",
        COMPLAINT_PRIORITY: `Priorité · ${label(complaintPriorities, String(details.priority ?? ""))}`,
        REPORT_INFORMATION: "Informations complémentaires demandées",
        REPORT_CLOSED: "Signalement clôturé",
      }[event.action] ?? `Statut · ${label(statuses, String(details.status ?? ""))}`;
      return <li key={event.id}><span className="cc-history-dot"/><div><strong>{change}</strong><span>{event.actorName} · {date(event.createdAt)}</span>{event.reason && <p>{event.reason}</p>}</div></li>;
    })}</ol></section>
  </div>;
}
