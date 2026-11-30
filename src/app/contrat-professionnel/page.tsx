import { redirect } from "next/navigation";
import HomeFixBrand from "@/components/HomeFixBrand";
import LogoutButton from "@/components/LogoutButton";
import ProfessionalContracts from "@/components/professional/ProfessionalContracts";
import styles from "@/components/professional/ProfessionalContracts.module.css";
import { getSession } from "@/app/lib/session";
import { prisma } from "@/app/lib/prisma";
import { approvedProfessional } from "@/app/lib/contract-access";

export const metadata = { title: "Contrat professionnel | HomeFix TN" };

export default async function ContractGatePage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const professional = await prisma.user.findFirst({ where: { id: session.userId, ...approvedProfessional }, select: { id: true } });
  if (!professional) redirect("/login");
  return <div className={styles.standalone}>
    <header className={styles.topbar}><HomeFixBrand/><LogoutButton/></header>
    <main className={styles.standaloneContent}>
      <ProfessionalContracts professionalId={professional.id} standalone/>
    </main>
  </div>;
}
