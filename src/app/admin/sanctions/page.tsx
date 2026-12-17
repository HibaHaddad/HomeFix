import Link from "next/link";
import { Clock3, ShieldAlert, Wallet, MessageSquareWarning, Scale, ListChecks, History, Settings2, Search, RefreshCw, ChevronLeft, ChevronRight, X, Gavel } from "lucide-react";
import { requireAdminPage } from "@/app/lib/admin-access";
import { prisma } from "@/app/lib/prisma";
import { detectSanctions } from "@/app/lib/sanctions";
import { sanctionLabels, validateSanctionRules } from "@/lib/sanctions";
import { adminPage } from "@/lib/admin-validation";
import { adminMoney } from "@/components/admin/AdminWorkspace";
import AdminAction from "@/components/admin/AdminAction";
import AdminSanctionRules from "@/components/admin/AdminSanctionRules";
import AdminSanctionCases from "@/components/admin/AdminSanctionCases";
import AdminAutoFiltersForm from "@/components/admin/AdminAutoFiltersForm";
import AdminSanctionRefresh from "@/components/admin/AdminSanctionRefresh";
import "./sanctions.css";

const limit = 15;
const pending = { status: "PENDING" };
const history = { status: { not: "PENDING" } };
const appeals = { appealStatus: { not: "NONE" } };

async function getRules() {
  const version = await prisma.contractVersion.findFirst({ orderBy: { id: "desc" }, select: { penaltyRules: true } });
  return version ? validateSanctionRules(version.penaltyRules) : prisma.sanctionRule.findMany({
    orderBy: { id: "asc" },
    select: { id: true, enabled: true, thresholdMinutes: true, amountMillimes: true, ratingHundredths: true },
  });
}

async function cases(where: import("@/generated/prisma/client").Prisma.ProfessionalSanctionWhereInput, page: number) {
  return prisma.professionalSanction.findMany({
    where, take: limit, skip: (page - 1) * limit, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true, requestId: true, ruleId: true, status: true, incidentAt: true, reason: true, evidence: true,
      amountMillimes: true, ratingHundredths: true, decisionReason: true, createdAt: true,
      appealStatus: true, appealAt: true, appealText: true, appealResolution: true,
      professional: { select: { id: true, name: true, businessName: true, profilePhotoMime: true } },
      request: { select: { title: true } },
      history: { orderBy: { createdAt: "asc" }, select: { id: true, actorName: true, action: true, reason: true, createdAt: true } },
    },
  });
}
export type SanctionCase = Awaited<ReturnType<typeof cases>>[number];

export default async function SanctionsPage({ searchParams }: PageProps<"/admin/sanctions">) {
  await requireAdminPage();
  await detectSanctions();
  const params = await searchParams;
  const tab = typeof params.tab === "string" && ["rules","history","appeals"].includes(params.tab) ? params.tab : "pending";
  const q = typeof params.q === "string" ? params.q.trim().slice(0,100) : "";
  const statuses = tab === "appeals" ? ["OPEN","UPHELD","ACCEPTED"] : tab === "history" ? ["APPLIED","REJECTED","REVOKED"] : [];
  const status = typeof params.status === "string" && statuses.includes(params.status) ? params.status : "";
  const [rules, waiting, applied, past, contested, open] = await Promise.all([
    getRules(),
    prisma.professionalSanction.count({ where: pending }),
    prisma.professionalSanction.aggregate({ where: { status: "APPLIED" }, _count: true, _sum: { amountMillimes: true } }),
    prisma.professionalSanction.count({ where: history }),
    prisma.professionalSanction.count({ where: appeals }),
    prisma.professionalSanction.count({ where: { appealStatus: "OPEN" } }),
  ]);
  const rule = rules.find(item => item.id === params.rule)?.id ?? "";
  const tabs = [
    { id: "rules", label: "Règles", icon: Settings2, count: rules.length },
    { id: "pending", label: "À valider", icon: ListChecks, count: waiting },
    { id: "history", label: "Historique", icon: History, count: past },
    { id: "appeals", label: "Contestations", icon: MessageSquareWarning, count: contested },
  ];
  const text = { contains: q, mode: "insensitive" as const };
  const where = {
    ...(tab === "appeals" ? appeals : tab === "pending" ? pending : history),
    ...(status ? tab === "appeals" ? { appealStatus: status } : { status } : {}),
    ...(rule ? { ruleId: rule } : {}),
    ...(q ? { OR: [
      { professional: { name: text } }, { professional: { businessName: text } },
      { reason: text }, { request: { title: text } }, { appealText: text },
    ] } : {}),
  };
  const filtered = !!(rule || status || q);
  const total = tab !== "rules" && filtered ? await prisma.professionalSanction.count({ where }) : tabs.find(t => t.id === tab)!.count;
  const pages = Math.max(1, Math.ceil(total / limit));
  const page = Math.min(adminPage(params.page), pages);
  const rows = tab === "rules" || !total ? [] : await cases(where, page);
  const href = (page: number) => `/admin/sanctions?${new URLSearchParams({ tab, q, rule, status, page: String(page) })}`;
  const metrics = [
    { label: "Incidents à examiner", value: waiting, icon: Clock3, tone: "amber" },
    { label: "Sanctions appliquées", value: applied._count, icon: ShieldAlert, tone: "red" },
    { label: "Pénalités financières", value: adminMoney(applied._sum.amountMillimes ?? 0), icon: Wallet, tone: "navy" },
    { label: "Contestations ouvertes", value: open, icon: MessageSquareWarning, tone: "copper" },
  ];
  return <div className="admin-content sn-workspace">
    <header className="sn-hero">
      <div><span>Qualité de service</span><h1>Sanctions et pénalités</h1><p>Examen des incidents et suivi des décisions</p></div>
      <div className="sn-refresh"><RefreshCw size={15} aria-hidden="true"/>
        <AdminAction label="Actualiser les incidents" endpoint="/api/admin/sanctions/detect"
          description="Analyser les horaires, les suivis d’intervention et les réclamations. Chaque nouvel incident devra être examiné avant toute sanction."/>
      </div>
      <div className="sn-art" aria-hidden="true"><Scale size={62} strokeWidth={1.35}/><Gavel size={29}/></div>
    </header>
    <AdminSanctionRefresh/>
    <section className="sn-kpis" aria-label="Indicateurs globaux">{metrics.map(item =>
      <article key={item.label} className={`sn-${item.tone}`}>
        <i><item.icon size={21}/></i><div><span>{item.label}</span><strong>{item.value}</strong></div>
      </article>)}</section>
    <div className="sn-panel">
      <nav className="sn-tabs" aria-label="Gestion des sanctions">{tabs.map(item =>
        <Link key={item.id} href={`/admin/sanctions?tab=${item.id}`} prefetch={false} scroll={false} aria-current={tab === item.id ? "page" : undefined}>
          <item.icon size={16}/>{item.label}<small>{item.count}</small>
        </Link>)}</nav>
      <div key={tab} className="sn-content">
        {tab === "rules" ? <AdminSanctionRules initial={rules}/> : <>
          <AdminAutoFiltersForm key={JSON.stringify([tab,q,rule,status])} action="/admin/sanctions" className="sn-filters">
            <input type="hidden" name="tab" value={tab}/>
            <label><Search size={16}/><input type="search" name="q" defaultValue={q} maxLength={100}
              placeholder="Professionnel, motif, intervention…" aria-label="Rechercher un dossier"/></label>
            <select name="rule" aria-label="Type d’incident" defaultValue={rule}>
              <option value="">Tous les incidents</option>
              {rules.map(r => <option key={r.id} value={r.id}>{sanctionLabels[r.id]}</option>)}
            </select>
            {!!statuses.length && <select name="status" aria-label="Statut" defaultValue={status}>
              <option value="">Tous les statuts</option>
              {statuses.map(value => <option key={value} value={value}>{sanctionLabels[value]}</option>)}
            </select>}
            {filtered && <Link className="sn-btn" href={`?tab=${tab}`} scroll={false} prefetch={false} aria-label="Effacer les filtres"><X size={16}/></Link>}
          </AdminAutoFiltersForm>
          <AdminSanctionCases rows={rows} tab={tab} filtered={filtered}/>
          {total > 0 && <footer className="sn-pages">
            <span>{(page-1)*limit+1}–{Math.min(page*limit,total)} sur {total} dossier{total > 1 ? "s" : ""}</span>
            <nav aria-label="Pagination des dossiers">
              {page > 1 && <Link className="sn-btn" prefetch={false} href={href(page-1)} aria-label="Page précédente"><ChevronLeft size={16}/></Link>}
              Page {page} sur {pages}
              {page < pages && <Link className="sn-btn" prefetch={false} href={href(page+1)} aria-label="Page suivante"><ChevronRight size={16}/></Link>}
            </nav>
          </footer>}
        </>}
      </div>
    </div>
  </div>;
}
