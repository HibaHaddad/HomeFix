import { ADMIN_USER_LIST_SIZE, getAdminUserList, parseAdminUserFilters } from "@/app/lib/admin-users";
import AdminUsersList, { pageHref } from "@/components/admin/AdminUsersList";
import { UsersError } from "@/components/admin/UsersFrame";
import { requireAdminPage } from "@/app/lib/admin-access";

// Keep the two Stripe demo accounts out of the directory without deleting their history.
const demoEmails = [
  "hf-stripe-demo-2026-12-06-82cab08e.admin@example.invalid",
  "hf-stripe-demo-2026-12-06-82cab08e.client@example.invalid",
];

export default async function AdminUsersPage({ searchParams }: PageProps<"/admin/utilisateurs">) {
  await requireAdminPage();
  const filters = { ...parseAdminUserFilters(await searchParams), pageSize: ADMIN_USER_LIST_SIZE };
  const result = await getAdminUserList(filters, demoEmails).catch(error => {
    console.error("[Admin users] Chargement de la liste", error);
    return null;
  });
  if (!result) return <UsersError retryHref={pageHref(filters, filters.page)} />;
  return <AdminUsersList filters={{ ...filters, page: result.page }} result={result} />;
}
