import { useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Inbox, ListFilter, ShieldCheck } from "lucide-react";
import { reportStatuses, type ClientSupportComplaint } from "@/lib/support-complaints";
import styles from "./ReportCenter.module.css";

const pageSize = 5;

type Props = {
  items: ClientSupportComplaint[];
  selectedId?: number;
  renderItem: (item: ClientSupportComplaint) => ReactNode;
};

export default function ReportCenter({ items, selectedId, renderItem }: Props) {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(() => {
    const index = items.findIndex(item => item.id === selectedId);
    return Math.floor(Math.max(0, index) / pageSize) + 1;
  });
  const results = status ? items.filter(item => item.status === status) : items;
  const count = results.length;
  const pages = Math.ceil(count / pageSize);
  const first = Math.max(1, Math.min(page - 2, pages - 4));
  const numbers = Array.from({ length: Math.min(5, pages) }, (_, index) => first + index);

  function filter(value: string) {
    setStatus(value);
    setPage(1);
  }

  return <section className={styles.center} aria-labelledby="reports-title">
    <header className={styles.hero}>
      <div>
        <span>Suivi des dossiers</span>
        <h1 id="reports-title">Mes signalements</h1>
        <p>Suivez vos dossiers et retrouvez les réponses de l’équipe HomeFix.</p>
      </div>
      <ShieldCheck size={54} strokeWidth={1.4} aria-hidden="true"/>
    </header>
    <div className={styles.toolbar}>
      <h2 aria-live="polite">{count} signalement{count > 1 ? "s" : ""}{status && <small> sur {items.length}</small>}</h2>
      <label>
        <ListFilter size={16} aria-hidden="true"/>
        <select aria-label="Filtrer par statut" value={status} onChange={event => filter(event.target.value)}>
          <option value="">Tous les statuts</option>
          {Object.entries(reportStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
    </div>
    {count === 0 ? <div className={styles.empty} role="status">
      <Inbox size={32} strokeWidth={1.5}/>
      <h3>{status ? "Aucun signalement avec ce statut" : "Vous n’avez envoyé aucun signalement"}</h3>
      {status ? <button type="button" onClick={() => filter("")}>Afficher tous les signalements</button>
        : <p>Vos signalements et les réponses de l’équipe apparaîtront ici.</p>}
    </div> : <div className={styles.list}>
      {results.slice((page - 1) * pageSize, page * pageSize).map(renderItem)}
    </div>}
    {pages > 1 && <nav className={styles.pages} aria-label="Pagination des signalements">
      <button type="button" aria-label="Précédent" disabled={page === 1} onClick={() => setPage(page - 1)}>
        <ChevronLeft size={16}/><span>Précédent</span>
      </button>
      {numbers.map(number => <button type="button" key={number} aria-label={`Page ${number} sur ${pages}`}
        aria-current={number === page ? "page" : undefined} onClick={() => setPage(number)}>{number}</button>)}
      <button type="button" aria-label="Suivant" disabled={page === pages} onClick={() => setPage(page + 1)}>
        <span>Suivant</span><ChevronRight size={16}/>
      </button>
    </nav>}
  </section>;
}
