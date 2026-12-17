"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Banknote, ChartPie, ChevronLeft, ChevronRight, Clock3, Coins, CreditCard, FlaskConical, ReceiptText, RotateCcw, Search, SlidersHorizontal, Wallet, X } from "lucide-react";
import type { adminPayments, opsFilters } from "@/app/lib/admin-operations";
import { commissionLabel } from "@/lib/payment-allocation";
import { adminMoney } from "./AdminWorkspace";
import AdminAutoFiltersForm from "./AdminAutoFiltersForm";
import AdminPaymentDetails, { collected, labels, PaymentStatus, Person, type Payment } from "./AdminPaymentDetails";

type Data = Awaited<ReturnType<typeof adminPayments>>;
type Filters = ReturnType<typeof opsFilters> & { from: string; to: string };
const date = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Tunis" });
const time = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" });
const percent = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 1 });

function Overview({ data }: { data: Data }) {
  const metrics = [
    { label: "Volume encaissé", value: adminMoney(data.gross), detail: "Avant remboursements", icon: Banknote, tone: "main" },
    { label: "Commissions HomeFix", value: adminMoney(data.commissions), detail: "Nettes de remboursements", icon: ArrowUpRight, tone: "green" },
    { label: "Solde professionnels", value: adminMoney(data.professionals), detail: "Après remboursements et sanctions", icon: Wallet, tone: "blue" },
    { label: "Remboursements", value: adminMoney(data.refunded), detail: `${data.pendingRefunds} en attente`, icon: ArrowDownLeft, tone: "red" },
    { label: "Paiements en cours", value: String(data.pendingPayments), detail: "Non encore encaissés", icon: Clock3, tone: "orange" },
  ];
  // Sanctions reduce the professional balance, not the payment split.
  const proShare = data.professionals + data.penalties;
  const total = data.commissions + proShare;
  const hasSplit = total > 0 && proShare >= 0 && data.commissions >= 0;
  return <>
    <section className="ap-kpis" aria-label="Indicateurs financiers globaux">
      {metrics.map(({ label, value, detail, icon: Icon, tone }) => <article className={`ap-${tone}`} key={label}>
        <div><i><Icon size={17}/></i>{label}</div><strong>{value}</strong><small>{detail}</small>
      </article>)}
    </section>
    <section className="ap-split" aria-label="Répartition des revenus">
      <ChartPie size={20}/>
      <div><h2>Répartition nette</h2><small>Après remboursements, avant sanctions</small></div>
      {hasSplit ? <div className="ap-chart">
        <div><span>HomeFix <b>{adminMoney(data.commissions)}</b> · {percent.format(data.commissions / total)}</span>
          <span>Professionnels <b>{adminMoney(proShare)}</b> · {percent.format(proShare / total)}</span></div>
        <div className="ap-track" aria-hidden="true"><i style={{ width: `${data.commissions / total * 100}%` }}/></div>
      </div> : <small>Aucun revenu net à répartir.</small>}
    </section>
  </>;
}

function Transaction({ payment, open }: { payment: Payment; open: () => void }) {
  const request = payment.invoice.quote.request;
  const paid = collected(payment);
  const a = paid ? payment.allocation : null;
  const created = new Date(payment.createdAt);
  return <tr>
    <td><time dateTime={created.toISOString()}>{date.format(created)}<small>{time.format(created)}</small></time></td>
    <td><div className="ap-pair"><Person person={request.client}/><Person person={request.professional} professional/></div></td>
    <td><Link href={`/admin/demandes/${request.id}`} title={request.title}>{request.title}</Link><small>INT-{String(request.id).padStart(4, "0")}</small></td>
    <td className="ap-num" data-label={paid ? "Encaissé initialement" : "Tentative"}>
      <strong className={paid ? "ap-collected" : "ap-attempt"}>{adminMoney(payment.amountMillimes)}</strong>
      {!paid && <small>Non encaissé</small>}
      {a && a.refundedMillimes > 0 && <small className="ap-loss">−{adminMoney(a.refundedMillimes)} remboursés</small>}
    </td>
    <td className="ap-num" data-label="Commission nette">{a ? <>
      <strong>{adminMoney(a.commissionMillimes - a.refundedCommissionMillimes)}</strong>
      <small>{commissionLabel(a.commissionBps)}{a.historical ? " · historique" : ""}</small>
    </> : "—"}</td>
    <td className="ap-num" data-label="Part pro nette">{a ? <>
      <strong>{adminMoney(a.professionalMillimes - a.refundedProfessionalMillimes)}</strong>
      <small>{commissionLabel(10000 - a.commissionBps)}</small>
    </> : "—"}</td>
    <td><PaymentStatus status={payment.status}/>{payment.refund && <small>Remb. · {labels[payment.refund.status] ?? payment.refund.status}</small>}</td>
    <td><button className="ap-btn" onClick={open} aria-label={`Détails et actions de la transaction ${payment.id}`} title="Détails et actions"><ChevronRight size={17}/></button></td>
  </tr>;
}

export default function AdminPayments({ data, filters, statuses }: { data: Data; filters: Filters; statuses: string[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = data.rows.find(payment => payment.id === selectedId);
  const [advanced, setAdvanced] = useState(!!(filters.from || filters.to));
  const filtered = Boolean(filters.q || filters.status !== "ALL" || filters.from || filters.to);
  const pages = Math.max(1, Math.ceil(data.total / data.take));
  const href = (page: number, status = filters.status) => `/admin/paiements?${new URLSearchParams({
    q: filters.q, status, from: filters.from, to: filters.to, page: String(page),
  })}`;
  const tabs = ["ALL", ...statuses.filter(status => data.counts[status] || filters.status === status ||
    ["SUCCEEDED","REFUNDED","FAILED","EXPIRED"].includes(status))];

  return <div className="admin-content ap-page">
    <header className="ap-hero">
      <div><span>Finances · HomeFix TN</span><h1>Paiements et remboursements</h1>
        <p>Vue globale · Toutes les périodes · TND</p></div>
      <strong><FlaskConical size={15}/>Stripe Test</strong>
      <div aria-hidden="true"><CreditCard size={64} strokeWidth={1.25}/><Coins size={33}/></div>
    </header>
    <Overview data={data}/>
    <section className="ap-history" aria-labelledby="ap-transactions">
      <header><ReceiptText size={19}/><h2 id="ap-transactions">Historique des transactions</h2></header>
      <AdminAutoFiltersForm key={JSON.stringify(filters)} action="/admin/paiements" className="ap-filters">
        <label className="ap-search"><Search size={16}/><input type="search" name="q" defaultValue={filters.q} maxLength={100}
          placeholder="Nom, intervention, référence…" aria-label="Rechercher une transaction"/></label>
        <button className="ap-btn" type="button" aria-expanded={advanced} aria-controls="ap-advanced"
          onClick={() => setAdvanced(!advanced)}><SlidersHorizontal size={15}/>Filtres{(filters.from || filters.to) && " •"}</button>
        {filtered && <Link href="/admin/paiements" scroll={false} className="ap-btn" aria-label="Réinitialiser les filtres" title="Réinitialiser les filtres"><X size={16}/></Link>}
        <div id="ap-advanced" hidden={!advanced}>
          <label>Du<input type="date" name="from" defaultValue={filters.from}/></label>
          <label>Au<input type="date" name="to" defaultValue={filters.to}/></label>
          <label>Statut<select name="status" defaultValue={filters.status}>
            <option value="ALL">Tous les statuts</option>
            {statuses.map(value => <option key={value} value={value}>{labels[value] ?? value}</option>)}
          </select></label>
          <button type="submit" className="ap-btn ap-primary">Appliquer</button>
        </div>
      </AdminAutoFiltersForm>
      <nav className="ap-tabs" aria-label="Statut des paiements">
        {tabs.map(status => <Link key={status} href={href(1,status)} scroll={false} prefetch={false}
          aria-current={filters.status === status ? "page" : undefined}>
          {status === "ALL" ? "Toutes" : labels[status]}<span>{data.counts[status] ?? 0}</span>
        </Link>)}
      </nav>
      {!data.rows.length ? <div className="ap-empty">
        <ReceiptText size={30}/><h3>{filtered ? "Aucune transaction correspondante" : "Aucun paiement pour le moment"}</h3>
        <p>{filtered ? "Modifiez la période, le statut ou votre recherche." : "Les paiements Stripe Test apparaîtront ici."}</p>
        {filtered && <Link href="/admin/paiements" className="ap-btn"><RotateCcw size={14}/>Réinitialiser les filtres</Link>}
      </div> : <table className="ap-table">
        <thead><tr>{["Date", "Client / Pro", "Intervention", "Montant", "HomeFix net", "Part pro nette", "Statut", "Détail"].map(title => <th key={title} scope="col">{title}</th>)}</tr></thead>
        <tbody>{data.rows.map(payment => <Transaction key={payment.id} payment={payment} open={() => setSelectedId(payment.id)}/>)}</tbody>
      </table>}
      {data.total > 0 && <footer className="ap-pages">
        <span>{data.skip + 1}–{data.skip + data.rows.length} sur {data.total}</span>
        <nav aria-label="Pagination des transactions">
          {data.page > 1 && <Link className="ap-btn" aria-label="Page précédente" href={href(data.page - 1)} scroll={false}><ChevronLeft size={15}/></Link>}
          Page {data.page} sur {pages}
          {data.page < pages && <Link className="ap-btn" aria-label="Page suivante" href={href(data.page + 1)} scroll={false}><ChevronRight size={15}/></Link>}
        </nav>
      </footer>}
    </section>
    {selected && <AdminPaymentDetails key={selected.id} payment={selected} close={() => setSelectedId(null)}/>}
  </div>;
}
