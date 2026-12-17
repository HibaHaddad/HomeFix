import { getAdminRequestList, parseAdminRequestFilters } from "@/app/lib/admin-requests";
import AdminRequestList, { requestPageHref } from "@/components/admin/AdminRequestList";
import { RequestsError } from "@/components/admin/RequestsFrame";

export default async function AdminRequestsPage({ searchParams }: PageProps<"/admin/demandes">) {
  const filters = parseAdminRequestFilters(await searchParams);
  const result = await getAdminRequestList(filters).catch(error => {
    console.error("[Admin requests] Chargement des demandes", error);
    return null;
  });
  if (!result) return <RequestsError retryHref={requestPageHref(filters, filters.page)} />;
  return <AdminRequestList filters={filters} result={result} />;
}
