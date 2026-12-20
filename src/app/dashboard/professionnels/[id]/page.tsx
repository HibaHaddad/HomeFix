import { adjustedRating } from "@/lib/sanctions";
import { ratingPenalty } from "@/app/lib/sanctions";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/app/lib/prisma";
import { visibleProfessional } from "@/app/lib/professional-directory";
import { getClient } from "@/app/lib/client-access";
import { ProfessionalAvatar } from "@/components/client/ProfessionalCard";
import InterventionComposer from "@/components/client/InterventionComposer";
import ContactButton from "@/components/client/ContactButton";
import ProfileTabs from "@/components/client/ProfileTabs";
import s from "@/components/client/ClientProProfile.module.css";
import { ArrowLeft, Award, BadgeCheck, BriefcaseBusiness, CalendarClock, MapPin, MapPinned, ShieldCheck, Star, UserRound } from "lucide-react";
import ProfessionalReportButton from "@/components/client/ProfessionalReportButton";
import Icon from "@/components/professional/ProfessionalIcon";
import { availabilityLabels } from "@/lib/directory-filters";
import { reviewCountsForRating, reviewTextVisible } from "@/app/lib/review-visibility";
import ReviewEditor from "@/components/client/ReviewEditor";

export const metadata = { title: "Profil professionnel | HomeFix" };
export default async function ProfessionalProfilePage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ avisAvant?: string; retour?: string }>;
}) {
  const client = await getClient();
  if (!client) return null;
  const id = Number((await params).id);
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) notFound();
  const p = await prisma.user.findFirst({ where: { ...visibleProfessional, id }, select: {
    id: true, name: true, businessName: true, specialty: true, description: true, experience: true,
    experienceYears: true, serviceCity: true, coveredAreas: true, priceRange: true, priceMin: true,
    priceMax: true, availability: true, verifiedAt: true, profilePhotoMime: true,
  } });
  if (!p) notFound();
  const search = await searchParams;
  const cursor = Number(search.avisAvant);
  const before = Number.isSafeInteger(cursor) && cursor > 0 && cursor <= 2147483647 ? cursor : undefined;
  const pageSize = 20;
  const [reviewRows, summary] = await Promise.all([
    prisma.professionalReview.findMany({ where: { professionalId: id, ...reviewTextVisible, ...(before ? { id: { lt: before } } : {}) },
      select: { id: true, rating: true, comment: true, createdAt: true }, orderBy: { id: "desc" }, take: pageSize + 1 }),
    prisma.professionalReview.aggregate({ where: { professionalId: id, ...reviewCountsForRating }, _avg: { rating: true }, _count: true }),
  ]);
  const publicRating = adjustedRating(summary._avg.rating, await ratingPenalty(p.id));
  const profile = await prisma.user.findUnique({ where: { id: client.id }, select: { address: true } });
  const back = typeof search.retour === "string" && /^\/dashboard\/professionnels(?:\?|$)/.test(search.retour) ? search.retour : "/dashboard/professionnels";
  const reviews = reviewRows.slice(0, pageSize);
  function reviewsLink(next?: number) {
    const query = new URLSearchParams();
    if (back !== "/dashboard/professionnels") query.set("retour", back);
    if (next) query.set("avisAvant", String(next));
    return `/dashboard/professionnels/${id}${query.size ? `?${query}` : ""}#avis`;
  }
  const price = p.priceMin !== null ? p.priceMax !== null && p.priceMax !== p.priceMin ? `${p.priceMin}–${p.priceMax} TND` : `Dès ${p.priceMin} TND` : p.priceRange || "Sur devis";
  const name = p.businessName || p.name;
  const experience = p.experienceYears !== null ? `${p.experienceYears} ${p.experienceYears === 1 ? "an" : "ans"}` : p.experience || "Non renseignée";
  const availability = availabilityLabels[p.availability || ""] ?? "À confirmer";
  return <div className={s.profile}>
    <Link className={s.back} href={back}><ArrowLeft size={16}/>Retour aux professionnels</Link>
    <header className={s.hero}>
      <ProfessionalAvatar id={p.id} name={p.name} hasPhoto={!!p.profilePhotoMime}/>
      <div className={s.identity}>
        <div className={s.specialty}><BriefcaseBusiness size={16}/>{p.specialty || "Services à domicile"}</div>
        <h1>{name}</h1>
        <div className={s.byline}>
          {p.businessName && p.name !== p.businessName && <span><UserRound size={15}/>{p.name}</span>}
          <span><MapPin size={15}/>{p.serviceCity || "Zone non renseignée"}</span>
        </div>
      </div>
      <div className={s.badges}>
        {p.verifiedAt && <span><BadgeCheck size={17}/>Profil vérifié par HomeFix</span>}
        <a href="#avis"><Star size={17} fill="currentColor"/>
          {publicRating !== null && <strong>{publicRating.toFixed(1)} / 5</strong>}
          {summary._count ? `${summary._count} avis` : "Pas encore d’avis"}
        </a>
      </div>
    </header>
    <div className={s.layout}>
      <ProfileTabs key={id} initialReviews={!!before}>
        <section>
          <h2>À propos</h2>
          <p className={s.bio}>{p.description || "Ce professionnel n’a pas encore ajouté de présentation. Contactez-le pour discuter de votre projet."}</p>
          <div className={s.facts}>
            <div><Award/><span>Expérience</span><strong>{experience}</strong></div>
            <div><MapPinned/><span>Zone principale</span><strong>{p.serviceCity || "Non renseignée"}</strong></div>
          </div>
        </section>
        <section>
          <h2>Services et expertise</h2>
          <dl className={s.expertise}>
            <div><dt><BriefcaseBusiness/>Spécialité</dt><dd>{p.specialty || "Services non renseignés"}</dd></div>
            <div><dt><Award/>Expérience</dt><dd>{experience}</dd></div>
            <div><dt><MapPinned/>Zones d’intervention</dt><dd>{p.coveredAreas || "À confirmer avec le professionnel"}</dd></div>
            <div><dt><CalendarClock/>Disponibilité annoncée</dt><dd>{availability}</dd></div>
          </dl>
        </section>
        <section className={s.reviews}>
        <h2>Avis clients</h2>
        {!before && <details className="cx-details"><summary>Laisser un avis</summary><ReviewEditor professionalId={p.id}/></details>}
        {reviews.length ? reviews.map(r => <article className={s.review} key={r.id}>
          <div><strong>Client HomeFix</strong><time dateTime={r.createdAt.toISOString()}>{r.createdAt.toLocaleDateString("fr-TN", { timeZone: "Africa/Tunis" })}</time></div>
          <span className={s.stars}>{r.rating !== null ? `${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)} · ${r.rating}/5` : "Avis écrit"}</span>
          {r.comment && <p>{r.comment}</p>}
        </article>) : <div className="client-reviews-empty"><Icon name="star" size={25}/><p>{before ? "Aucun avis plus ancien." : "Aucun avis publié pour le moment."}</p></div>}
        {(before || reviewRows.length > pageSize) && <nav className="flow-request-pagination" aria-label="Pagination des avis">
          {before && <Link className="cx-btn secondary" href={reviewsLink()}>Avis récents</Link>}
          {reviewRows.length > pageSize && <Link className="cx-btn secondary" href={reviewsLink(reviews.at(-1)?.id)}>Avis plus anciens</Link>}
        </nav>}
      </section>
      </ProfileTabs>
      <aside className={s.aside} aria-label="Contacter le professionnel">
        <section className={s.booking}>
          <span>Tarif indicatif</span>
          <h2>{price}</h2>
          <p className={s.availability}><CalendarClock size={18}/>{availability}</p>
          <div className={s.actions}>
            <InterventionComposer key={p.id} professionalId={p.id} address={profile?.address || ""} profileName={name}/>
            <ContactButton professionalId={p.id} label="Envoyer un message"/>
          </div>
          <p className={s.trust}><ShieldCheck size={19}/>Le rendez-vous sera confirmé après accord sur le créneau et le devis.</p>
        </section>
        <ProfessionalReportButton professionalId={p.id} name={name}/>
      </aside>
    </div>
  </div>;
}
