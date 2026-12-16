"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarDays, Percent, ChevronLeft, ChevronRight, ChevronDown, Clock3, ReceiptText, RefreshCw, ShieldCheck, TriangleAlert, Wallet } from "lucide-react";
import { financeDate } from "./financeDate";
import { financeMoney, type FinancePeriod, type FinanceTransaction, type ProfessionalFinance } from "@/lib/professional-finance";
import { getChatSocket } from "@/lib/chat-socket";
import styles from "./ProfessionalPayments.module.css";
import { commissionLabel } from "@/lib/payment-allocation";

const pageSize = 6;
type Filter = "all" | FinanceTransaction["kind"];
const filters: { key: Filter; label: string }[] = [
  { key: "all", label: "Tous" }, { key: "gain", label: "Gains" },
  { key: "sanction", label: "Sanctions" }, { key: "pending", label: "En attente" },
];
const periods: { key: FinancePeriod; label: string }[] = [
  { key: "all", label: "Toute la période" }, { key: "month", label: "Ce mois-ci" },
  { key: "30days", label: "30 derniers jours" }, { key: "90days", label: "90 derniers jours" }, { key: "year", label: "Cette année" },
];

export default function ProfessionalFinanceDashboard({ finance, period, updatedAt }: { finance: ProfessionalFinance; period: FinancePeriod; updatedAt: string }) {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [paging, setPaging] = useState({ period, page: 1 });
  const history = useRef<HTMLElement>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    let debounce: ReturnType<typeof setTimeout>;
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      clearTimeout(debounce);
      debounce = setTimeout(() => startTransition(() => router.refresh()), 400);
    };
    const socket = getChatSocket();
    socket.on("intervention:updated", refresh);
    socket.on("connect", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    const timer = setInterval(refresh, 30000);
    return () => {
      clearTimeout(debounce);
      clearInterval(timer);
      socket.off("intervention:updated", refresh);
      socket.off("connect", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);

  const rows = finance.transactions.filter((row) => filter === "all" || row.kind === filter);
  const count = (key: Filter) => key === "all" ? finance.transactions.length : finance.transactions.filter((row) => row.kind === key).length;
  const selectPeriod = (value: string) => {
    const url = new URL(window.location.href);
    if (value === "all") url.searchParams.delete("periode"); else url.searchParams.set("periode", value);
    setPaging({ period, page: 1 });
    startTransition(() => router.push(`${url.pathname}${url.search}`, { scroll: false }));
  };
  const summary = [
    { label: "Gains bruts", value: finance.earnedMillimes, note: "Montants initiaux des paiements confirmés", style: styles.gain, icon: ArrowDownLeft },
    { label: "Commissions déduites", value: finance.commissionsMillimes, note: "Après annulation des commissions remboursées", style: styles.commission, icon: Percent },
    { label: "Sanctions financières", value: finance.sanctionsMillimes, note: "Décisions administratives actives, hors commissions", style: styles.sanction, icon: TriangleAlert },
  ];

  const pageCount = Math.ceil(rows.length / pageSize);
  const page = Math.min(paging.page, Math.max(1, pageCount));
  if (paging.period !== period) setPaging({ period, page: 1 });
  const firstPage = Math.max(1, Math.min(page - 2, pageCount - 4));
  const periodLabel = periods.find(item => item.key === period)?.label;
  function navigate(next: number) {
    setPaging({ period, page: next });
    if (history.current && history.current.getBoundingClientRect().top < 75) {
      history.current.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }
  }

  return <>
    <header className={styles.heading}>
      <div><h1>Paiements & revenus</h1><p>Consultez vos encaissements, vos déductions et vos paiements en attente.</p></div>
      <button type="button" className={styles.refresh} onClick={() => startTransition(() => router.refresh())} disabled={isPending} aria-busy={isPending}>
        <RefreshCw size={16} className={isPending ? styles.spinning : undefined}/>{isPending ? "Actualisation…" : "Actualiser"}
      </button>
    </header>
    <section className={styles.balance} aria-label="Solde et revenus" aria-busy={isPending}>
      <div className={styles.total}>
        <h2><Wallet size={22}/>Solde comptable</h2>
        <strong>{financeMoney(finance.balanceMillimes)}</strong>
        <p>Cumul de vos revenus nets</p>
      </div>
      <div className={styles.breakdown}>
        <div><h3>Revenu net</h3><strong>{financeMoney(finance.netMillimes)}</strong>
          <p>Après commissions, sanctions et {financeMoney(finance.refundedMillimes)} de remboursements</p>
        </div>
        <div><h3>Paiements en attente</h3><strong>{financeMoney(finance.pendingMillimes)}</strong><p>Solde des factures à régler</p></div>
      </div>
      <div className={styles.disclaimer}><span><ShieldCheck size={16}/>Simulation sans transfert bancaire</span><span><CalendarDays size={15}/>{periodLabel}</span></div>
    </section>
    <section className={styles.summary} aria-label="Résumé financier" aria-busy={isPending}>
      {summary.map(item => <article key={item.label} className={`${styles.metric} ${item.style}`}>
        <h2><span className={styles.icon}><item.icon size={18}/></span>{item.label}</h2>
        <strong>{financeMoney(item.value)}</strong><small>{item.note}</small>
      </article>)}
    </section>

    <section ref={history} className={styles.history} aria-labelledby="finance-history">
      <div className={styles.historyHeading}>
        <h2 id="finance-history">Historique des transactions <span>{rows.length}</span></h2>
        <label className={styles.period}><CalendarDays size={16}/>
          <select id="finance-period" aria-label="Filtrer par période" value={period} onChange={event => selectPeriod(event.target.value)} disabled={isPending}>
            {periods.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
          </select><ChevronDown size={14}/>
        </label>
      </div>
      <div className={styles.filters} role="group" aria-label="Type de transaction">
        {filters.map(item => <button key={item.key} type="button" aria-pressed={filter === item.key}
          onClick={() => { setFilter(item.key); setPaging({ period, page: 1 }); }}>
          {item.label}<span>{count(item.key)}</span>
        </button>)}
      </div>
      <div aria-busy={isPending} className={styles.transactions} key={`${period}-${filter}-${page}`}>
        {rows.slice((page - 1) * pageSize, page * pageSize).map(row => <TransactionCard key={row.id} row={row}/>)}
        {!rows.length && <div className={styles.empty} role="status">
          {filter === "sanction" ? <ShieldCheck size={26}/> : <ReceiptText size={26}/>}
          <h3>{filter === "sanction" ? "Aucune sanction sur cette période" : filter === "gain" ? "Aucun gain sur cette période" : filter === "pending" ? "Aucun paiement en attente" : "Aucune transaction sur cette période"}</h3>
          {filter !== "sanction" && <p>Les paiements liés à vos interventions apparaîtront ici dès leur enregistrement.</p>}
          {period !== "all" && <button type="button" disabled={isPending} onClick={() => selectPeriod("all")}>Voir toute la période <ArrowRight size={14}/></button>}
        </div>}
      </div>
      {pageCount > 1 && <nav className={styles.pages} aria-label="Pagination des transactions">
        <button aria-label="Page précédente" disabled={page === 1} onClick={() => navigate(page - 1)}><ChevronLeft size={16}/></button>
        {Array.from({ length: Math.min(5, pageCount) }, (_, i) => firstPage + i).map(number =>
          <button key={number} aria-label={`Page ${number} sur ${pageCount}`} aria-current={page === number ? "page" : undefined} onClick={() => navigate(number)}>{number}</button>)}
        <button aria-label="Page suivante" disabled={page === pageCount} onClick={() => navigate(page + 1)}><ChevronRight size={16}/></button>
      </nav>}
      <footer className={styles.footer}><span>Montants en dinars tunisiens (DT)</span><span>Dernière lecture le <time dateTime={updatedAt}>{financeDate(updatedAt)}</time> · Tunis</span></footer>
    </section>
  </>;
}

function TransactionCard({ row }: { row: FinanceTransaction }) {
  const gain = row.kind === "gain", sanction = row.kind === "sanction";
  const Icon = gain ? ArrowDownLeft : sanction ? TriangleAlert : Clock3;
  const status = gain ? row.refundedMillimes && row.refundedMillimes === row.grossMillimes ? "Remboursé" : row.refundedMillimes ? "Partiellement remboursé" : "Payé" : sanction ? "Sanction appliquée" : "En attente";
  return <article className={`${styles.transaction} ${styles[row.kind]}`}>
    <div className={styles.row}>
      <span className={styles.icon}><Icon size={18}/></span>
      <div className={styles.identity}>
        <h3>{row.title}</h3>
        <p>{row.client} · <time dateTime={row.date}>{financeDate(row.date)}</time></p>
      </div>
      <span className={styles.badge} data-refund={Boolean(row.refundedMillimes)}>{status}</span>
      <strong>{gain ? "+" : sanction ? "−" : ""}{financeMoney(row.amountMillimes)}</strong>
    </div>
    <details className={styles.details}>
      <summary>Voir les détails <ChevronDown size={15}/></summary>
      {gain ? <dl className={styles.allocation}>
        <div><dt>Montant initial</dt><dd>{financeMoney(row.grossMillimes ?? row.amountMillimes)}</dd></div>
        <div><dt>Commission · {commissionLabel(row.commissionBps ?? 0)}</dt><dd>−{financeMoney(row.commissionMillimes ?? 0)}</dd></div>
        {!!row.refundedMillimes && <>
          <div><dt>Montant remboursé au client</dt><dd>{financeMoney(row.refundedMillimes)}</dd></div>
          <div><dt>Commission annulée</dt><dd>+{financeMoney(row.refundedCommissionMillimes ?? 0)}</dd></div>
        </>}
        <div><dt>Revenu net reçu</dt><dd>{financeMoney(row.amountMillimes)}</dd></div>
      </dl> : sanction ? <p>{row.reason}</p> : <p>Facture nº {row.invoiceId} · Reste à régler {financeMoney(row.amountMillimes)}</p>}
      <div className={styles.links}>
        <Link href={`/professionnel/interventions?demande=${row.requestId}#intervention-${row.requestId}`}>Intervention<ArrowUpRight size={14}/></Link>
        {row.receiptUrl && <a href={row.receiptUrl} target="_blank" rel="noopener noreferrer"><ReceiptText size={14}/>Reçu détaillé</a>}
        {row.historical && <small>Paiement antérieur · sans commission rétroactive</small>}
      </div>
    </details>
  </article>;
}

export function FinanceError({ sanctions = false }: { sanctions?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <div role="alert" className={styles.notice}>
    {sanctions ? "Les sanctions sont indisponibles." : "Impossible de charger vos paiements et revenus."}
    <button type="button" className={styles.refresh} disabled={pending} onClick={() => start(() => router.refresh())}>
      <RefreshCw size={16} className={pending ? styles.spinning : undefined}/>Réessayer
    </button>
  </div>;
}
