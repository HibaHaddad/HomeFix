import { redirect } from "next/navigation";
import { getSession } from "@/app/lib/session";
import { prisma } from "@/app/lib/prisma";
import { approvedProfessional } from "@/app/lib/contract-access";
import ProfessionalContracts from "@/components/professional/ProfessionalContracts";

export const metadata = { title: "Mes contrats | HomeFix TN" };

export default async function ProfessionalContractsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const professional = await prisma.user.findFirst({ where: { id: session.userId, ...approvedProfessional }, select: { id: true, name: true } });
  if (!professional) redirect("/login");
  return <ProfessionalContracts professionalId={professional.id} professionalName={professional.name}/>;
}
