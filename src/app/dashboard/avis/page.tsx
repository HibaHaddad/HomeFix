import Link from "next/link";
import { Star } from "lucide-react";
import { getClient } from "@/app/lib/client-access";
import { clientReviewHistory } from "@/app/lib/client-workspace";
import ReviewEditor from "@/components/client/ReviewEditor";
import { dateLabel } from "@/lib/client-domain";

export default async function MyReviewsPage({ searchParams }: PageProps<"/dashboard/avis">) {
  const client = await getClient();
  if (!client) return null;

  const query = (await searchParams).before;
  const cursor = typeof query === "string" ? Number(query) : NaN;
  const before = Number.isSafeInteger(cursor) && cursor > 0 && cursor <= 2147483647 ? cursor : undefined;
  const history = await clientReviewHistory(client.id, before);

  return <>
    <header className="cx-heading"><div><span className="cx-eyebrow"><i/>VOTRE AVIS FAIT LA DIFFÉRENCE</span><h1>Mes avis</h1><p>Retrouvez les avis que vous avez laissés aux professionnels.</p></div></header>
    <div className="cx-stack">
      <Link className="cx-text-btn" href="/dashboard/professionnels">Trouver un professionnel à évaluer</Link>
      {!history.reviews.length && <section className="cx-empty"><Star size={28}/><h2>{before ? "Aucun avis plus ancien" : "Vous n’avez pas encore laissé d’avis"}</h2><p>Vous pouvez déposer un avis depuis le profil d’un professionnel.</p></section>}
      {history.reviews.map(review => <section className="cx-panel" id={`avis-${review.id}`} key={review.id}>
        <div className="cx-panel-title"><h2><Link href={`/dashboard/professionnels/${review.professional.id}#avis`}>{review.professional.businessName || review.professional.name}</Link></h2><Star size={20}/></div>
        <p><time dateTime={review.createdAt}>{dateLabel(review.createdAt)}</time></p>
        <ReviewEditor review={review} editable={review.editable}/>
      </section>)}
      {(history.before || history.next) && <nav className="flow-request-pagination" aria-label="Pagination de mes avis">
        {history.before && <Link className="cx-btn secondary" href="/dashboard/avis">Avis récents</Link>}
        {history.next && <Link className="cx-btn secondary" href={`/dashboard/avis?before=${history.next}`}>Avis plus anciens</Link>}
      </nav>}
    </div>
  </>;
}
