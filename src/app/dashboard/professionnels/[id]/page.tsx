import { adjustedRating } from "@/lib/sanctions";
import { ratingPenalty } from "@/app/lib/sanctions";
import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/app/lib/prisma";
import { visibleProfessional } from "@/app/lib/professional-directory";
import { getClient } from "@/app/lib/client-access";
import { ProfessionalAvatar } from "@/components/client/ProfessionalCard";
import ProfessionalContact from "@/components/client/ProfessionalContact";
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
  return <>
    <Link className="client-back" href={back}><Icon name="chevron-left" size={17}/> Retour aux professionnels</Link>
    <section className="client-profile-hero"><ProfessionalAvatar id={p.id} name={p.name} hasPhoto={!!p.profilePhotoMime}/><div><span className="eyebrow">{p.specialty || "SERVICES À DOMICILE"}</span><h1>{p.businessName || p.name}</h1><p>{p.businessName && `${p.name} · `}{p.serviceCity || "Zone non renseignée"}</p><div className="client-profile-badges">{p.verifiedAt && <span><Icon name="shield" size={15}/> Profil vérifié par HomeFix</span>}<span><Icon name="star" size={15}/>{publicRating !== null ? `${publicRating.toFixed(1)} / 5 · ${summary._count} avis` : summary._count ? `${summary._count} avis` : "Pas encore d’avis"}</span></div></div><ProfessionalReportButton professionalId={p.id} name={p.businessName || p.name}/></section>
    <div className="client-profile-layout"><div className="client-profile-sections">
      <section className="client-panel"><span className="eyebrow">FAISONS CONNAISSANCE</span><h2>À propos</h2><p className="client-pre-wrap">{p.description || "Ce professionnel n’a pas encore ajouté de présentation. Contactez-le pour discuter de votre projet."}</p></section>
      <section className="client-panel"><h2>Services & savoir-faire</h2><span className="directory-specialty">{p.specialty || "Services non renseignés"}</span><dl className="client-profile-facts"><div><dt>Expérience</dt><dd>{p.experienceYears !== null ? `${p.experienceYears} ans` : p.experience || "Non renseignée"}</dd></div><div><dt>Zone principale</dt><dd>{p.serviceCity || "Non renseignée"}</dd></div><div><dt>Zones d’intervention</dt><dd>{p.coveredAreas || "À confirmer avec le professionnel"}</dd></div><div><dt>Disponibilité annoncée</dt><dd>{p.availability ? availabilityLabels[p.availability] : "À confirmer"}</dd></div></dl></section>
      <section className="client-panel" id="avis">
        <h2>Avis clients</h2>
        {!before && <details className="cx-details"><summary>Laisser un avis</summary><ReviewEditor professionalId={p.id}/></details>}
        {reviews.length ? reviews.map(r => <article className="client-review" key={r.id}>
          <div><strong>Client HomeFix</strong><time dateTime={r.createdAt.toISOString()}>{r.createdAt.toLocaleDateString("fr-TN", { timeZone: "Africa/Tunis" })}</time></div>
          <span className="client-review-rating">{r.rating !== null ? `${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)} · ${r.rating}/5` : "Avis écrit"}</span>
          {r.comment && <p>{r.comment}</p>}
        </article>) : <div className="client-reviews-empty"><Icon name="star" size={25}/><p>{before ? "Aucun avis plus ancien." : "Aucun avis publié pour le moment."}</p></div>}
        {(before || reviewRows.length > pageSize) && <nav className="flow-request-pagination" aria-label="Pagination des avis">
          {before && <Link className="cx-btn secondary" href={reviewsLink()}>Avis récents</Link>}
          {reviewRows.length > pageSize && <Link className="cx-btn secondary" href={reviewsLink(reviews.at(-1)?.id)}>Avis plus anciens</Link>}
        </nav>}
      </section>
      <ProfessionalContact key={p.id} professionalId={p.id} address={profile?.address || ""}/>
    </div><aside className="client-profile-aside"><section className="client-panel"><span className="eyebrow">VOTRE PROJET COMMENCE ICI</span><h2>{price}</h2><p>Tarif indicatif. Le montant final et la disponibilité sont à confirmer ensemble.</p><a className="button button-dark" href="#contact">Demander une intervention</a><a className="client-contact-link" href="#contact">Envoyer un message <Icon name="message" size={15}/></a></section><div className="directory-trust"><Icon name="shield" size={24}/><strong>Un accord clair, avant tout.</strong><p>Discutez des détails et du tarif avant de confirmer votre intervention.</p></div></aside></div>
  </>;
}
