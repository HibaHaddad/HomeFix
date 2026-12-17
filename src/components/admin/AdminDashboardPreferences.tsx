"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity, ArrowRight, BriefcaseBusiness, CircleDot, CheckCircle2, ClipboardList,
  Clock3, CreditCard, Eye, Flag, FolderKanban, LayoutDashboard, Link2,
  MessageSquareWarning, PieChart, RotateCcw, Save, House, Star, UserRound, Users,
} from "lucide-react";
import {
  dashboardKpis, dashboardWidgets, defaultDashboardPreferences,
  type DashboardPreferences, type DashboardKpiId, type DashboardWidgetId,
} from "@/lib/admin-dashboard-preferences";

const icons = {
  users: Users, client: UserRound, professional: BriefcaseBusiness, clock: Clock3,
  check: CheckCircle2, requests: ClipboardList, complaint: MessageSquareWarning,
  star: Star, money: CreditCard, flag: Flag, category: FolderKanban, chart: PieChart,
  activity: Activity, links: Link2,
};

type Preview = {
  kpis: Record<DashboardKpiId, number>;
  signups: number[];
  completed: number[];
  categories: number[];
  statuses: number[];
  latestAudit: { label: string; date: string }[];
  latestOperations: { label: string; date: string }[];
};
const count = new Intl.NumberFormat("fr-FR");
const money = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const colors = ["#101f36", "#56799f", "#e9a374", "#428066", "#c7686a", "#8878a1", "#818c9b", "#a56b20"];

function WidgetPreview({ id, data }: { id: DashboardWidgetId; data: Preview }) {
  if (id === "quickLinks") return <span className="adp-shortcuts" aria-hidden="true">
    <BriefcaseBusiness/><Users/><ClipboardList/><MessageSquareWarning/><FolderKanban/>
  </span>;
  if (id === "latestAudit" || id === "latestOperations") {
    return data[id].length ? <span className="adp-lines">
      {data[id].map((item, index) => <span key={index}>{item.label}<small>{item.date}</small></span>)}
    </span> : <small>Aucune activité</small>;
  }
  const values = data[id];
  const max = Math.max(0,...values);
  if (!max) return <small>Aucune donnée</small>;
  if (id === "categories") return <span className="adp-bars" aria-hidden="true">
    {values.slice(0,4).map((value,i) => <i key={i} style={{ width: value/max*100 + "%" }}/>)}
  </span>;
  if (id === "statuses") {
    const total = values.reduce((a,b) => a+b,0);
    const stops = values.map((value,i) => {
      const start = values.slice(0,i).reduce((sum,n) => sum+n,0) / total * 100;
      const offset = start + value/total * 100;
      return `${colors[i % colors.length]} ${start}% ${offset}%`;
    });
    return <span className="adp-donut" style={{ background: `conic-gradient(${stops.join(",")})` }} aria-hidden="true"/>;
  }
  const points = values.map((value,i) => `${i * 116/(values.length-1)},${33-value/max*30}`).join(" ");
  return <svg className="adp-line" viewBox="0 0 116 36" preserveAspectRatio="none" aria-hidden="true"
    color={id === "completed" ? "#247963" : "#375e89"}>
    <path d="M0 10H116M0 22H116M0 33H116" stroke="currentColor" opacity=".12"/>
    <polygon fill="currentColor" opacity=".1" points={`0,33 ${points} 116,33`}/>
    <polyline points={points} stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" fill="none" vectorEffect="non-scaling-stroke"/>
  </svg>;
}

function DashboardPreview({ selected, data }: { selected: DashboardPreferences; data: Preview }) {
  const metrics = dashboardKpis.filter(item => selected.kpis.includes(item.id));
  const widgets = dashboardWidgets.filter(item => selected.widgets.includes(item.id));
  const charts = widgets.filter(item => ["line","donut","bars"].includes(item.preview));
  const priorities = [
    { id: "pendingProfessionals", label: "À valider" },
    { id: "openComplaints", label: "Réclamations" },
    { id: "openReports", label: "Signalements" },
  ] as const;
  function block(id: DashboardWidgetId) {
    const item = widgets.find(widget => widget.id === id);
    return item && <div className="adp-block" key={id}><b>{item.label}</b><WidgetPreview id={id} data={data}/></div>;
  }
  return <aside className="adp-preview" aria-labelledby="adp-preview-title">
    <header><Eye size={17}/><h3 id="adp-preview-title">Aperçu du dashboard</h3></header>
    <div className="adp-canvas" tabIndex={0} role="region" aria-label="Disposition sélectionnée">
      <div className="adp-banner"><House size={21}/><b>HomeFix, <em>en un regard.</em></b>
        {priorities.map(({id,label}) => selected.kpis.includes(id) &&
          <span key={id}>{label} <strong>{data.kpis[id]}</strong></span>)}
      </div>
      {!!metrics.length && <div className="adp-metrics">{metrics.map(item => {
        const Icon = icons[item.icon];
        const value = data.kpis[item.id];
        return <div key={item.id}><Icon size={13}/><span>{item.label}</span>
          <strong>{item.id.endsWith("Tnd") ? money.format(value) + " DT" : count.format(value)}</strong></div>;
      })}</div>}
      {block("latestAudit")}
      {!!charts.length && <>
        <div className="adp-period">Activité de la plateforme <span>30 derniers jours</span></div>
        <div className="adp-charts">{charts.map(item => block(item.id))}</div>
      </>}
      {block("latestOperations")}
      {block("quickLinks")}
      {!metrics.length && !widgets.length && <p>Sélectionnez un indicateur ou un widget pour composer votre dashboard.</p>}
    </div>
    <Link href="/admin">Voir mon dashboard <ArrowRight size={14}/></Link>
  </aside>;
}

export default function AdminDashboardPreferences({ initialPreferences, preview }: { initialPreferences: DashboardPreferences; preview: Preview }) {
  const [selected, setSelected] = useState(initialPreferences);
  const [saved, setSaved] = useState(initialPreferences);
  const [busy, setBusy] = useState<"save" | "reset" | null>(null);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState(false);
  const router = useRouter();
  const dirty = JSON.stringify(selected) !== JSON.stringify(saved);
  const selectedKpis = dashboardKpis.filter(item => selected.kpis.includes(item.id));
  const selectedWidgets = dashboardWidgets.filter(item => selected.widgets.includes(item.id));

  function toggleKpi(id: DashboardKpiId) {
    setSelected(current => ({ ...current, kpis: dashboardKpis.filter(item => item.id === id ? !current.kpis.includes(id) : current.kpis.includes(item.id)).map(item => item.id) }));
    setFeedback("");
  }

  function toggleWidget(id: DashboardWidgetId) {
    setSelected(current => ({ ...current, widgets: dashboardWidgets.filter(item => item.id === id ? !current.widgets.includes(id) : current.widgets.includes(item.id)).map(item => item.id) }));
    setFeedback("");
  }

  async function persist(mode: "save" | "reset") {
    if (busy) return;
    const preferences = mode === "reset" ? defaultDashboardPreferences() : selected;
    setBusy(mode); setFeedback(""); setError(false);
    try {
      const response = await fetch("/api/admin/settings", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "DASHBOARD_PREFERENCES", value: preferences }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Enregistrement impossible.");
      setSelected(preferences); setSaved(preferences);
      setFeedback(mode === "reset" ? "La sélection par défaut a été rétablie et enregistrée." : "Vos préférences ont été enregistrées. Votre dashboard est à jour.");
      router.refresh();
    } catch (error) {
      setError(true);
      setFeedback(error instanceof Error ? error.message : "Connexion impossible. Réessayez.");
    } finally { setBusy(null); }
  }

  return <section className="adp-settings" aria-label="Personnaliser mon dashboard">
    <form onSubmit={event => { event.preventDefault(); void persist("save"); }}>
      <div className="adp-layout">
        <div className="adp-options">
          <fieldset disabled={!!busy}>
            <legend><LayoutDashboard size={17}/>Indicateurs clés <span>{selectedKpis.length} / {dashboardKpis.length}</span></legend>
            <div className="adp-grid">
              {dashboardKpis.map(item => {
                const Icon = icons[item.icon];
                return <label className="adp-choice" key={item.id}>
                  <Icon size={17} aria-hidden="true"/>
                  <span><strong>{item.label}</strong>{item.essential && <small>Essentiel</small>}</span>
                  <input type="checkbox" role="switch" name="kpis" value={item.id} aria-label={item.label}
                    checked={selected.kpis.includes(item.id)} onChange={() => toggleKpi(item.id)}/>
                </label>;
              })}
            </div>
          </fieldset>
          <fieldset disabled={!!busy}>
            <legend><PieChart size={17}/>Widgets du dashboard <span>{selectedWidgets.length} / {dashboardWidgets.length}</span></legend>
            <div className="adp-grid adp-widgets">
              {dashboardWidgets.map(item => {
                const Icon = icons[item.icon];
                return <label className="adp-choice" key={item.id}>
                  <span className="adp-thumbnail" aria-hidden="true">
                    {item.preview === "list" || item.preview === "links" ? <Icon size={18}/> : <WidgetPreview id={item.id} data={preview}/>}
                  </span>
                  <span><strong>{item.label}</strong><small>{item.description}</small></span>
                  <input type="checkbox" role="switch" name="widgets" value={item.id} aria-label={item.label}
                    checked={selected.widgets.includes(item.id)} onChange={() => toggleWidget(item.id)}/>
                </label>;
              })}
            </div>
          </fieldset>
        </div>
        <DashboardPreview selected={selected} data={preview}/>
      </div>
      <footer className="adp-footer">
        <div role={feedback && error ? "alert" : "status"} className={feedback && error ? "ads-error" : dirty ? "adp-dirty" : ""}>
          {dirty || (feedback && error) ? <CircleDot size={15}/> : <CheckCircle2 size={15}/>}
          {busy ? "Enregistrement en cours…" : feedback || (dirty ? "Modifications non enregistrées" : "Sélection à jour")}
        </div>
        <button type="button" className="ads-btn" disabled={!!busy} onClick={() => void persist("reset")}>
          <RotateCcw size={15}/>{busy === "reset" ? "Réinitialisation…" : "Réinitialiser par défaut"}
        </button>
        <button type="submit" className="ads-btn ads-primary" disabled={!!busy || !dirty}>
          <Save size={16}/>{busy === "save" ? "Enregistrement…" : "Enregistrer mes préférences"}
        </button>
      </footer>
    </form>
  </section>;
}
