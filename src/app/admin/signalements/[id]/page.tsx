import { notFound } from "next/navigation";
import { getAdminComplaintDetail } from "@/app/lib/admin-complaints";
import AdminComplaintDetail from "@/components/admin/AdminComplaintDetail";
import "../../reclamations/complaints.css";
import "../../reclamations/support.css";
import "../reports.css";

export default async function AdminReportDetailPage({ params }: PageProps<"/admin/signalements/[id]">) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const report = await getAdminComplaintDetail(Number(id));
  if (!report?.reportReason) notFound();
  return <AdminComplaintDetail complaint={report}/>;
}
