"use client";
import { useState, type FormEvent } from "react";
import { CheckCheck, ChevronDown, ChevronLeft, ChevronRight, CircleHelp, ClipboardList, Clock3, Download, Inbox, MessageSquare, Send } from "lucide-react";
import { reportCanReceiveInformation, reportStatuses, type ClientSupportPage, type ComplaintInformation } from "@/lib/support-complaints";
import hub from "./CareHub.module.css";
import ReportCenter from "./ReportCenter";
import styles from "./HomeFixHelp.module.css";

const statusLabels: Record<string, string> = { OPEN: "En attente", IN_PROGRESS: "En cours de traitement", RESOLVED: "Résolue", CLOSED: "Clôturée" };
const date = (value: string) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Tunis" }).format(new Date(value));
function InformationReply({ complaintId, questionId, onSent }: { complaintId: number; questionId: number; onSent: (reply: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const reply = new FormData(event.currentTarget).get("reply");
    setBusy(true);
    setError("");
    try {
      const result = await fetch(`/api/client/reclamations/${complaintId}/information`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ questionId, reply }),
      });
      const data = await result.json();
      if (!result.ok) throw new Error(data.error || "Envoi impossible.");
      onSent(data.reply);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Connexion impossible.");
    } finally {
      setBusy(false);
    }
  }

  return <form className={styles.informationForm} onSubmit={submit}>
    <label>Votre réponse<textarea name="reply" rows={3} maxLength={3000} required disabled={busy}/></label>
    <button type="submit" className={styles.loadMore} disabled={busy}><Send size={14}/>{busy ? "Envoi…" : "Envoyer"}</button>
    {error && <p className={styles.error} role="alert">{error}</p>}
  </form>;
}

export default function ClientComplaintHistory({ initialPage, professional = false, reports = false, selectedId }: { initialPage: ClientSupportPage; professional?: boolean; reports?: boolean; selectedId?: number }) {
  const [sentReplies, setSentReplies] = useState<Record<number, string>>({});
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(() => {
    const index = initialPage.items.findIndex(item => item.id === selectedId);
    return Math.floor(Math.max(0, index) / 5) + 1;
  });
  // validateSupportComplaint prefixes typed requests. Legacy submissions default to complaints.
  const isHelp = (message: string) => message.startsWith("Demande d’aide · ");
  const renderItem = (item: ClientSupportPage["items"][number]) => <article key={item.id} id={`reclamation-${item.id}`} className={styles.historyItem} data-status={item.status}>
      {!reports && <span className={hub.kind}>{isHelp(item.message) ? <><CircleHelp size={16}/>Demande d’aide</> : <><ClipboardList size={16}/>Réclamation</>}</span>}
      <header><h3>{reports ? item.reportedName : item.subject}</h3><span className={`${styles.status} ${styles[`status_${item.status}`] ?? ""}`}>{(reports ? reportStatuses as Record<string, string> : statusLabels)[item.status] ?? item.status}</span></header>
      <small className={styles.historyDate}><Clock3 size={12}/>{date(item.createdAt)}</small>
      {reports && <p className={styles.relatedIntervention}><strong>Motif</strong> · {item.subject}{item.closedAt && ` · Clôturé le ${date(item.closedAt)}`}</p>}
      {item.request && <p className={styles.relatedIntervention}><strong>{item.request.title}</strong>{!professional && <> · {item.request.professional.businessName || item.request.professional.name}</>}</p>}
      <details><summary>{reports ? "Voir mon signalement" : "Voir ma demande"} <ChevronDown size={13}/></summary><p className={styles.originalMessage}>{item.message}</p>{item.attachments.length > 0 && <ul className={styles.attachedFiles}>{item.attachments.map(file => <li key={file.id}><a href={`/api/${professional ? "professionnel" : "client"}/reclamations/${item.id}/attachments/${file.id}`}><Download size={13}/>{file.name} <small>({Math.ceil(file.size / 1024)} Ko)</small></a></li>)}</ul>}</details>
      {reports && item.informationRequests.map((question: ComplaintInformation) => <section key={question.id} className={styles.adminReply}><strong><MessageSquare size={15}/>Informations complémentaires</strong><small>{date(question.createdAt)}</small><p>{question.message}</p>
        {question.reply || sentReplies[question.id] ? <p><b>Votre réponse</b><br/>{question.reply ?? sentReplies[question.id]}</p> : reportCanReceiveInformation(item.status, item.closedAt) && <InformationReply complaintId={item.id} questionId={question.id} onSent={reply => setSentReplies(current => ({ ...current, [question.id]: reply }))}/>}
      </section>)}
      {item.response?.trim() ? <section className={styles.adminReply} data-response={reports || undefined}><strong><CheckCheck size={15}/>Réponse de l’équipe HomeFix</strong><p>{item.response}</p></section> : <p className={styles.waitingReply}>{reports ? "Le dossier a été transmis à l’équipe HomeFix." : "Votre demande a bien été transmise à notre équipe."}</p>}
    </article>;

  if (reports) return <ReportCenter items={initialPage.items} selectedId={selectedId} renderItem={renderItem}/>;

  const results = initialPage.items.filter(item => filter === "all" || isHelp(item.message) === (filter === "help"));
  const pageCount = Math.ceil(results.length / 5);
  const first = Math.max(1, Math.min(page - 2, pageCount - 4));
  const filters = { all: "Toutes", help: "Demandes d’aide", complaint: "Réclamations" };

  return <section className={hub.history} aria-labelledby="support-history-title">
    <header>
      <h2 id="support-history-title">Mes demandes et réclamations</h2>
      <div role="group" aria-label="Filtrer par type">
        {Object.entries(filters).map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key}
          onClick={() => { setFilter(key); setPage(1); }}>{label}</button>)}
      </div>
    </header>
    {results.length === 0 ? <div className={hub.empty} role="status">
      <Inbox size={32}/>
      <h3>{filter === "all" ? "Aucune demande envoyée pour le moment" : "Aucun dossier de ce type"}</h3>
      <p>{filter === "all" ? "Vos échanges avec l’équipe HomeFix apparaîtront ici." : "Sélectionnez « Toutes » pour retrouver l’ensemble de vos dossiers."}</p>
    </div> : <div className={hub.list}>{results.slice((page - 1) * 5, page * 5).map(renderItem)}</div>}
    {pageCount > 1 && <nav className={hub.pages} aria-label="Pagination des demandes">
      <button type="button" aria-label="Précédent" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft size={17}/></button>
      {Array.from({ length: Math.min(5, pageCount) }, (_, index) => first + index).map(number =>
        <button key={number} type="button" aria-label={`Page ${number} sur ${pageCount}`} aria-current={page === number ? "page" : undefined}
          onClick={() => setPage(number)}>{number}</button>)}
      <button type="button" aria-label="Suivant" disabled={page === pageCount} onClick={() => setPage(page + 1)}><ChevronRight size={17}/></button>
    </nav>}
  </section>;
}
