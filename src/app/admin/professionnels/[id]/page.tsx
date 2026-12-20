import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/app/lib/prisma";
import ProfessionalReviewActions from "@/components/admin/ProfessionalReviewActions";
import {
  ArrowLeft, ArrowUpRight, BadgeCheck, BriefcaseBusiness, Building2, CalendarDays, Check, CircleX,
  Clock3, FileSearch, FileText, History, IdCard, Mail, MapPin, MapPinned, Phone, ShieldCheck, UserRound,
  type LucideIcon,
} from "lucide-react";
import AdminReviewAvatar from "@/components/admin/AdminReviewAvatar";
import directory from "@/components/admin/AdminUsersList.module.css";
import s from "./dossier.module.css";
import "../professionals.css";
import { requireAdminPage } from "@/app/lib/admin-access";

const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Africa/Tunis" });

function Field({ label, value, icon: Icon, className }: { label: string; value: string | null; icon?: LucideIcon; className?: string }) {
  return <div className={className}>
    <dt>{Icon && <Icon size={15} aria-hidden/>}{label}</dt>
    <dd>{value?.trim() ? value : <span className={s.empty}>Non renseigné</span>}</dd>
  </div>;
}

function Heading({ icon: Icon, title }: { icon: LucideIcon; title: string }) {
  return <h2 className={s.heading}><Icon size={19} aria-hidden/>{title}</h2>;
}

export default async function ProfessionalReviewDetail({ params }: PageProps<"/admin/professionnels/[id]">) {
  await requireAdminPage();
  const { id: idParam } = await params;
  const id = Number(idParam);
  if (!Number.isSafeInteger(id) || id < 1) notFound();
  const professional = await prisma.user.findFirst({
    where: { id, role: "PROFESSIONAL" },
    select: { id: true, name: true, profilePhotoMime: true, email: true, phone: true, address: true, city: true, businessName: true, specialty: true, description: true, experience: true, serviceCity: true, coveredAreas: true, priceRange: true, createdAt: true, status: true, isSuspended: true, termsAccepted: true, verificationReason: true, verifiedAt: true, verifiedById: true },
  });
  if (!professional) notFound();
  const [verifier, certification] = await Promise.all([
    professional.verifiedById
      ? prisma.user.findFirst({ where: { id: professional.verifiedById, role: "ADMIN" }, select: { name: true } })
      : Promise.resolve(null),
    prisma.user.findFirst({ where: { id, role: "PROFESSIONAL", certificationPdf: { not: null } }, select: { id: true } }),
  ]);
  const hasCertification = certification !== null;
  const approvalRequirements = [
    ["Nom commercial", professional.businessName],
    ["Spécialité", professional.specialty],
    ["Expérience", professional.experience],
    ["Ville d’intervention", professional.serviceCity],
    ["Zones couvertes", professional.coveredAreas],
  ] as const;
  const missingRequirements: string[] = approvalRequirements.filter(([, value]) => !value?.trim() || value.trim().length < 2).map(([label]) => label);
  if (!professional.termsAccepted) missingRequirements.push("Acceptation des conditions");
  const approvalReady = missingRequirements.length === 0;
  const pending = professional.status === "PENDING_VERIFICATION";
  const approved = professional.status === "APPROVED";
  const rejected = professional.status === "REJECTED";
  const decided = approved || rejected;
  const statusLabel = approved ? "Approuvé" : rejected ? "Refusé" : "En attente";
  const StatusIcon = approved ? BadgeCheck : rejected ? CircleX : Clock3;
  const title = professional.businessName || professional.name;

  return <div className={`admin-content ${s.page}`}>
    <Link href="/admin/professionnels" className={s.back}><ArrowLeft size={16} aria-hidden/>Retour aux dossiers</Link>
    <div className={directory.directory}>
      <header className={`${directory.hero} ${s.hero}`}>
        <AdminReviewAvatar className={s.avatar} userId={professional.id} name={title} hasPhoto={Boolean(professional.profilePhotoMime)} />
        <div className={s.identity}>
          <span>Dossier professionnel · N° {professional.id}</span>
          <h1>{title}</h1>
          <p><BriefcaseBusiness size={15} aria-hidden/>{professional.specialty?.trim() || "Spécialité non renseignée"}</p>
        </div>
        <div className={s.summary}>
          <div className={s.badges}>
            <strong data-status={professional.status}><StatusIcon size={15} aria-hidden/>{statusLabel}</strong>
            <strong data-suspended={professional.isSuspended}>{professional.isSuspended ? "Compte suspendu" : "Compte actif"}</strong>
          </div>
          <p><CalendarDays size={15} aria-hidden/>Inscription le {date.format(professional.createdAt)}</p>
        </div>
      </header>
    </div>

    <div className={s.layout}>
      <div className={s.column}>
        <section className={s.card}>
          <Heading icon={IdCard} title="Identité et coordonnées"/>
          <dl className={s.fields}>
            <Field icon={UserRound} label="Nom du professionnel" value={professional.name}/>
            <Field icon={Building2} label="Nom commercial" value={professional.businessName}/>
            <Field icon={Mail} label="Adresse e-mail" value={professional.email}/>
            <Field icon={Phone} label="Téléphone" value={professional.phone}/>
            <Field icon={MapPin} label="Adresse" value={professional.address}/>
            <Field icon={Building2} label="Ville" value={professional.city}/>
          </dl>
        </section>
        <section className={s.card}>
          <Heading icon={BriefcaseBusiness} title="Activité professionnelle"/>
          <dl className={s.fields}>
            <Field label="Spécialité" value={professional.specialty}/>
            <Field label="Expérience" value={professional.experience}/>
            <Field label="Ville d’intervention" value={professional.serviceCity}/>
            <Field label="Fourchette de prix" value={professional.priceRange}/>
            <Field className={s.coverage} icon={MapPinned} label="Zones couvertes" value={professional.coveredAreas}/>
            <Field className={s.presentation} label="Présentation" value={professional.description}/>
          </dl>
        </section>
      </div>

      <aside className={s.column} aria-label="Vérification du dossier">
        <section className={s.card}>
          <Heading icon={FileSearch} title="Justificatif"/>
          <div className={s.document}>
            <div className={s.pdf} aria-hidden><FileText size={30}/>{hasCertification && <b>PDF</b>}</div>
            <div><strong>Document de vérification</strong>
              <p>{hasCertification ? "Fichier PDF transmis à l’inscription" : "Aucun justificatif transmis"}</p>
            </div>
          </div>
          {hasCertification && <a className={s.open} href={`/api/admin/professionnels/${professional.id}/document`} target="_blank" rel="noreferrer">
            Consulter le document <ArrowUpRight size={17} aria-hidden/>
          </a>}
        </section>
        <section className={s.card}>
          <Heading icon={History} title="Suivi de la vérification"/>
          <ol className={s.timeline}>
            <li data-step="done"><Check aria-hidden/><strong>Inscription reçue</strong><p>{date.format(professional.createdAt)}</p></li>
            <li data-step={decided ? "done" : "current"}>
              {decided ? <Check aria-hidden/> : <FileSearch aria-hidden/>}
              <strong>Examen du dossier</strong><p>{decided ? "Examen terminé" : "En attente de vérification"}</p>
            </li>
            <li data-step={!decided ? "next" : rejected ? "refused" : "done"}>
              <StatusIcon aria-hidden/><strong>Décision administrative</strong>
              <p>{pending ? "À venir" : professional.verifiedAt ? date.format(professional.verifiedAt) : "Date non renseignée"}</p>
            </li>
          </ol>
          <div className={s.terms}>Conditions acceptées <strong>{professional.termsAccepted ? "Oui" : "Non"}</strong></div>
        </section>
        <section className={`${s.card} ${s.decision}`}>
          <Heading icon={ShieldCheck} title="Décision administrative"/>
          {pending ? <ProfessionalReviewActions professionalId={professional.id} professionalName={title} approvalReady={approvalReady} missingRequirements={missingRequirements} />
            : <>
              <div className={s.result} data-status={professional.status}><StatusIcon size={18} aria-hidden/>Dossier {statusLabel.toLowerCase()}</div>
              <p>Décision prise par <strong>{verifier?.name || "Administrateur non renseigné"}</strong></p>
              {rejected && professional.verificationReason && <div className={s.reason}><strong>Motif du refus</strong><p>{professional.verificationReason}</p></div>}
            </>}
        </section>
      </aside>
    </div>
  </div>;
}
