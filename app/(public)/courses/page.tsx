import type { Metadata } from "next";
import { CourseFilters } from "@/components/course/course-filters";
import { Section } from "@/components/ui/section";
import { getPublishedCourses, getUserEnrolledCourseIds, getUserPendingCourseData } from "@/lib/course-data";

export const metadata: Metadata = {
  title: "All Courses",
  description: "Browse organic product making courses by category, language, level and popularity."
};

export const dynamic = "force-dynamic";

export default async function CoursesPage() {
  const [courses, enrolledIds, pendingData] = await Promise.all([
    getPublishedCourses(),
    getUserEnrolledCourseIds(),
    getUserPendingCourseData(),
  ]);

  const enrolledIdSet = new Set(enrolledIds);
  const pendingIdSet = new Set(pendingData.pendingCourseIds);

  const coursesWithEnrollmentStatus = courses.map((course) => {
    const isFree = course.price === 0 || Boolean(course.isFree);
    const isEnrolled = !isFree && Boolean(course.id && enrolledIdSet.has(course.id));
    const isPending =
      !isFree &&
      !isEnrolled &&
      Boolean(
        pendingData.allCoursesPending ||
          (course.id && pendingIdSet.has(course.id)) ||
          pendingData.pendingRequests.some(
            (r) =>
              typeof r.course_title === "string" &&
              r.course_title.toLowerCase().includes(course.title.toLowerCase())
          )
      );

    const matchingPending = isPending
      ? pendingData.pendingRequests.find(
          (r) =>
            r.selected_all ||
            (course.id && Array.isArray(r.course_ids) && r.course_ids.includes(course.id)) ||
            (typeof r.course_title === "string" &&
              r.course_title.toLowerCase().includes(course.title.toLowerCase()))
        )
      : null;

    const activePaymentExpiresAt =
      !isFree && !isEnrolled && !isPending && course.id
        ? pendingData.activePaymentByCourseId[course.id] ?? null
        : null;

    return {
      ...course,
      isEnrolled,
      isPending,
      pendingUtr: matchingPending?.utr_number || null,
      hasActivePayment: Boolean(activePaymentExpiresAt),
      activePaymentExpiresAt,
    };
  });

  return (
    <Section className="pt-6 pb-24 sm:pt-10 lg:pt-12">
      <div className="max-w-3xl">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-leaf">Course Catalog</p>
        <h1 className="mt-1.5 text-2xl font-black text-forest dark:text-cream sm:text-4xl tracking-tight">
          Find the right natural product course.
        </h1>
      </div>
      <div className="mt-5 sm:mt-6">
        <CourseFilters courses={coursesWithEnrollmentStatus} />
      </div>
    </Section>
  );
}
