import { getAdminComplaintList, parseAdminComplaintFilters } from "@/app/lib/admin-complaints";
import ComplaintInbox from "@/components/admin/ComplaintInbox";
import "../reclamations/complaints.css";
import "../reclamations/support.css";
import "./reports.css";

export const metadata = { title: "Centre de signalements | HomeFix TN" };

export default async function AdminReportsPage({ searchParams }: PageProps<"/admin/signalements">) {
  const filters = parseAdminComplaintFilters(await searchParams, true);
  const result = await getAdminComplaintList(filters);
  return <ComplaintInbox result={result} />;
}
