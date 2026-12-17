import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { getAdminComplaintDetail } from "@/app/lib/admin-complaints";
import AdminComplaintCase, { type ComplaintCase } from "./AdminComplaintCase";
import s from "./AdminUsersList.module.css";

export default function AdminComplaintDetail({ complaint, returnHref }: { complaint: NonNullable<Awaited<ReturnType<typeof getAdminComplaintDetail>>>; returnHref?: string }) {
  const serialized = JSON.parse(JSON.stringify(complaint)) as ComplaintCase;
  const report = Boolean(complaint.reportReason);
  return <div className={`admin-content ${s.directory} sp-detail`}>
    <Link href={report ? "/admin/signalements" : returnHref ?? "/admin/reclamations"} className="admin-back-link"><ArrowLeft size={15} />{report ? "Retour aux signalements" : "Retour aux réclamations"}</Link>
    <header className={s.hero}><div><span>{report ? "Signalement" : "Dossier"} · REC-{String(complaint.id).padStart(4, "0")}</span>
      <h1>{complaint.subject}</h1></div></header>
    <AdminComplaintCase complaint={serialized} />
  </div>;
}
