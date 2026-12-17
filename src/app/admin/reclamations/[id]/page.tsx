import { notFound, redirect } from "next/navigation";
import { getAdminComplaintDetail } from "@/app/lib/admin-complaints";
import AdminComplaintDetail from "@/components/admin/AdminComplaintDetail";
import "../complaints.css";
import "../support.css";
import { complaintInboxHref, parseAdminComplaintFilters } from "@/lib/admin-complaint-filters";

export default async function AdminComplaintDetailPage({ params, searchParams }: PageProps<"/admin/reclamations/[id]">) {
  const rawId = (await params).id;
  if (!/^\d+$/.test(rawId)) notFound();
  const complaint = await getAdminComplaintDetail(Number(rawId));
  if (!complaint) notFound();
  if (complaint.reportReason) redirect(`/admin/signalements/${complaint.id}`);
  const filters = parseAdminComplaintFilters(await searchParams);
  return <AdminComplaintDetail complaint={complaint} returnHref={complaintInboxHref(filters, filters.page)} />;
}
