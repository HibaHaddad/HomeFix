import { notFound } from "next/navigation";
import { getSession } from "@/app/lib/session";
import { prisma } from "@/app/lib/prisma";
import ProfessionalCalendar from "@/components/professional/ProfessionalCalendar";
import { professionalClientPhotos } from "@/components/professional/professionalClientPhotos";
import ClientChat from "@/components/client/ClientChat";
import ProfessionalRequests from "@/components/professional/ProfessionalRequests";
import { professionalRequestInclude } from "@/app/lib/client-workspace";
import ProfessionalSection from "@/components/professional/ProfessionalSection";
import NotificationsCenter from "@/components/notifications/NotificationsCenter";
import ProfessionalReviews from "@/components/professional/ProfessionalReviews";
import ProfessionalPayments from "@/components/professional/ProfessionalPayments";
import ProfessionalHelp from "@/components/professional/ProfessionalHelp";
import ProfessionalOverview from "@/components/professional/ProfessionalOverview";

const sections = ["tableau-de-bord", "demandes", "reservations", "interventions", "messagerie", "profil", "revenus", "avis", "notifications", "parametres", "aide"] as const;

export default async function ProfessionalPage({ params, searchParams }: PageProps<"/professionnel/[section]">) {
  const { section } = await params;
  if (!sections.includes(section as (typeof sections)[number])) notFound();
  const session = await getSession();
  if (!session) notFound();
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { name: true, email: true, phone: true, address: true, city: true, role: true, status: true, isSuspended: true, businessName: true, specialty: true, description: true, experience: true, serviceCity: true, coveredAreas: true, priceRange: true, createdAt: true, isPublic: true, experienceYears: true, priceMin: true, priceMax: true, availability: true, serviceLatitude: true, serviceLongitude: true, serviceRadiusKm: true },
  });
  if (!user || user.role !== "PROFESSIONAL") notFound();
  if (user.status !== "APPROVED" || user.isSuspended) notFound();
  if (section === "tableau-de-bord") return <ProfessionalOverview professionalId={session.userId} name={user.name}/>;
  if (section === "aide") return <ProfessionalHelp
    professionalId={session.userId} selectedId={Number((await searchParams).reclamation)}
    name={user.businessName || user.name} email={user.email}/>;
  if (section === "avis") return <ProfessionalReviews professionalId={session.userId}/>;
  if (section === "revenus") {
    const period = (await searchParams).periode;
    return <ProfessionalPayments professionalId={session.userId} period={typeof period === "string" ? period : undefined}/>;
  }
  if (section === "notifications") return <NotificationsCenter professional info={{
    title: "Notifications",
    eyebrow: "NE MANQUEZ RIEN",
    description: "Les nouvelles de vos clients et interventions, au même endroit.",
  }}/>;
  if (section === "reservations") return <ProfessionalCalendar/>;
  if (["demandes", "messagerie", "interventions"].includes(section)) {
    const [requests] = await Promise.all([
      prisma.serviceRequest.findMany({ where: { professionalId: session.userId }, include: professionalRequestInclude, orderBy: { id: "desc" }, take: 100 }),
      prisma.availabilitySlot.findMany({ where: { professionalId: session.userId, active: true, endsAt: { gt: new Date() } }, orderBy: { startsAt: "asc" }, take: 500 }),
    ]);
    const selected = Number((await searchParams).demande);
    if (Number.isSafeInteger(selected) && selected > 0 && !requests.some((r) => r.id === selected)) {
      const record = await prisma.serviceRequest.findFirst({ where: { id: selected, professionalId: session.userId }, include: professionalRequestInclude });
      if (record) requests.unshift(record);
    }
    if (section === "demandes" || section === "interventions") {
      const requestId = Number.isSafeInteger(selected) ? selected : undefined;
      return <ProfessionalRequests tracking={section === "interventions"} key={section + requestId} initialRequests={JSON.parse(JSON.stringify(requests))} selected={requestId}/>;
    }
    // A selected intervention can belong to an older conversation outside this page.
    const parentId = requests.find((r) => r.id === selected)?.conversationId;
    if (parentId && !requests.some((r) => r.id === parentId)) {
      const thread = await prisma.serviceRequest.findFirst({ where: { id: parentId, professionalId: session.userId }, include: professionalRequestInclude });
      if (thread) requests.unshift(thread);
    }
    const threads = requests.filter(r => !r.conversationId);
    const [latest, photos] = await Promise.all([
      prisma.serviceRequest.findMany({
        where: { professionalId: session.userId, id: { in: threads.map(r => r.id) }, conversationId: null },
        select: { messages: {
          orderBy: { id: "desc" }, take: 1,
          select: {
            id: true, requestId: true, senderId: true, createdAt: true, readAt: true, text: true,
            latitude: true, quote: { select: { id: true } }, attachments: { take: 1, select: { name: true } },
          },
        } },
      }),
      professionalClientPhotos([...new Set(threads.map(r => r.clientId))]),
    ]);
    return <div className="cx-app cx-professional-content">
      <ClientChat professional requests={JSON.parse(JSON.stringify(requests))}
        photos={photos} initialMessages={JSON.parse(JSON.stringify(latest.flatMap(r => r.messages)))}
        selected={Number.isSafeInteger(selected) ? selected : undefined}/>
    </div>;
  }
  const photoState = section === "profil" || section === "parametres" ? await prisma.$queryRaw<Array<{ hasPhoto: boolean }>>`
    SELECT "profilePhotoMime" IS NOT NULL AS "hasPhoto"
    FROM "User" WHERE "id" = ${session.userId}
  ` : [];
  return <ProfessionalSection section={section} user={user} hasProfilePhoto={photoState[0]?.hasPhoto ?? false} />;
}
