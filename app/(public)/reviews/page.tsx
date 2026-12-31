import {
  getPaginatedReviewsAction,
  getPublishedReviewById,
  getReviewStats,
} from "@/app/actions/testimonials";
import { getPublishedCourses } from "@/lib/course-data";
import { ReviewsHubClient } from "@/components/reviews/reviews-hub-client";
import { JsonLd } from "@/components/seo/json-ld";
import {
  buildBreadcrumbJsonLd,
  buildPageMetadata,
  buildReviewsJsonLd,
} from "@/lib/seo";

export const dynamic = "force-dynamic";

const REVIEWS_PER_PAGE = 9;

type ReviewsSearchParams = {
  course?: string;
  write?: string;
  review?: string;
  page?: string;
};

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<ReviewsSearchParams>;
}) {
  const sp = await searchParams;
  const [stats, shared] = await Promise.all([
    getReviewStats(),
    sp.review ? getPublishedReviewById(sp.review) : Promise.resolve(null),
  ]);

  const count = stats.count;
  const avgStr = stats.avg !== null ? stats.avg.toFixed(1) : null;

  if (shared) {
    const snippet =
      shared.quote.length > 140 ? `${shared.quote.slice(0, 137).trim()}...` : shared.quote;
    return buildPageMetadata({
      title: `${shared.name}'s Review`,
      description: `"${snippet}" — Read real student reviews & batch photos at Charan Organics Academy.`,
      path: "/reviews",
      useSegmentOgImage: true,
    });
  }

  if (sp.write === "1" || sp.write === "true") {
    return buildPageMetadata({
      title: "Write a Review",
      description:
        "Share your honest feedback and batch photos with Charan Organics Academy. Takes less than a minute and helps new learners!",
      path: "/reviews",
      useSegmentOgImage: true,
    });
  }

  const description =
    count > 0 && avgStr
      ? `Rated ${avgStr}/5 across ${count.toLocaleString("en-IN")} ${count === 1 ? "student review" : "student reviews"}. Share your review or browse authentic feedback and batch photos from Charan Organics Academy.`
      : "Share your student review in under a minute or read authentic feedback and batch photos from Charan Organics Academy learners.";

  return buildPageMetadata({
    title:
      count > 0 && avgStr
        ? `Student Reviews (${avgStr}★ · ${count.toLocaleString("en-IN")} Reviews)`
        : "Student Reviews & Formulations",
    description,
    path: "/reviews",
    useSegmentOgImage: true,
    keywords: [
      "charan organics reviews",
      "charan organics academy reviews",
      "charan organics testimonials",
      "soap making course reviews india",
      "organic formulation course feedback",
    ],
  });
}

export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<ReviewsSearchParams>;
}) {
  const sp = await searchParams;
  const parsedPage = Math.max(1, parseInt(sp.page || "1", 10) || 1);

  const [stats, publishedCourses, highlightedReview] = await Promise.all([
    getReviewStats(),
    getPublishedCourses().catch(() => []),
    sp.review ? getPublishedReviewById(sp.review) : Promise.resolve(null),
  ]);

  const initialCourse = sp.course
    ? publishedCourses.find((c) => c.slug === sp.course)
    : undefined;

  const initialPageData = await getPaginatedReviewsAction({
    offset: (parsedPage - 1) * REVIEWS_PER_PAGE,
    limit: REVIEWS_PER_PAGE,
    courseTitle: initialCourse?.title,
    sortBy: "newest",
  });

  const totalPages = Math.max(1, Math.ceil(initialPageData.total / REVIEWS_PER_PAGE));
  const safePage = Math.min(parsedPage, totalPages);

  // Clamp if ?page= was beyond last page
  const pageData =
    safePage !== parsedPage
      ? await getPaginatedReviewsAction({
          offset: (safePage - 1) * REVIEWS_PER_PAGE,
          limit: REVIEWS_PER_PAGE,
          courseTitle: initialCourse?.title,
          sortBy: "newest",
        })
      : initialPageData;

  const courseOptions = publishedCourses
    .filter((c) => Boolean(c.slug && c.title))
    .map((c) => ({
      slug: c.slug,
      title: c.title,
      category: c.category,
    }));

  const reviewsJsonLd = buildReviewsJsonLd(
    pageData.items,
    stats.count > 0 && stats.avg !== null
      ? { count: stats.count, avg: stats.avg }
      : undefined
  );

  const initialOpenWrite = sp.write === "1" || sp.write === "true";

  return (
    <>
      {reviewsJsonLd && <JsonLd data={reviewsJsonLd} />}
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Reviews", path: "/reviews" },
        ])}
      />
      <ReviewsHubClient
        initialReviews={pageData.items}
        initialTotal={pageData.total}
        initialPage={safePage}
        initialStats={stats}
        highlightedReview={highlightedReview}
        courses={courseOptions}
        initialCourseSlug={sp.course}
        initialOpenWrite={initialOpenWrite}
        initialReviewId={sp.review}
      />
    </>
  );
}
