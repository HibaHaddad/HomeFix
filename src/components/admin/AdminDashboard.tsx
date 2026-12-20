"use client";

import { quoteLabel } from "@/lib/intervention-rules";
import Link from "next/link";
import { useRouter } from "next/navigation";
import s from "./AdminDashboard.module.css";
import { useId, useState } from "react";
import {
  Wallet, SlidersHorizontal, ChevronLeft, ChevronRight, ArrowRight, BriefcaseBusiness, CheckCircle2, ClipboardList,
  Clock3, FolderKanban, MessageSquareWarning, Users, Star, UserRound, CalendarDays,
} from "lucide-react";
import type { DashboardPeriod, getAdminDashboardData } from "@/app/lib/admin-dashboard";
import type { DashboardPreferences } from "@/lib/admin-dashboard-preferences";
import AdminOverviewHero from "./AdminOverviewHero";

type DashboardData = Awaited<ReturnType<typeof getAdminDashboardData>>;

const periodLabels: Record<DashboardPeriod, string> = {
  today: "Aujourd’hui",
  "7d": "7 derniers jours",
  "30d": "30 derniers jours",
  "12m": "12 derniers mois",
};

const numberFormat = new Intl.NumberFormat("fr-FR");
const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Tunis" });
const statusNames: Record<string, string> = {
  CLIENT: "Client", PROFESSIONAL: "Prestataire", ADMIN: "Administrateur", CLOSED: "Clôturée",
  SENT: "Envoyée", QUOTED: "Devis reçu", PRICE_ACCEPTED: "Prix accepté", BOOKED: "Confirmée",
  EN_ROUTE: "En route", IN_PROGRESS: "En cours", COMPLETED: "Terminée", CANCELLED: "Annulée",
  REJECTED: "Refusée", OPEN: "Ouverte", RESOLVED: "Résolue", ACTIVE: "Actif",
  PENDING_VERIFICATION: "En vérification", APPROVED: "Approuvé",
};

function labelStatus(status: string) {
  return statusNames[status] ?? status.replaceAll("_", " ").toLocaleLowerCase("fr-FR");
}

function formatDate(date: Date) {
  return dateFormat.format(date);
}

function chartDateLabel(key: string, period: DashboardPeriod) {
  const date = new Date(`${key}${key.length === 7 ? "-01" : ""}T12:00:00Z`);
  return new Intl.DateTimeFormat("fr-FR", period === "12m"
    ? { month: "short", year: "2-digit", timeZone: "UTC" }
    : { day: "numeric", month: "short", timeZone: "UTC" }).format(date);
}

function LineChart({ title, points, period, color, emptyLabel }: {
  title: string;
  points: DashboardData["signups"];
  period: DashboardPeriod;
  color: string;
  emptyLabel: string;
}) {
  const gradient = useId();
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(0, ...points.map(point => point.count));
  const ticks = Array.from({ length: Math.min(4, max) + 1 }, (_, i) => Math.round(i * max / Math.min(4, max || 1)));
  const coords = points.map(({ count, key }, i) => ({
    x: points.length === 1 ? 50 : i * 100 / (points.length - 1),
    y: 100 - count * 100 / (max || 1),
    label: chartDateLabel(key, period),
    value: numberFormat.format(count),
  }));
  // Horizontal tangents keep each segment inside its two measured values.
  const path = coords.map(({ x, y }, i) => {
    if (!i) return `M${x} ${y}`;
    const prev = coords[i - 1];
    const mid = (prev.x + x) / 2;
    return `C${mid} ${prev.y} ${mid} ${y} ${x} ${y}`;
  }).join(" ");
  const point = active === null ? null : coords[active];

  return <section className={s.chart} style={{ color }}>
    <h2>{title}</h2>
    {!max ? <div className={s.empty}><CalendarDays size={21}/>{emptyLabel}</div> :
      <div className={s.plot} onPointerLeave={() => setActive(null)}>
        {ticks.map(tick => <div className={s.tick} key={tick} style={{ bottom: tick * 100 / max + "%" }}>
          <span>{numberFormat.format(tick)}</span>
        </div>)}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor={color} stopOpacity=".2"/><stop offset="1" stopColor={color} stopOpacity=".01"/>
          </linearGradient></defs>
          {points.length > 1 && <>
            <path d={path + " L100 100 L0 100 Z"} fill={`url(#${gradient})`}/>
            <path d={path} stroke={color} fill="none" vectorEffect="non-scaling-stroke" strokeWidth="2.5"/>
          </>}
        </svg>
        {coords.map(({ x, y, label, value }, i) => <button key={points[i].key} type="button"
          aria-label={`${label} · ${value}`} data-active={active === i} data-dot={points.length <= 12 || points[i].count > 0}
          onFocus={() => setActive(i)} onBlur={() => setActive(null)} onPointerEnter={() => setActive(i)} onPointerMove={() => setActive(i)}
          onClick={() => setActive(i)} onKeyDown={e => { if (e.key === "Escape") setActive(null); }}
          style={{ left: x + "%", width: Math.min(22, 100 / Math.max(1, points.length - 1)) + "%" }}>
          <i style={{ top: y + "%" }}/>
        </button>)}
        {coords.map(({ x, label }, i) => (i === 0 || i === Math.floor(points.length / 2) || i === points.length - 1) &&
          <small key={i} style={{ left: x + "%", transform: `translateX(-${x}%)` }}>{label}</small>)}
        {point && <output style={{ left: point.x + "%", top: point.y + "%", transform: `translate(-${point.x}%, -125%)` }}>
          {point.label} · <b>{point.value}</b>
        </output>}
      </div>}
  </section>;
}

function CategoryChart({ categories }: { categories: DashboardData["categories"] }) {
  const max = Math.max(1, ...categories.map(({ count }) => count));
  return <section className={s.chart}>
    <span className={s.kicker}>Demandes</span><h2>Par catégorie</h2>
    {!categories.length ? <div className={s.empty}><ClipboardList size={20}/>Aucune demande sur cette période.</div> :
      <ul className={s.categories}>
        {categories.map(({ category, count }) => <li key={category} tabIndex={0}>
          <span>{category}</span><strong>{numberFormat.format(count)}</strong>
          <div><i style={{ width: count / max * 100 + "%" }}/></div>
          <output aria-hidden="true">{category} · {numberFormat.format(count)}</output>
        </li>)}
      </ul>}
  </section>;
}

function StatusChart({ statuses }: { statuses: DashboardData["requestStatuses"] }) {
  const total = statuses.reduce((sum, item) => sum + item.count, 0);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const colors = ["var(--hf-brand-navy)", "#56799F", "var(--hf-brand-copper-light)", "#428066", "#C7686A", "#8878A1", "#818C9B", "#A56B20"];

  return <section className="admin-chart-card">
    <div className="admin-chart-heading"><div><span className="admin-section-kicker">DEMANDES</span><h2>Répartition par statut</h2></div><ClipboardList size={18} className="admin-chart-icon"/></div>
    {total === 0 ? <div className="admin-chart-empty"><ClipboardList size={20}/><span>Aucune demande sur cette période.</span></div> : <div className="admin-status-chart">
      <div className="admin-donut-wrap"><svg viewBox="0 0 100 100" role="img" aria-label={`Répartition de ${total} demandes`}>
        <circle cx="50" cy="50" r={radius} fill="none" stroke="var(--hf-brand-line)" strokeWidth="11"/>
        {statuses.map((item, index) => {
          const length = item.count / total * circumference;
          const offset = -statuses.slice(0, index).reduce((sum, previous) => sum + previous.count / total * circumference, 0);
          return <circle key={item.status} cx="50" cy="50" r={radius} fill="none" stroke={colors[index % colors.length]} strokeWidth="11" strokeDasharray={`${length} ${circumference - length}`} strokeDashoffset={offset} transform="rotate(-90 50 50)"/>;
        })}
        <text x="50" y="47" textAnchor="middle" className="admin-donut-total">{numberFormat.format(total)}</text><text x="50" y="59" textAnchor="middle" className="admin-donut-caption">demandes</text>
      </svg></div>
      <ul className="admin-status-legend">{statuses.map((item, index) => <li key={item.status}><span style={{ backgroundColor: colors[index % colors.length] }}/><span>{labelStatus(item.status)}</span><strong>{numberFormat.format(item.count)}</strong></li>)}</ul>
    </div>}
  </section>;
}

function Operations({ data }: { data: DashboardData }) {
  const [active, setActive] = useState(0);
  const [page, setPage] = useState(1);
  const tabs = [
    { label: "Utilisateurs", headings: ["Utilisateur", "Adresse e-mail", "Rôle", "Inscription"],
      rows: data.latestUsers.map(u => ({ ...u, detail: u.email, status: u.role })) },
    { label: "Prestataires", headings: ["Prestataire", "Spécialité", "Vérification", "Inscription", "Dossier"],
      rows: data.latestProfessionals.map(p => ({ ...p, detail: p.specialty || "—" })) },
    { label: "Demandes", headings: ["Demande", "Client", "Statut", "Créée le"],
      rows: data.latestRequests.map(r => ({ ...r, name: r.title, detail: r.client.name })) },
    { label: "Réclamations", headings: ["Réclamation", "Utilisateur", "Statut", "Créée le"],
      rows: data.latestComplaints.map(c => ({ ...c, name: c.subject, detail: c.client.name })) },
  ];
  const { rows, headings } = tabs[active];
  const pages = Math.ceil(rows.length / 5);
  const current = Math.min(page, pages || 1);
  const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase();

  return <section className={s.section}>
    <h2>Dernières opérations</h2>
    <div className={s.operations}>
      <div className={s.tabs} role="group" aria-label="Activités récentes">
        {tabs.map((tab, index) => <button key={tab.label} aria-pressed={active === index}
          onClick={() => { setActive(index); setPage(1); }}>{tab.label}<span>{tab.rows.length}</span></button>)}
      </div>
      {!rows.length ? <EmptyActivity message="Aucune opération récente dans cette rubrique."/> :
        <table key={active + "-" + current} aria-label={tabs[active].label}>
          <thead><tr>{headings.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{rows.slice((current - 1) * 5, current * 5).map(row => <tr key={row.id}>
            <td><strong>{active < 2 && <i aria-hidden="true">{initials(row.name)}</i>}
              <span>{row.name}{"category" in row && <small>{row.category}</small>}</span></strong></td>
            <td>{row.detail}</td>
            <td><span className={s.badge} data-status={row.status}>{("quotes" in row ? quoteLabel(row.status, row.quotes[0]) : null) ?? labelStatus(row.status)}</span></td>
            <td><time dateTime={row.createdAt.toISOString()}>{formatDate(row.createdAt)}</time></td>
            {active === 1 && <td><Link href={`/admin/professionnels/${row.id}`}>Dossier <ArrowRight size={14}/></Link></td>}
          </tr>)}</tbody>
        </table>}
      {pages > 1 && <nav className={s.pages} aria-label="Pagination des opérations">
        <button disabled={current === 1} onClick={() => setPage(current - 1)}><ChevronLeft size={16}/>Précédent</button>
        <span aria-live="polite">Page {current} sur {pages}</span>
        <button disabled={current === pages} onClick={() => setPage(current + 1)}>Suivant<ChevronRight size={16}/></button>
      </nav>}
    </div>
  </section>;
}

export default function AdminDashboard({ data, preferences }: { data: DashboardData; preferences: DashboardPreferences }) {
  const router = useRouter();
  const period = data.period;
  const visibleKpis = new Set<string>(preferences.kpis);
  const visibleWidgets = new Set(preferences.widgets);
  const hasCharts = preferences.widgets.some(id => ["signups", "completed", "categories", "statuses"].includes(id));
  const metrics = [
    { id: "totalUsers", label: "Utilisateurs au total", value: data.kpis.totalUsers, detail: "Tous rôles confondus", icon: Users, tone: "forest" },
    { id: "totalClients", label: "Clients", value: data.kpis.totalClients, detail: "Comptes clients", icon: UserRound, tone: "sage" },
    { id: "totalProfessionals", label: "Prestataires", value: data.kpis.totalProfessionals, detail: "Tous les statuts", icon: BriefcaseBusiness, tone: "green" },
    { id: "pendingProfessionals", label: "Prestataires à vérifier", value: data.kpis.pendingProfessionals, detail: "Dossiers en attente", icon: Clock3, tone: "peach" },
    { id: "approvedProfessionals", label: "Prestataires approuvés", value: data.kpis.approvedProfessionals, detail: "Profils validés", icon: CheckCircle2, tone: "green" },
    { id: "totalRequests", label: "Demandes", value: data.kpis.totalRequests, detail: "Hors messages", icon: ClipboardList, tone: "forest" },
    { id: "completedRequests", label: "Interventions terminées", value: data.kpis.completedRequests, detail: "Toutes périodes", icon: CheckCircle2, tone: "green" },
    { id: "openComplaints", label: "Réclamations à traiter", value: data.kpis.openComplaints, detail: "Ouvertes et en cours", icon: MessageSquareWarning, tone: "rose" },
    { id: "totalReviews", label: "Avis", value: data.kpis.totalReviews, detail: "Tous les avis reçus", icon: Star, tone: "peach" },
    { id: "grossTnd", label: "Volume encaissé · Test", value: data.kpis.grossTnd, detail: "Référence TND · Sans débit réel", icon: CheckCircle2, tone: "forest" },
    { id: "netTnd", label: "Revenus HomeFix TN", value: data.kpis.netTnd, detail: "Commissions après remboursements", icon: Wallet, tone: "green" },
    { id: "openReports", label: "Signalements ouverts", value: data.kpis.openReports, detail: "Avis à examiner", icon: Star, tone: "rose" },
  ].filter(metric => visibleKpis.has(metric.id));

  const money = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });

  return <div className={s.dashboard}>
    <AdminOverviewHero pending={visibleKpis.has("pendingProfessionals") ? data.kpis.pendingProfessionals : undefined} complaints={visibleKpis.has("openComplaints") ? data.kpis.openComplaints : undefined} reports={visibleKpis.has("openReports") ? data.kpis.openReports : undefined}/>
    <div className={s.heading}>
      <h2>Vue générale</h2>
      <Link href="/admin/parametres#personnaliser-dashboard"><SlidersHorizontal size={15}/>Personnaliser</Link>
    </div>
    {metrics.length > 0 && <section className={s.metrics} aria-label="Indicateurs globaux">
      {metrics.map(({ id, label, value, detail, icon: Icon, tone }) => <article className="admin-kpi-card" data-tone={tone} data-metric={id} key={id}>
        <div className={s.symbol}><Icon size={19} strokeWidth={1.8}/></div>
        <span className="admin-kpi-label">{label}</span>
        <strong>{id.endsWith("Tnd") ? <>{money.format(value)} <small>DT</small></> : numberFormat.format(value)}</strong>
        <small>{detail}</small>
      </article>)}
    </section>}
    {visibleWidgets.has("latestAudit") && <section className="aw-card admin-dashboard-section"><div className="admin-section-heading"><h2>Dernières actions Admin</h2><Link href="/admin/activites" className="admin-row-link">Voir le journal <ArrowRight size={14}/></Link></div>{data.latestAudit.map(event => <div className="aw-message" key={event.id}><header><strong>{event.actorName} · {event.action}</strong><time>{formatDate(event.createdAt)}</time></header><small>{event.target}</small></div>)}{data.latestAudit.length === 0 && <EmptyActivity message="Aucune action Admin enregistrée."/>}</section>}

    {hasCharts && <section className={s.section}>
      <div className={s.heading}><h2>Activité de la plateforme</h2><label className={s.period}><CalendarDays size={16}/><select value={period} onChange={(event) => router.push(`/admin?period=${event.target.value}`)} aria-label="Période des graphiques">{Object.entries(periodLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div>
      <div key={period} className={s.charts}>
        {visibleWidgets.has("signups") && <LineChart title="Évolution des inscriptions" points={data.signups} period={period} color="#375e89" emptyLabel="Aucune inscription sur cette période." />}
        {visibleWidgets.has("completed") && <LineChart title="Interventions terminées" points={data.completed} period={period} color="#247963" emptyLabel="Aucune intervention terminée sur cette période." />}
        {visibleWidgets.has("categories") && <CategoryChart categories={data.categories}/>}
        {visibleWidgets.has("statuses") && <StatusChart statuses={data.requestStatuses}/>}
      </div>
    </section>}

    {visibleWidgets.has("latestOperations") && <Operations data={data}/>}

    {visibleWidgets.has("quickLinks") && <section className={s.section}>
      <span className={s.kicker}>Accès rapide</span><h2>Gestion de la plateforme</h2>
      <div className={s.shortcuts}>
        <QuickLink label="Prestataires" href="/admin/professionnels" icon={<BriefcaseBusiness size={18}/>}/>
        <QuickLink label="Utilisateurs" href="/admin/utilisateurs" icon={<Users size={18}/>}/>
        <QuickLink label="Demandes" href="/admin/demandes" icon={<ClipboardList size={18}/>}/>
        <QuickLink label="Réclamations" href="/admin/reclamations" icon={<MessageSquareWarning size={18}/>}/>
        <QuickLink label="Catégories" href="/admin/categories" icon={<FolderKanban size={18}/>}/>
      </div>
    </section>}
    {metrics.length === 0 && visibleWidgets.size === 0 && <section className="aw-card admin-dashboard-empty"><h2>Un dashboard à votre image</h2><p>Aucun indicateur ni widget sélectionné. Choisissez les informations utiles à votre quotidien.</p><Link href="/admin/parametres#personnaliser-dashboard" className="admin-button admin-button-primary">Personnaliser mon dashboard</Link></section>}
  </div>;
}

function EmptyActivity({ message }: { message: string }) {
  return <div className={s.empty}><Users size={19}/><span>{message}</span></div>;
}

function QuickLink({ label, href, icon }: { label: string; href: string; icon: React.ReactNode }) {
  return <Link href={href}><i>{icon}</i>{label}<ArrowRight size={16}/></Link>;
}
