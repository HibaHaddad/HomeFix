import { getClient } from "@/app/lib/client-access";
import { clientComplaintHistory } from "@/app/lib/client-complaints";
import ClientComplaintHistory from "@/components/support/ClientComplaintHistory";
import type { ClientSupportPage } from "@/lib/support-complaints";

export const metadata = { title: "Mes signalements | HomeFix" };

export default async function ClientReportsPage({ searchParams }: PageProps<"/dashboard/signalements">) {
  const client = await getClient();
  if (!client) return null;
  const { signalement } = await searchParams;
  const id = typeof signalement === "string" && /^\d+$/.test(signalement) ? Number(signalement) : 0;
  const history = await clientComplaintHistory(client.id, undefined, id > 0 && id <= 2147483647 ? id : undefined, true);
  return <div className="client-dashboard-heading">
    <h1>Mes signalements</h1>
    <ClientComplaintHistory key={JSON.stringify(history.items.map(item => [item.id, item.updatedAt]))} initialPage={JSON.parse(JSON.stringify(history)) as ClientSupportPage} reports/>
  </div>;
}
