import { ADMIN_USER_LIST_SIZE, getAdminUserList, parseAdminUserFilters } from "@/app/lib/admin-users";
import AdminUsersList from "@/components/admin/AdminUsersList";
import { requireAdminPage } from "@/app/lib/admin-access";

// Keep the two Stripe demo accounts out of the directory without deleting their history.
const demoEmails = [
  "hf-stripe-demo-2026-12-06-82cab08e.admin@example.invalid",
  "hf-stripe-demo-2026-12-06-82cab08e.client@example.invalid",
];

export default async function AdminUsersPage({ searchParams }: PageProps<"/admin/utilisateurs">) {
  await requireAdminPage();
  const filters = { ...parseAdminUserFilters(await searchParams), pageSize: ADMIN_USER_LIST_SIZE };
  const result = await getAdminUserList(filters, demoEmails);
  return <AdminUsersList filters={{ ...filters, page: result.page }} result={result} />;
}
