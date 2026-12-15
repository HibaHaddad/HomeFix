"use client";

import Link from "next/link";
import { useState } from "react";
import {
  CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, CircleDollarSign, CreditCard,
  FileCheck2, FileText, ReceiptText, RotateCcw, Search, Wallet,
} from "lucide-react";
import type { WorkspaceData } from "@/app/lib/client-workspace";
import { dateLabel, money } from "@/lib/client-domain";
import { tunisDay } from "@/lib/availability";
import FinishIntervention from "./FinishIntervention";
import styles from "./ClientBilling.module.css";

type Requests = WorkspaceData["requests"];
type Invoice = NonNullable<Requests[number]["quotes"][number]["invoice"]>;
const pageSize = 6;
const monthName = new Intl.DateTimeFormat("fr-TN", { month: "long", year: "numeric", timeZone: "Africa/Tunis" });
const normalize = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("fr");
const labels: Record<string, string> = {
  PAID: "Payé", REFUNDED: "Remboursé", PARTIALLY_REFUNDED: "Remboursé en partie",
  UNPAID: "À régler", PARTIAL: "Partiellement réglé",
};

function displayStatus(invoice: Invoice) {
  // Partial refunds retain PAID on the invoice. They never reopen the balance.
  if (invoice.status === "PAID" && invoice.paidMillimes < invoice.totalMillimes) return "PARTIALLY_REFUNDED";
  if (invoice.status === "UNPAID" && invoice.paidMillimes > 0) return "PARTIAL";
  return invoice.status;
}

function invoiceRows(requests: Requests) {
  const seen = new Set<number>();
  return requests.flatMap(request => request.quotes.flatMap(({ invoice }) => {
    if (!invoice || seen.has(invoice.id)) return [];
    seen.add(invoice.id);
    const date = invoice.paidAt || invoice.createdAt;
    const professional = request.professional.businessName || request.professional.name;
    const specialty = request.category || request.professional.specialty || "";
    const canPay = request.status === "COMPLETED" && !["PAID", "REFUNDED"].includes(invoice.status);
    const due = canPay ? Math.max(0, invoice.totalMillimes - invoice.paidMillimes) : 0;
    return [{
      request, invoice, professional, specialty, date, canPay, due, status: displayStatus(invoice),
      month: tunisDay(date).slice(0, 7),
      search: normalize([request.title, specialty, professional, invoice.id, invoice.receiptNumber].join(" ")),
    }];
  })).sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || b.invoice.id - a.invoice.id);
}

export function ClientPayments({ requests }: { requests: Requests }) {
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [period, setPeriod] = useState("");
  const rows = invoiceRows(requests);
  const months = new Map(rows.map(row => [row.month, row.date]));
  const search = normalize(query.trim());
  const filtered = rows.filter(row => (!status || row.status === status) && (!period || row.month === period) && row.search.includes(search));
  // paidMillimes is already net of refunds. Never add a quote or an attempt to this amount.
  const paid = filtered.reduce((sum, row) => sum + row.invoice.paidMillimes, 0);
  const due = filtered.reduce((sum, row) => sum + row.due, 0);
  const count = filtered.filter(row => row.invoice.paidMillimes > 0).length;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const stats = [
    { label: "Total réglé", value: money(paid), note: "Après remboursements", icon: Wallet },
    { label: "Reste à payer", value: money(due), note: "Interventions terminées", icon: CreditCard },
    { label: "Paiements effectués", value: count, note: "Factures avec règlement net", icon: CheckCircle2 },
  ];
  function reset() {
    setQuery(""); setPeriod(""); setStatus(""); setPage(1);
  }

  return <div className={styles.hub}>
    <dl className={styles.stats} aria-label="Totaux des factures de la sélection">
      {stats.map(({ label, value, note, icon: Icon }) => <div key={label}>
        <dt><Icon size={18}/>{label}</dt>
        <dd>{value}<small>{note}</small></dd>
      </div>)}
    </dl>

    <section className={styles.history} aria-labelledby="billing-history">
      <div className={styles.heading}>
        <h2 id="billing-history"><ReceiptText size={19}/>Historique</h2>
        <span role="status">{filtered.length} facture{filtered.length !== 1 && "s"} dans cette sélection</span>
      </div>
      {!!rows.length && <div className={styles.filters} role="search" aria-label="Filtrer les factures">
        <label><Search size={16}/><input type="search" value={query} aria-label="Rechercher une facture, une intervention ou un professionnel"
          placeholder="Intervention, professionnel, facture…" onChange={e => { setQuery(e.target.value); setPage(1); }}/></label>
        <select aria-label="Statut" value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}>
          <option value="">Tous les statuts</option>
          {[...new Set(rows.map(row => row.status))].map(key => <option key={key} value={key}>{labels[key] || key}</option>)}
        </select>
        <select aria-label="Période de règlement ou d’émission" value={period} onChange={e => { setPeriod(e.target.value); setPage(1); }}>
          <option value="">Toutes les périodes</option>
          {[...months].map(([key, date]) => <option key={key} value={key}>{monthName.format(new Date(date))}</option>)}
        </select>
        <button type="button" title="Réinitialiser les filtres" aria-label="Réinitialiser les filtres" onClick={reset}><RotateCcw size={16}/></button>
      </div>}

      {visible.length ? <ul className={styles.list}>
        {visible.map(({ request, invoice, professional, specialty, status, date, canPay, due }) => <li key={invoice.id}>
          <div className={styles.identity}>
            <span>{specialty && `${specialty} · `}Facture n° {invoice.id}</span>
            <h3>{request.title}</h3>
            <p>{professional}</p>
          </div>
          <div className={styles.state}>
            <span className={styles.badge} data-status={status}>{labels[status] || status}</span>
            <time dateTime={date}><CalendarDays size={13}/>{invoice.paidAt ? "Réglé" : "Émise"} le {dateLabel(date)}</time>
          </div>
          <div className={styles.amount}>
            <strong>{money(due > 0 ? due : status === "UNPAID" ? invoice.totalMillimes : invoice.paidMillimes)}</strong>
            <small>{due > 0 ? `Solde · Déjà payé ${money(invoice.paidMillimes)}` :
              status === "UNPAID" ? "Montant facturé" :
              status === "PAID" ? "Montant payé" : `Net sur ${money(invoice.totalMillimes)}`}</small>
          </div>
          <div className={styles.actions}>
            {canPay && <FinishIntervention requestId={request.id} confirmed={Boolean(request.clientConfirmedAt)} testPaid={invoice.testPaid} neutralNotices/>}
            {invoice.status === "PAID" ?
              <a href={`/api/client/factures/${invoice.id}/pdf`} target="_blank" rel="noopener noreferrer" title="Reçu de paiement (PDF)">
                <FileCheck2 size={16}/>Reçu PDF
              </a> :
              <Link href={`/dashboard/factures/${invoice.id}`}><FileText size={15}/>Voir la facture</Link>}
          </div>
        </li>)}
      </ul> : <div className={styles.empty}>
        <CircleDollarSign size={30}/>
        {rows.length ? <>
          <h3>Aucune facture ne correspond à ces critères.</h3>
          <button type="button" onClick={reset}>Réinitialiser les filtres</button>
        </> : <>
          <h3>Aucun règlement pour le moment.</h3>
          <p>Le prix accepté et le reçu de chaque intervention apparaîtront ici.</p>
          <Link href="/dashboard/interventions">Voir mes interventions</Link>
        </>}
      </div>}
      {pageCount > 1 && <nav className={styles.pages} aria-label="Pagination des paiements et factures">
        <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16}/>Précédent</button>
        <span aria-live="polite">Page {currentPage} sur {pageCount}</span>
        <button type="button" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>Suivant<ChevronRight size={16}/></button>
      </nav>}
    </section>
  </div>;
}
