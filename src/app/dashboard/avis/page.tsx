import { getClient } from "@/app/lib/client-access";
import { clientReviewHistory } from "@/app/lib/client-workspace";
import ReviewCenter from "./ReviewCenter";

export default async function MyReviewsPage({ searchParams }: PageProps<"/dashboard/avis">) {
  const client = await getClient();
  if (!client) return null;

  const query = (await searchParams).before;
  const cursor = typeof query === "string" ? Number(query) : NaN;
  const before = Number.isSafeInteger(cursor) && cursor > 0 && cursor <= 2147483647 ? cursor : undefined;

  // Keep legacy cursor links working, but filter and paginate across all history batches.
  let batch = await clientReviewHistory(client.id);
  const reviews = [...batch.reviews];
  while (batch.next) {
    batch = await clientReviewHistory(client.id, batch.next);
    reviews.push(...batch.reviews);
  }
  reviews.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id);
  return <ReviewCenter key={before ?? "latest"} reviews={reviews} before={before}/>;
}
