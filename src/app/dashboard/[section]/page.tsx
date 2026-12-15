import { notFound } from "next/navigation";
import { getClient } from "@/app/lib/client-access";
import { clientWorkspace, requestInclude, type WorkspaceData } from "@/app/lib/client-workspace";
import { prisma } from "@/app/lib/prisma";
import ClientWorkspace from "@/components/client/ClientWorkspace";
import HomeFixHelp from "@/components/support/HomeFixHelp";
import AssistantChat from "@/components/client/AssistantChat";
import { clientComplaintHistory } from "@/app/lib/client-complaints";
const allowed = ["demandes", "messagerie", "devis", "reservations", "interventions", "paiements", "logement", "favoris", "assistant", "notifications", "profil", "reclamations"];
export default async function ClientSectionPage({ params, searchParams }: { params: Promise<{ section: string }>; searchParams: Promise<{ demande?: string; before?: string; reclamation?: string }> }) {
  const { section } = await params;
  if (!allowed.includes(section)) notFound();
  const client = await getClient();
  if (!client) return null;
  if (section === "assistant") return <AssistantChat/>;
  const search = await searchParams;
  const requestedId = Number(search.demande);
  const selected = Number.isSafeInteger(requestedId) && requestedId > 0 && requestedId <= 2147483647 ? requestedId : undefined;
  if (section === "reclamations") {
    const selectedComplaint = Number(search.reclamation);
    const [contact, interventions, history] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { id: client.id }, select: { email: true } }),
      prisma.serviceRequest.findMany({ where: { clientId: client.id, kind: { not: "MESSAGE" } }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, title: true, createdAt: true, professional: { select: { name: true, businessName: true } } } }),
      clientComplaintHistory(client.id),
    ]);
    // Filter across the complete history, including cases linked from notifications.
    while (history.nextCursor) {
      const next = await clientComplaintHistory(client.id, history.nextCursor);
      history.items.push(...next.items);
      history.nextCursor = next.nextCursor;
    }
    if (selected && !interventions.some(item => item.id === selected)) {
      const intervention = await prisma.serviceRequest.findFirst({ where: { id: selected, clientId: client.id, kind: { not: "MESSAGE" } }, select: { id: true, title: true, createdAt: true, professional: { select: { name: true, businessName: true } } } });
      if (intervention) interventions.unshift(intervention);
    }
    return <HomeFixHelp name={client.name} email={contact.email} clientEnabled selectedId={Number.isSafeInteger(selectedComplaint) ? selectedComplaint : undefined} initialRequestId={interventions.some(item => item.id === selected) ? selected : undefined} interventions={interventions.map(item => ({ id: item.id, title: item.title, professional: item.professional.businessName || item.professional.name, createdAt: item.createdAt.toISOString() }))} history={JSON.parse(JSON.stringify(history))} />;
  }
  const cursor = Number(search.before);
  const before = Number.isSafeInteger(cursor) && cursor > 0 && cursor <= 2147483647 ? cursor : undefined;
  const workspace = await clientWorkspace(client.id, before, section === "interventions" ? selected : undefined);
  if (selected) {
    let record = workspace.requests.find(item => item.id === selected);
    if (!record) {
      record = await prisma.serviceRequest.findFirst({
        where: { id: selected, clientId: client.id }, include: requestInclude,
      }) ?? undefined;
      if (record?.kind === "MESSAGE") workspace.conversations.unshift(record);
      else if (record) workspace.requests.unshift(record);
    }
  }
  const parentId = workspace.requests.find((r) => r.id === selected)?.conversationId;
  if (parentId && !workspace.conversations.some((r) => r.id === parentId)) {
    const thread = await prisma.serviceRequest.findFirst({ where: { id: parentId, clientId: client.id }, include: requestInclude });
    if (thread) workspace.conversations.unshift(thread);
  }
  const data = JSON.parse(JSON.stringify(workspace)) as WorkspaceData;
  return <ClientWorkspace section={section} data={data} selected={selected} now={+new Date()}/>;
}
