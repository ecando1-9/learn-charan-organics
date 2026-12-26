import { MyLearningView } from "@/components/dashboard/my-learning-view";
import { getPublishedCourses, getUserEnrolledCourseIds } from "@/lib/course-data";
import { getUserEnrolledCoursesWithProgress } from "@/app/actions/progress";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { claimPreEnrollments } from "@/lib/pre-enrollments";
import { getCourseWhatsappLinkFallback } from "@/lib/course-whatsapp";
import { isUnpaidCashfreePendingRequest } from "@/lib/enrollment-amounts";

export default async function MyCoursesPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  let pendingRequests: any[] = [];
  if (user) {
    await claimPreEnrollments(user);
    try {
      const admin = createAdminClient();
      const { data: reqs } = await admin
        .from("lms_enrollment_requests")
        .select("id, status, course_title, amount_inr, requested_at, utr_number, upi_id, payment_gateway, gateway_payment_id")
        .eq("user_id", user.id)
        .eq("status", "pending")
        .order("requested_at", { ascending: false });
      pendingRequests = (reqs || []).filter((r: any) => !isUnpaidCashfreePendingRequest(r));
    } catch {
      // ignore
    }
  }

  const [allCourses, enrolledIds, progressRes] = await Promise.all([
    getPublishedCourses(),
    getUserEnrolledCourseIds(),
    getUserEnrolledCoursesWithProgress(),
  ]);

  const allProgress = progressRes.data || [];
  const activeProgress = allProgress.filter((p) => !p.isExpired);
  const expiredProgress = allProgress.filter((p) => p.isExpired);
  const expiredIdSet = new Set(expiredProgress.map((p) => p.courseId));

  const enrolledIdSet = new Set(enrolledIds);

  // Strictly fetch WhatsApp group links ONLY for courses the user is actively enrolled in
  const whatsappLinkMap = new Map<string, string>();
  if (enrolledIds.length > 0) {
    try {
      const admin = createAdminClient();
      const { data: enrolledRows } = await admin
        .from("lms_courses")
        .select("*")
        .in("id", enrolledIds);
      (enrolledRows ?? []).forEach((row: any) => {
        const link = getCourseWhatsappLinkFallback(
          row.id,
          row.whatsapp_group_link ?? null
        );
        if (link) whatsappLinkMap.set(row.id, link);
      });
    } catch {
      // ignore
    }
  }

  const enrolledCourses = allCourses
    .filter(
      (course) =>
        course.id &&
        enrolledIdSet.has(course.id) &&
        course.price > 0 &&
        !course.isFree
    )
    .map((course) => ({
      ...course,
      isEnrolled: true,
      isPremium: true,
      whatsappGroupLink: course.id ? whatsappLinkMap.get(course.id) ?? null : null,
    }));

  const expiredCourses = allCourses
    .filter((course) => course.id && expiredIdSet.has(course.id))
    .map((course) => {
      const p = expiredProgress.find((ep) => ep.courseId === course.id);
      return {
        ...course,
        expiresAt: p?.expiresAt ?? null,
      };
    });

  const freeCourses = allCourses
    .filter((course) => course.price === 0 || Boolean(course.isFree))
    .map((course) => ({
      ...course,
      isEnrolled: false,
      isFree: true,
    }));

  return (
    <MyLearningView
      enrolledCourses={enrolledCourses}
      expiredCourses={expiredCourses}
      freeCourses={freeCourses}
      progressList={activeProgress}
      pendingRequests={pendingRequests}
    />
  );
}
