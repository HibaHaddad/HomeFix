import { getAdminProfessionalList, parseAdminProfessionalFilters } from "@/app/lib/admin-professionals";
import { requireAdminPage } from "@/app/lib/admin-access";
import ProfessionalReviewList, { professionalPageHref } from "@/components/admin/ProfessionalReviewList";
import { UsersError } from "@/components/admin/UsersFrame";
import "./validation.css";

export default async function ProfessionalReviewPage({ searchParams }: PageProps<"/admin/professionnels">) {
  await requireAdminPage();
  const filters = parseAdminProfessionalFilters(await searchParams);
  const result = await getAdminProfessionalList(filters).catch(error => {
    console.error("[Admin professionals] Chargement des dossiers", error);
    return null;
  });
  if (!result) return <UsersError professionals retryHref={professionalPageHref(filters, filters.page)} />;
  return <ProfessionalReviewList filters={filters} result={result} />;
}
