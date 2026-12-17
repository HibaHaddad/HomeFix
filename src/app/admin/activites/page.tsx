import Link from "next/link";
import { Activity, CalendarDays, ClipboardList, History, KeyRound, LockKeyhole, ShieldCheck, Users } from "lucide-react";
import { requireAdminPage } from "@/app/lib/admin-access";
import { adminAudit, opsFilters } from "@/app/lib/admin-operations";
import { prisma } from "@/app/lib/prisma";
import { actionLabel, categories, category } from "@/lib/admin-audit-view";
import { paymentPeriod as tunisPeriod } from "@/lib/admin-payment-filters";
import AdminAuditHistory from "@/components/admin/AdminAuditHistory";
import "./audit.css";

const route = "/admin/activites";
const number = new Intl.NumberFormat("fr-FR");

export default async function AuditPage({ searchParams }: PageProps<"/admin/activites">) {
  await requireAdminPage();
  const params = await searchParams;
  const one = (key: string) => typeof params[key] === "string" ? params[key] : "";
  const tab = Object.hasOwn(categories, one("category")) ? one("category") : "";
  const period = tunisPeriod(one("from"), one("to"));
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Tunis", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const [types, actors, total, today] = await Promise.all([
    prisma.adminAuditLog.groupBy({ by: ["action"], orderBy: { action: "asc" } }),
    prisma.adminAuditLog.findMany({
      distinct: ["actorId"], select: { actorId: true, actorName: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    }),
    prisma.adminAuditLog.count(),
    prisma.adminAuditLog.count({ where: { createdAt: tunisPeriod(day, day).createdAt } }),
  ]);

  const actorId = actors.find(item => String(item.actorId) === one("actor"))?.actorId;
  const actions = types.map(item => item.action).filter(action => !tab || category(action) === tab);
  const filters = opsFilters(params, actions);
  const query = { q: filters.q, actor: actorId?.toString() ?? "", from: period.from, to: period.to };
  const data = await adminAudit({
    ...filters, actorId, from: period.from, to: period.to, actions: tab ? actions : undefined,
    matchingActions: filters.q ? actions.filter(action => actionLabel(action).toLowerCase().includes(filters.q.toLowerCase())) : [],
  });
  const metrics = [
    { label: "Événements enregistrés", value: total, icon: History, tone: "green" },
    { label: "Actions aujourd’hui", value: today, icon: CalendarDays, tone: "peach" },
    { label: "Administrateurs intervenants", value: actors.length, icon: Users, tone: "blue" },
    { label: "Types d’action", value: types.length, icon: ClipboardList, tone: "rose" },
  ];

  return <div className="admin-content au-page">
    <header className="au-hero">
      <div><span>Sécurité · HomeFix TN</span><h1>Journal d’audit</h1><p>Historique des actions administratives en lecture seule</p></div>
      <strong><LockKeyhole size={15}/>Traçabilité protégée</strong>
      <div className="au-art" aria-hidden="true"><ShieldCheck size={62} strokeWidth={1.35}/><KeyRound size={29}/></div>
    </header>
    <section className="au-kpis" aria-label="Statistiques globales du journal">
      {metrics.map(({ label, value, icon: Icon, tone }) => <article key={label} className={`au-${tone}`}>
        <i><Icon size={20} strokeWidth={1.8}/></i><div><span>{label}</span><strong>{number.format(value)}</strong></div>
      </article>)}
    </section>
    <section className="au-history" aria-labelledby="au-title">
      <header><Activity size={19}/><h2 id="au-title">Historique des actions</h2><small>Heure de Tunis</small></header>
      <nav aria-label="Catégories d’action" className="au-tabs">
        {Object.entries({ "": "Toutes", ...categories }).map(([key,label]) => {
          const params = new URLSearchParams(query);
          if (key) params.set("category", key);
          if (filters.status !== "ALL" && (!key || key === category(filters.status))) params.set("status", filters.status);
          return <Link href={`${route}?${params}`} scroll={false} prefetch={false} key={key}
            aria-current={tab === key ? "page" : undefined}>{label}</Link>;
        })}
      </nav>
      <AdminAuditHistory data={data} query={{ ...query, status: filters.status, category: tab }}
        actors={actors.sort((a,b) => a.actorName.localeCompare(b.actorName,"fr"))}
        actions={actions.sort((a,b) => actionLabel(a).localeCompare(actionLabel(b),"fr"))}/>
    </section>
  </div>;
}
