import { Suspense } from "react";
import { LoaderCircle } from "lucide-react";
import { prisma } from "@/app/lib/prisma";
import { reviewTextVisible } from "@/app/lib/review-visibility";
import ProfessionalReviewsList, { ReviewsError } from "./ProfessionalReviewsList";
import ProfessionalSanctions from "./ProfessionalSanctions";
import { professionalClientPhotos } from "./professionalClientPhotos";
import styles from "./ProfessionalReviews.module.css";

type Props = { professionalId: number };

export default function ProfessionalReviews(props: Props) {
  return <div className={styles.dashboard}>
    <Suspense fallback={<div className={styles.empty} role="status"><LoaderCircle className="cx-spin" size={20}/>Chargement des avis…</div>}>
      <PublishedReviews {...props}/>
      <ProfessionalSanctions professionalId={props.professionalId} kind="rating"/>
    </Suspense>
  </div>;
}

async function PublishedReviews({ professionalId }: Props) {
  const reviews = await prisma.professionalReview.findMany({
    where: { professionalId, ...reviewTextVisible },
    select: {
      id: true, rating: true, comment: true, createdAt: true,
      client: { select: { id: true, name: true } }, request: { select: { id: true, title: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  }).catch(() => null);
  if (!reviews) return <ReviewsError/>;
  const photos = await professionalClientPhotos([...new Set(reviews.map(review => review.client.id))])
    .catch((): Record<number, string> => ({}));
  return <ProfessionalReviewsList reviews={reviews.map(review => ({
    ...review, createdAt: review.createdAt.toISOString(),
    client: { name: review.client.name, photo: photos[review.client.id] },
  }))}/>;
}
