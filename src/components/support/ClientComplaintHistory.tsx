"use client";
import { useState, type FormEvent } from "react";
import { CheckCheck, ChevronDown, Clock3, Download, Flag, Inbox, MessageSquare, Send } from "lucide-react";
import { reportCanReceiveInformation, reportStatuses, type ClientSupportPage, type ComplaintInformation } from "@/lib/support-complaints";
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

export default function ClientComplaintHistory({ initialPage, reports = false }: { initialPage: ClientSupportPage; reports?: boolean }) {
  const [page, setPage] = useState(initialPage);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sentReplies, setSentReplies] = useState<Record<number, string>>({});
  async function more() {
    if (!page.nextCursor || busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(`/api/client/reclamations?before=${page.nextCursor}${reports ? "&type=report" : ""}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Chargement impossible.");
      setPage(current => ({ nextCursor: data.nextCursor, items: [...current.items, ...data.items.filter((item: { id: number }) => !current.items.some(previous => previous.id === item.id))] }));
    } catch (error) { setError(error instanceof Error ? error.message : "Connexion impossible."); }
    finally { setBusy(false); }
  }
  return <section className={`${styles.panel} ${styles.history}`} aria-labelledby="support-history-title">
    <header className={styles.header}><span>{reports ? <Flag size={22}/> : <MessageSquare size={22}/>}</span><div><h2 id="support-history-title">{reports ? "Suivi des dossiers" : "Mes demandes et réclamations"}</h2><p>Retrouvez les réponses de l’équipe HomeFix et l’état de vos dossiers.</p></div></header>
    {page.items.length === 0 ? <div className={styles.emptyHistory}><Inbox size={28}/><p>{reports ? "Vous n’avez envoyé aucun signalement." : "Aucune demande envoyée pour le moment."}</p></div> : <div className={styles.historyList}>{page.items.map(item => <article key={item.id} id={`reclamation-${item.id}`} className={styles.historyItem}>
      <header><h3>{reports ? item.reportedName : item.subject}</h3><span className={`${styles.status} ${styles[`status_${item.status}`] ?? ""}`}>{(reports ? reportStatuses as Record<string, string> : statusLabels)[item.status] ?? item.status}</span></header>
      <small className={styles.historyDate}><Clock3 size={12}/>{date(item.createdAt)}</small>
      {reports && <p className={styles.relatedIntervention}>{item.subject}{item.closedAt && ` · Clôturé le ${date(item.closedAt)}`}</p>}
      {item.request && <p className={styles.relatedIntervention}><strong>{item.request.title}</strong> · {item.request.professional.businessName || item.request.professional.name}</p>}
      <details><summary>{reports ? "Voir mon signalement" : "Voir ma demande"} <ChevronDown size={13}/></summary><p className={styles.originalMessage}>{item.message}</p>{item.attachments.length > 0 && <ul className={styles.attachedFiles}>{item.attachments.map(file => <li key={file.id}><a href={`/api/client/reclamations/${item.id}/attachments/${file.id}`}><Download size={13}/>{file.name} <small>({Math.ceil(file.size / 1024)} Ko)</small></a></li>)}</ul>}</details>
      {reports && item.informationRequests.map((question: ComplaintInformation) => <section key={question.id} className={styles.adminReply}><strong><MessageSquare size={15}/>Informations complémentaires</strong><small>{date(question.createdAt)}</small><p>{question.message}</p>
        {question.reply || sentReplies[question.id] ? <p><b>Votre réponse</b><br/>{question.reply ?? sentReplies[question.id]}</p> : reportCanReceiveInformation(item.status, item.closedAt) && <InformationReply complaintId={item.id} questionId={question.id} onSent={reply => setSentReplies(current => ({ ...current, [question.id]: reply }))}/>}
      </section>)}
      {item.response?.trim() ? <section className={styles.adminReply}><strong><CheckCheck size={15}/>Réponse de l’équipe HomeFix</strong><p>{item.response}</p></section> : <p className={styles.waitingReply}>{reports ? "Le dossier a été transmis à l’équipe HomeFix." : "Votre demande a bien été transmise à notre équipe."}</p>}
    </article>)}</div>}
    {page.nextCursor && <button type="button" className={styles.loadMore} disabled={busy} onClick={() => void more()}>{busy ? "Chargement…" : "Voir les demandes précédentes"}</button>}
    {error && <p className={styles.error} role="alert">{error}</p>}
  </section>;
}
