import { Metadata } from "next";
import { getAllReviewsForAdmin } from "@/app/actions/testimonials";
import { ReviewsClient } from "@/components/admin/reviews-client";

export const metadata: Metadata = {
  title: "Student Reviews | Admin Dashboard",
  description: "Moderate student reviews, testimonials, and uploaded product formulation photos.",
};

export const dynamic = "force-dynamic";

export default async function AdminReviewsPage() {
  const reviews = await getAllReviewsForAdmin();

  return (
    <div className="space-y-6">
      <ReviewsClient initialReviews={reviews} />
    </div>
  );
}
