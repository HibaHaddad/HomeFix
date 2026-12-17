import { redirect } from "next/navigation";
import { getAdminComplaintList, parseAdminComplaintFilters } from "@/app/lib/admin-complaints";
import ComplaintInbox from "@/components/admin/ComplaintInbox";
import "./complaints.css";
import "./support.css";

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
  return <ComplaintInbox result={result} />;
}
