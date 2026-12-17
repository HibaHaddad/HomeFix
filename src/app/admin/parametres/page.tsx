import { Settings, SlidersHorizontal } from "lucide-react";
import { requireAdminPage } from "@/app/lib/admin-access";
import { getAdminDashboardData } from "@/app/lib/admin-dashboard";
import { getAdminDashboardPreferences } from "@/app/lib/admin-dashboard-preferences";
import { contractInForce } from "@/app/lib/contract-access";
import { getCommissionBps } from "@/app/lib/payment-accounting";
import { actionLabel } from "@/lib/admin-audit-view";
import { prisma } from "@/app/lib/prisma";
import AdminSettingsTabs from "@/components/admin/AdminSettingsTabs";
import AdminDashboardPreferences from "@/components/admin/AdminDashboardPreferences";
import AdminCommissionSettings from "@/components/admin/AdminCommissionSettings";
import "./settings.css";

export default async function SettingsPage() {
  const admin = await requireAdminPage();
  const [preferences, data, latest] = await Promise.all([
    getAdminDashboardPreferences(admin.id),
    getAdminDashboardData("30d"),
    prisma.contractVersion.findFirst({ orderBy: { id: "desc" }, select: { id: true, commissionBps: true, effectiveAt: true } }),
  ]);
  const scheduled = latest && latest.effectiveAt > new Date() ? latest.effectiveAt : null;
  const active = scheduled ? await contractInForce() : latest;
  const currentBps = active?.commissionBps ?? await getCommissionBps();
  const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Africa/Tunis" });
  const roles: Record<string, string> = { ADMIN: "Administrateur", PROFESSIONAL: "Professionnel", CLIENT: "Client" };
  const preview = {
    kpis: data.kpis,
    signups: data.signups.map(point => point.count),
    completed: data.completed.map(point => point.count),
    categories: data.categories.map(item => item.count),
    statuses: data.requestStatuses.map(item => item.count),
    latestAudit: data.latestAudit.slice(0, 3).map(event => ({ label: actionLabel(event.action), date: day.format(event.createdAt) })),
    latestOperations: data.latestUsers.slice(0, 3).map(user => ({ label: roles[user.role] ?? user.role, date: day.format(user.createdAt) })),
  };

  return <div className="admin-content ads-page">
    <header className="ads-hero">
      <div><span>Administration · HomeFix TN</span><h1>Paramètres Admin</h1>
        <p>Personnalisez votre dashboard et gérez la commission de la plateforme.</p>
      </div>
      <div className="ads-art" aria-hidden="true"><Settings size={62} strokeWidth={1.35}/><SlidersHorizontal size={25}/></div>
    </header>
    <AdminSettingsTabs dashboard={<AdminDashboardPreferences initialPreferences={preferences} preview={preview}/>}
      commission={<AdminCommissionSettings initialBps={latest?.commissionBps ?? currentBps} currentBps={currentBps}
        versionId={latest?.id} scheduled={scheduled}/>}/>
  </div>;
}
