import { AdminConfigNotice } from "@/components/admin/admin-config-notice";
import { createAdminClient, getAdminClientConfigError } from "@/lib/supabase/admin";
import {
  allocateCourseAmounts,
  isUnpaidCashfreePendingRequest,
  resolveSnapshotPaidAmount,
} from "@/lib/enrollment-amounts";
import { syncAuthUsersToLmsProfiles } from "@/lib/supabase/profile";
import {
  calculateExpiresAt,
  getPreEnrollmentDurationFallback,
  getRequestCourseDurationsFallback,
  isEnrollmentExpired,
  resolvePlanFromRequestData,
} from "@/lib/enrollment-expiry";
import {
  AdminEnrollmentsClient,
  type EnrollmentRequestItem,
  type ActiveStudentEnrollment,
} from "@/components/admin/admin-enrollments-client";

export const dynamic = "force-dynamic";

export default async function AdminEnrollmentsPage() {
  const adminConfigError = getAdminClientConfigError();
  if (adminConfigError) {
    return <AdminConfigNotice message={adminConfigError} />;
  }

  const admin = createAdminClient();

  try {
    await syncAuthUsersToLmsProfiles();
  } catch (syncErr) {
    console.warn("[AdminEnrollmentsPage] Auto-sync auth users notice:", syncErr);
  }

  // 1. Fetch all primary datasets in parallel (eliminates sequential round trips)
  const [
    { data: rawRequests },
    { data: rawActiveEnrollments },
    { data: rawAllCourses },
    { data: rawAllProfiles },
    { data: rawPreEnrollments },
  ] = await Promise.all([
    admin
      .from("lms_enrollment_requests")
      .select("*")
      .order("requested_at", { ascending: false }),
    admin
      .from("lms_enrollments")
      .select("*")
      .order("enrolled_at", { ascending: false }),
    admin
      .from("lms_courses")
      .select("id, title, price_inr, slug, is_free")
      .order("sort_order", { ascending: true }),
    admin
      .from("lms_profiles")
      .select("id, full_name, email")
      .order("created_at", { ascending: false }),
    admin
      .from("lms_pre_enrollments")
      .select("*")
      .eq("status", "pending")
      .order("created_at", { ascending: false }),
  ]);

  const requestItems = rawRequests ?? [];
  const activeItems = rawActiveEnrollments ?? [];

  // 2. Build course & profile lookup maps in memory (zero extra DB calls!)
  const courseMap = new Map<string, { title: string; price_inr: number }>();
  (rawAllCourses ?? []).forEach((c: any) => {
    courseMap.set(c.id, { title: c.title, price_inr: Number(c.price_inr) || 0 });
  });

  const coursePriceMap = new Map(
    Array.from(courseMap.entries()).map(([id, course]) => [id, course.price_inr])
  );

  const profileMap = new Map<string, { full_name: string | null; email: string }>();
  (rawAllProfiles ?? []).forEach((p: any) => {
    let name = p.full_name?.trim();
    if (!name || name.toLowerCase() === "student") {
      if (p.email && p.email.includes("@")) {
        const handle = p.email.split("@")[0];
        name = handle.charAt(0).toUpperCase() + handle.slice(1);
      } else {
        name = `Student ${p.id.slice(0, 4)}`;
      }
    }
    profileMap.set(p.id, { full_name: name, email: p.email });
  });

  // 5. Build clean request objects (exclude abandoned unpaid Cashfree orders from manual verification queue)
  const requests: EnrollmentRequestItem[] = requestItems
    .filter((r: any) => !isUnpaidCashfreePendingRequest(r))
    .map((r: any) => {
    const rCourseIds = (r.course_ids ?? []) as string[];
    const amountMap = allocateCourseAmounts({
      courseIds: rCourseIds,
      totalAmount: Number(r.amount_inr) || 0,
      coursePrices: coursePriceMap,
      selectedAll: Boolean(r.selected_all),
    });
    const courseDetails = rCourseIds.map((id) => ({
      name: courseMap.get(id)?.title ?? "Selected Course",
      amount_inr: amountMap.get(id) ?? 0,
    }));

    const prof = r.user_id ? profileMap.get(r.user_id) : null;

    return {
      id: r.id,
      user_id: r.user_id ?? null,
      status: r.status ?? "pending",
      course_title: r.course_title ?? "Course Enrollment",
      course_details: courseDetails,
      course_count: rCourseIds.length || (r.selected_all ? courseMap.size : 1),
      amount_inr: Number(r.amount_inr) || 0,
      upi_id: r.upi_id ?? "—",
      utr_number: r.utr_number ?? null,
      payment_proof_url: r.payment_proof_url ?? null,
      selected_all: Boolean(r.selected_all),
      requested_at: r.requested_at || new Date().toISOString(),
      reviewed_at: r.reviewed_at || null,
      admin_note: r.admin_note ?? null,
      payment_gateway: r.payment_gateway ?? null,
      gateway_order_id: r.gateway_order_id ?? null,
      gateway_payment_id: r.gateway_payment_id ?? null,
      gateway_payment_method: r.gateway_payment_method ?? null,
      student_name: prof?.full_name || "Student",
      student_email: prof?.email || "Unknown Email",
    };
  });

  const approvedAmountByUserCourse = new Map<string, Map<string, number>>();
  requestItems
    .filter((r: any) => ["approved", "active"].includes(r.status ?? ""))
    .forEach((r: any) => {
      if (!r.user_id) return;

      const rCourseIds = ((r.course_ids ?? []) as string[]).length > 0
        ? (r.course_ids as string[])
        : r.selected_all
          ? Array.from(courseMap.keys())
          : [];

      const amountMap = allocateCourseAmounts({
        courseIds: rCourseIds,
        totalAmount: Number(r.amount_inr) || 0,
        coursePrices: coursePriceMap,
        selectedAll: Boolean(r.selected_all),
      });

      const userAmountMap = approvedAmountByUserCourse.get(r.user_id) ?? new Map<string, number>();
      rCourseIds.forEach((courseId) => {
        // requestItems is sorted newest-first, so never let older orders overwrite a newer snapshot
        if (!userAmountMap.has(courseId)) {
          userAmountMap.set(courseId, amountMap.get(courseId) ?? 0);
        }
      });
      approvedAmountByUserCourse.set(r.user_id, userAmountMap);
    });

  // 6. Build active enrollments list grouped by LMS student (excluding expired enrollments)
  const approvedRequestsList = requestItems.filter((r: any) =>
    ["approved", "active"].includes(r.status ?? "")
  );
  const activeByUser = new Map<string, any[]>();
  activeItems
    .map((a: any) => {
      if (a.expires_at !== undefined && a.expires_at !== null) return a;
      const req = approvedRequestsList.find(
        (r: any) =>
          r.user_id === a.user_id &&
          (r.selected_all || (Array.isArray(r.course_ids) && r.course_ids.includes(a.course_id)))
      );
      if (req && a.enrolled_at) {
        const storedDurs = req.course_durations || getRequestCourseDurationsFallback(req.id);
        const resolved = resolvePlanFromRequestData({
          courseDurations: storedDurs,
          courseTitleField: req.course_title,
          courseId: a.course_id,
          courseTitle: courseMap.get(a.course_id)?.title || null,
        });
        if (resolved.durationDays && resolved.durationDays > 0) {
          return { ...a, expires_at: calculateExpiresAt(resolved.durationDays, a.enrolled_at) };
        }
      }
      return a;
    })
    .filter((a: any) => (a.status ?? "active") === "active" && !isEnrollmentExpired(a))
    .forEach((a: any) => {
      activeByUser.set(a.user_id, [...(activeByUser.get(a.user_id) ?? []), a]);
    });

  const activeEnrollments: ActiveStudentEnrollment[] = Array.from(activeByUser.entries()).map(([userId, rows]) => {
    const prof = profileMap.get(userId);
    const requestAmountMap = approvedAmountByUserCourse.get(userId);
    const courseDetails = rows.map((a: any) => ({
      name: courseMap.get(a.course_id)?.title ?? "Enrolled Course",
      amount_inr: resolveSnapshotPaidAmount(
        a.amount_paid_inr,
        requestAmountMap?.get(a.course_id)
      ),
    }));
    const lastEnrolled = rows
      .map((a: any) => a.enrolled_at)
      .filter(Boolean)
      .sort()
      .at(-1) ?? new Date().toISOString();

    return {
      user_id: userId,
      student_name: prof?.full_name ?? "Student",
      student_email: prof?.email ?? "",
      course_count: courseDetails.length,
      course_details: courseDetails,
      total_paid_inr: courseDetails.reduce((sum, course) => sum + course.amount_inr, 0),
      last_enrolled_at: lastEnrolled,
    };
  });

  // 7. Map preloaded courses/profiles/pre-enrollments for manual access modal
  const allAvailableCourses = (rawAllCourses ?? []).map((c: any) => ({
    id: c.id,
    title: c.title,
    price_inr: Number(c.price_inr) || 0,
    slug: c.slug,
    is_free: Boolean(c.is_free),
  }));

  const allStudents = (rawAllProfiles ?? []).map((p: any) => ({
    id: p.id,
    full_name: p.full_name || null,
    email: p.email || "",
  }));

  const pendingPreEnrollments = (rawPreEnrollments ?? []).map((pe: any) => ({
    id: pe.id,
    email: pe.email,
    course_ids: (pe.course_ids ?? []) as string[],
    granted_by: pe.granted_by ?? null,
    note: pe.note ?? null,
    duration_days: getPreEnrollmentDurationFallback(pe.email, pe.duration_days),
    status: pe.status ?? "pending",
    created_at: pe.created_at ?? new Date().toISOString(),
  }));

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-leaf">
          Admissions & Enrollments
        </p>
        <h1 className="text-3xl font-black text-forest dark:text-cream">
          Enrollment Requests & Active Students
        </h1>
        <p className="mt-1 text-sm text-ink/60 dark:text-cream/60">
          Track real-time Cashfree auto-verified enrollments, manage active student access, and handle any pending legacy requests.
        </p>
      </div>

      <AdminEnrollmentsClient
        initialRequests={requests}
        initialActiveStudents={activeEnrollments}
        allCourses={allAvailableCourses}
        allStudents={allStudents}
        initialPreEnrollments={pendingPreEnrollments}
      />
    </div>
  );
}
