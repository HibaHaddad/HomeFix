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
  // The history cursor covers 20 records. Filters and totals need the complete list.
  const history = await clientComplaintHistory(client.id, undefined, undefined, true);
  while (history.nextCursor) {
    const next = await clientComplaintHistory(client.id, history.nextCursor, undefined, true);
    history.items.push(...next.items);
    history.nextCursor = next.nextCursor;
  }
  return <ClientComplaintHistory
    key={JSON.stringify([id, history.items.map(item => [item.id, item.updatedAt])])}
    initialPage={JSON.parse(JSON.stringify(history)) as ClientSupportPage}
    reports selectedId={id}
  />;
}
