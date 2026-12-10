import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatISTDate, isLaunchDateInFutureIST } from "@/lib/course-data";
import { checkUserIsAdmin } from "@/lib/supabase/profile";
import {
  getEffectiveEnrollmentExpiry,
  isEnrollmentExpired,
  resolveEnrollmentWithRequestFallback,
} from "@/lib/enrollment-expiry";

export type UserAccessResult =
  | { hasAccess: true; userId?: string; role?: string }
  | {
      hasAccess: false;
      error: "unauthenticated" | "unauthorized" | "not_found" | "upcoming_locked" | "expired";
      message: string;
      launchDate?: string | null;
      expiredAt?: string | null;
    };

/**
 * Validates whether a user has access to a specific course & lesson.
 * - Free courses: Accessible once launched.
 * - Free Preview lessons: Accessible to anyone even if course is paid.
 * - Paid courses: Granted if user is logged in AND has an active enrollment (or admin status).
 * - Upcoming courses: Even for paid/enrolled users, videos remain locked until the configured launch date in IST.
 * - Admins can always preview upcoming courses and all lessons.
 *
 * @param courseSlug The course slug to check access for.
 * @param lessonSlug Optional lesson slug to check for free preview status.
 * @returns An object indicating access permission and metadata.
 */
export async function validateUserCourseAccess(
  courseSlug: string,
  lessonSlug?: string
): Promise<UserAccessResult> {
  const supabase = await createClient();
  const admin = createAdminClient();

  // 1. Fetch course details using admin client and select("*")
  // Using select("*") guarantees it never fails with code 42703 if availability_status or launch_date columns are not migrated yet!
  const { data: course, error: courseError } = await admin
    .from("lms_courses")
    .select("*")
    .eq("slug", courseSlug)
    .maybeSingle();

  if (courseError || !course) {
    return {
      hasAccess: false,
      error: "not_found",
      message: "The requested course was not found.",
    };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // 2. Check for admin status — admins bypass upcoming launch date locks and enrollment checks
  if (user) {
    const isAdmin = await checkUserIsAdmin(user.id, user.email);
    if (isAdmin) {
      return { hasAccess: true, userId: user.id, role: "admin" };
    }
  }

  // 3. Upcoming Course Launch Date Lock Check
  // Uses configured launch date as the absolute source of truth.
  // Before launch date, non-admin users cannot stream/watch videos.
  const isUpcoming = (course as any).availability_status === "upcoming";
  const launchDate = (course as any).launch_date;
  const isLocked = isUpcoming && isLaunchDateInFutureIST(launchDate);

  if (isLocked) {
    const formattedLaunch = formatISTDate(launchDate, true);
    return {
      hasAccess: false,
      error: "upcoming_locked",
      launchDate,
      message: `This course is scheduled to launch on ${formattedLaunch || "the announced launch date"}. Your access will activate automatically.`,
    };
  }

  // 4. Free Course Check
  const isFreeCourse = (course as any).is_free === true || Number((course as any).price_inr ?? 0) === 0;
  if (isFreeCourse) {
    return { hasAccess: true, userId: user?.id, role: "student" };
  }

  // 5. Free Preview Lesson Check (if lessonSlug is provided)
  if (lessonSlug) {
    const { data: modules } = await admin
      .from("lms_modules")
      .select("id")
      .eq("course_id", course.id);

    const moduleIds = (modules ?? []).map((m: any) => m.id);
    if (moduleIds.length > 0) {
      const { data: lesson } = await admin
        .from("lms_lessons")
        .select("is_preview")
        .eq("slug", lessonSlug)
        .in("module_id", moduleIds)
        .maybeSingle();

      if (lesson?.is_preview) {
        return { hasAccess: true, userId: user?.id, role: "student" };
      }
    }
  }

  // 6. Paid courses require an authenticated user
  if (!user) {
    return {
      hasAccess: false,
      error: "unauthenticated",
      message: "You must be logged in to access this premium content.",
    };
  }

  // 7. Check for enrollment in lms_enrollments (including duration / expiration)
  const { data: rawEnrollment } = await admin
    .from("lms_enrollments")
    .select("*")
    .eq("user_id", user.id)
    .eq("course_id", course.id)
    .maybeSingle();

  const enrollment = await resolveEnrollmentWithRequestFallback(admin, rawEnrollment);

  if (enrollment) {
    if (enrollment.status === "active" && !isEnrollmentExpired(enrollment)) {
      return { hasAccess: true, userId: user.id, role: "student" };
    }

    if (enrollment.status === "expired" || (enrollment.status === "active" && isEnrollmentExpired(enrollment))) {
      const expiredAt = getEffectiveEnrollmentExpiry(enrollment);
      return {
        hasAccess: false,
        error: "expired",
        expiredAt,
        message: "Your access to this course has expired. You can re-enroll anytime to continue learning.",
      };
    }

    // Explicitly revoked or inactive
    return {
      hasAccess: false,
      error: "unauthorized",
      message: "Your access to this course is no longer active.",
    };
  }

  // Defensive fallback: check if user has an approved enrollment request (only when no enrollment row exists yet)
  const { data: req } = await admin
    .from("lms_enrollment_requests")
    .select("id, status, course_ids, selected_all")
    .eq("user_id", user.id)
    .in("status", ["approved", "active"])
    .maybeSingle();

  if (req && (req.selected_all || (Array.isArray(req.course_ids) && req.course_ids.includes(course.id)))) {
    return { hasAccess: true, userId: user.id, role: "student" };
  }

  return {
    hasAccess: false,
    error: "unauthorized",
    message: "You are not enrolled in this premium course.",
  };
}
