import HomeFixHelp from "@/components/support/HomeFixHelp";
import { supportHistory } from "@/app/lib/client-complaints";
import { prisma } from "@/app/lib/prisma";

type Props = { professionalId: number; name: string; email: string; selectedId: number };

export default async function ProfessionalHelp({ professionalId, name, email, selectedId }: Props) {
  const [history, interventions] = await Promise.all([
    supportHistory(professionalId),
    prisma.serviceRequest.findMany({
      where: { professionalId, kind: { not: "MESSAGE" } },
      orderBy: { createdAt: "desc" },
      select: { id: true, title: true, createdAt: true, client: { select: { name: true } } },
    }),
  ]);
  return <HomeFixHelp name={name} email={email} professional
    selectedId={Number.isSafeInteger(selectedId) ? selectedId : undefined}
    interventions={interventions.map(item => ({
      id: item.id, title: item.title, client: item.client.name, createdAt: item.createdAt.toISOString(),
    }))}
    history={JSON.parse(JSON.stringify(history))}/>;
}
