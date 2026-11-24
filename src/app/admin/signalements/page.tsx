import { getAdminComplaintList, parseAdminComplaintFilters } from "@/app/lib/admin-complaints";
import AdminComplaintList from "@/components/admin/AdminComplaintList";
import "../reclamations/complaints.css";

export const metadata = { title: "Signalements | HomeFix" };

export default async function AdminReportsPage({ searchParams }: PageProps<"/admin/signalements">) {
  const filters = parseAdminComplaintFilters(await searchParams, true);
  const result = await getAdminComplaintList(filters);
  return <AdminComplaintList result={result}/>;
}
