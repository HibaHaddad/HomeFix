import { notFound } from "next/navigation";
import { requireAdminPage } from "@/app/lib/admin-access";
import { adminReviews, reviewFilters } from "@/app/lib/admin-operations";
import { adminId } from "@/lib/admin-validation";
import ReviewInbox from "@/components/admin/ReviewInbox";
import "../reclamations/complaints.css";
import "../reclamations/support.css";
import "./reviews.css";

export default async function ReviewsPage({ searchParams }: PageProps<"/admin/avis">) {
  await requireAdminPage();
  const params = await searchParams;
  let reviewId: number | undefined;
  if (params.reviewId !== undefined) {
    try { reviewId = adminId(typeof params.reviewId === "string" ? params.reviewId : ""); }
    catch { notFound(); }
  }
  const filters = reviewFilters(params);
  const data = await adminReviews(filters, reviewId);
  return <ReviewInbox key={reviewId ?? "all"} data={data} filters={filters} reviewId={reviewId} />;
}
