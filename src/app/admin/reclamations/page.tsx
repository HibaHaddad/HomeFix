import { redirect } from "next/navigation";
import { getAdminComplaintList, parseAdminComplaintFilters } from "@/app/lib/admin-complaints";
import AdminComplaintList from "@/components/admin/AdminComplaintList";
import "./complaints.css";

export default async function AdminComplaintsPage({ searchParams }: PageProps<"/admin/reclamations">) {
  const params = await searchParams;
  if (params.view === "signalements") {
    const query = new URLSearchParams();
    for (const key of ["q", "status", "reason", "professional", "from", "to", "sort", "page"]) {
      const value = params[key];
      if (typeof value === "string") query.set(key, value);
    }
    redirect(query.size ? `/admin/signalements?${query}` : "/admin/signalements");
  }
  const filters = parseAdminComplaintFilters(params);
  const result = await getAdminComplaintList(filters);
  return <AdminComplaintList result={result} />;
}
