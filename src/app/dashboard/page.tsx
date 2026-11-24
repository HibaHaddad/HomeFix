import { getClient } from "@/app/lib/client-access";
import ClientOverview from "@/components/client/ClientOverview";
export const metadata = { title: "Mon espace client | HomeFix TN" };
export default async function DashboardPage() {
  const client = await getClient();
  if (!client) return null;
  return <ClientOverview clientId={client.id} name={client.name}/>;
}
