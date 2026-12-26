"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUserIsAdmin, ensureLmsProfile } from "@/lib/supabase/profile";
import { allocateCourseAmounts } from "@/lib/enrollment-amounts";
import { PAYMENT_CONFIG } from "@/lib/payment-config";
import { sendEnrollmentApprovalEmail, sendAdminCourseAccessRequestEmail } from "@/lib/email";
import {
  sendCourseEnrollmentWhatsapp,
  sendAdminEnrollmentWhatsapp,
} from "@/lib/whatsapp";
import { getCourseWhatsappLinkFallback } from "@/lib/course-whatsapp";
import {
  getAdminNotificationEmails,
  getAdminNotificationSettings,
  getAdminNotificationWhatsappNumbers,
} from "@/lib/admin-settings";
import { createUserNotification } from "@/app/actions/notifications";
import {
  calculateExpiresAt,
  formatDurationLabel,
  getEffectiveEnrollmentExpiry,
  getRequestCourseDurationsFallback,
  insertEnrollmentRequestWithDurations,
  isEnrollmentExpired,
  resolveEnrollmentWithRequestFallback,
  resolvePlanFromRequestData,
  upsertEnrollmentsWithExpiry,
} from "@/lib/enrollment-expiry";

async function requireAdminClient() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" as const };

  const isAdmin =
    (await checkUserIsAdmin(user.id, user.email)) ||
    user.user_metadata?.role === "admin";

  if (!isAdmin) return { error: "Not authorized" as const };

  return { admin: createAdminClient() };
}

export async function submitEnrollmentRequest(formData: FormData) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { error: "Not authenticated" };

    await ensureLmsProfile(user);

    const courseIds = formData.getAll("course_ids") as string[];
    const courseTitles = formData.get("course_titles") as string;
    const amount = Number(formData.get("amount"));
    const utrNumber = (formData.get("utr_number") as string) || null;
    const selectedAll = formData.get("selected_all") === "true";
    const proofFile = formData.get("proof_file") as File | null;
    const rawDurations = formData.get("course_durations") as string | null;
    let parsedCourseDurations: Record<string, any> | null = null;
    if (rawDurations) {
      try {
        const p = JSON.parse(rawDurations);
        if (p && typeof p === "object") parsedCourseDurations = p;
      } catch {
        // ignore
      }
    }

    const MAX_PROOF_SIZE = 2 * 1024 * 1024; // 2 MB
    if (proofFile && proofFile.size > MAX_PROOF_SIZE) {
      return { error: "Your file has more than 2 MB. Max 2 MB allowed." };
    }

    let paymentProofUrl: string | null = null;
    const admin = createAdminClient();

    if (proofFile && proofFile.size > 0) {
      const ext = proofFile.name.split(".").pop() || "jpg";
      const path = `${user.id}/${Date.now()}.${ext}`;
      const { error: uploadError } = await admin.storage
        .from("payment-proofs")
        .upload(path, proofFile, { upsert: true });
      if (!uploadError) {
        const { data: urlData } = admin.storage.from("payment-proofs").getPublicUrl(path);
        paymentProofUrl = urlData.publicUrl;
      }
    }

    const insertRes = await insertEnrollmentRequestWithDurations(
      admin,
      {
        user_id: user.id,
        course_title: courseTitles,
        course_ids: courseIds,
        amount_inr: amount,
        upi_id: PAYMENT_CONFIG.upiId,
        utr_number: utrNumber,
        payment_proof_url: paymentProofUrl,
        selected_all: selectedAll,
        status: "pending",
      },
      parsedCourseDurations
    );

    if (insertRes.error) return { error: insertRes.error };

    // In-app notification for the student
    try {
      await createUserNotification(
        user.id,
        "Payment Under Verification ⏳",
        `We have received your payment request for "${courseTitles}". Our admin team is verifying your payment and your access will activate shortly.`,
        "/dashboard"
      );
    } catch (notifErr) {
      console.warn("[submitEnrollmentRequest] notification warning:", notifErr);
    }

    // Alert Admin via Email immediately so they can review and approve
    try {
      const adminSettings = await getAdminNotificationSettings();
      if (adminSettings.emailOnCourseRequest !== false) {
        const adminEmails = await getAdminNotificationEmails();
        if (adminEmails.length > 0) {
          const studentName =
            user.user_metadata?.full_name ||
            user.user_metadata?.name ||
            (user.email ? user.email.split("@")[0] : "Student");

          await sendAdminCourseAccessRequestEmail({
            adminEmails,
            studentName,
            studentEmail: user.email || "",
            courseTitles: courseTitles || "Course Enrollment Request",
            amount,
            utrNumber,
            paymentProofUrl,
            requestId: insertRes.id,
          });
        }
      }
    } catch (adminMailErr) {
      console.warn("[submitEnrollmentRequest] Admin email alert warning:", adminMailErr);
    }

    revalidatePath("/dashboard");
    revalidatePath("/dashboard/settings");
    return { success: true };
  } catch (err: any) {
    return { error: err?.message || "Could not submit enrollment request." };
  }
}

export async function approveEnrollment(requestId: string) {
  const adminResult = await requireAdminClient();
  if ("error" in adminResult) return { error: adminResult.error };
  const { admin } = adminResult;

  // Get the request details (select * so course_durations is included if migrated)
  const { data: request, error: reqError } = await admin
    .from("lms_enrollment_requests")
    .select("*")
    .eq("id", requestId)
    .single();

  if (reqError || !request) return { error: "Request not found" };
  if (!request.user_id) return { error: "User ID missing for request" };

  let courseIds: string[] = request.course_ids ?? [];
  if (courseIds.length === 0 && request.course_id) {
    courseIds = [request.course_id];
  }

  // If selected_all and no specific ids stored, fetch all published paid course ids
  if (request.selected_all && courseIds.length === 0) {
    const { data: allCourses } = await admin
      .from("lms_courses")
      .select("id")
      .eq("published", true)
      .eq("is_free", false)
      .gt("price_inr", 0);
    courseIds = (allCourses ?? []).map((c: { id: string }) => c.id);
  }

  // Fallback: If still no courseIds, search published courses by course_title match
  if (courseIds.length === 0 && request.course_title) {
    const { data: allCourses } = await admin
      .from("lms_courses")
      .select("id, title");
    if (allCourses) {
      courseIds = allCourses
        .filter((c: any) =>
          request.course_title.toLowerCase().includes(c.title.toLowerCase())
        )
        .map((c: any) => c.id);
    }
  }

  const coursePrices = new Map<string, number>();
  let fetchedCourses: any[] = [];
  if (courseIds.length > 0) {
    const { data: courses } = await admin
      .from("lms_courses")
      .select("*")
      .in("id", courseIds);

    fetchedCourses = (courses ?? []).filter((course: any) =>
      request.selected_all ? !course.is_free && Number(course.price_inr ?? 0) > 0 : true
    );
    fetchedCourses.forEach((course: any) => {
      coursePrices.set(course.id, Number(course.price_inr) || 0);
    });
  }

  // If fetchedCourses is still empty, fallback to published courses
  if (fetchedCourses.length === 0 && (request.selected_all || request.course_title)) {
    const { data: fallbackCourses } = await admin
      .from("lms_courses")
      .select("id, title, slug, price_inr, is_free, thumbnail_url")
      .eq("published", true);

    if (fallbackCourses && fallbackCourses.length > 0) {
      if (request.selected_all) {
        fetchedCourses = fallbackCourses.filter(
          (c: any) => !c.is_free && Number(c.price_inr ?? 0) > 0
        );
      } else {
        fetchedCourses = fallbackCourses.filter((c: any) =>
          request.course_title?.toLowerCase().includes(c.title.toLowerCase())
        );
        if (fetchedCourses.length === 0) {
          fetchedCourses = [fallbackCourses[0]];
        }
      }
      fetchedCourses.forEach((course: any) => {
        coursePrices.set(course.id, Number(course.price_inr) || 0);
      });
      courseIds = fetchedCourses.map((c: any) => c.id);
    }
  }

  const validCourseIds = fetchedCourses.map((c: any) => c.id);

  const courseAmounts = allocateCourseAmounts({
    courseIds: validCourseIds,
    totalAmount: Number(request.amount_inr) || 0,
    coursePrices,
    selectedAll: Boolean(request.selected_all),
  });

  // Insert or update enrollments for each valid course based on the selected duration plan
  const approvalTimestamp = new Date().toISOString();
  const requestCourseDurations =
    (request as any).course_durations || getRequestCourseDurationsFallback(requestId);
  const courseValidityLabels = new Map<string, string>();

  if (validCourseIds.length > 0) {
    for (const courseId of validCourseIds) {
      const courseObj = fetchedCourses.find((c: any) => c.id === courseId);
      const resolvedPlan = resolvePlanFromRequestData({
        courseDurations: requestCourseDurations,
        courseTitleField: request.course_title,
        courseId,
        courseTitle: courseObj?.title || null,
      });

      const expiresAt = calculateExpiresAt(resolvedPlan.durationDays, approvalTimestamp);
      courseValidityLabels.set(
        courseId,
        resolvedPlan.planName || formatDurationLabel(resolvedPlan.durationDays)
      );

      const upsertRes = await upsertEnrollmentsWithExpiry(admin, {
        userId: request.user_id,
        courseIds: [courseId],
        enrolledAt: approvalTimestamp,
        expiresAt,
        amountByCourse: courseAmounts,
      });

      if (upsertRes.error) {
        console.error("[approveEnrollment] Upsert error:", upsertRes.error);
        return { error: upsertRes.error };
      }
    }
  }

  // Mark request approved
  const { error: updateError } = await admin
    .from("lms_enrollment_requests")
    .update({ status: "approved", reviewed_at: new Date().toISOString() })
    .eq("id", requestId);

  if (updateError) return { error: updateError.message };

  // Also clean up any other duplicate pending requests for this user that cover these same approved courses
  try {
    const { data: otherPending } = await admin
      .from("lms_enrollment_requests")
      .select("id, course_ids, course_title, selected_all")
      .eq("user_id", request.user_id)
      .eq("status", "pending")
      .neq("id", requestId);

    if (otherPending && otherPending.length > 0) {
      const validSet = new Set(validCourseIds);
      const otherIdsToApprove: string[] = [];
      otherPending.forEach((op: any) => {
        if (op.selected_all && request.selected_all) {
          otherIdsToApprove.push(op.id);
        } else if (Array.isArray(op.course_ids) && op.course_ids.length > 0) {
          const allCovered = op.course_ids.every((cid: string) => validSet.has(cid));
          if (allCovered) otherIdsToApprove.push(op.id);
        } else if (
          op.course_title &&
          request.course_title &&
          op.course_title.toLowerCase().trim() === request.course_title.toLowerCase().trim()
        ) {
          otherIdsToApprove.push(op.id);
        }
      });

      if (otherIdsToApprove.length > 0) {
        await admin
          .from("lms_enrollment_requests")
          .update({
            status: "approved",
            admin_note: "Auto-approved with primary request " + requestId,
            reviewed_at: new Date().toISOString(),
          })
          .in("id", otherIdsToApprove);
      }
    }
  } catch (cleanErr) {
    console.warn("[approveEnrollment] Auto-resolving duplicate requests warning:", cleanErr);
  }

  // In-app notification for the student
  if (request.user_id) {
    try {
      await createUserNotification(
        request.user_id,
        "Course Access Approved! 🎉",
        `Your payment for "${request.course_title || "your course"}" has been verified! You now have full access to watch lessons and download formulation notes.`,
        "/dashboard/courses"
      );
    } catch (notifErr) {
      console.warn("[approveEnrollment] Notification notice:", notifErr);
    }
  }

  // Fetch student profile for email
  const { data: profile } = await admin
    .from("lms_profiles")
    .select("full_name, email")
    .eq("id", request.user_id)
    .maybeSingle();

  let studentEmail = profile?.email;
  let studentName = profile?.full_name;
  let studentPhone: string | null = null;

  if (request.user_id) {
    try {
      const { data: authUserData } = await admin.auth.admin.getUserById(request.user_id);
      if (!studentEmail) studentEmail = authUserData?.user?.email ?? null;
      if (!studentName && authUserData?.user?.user_metadata) {
        studentName = (authUserData.user.user_metadata.full_name || authUserData.user.user_metadata.name) as string;
      }
      studentPhone =
        (authUserData?.user?.user_metadata?.phone as string) ||
        authUserData?.user?.phone ||
        null;
    } catch (authErr) {
      console.error("[Enrollment] Error fetching auth user email:", authErr);
    }
  }

  const enrichedEmailCourses = fetchedCourses.map((c: any) => ({
    id: c.id,
    title: c.title,
    price: Number(c.price_inr) || 0,
    slug: c.slug,
    thumbnail_url: c.thumbnail_url || null,
    planName: courseValidityLabels.get(c.id),
    whatsappGroupLink: getCourseWhatsappLinkFallback(c.id, c.whatsapp_group_link ?? null),
    isUpcoming: c.availability_status === "upcoming",
    launchDate: c.launch_date || null,
  }));

  // Fire email + WhatsApp in parallel with Promise.allSettled so neither can block or fail approval
  const notifyTasks: Promise<any>[] = [];

  if (studentEmail) {
    notifyTasks.push(
      sendEnrollmentApprovalEmail({
        studentEmail,
        studentName: studentName || studentEmail.split("@")[0] || "Valued Learner",
        studentPhone: studentPhone || null,
        courses: enrichedEmailCourses.map((c) => ({
          ...c,
          price: courseAmounts.get(c.id) ?? c.price,
        })),
        totalAmount: Number(request.amount_inr) || 0,
        utrNumber: request.utr_number,
        requestId,
        requestedCourseTitles: request.course_title,
      }).catch((emailErr) => {
        console.error("[Email Notification] Could not send approval email:", emailErr);
      })
    );
  }

  if (studentPhone) {
    for (const c of enrichedEmailCourses) {
      notifyTasks.push(
        sendCourseEnrollmentWhatsapp({
          toPhone: studentPhone,
          studentName: studentName || studentEmail?.split("@")[0] || "Student",
          courseTitle: c.title,
          courseSlug: c.slug,
          amountPaid: courseAmounts.get(c.id) ?? (Number(request.amount_inr) || 0),
          accessDuration: c.planName || "Lifetime Access",
          whatsappGroupLink: c.whatsappGroupLink,
          isUpcoming: c.isUpcoming,
        }).catch((waErr) => {
          console.warn("[approveEnrollment] WhatsApp send warning:", waErr?.message);
        })
      );
    }
  }

  // Send Admin WhatsApp alert if enabled in Admin Settings
  notifyTasks.push(
    (async () => {
      try {
        const adminSettings = await getAdminNotificationSettings();
        if (adminSettings.whatsappOnCoursePurchase === false) return;
        const adminPhones = await getAdminNotificationWhatsappNumbers();
        if (adminPhones.length === 0) return;

        const contactParts = [studentPhone, studentEmail].filter(Boolean);
        const courseSummary = enrichedEmailCourses.map((c) => c.title).join(", ");
        const planSummary =
          enrichedEmailCourses.length === 1
            ? enrichedEmailCourses[0].planName || "Standard Access"
            : `${enrichedEmailCourses.length} Courses`;

        await sendAdminEnrollmentWhatsapp({
          adminPhones,
          studentName: studentName || studentEmail?.split("@")[0] || "Student",
          studentContact: contactParts.join(" • ") || "Not provided",
          courseTitles: courseSummary || request.course_title || "Course Enrollment",
          amountPaid: Number(request.amount_inr) || 0,
          accessDuration: planSummary,
          orderRef: request.utr_number || requestId,
        });
      } catch (adminWaErr: any) {
        console.warn("[approveEnrollment] Admin WhatsApp warning:", adminWaErr?.message);
      }
    })()
  );

  if (notifyTasks.length > 0) {
    await Promise.allSettled(notifyTasks);
  }

  revalidatePath("/admin/enrollments");
  revalidatePath("/admin/payments");
  revalidatePath("/admin/students");
  if (request.user_id) {
    revalidatePath(`/admin/students/${request.user_id}`);
  }
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/courses");
  revalidatePath("/dashboard/certificates");
  revalidatePath("/courses");
  revalidatePath("/courses/[slug]", "page");
  revalidatePath("/");
  revalidatePath("/enroll");

  fetchedCourses.forEach((c: any) => {
    if (c.slug) {
      revalidatePath(`/courses/${c.slug}`);
      revalidatePath(`/learn/${c.slug}/main-video`);
    }
  });

  return { success: true };
}

export async function rejectEnrollment(requestId: string, note?: string) {
  const adminResult = await requireAdminClient();
  if ("error" in adminResult) return { error: adminResult.error };
  const { admin } = adminResult;

  // Check request before rejecting to see if it was previously approved
  const { data: request } = await admin
    .from("lms_enrollment_requests")
    .select("user_id, course_ids, course_title, status")
    .eq("id", requestId)
    .single();

  // If this request was already approved, revoke access from lms_enrollments!
  if (request && request.status === "approved" && request.user_id) {
    let courseIds: string[] = request.course_ids ?? [];
    if (courseIds.length > 0) {
      await admin
        .from("lms_enrollments")
        .update({ status: "revoked" })
        .eq("user_id", request.user_id)
        .in("course_id", courseIds);
    }
  }

  const { error } = await admin
    .from("lms_enrollment_requests")
    .update({
      status: "rejected",
      admin_note: note ?? null,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", requestId);

  if (error) return { error: error.message };

  // In-app notification for the student
  if (request && request.user_id) {
    try {
      await createUserNotification(
        request.user_id,
        "Course Access Request Update",
        `Your access request for "${request.course_title || "course"}" could not be approved.${note ? ` Reason: ${note}` : ""} Please submit a new payment proof or chat with us on WhatsApp.`,
        "/dashboard"
      );
    } catch (notifErr) {
      console.warn("[rejectEnrollment] notification warning:", notifErr);
    }
  }

  revalidatePath("/admin/enrollments");
  revalidatePath("/admin/payments");
  revalidatePath("/admin/students");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/courses");
  revalidatePath("/dashboard/certificates");
  revalidatePath("/courses");
  revalidatePath("/courses/[slug]", "page");
  revalidatePath("/");
  revalidatePath("/enroll");
  return { success: true };
}

export async function deEnrollStudent(userId: string, courseIds: string[]) {
  const adminResult = await requireAdminClient();
  if ("error" in adminResult) return { error: adminResult.error };
  const { admin } = adminResult;

  if (courseIds.length === 0) {
    // If no courseIds provided, revoke access for all courses
    const { error } = await admin
      .from("lms_enrollments")
      .update({ status: "revoked" })
      .eq("user_id", userId);

    if (error) return { error: error.message };
  } else {
    // Revoke access for specific courses
    const { error } = await admin
      .from("lms_enrollments")
      .update({ status: "revoked" })
      .eq("user_id", userId)
      .in("course_id", courseIds);

    if (error) return { error: error.message };
  }

  revalidatePath("/admin/students");
  revalidatePath(`/admin/students/${userId}`);
  revalidatePath("/admin/enrollments");
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/courses");
  revalidatePath("/dashboard/certificates");
  revalidatePath("/courses");
  revalidatePath("/courses/[slug]", "page");
  revalidatePath("/");
  revalidatePath("/enroll");
  return { success: true };
}

export async function checkCoursePendingStatus(courseSlugOrId: string) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { isPending: false };

    const admin = createAdminClient();
    let courseId = courseSlugOrId;
    let courseTitle = "";
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(courseSlugOrId);
    const { data: courseRow } = await admin
      .from("lms_courses")
      .select("id, title")
      .eq(isUuid ? "id" : "slug", courseSlugOrId)
      .maybeSingle();

    if (courseRow) {
      courseId = courseRow.id;
      courseTitle = courseRow.title;
    }

    // 1. If user is ALREADY ENROLLED and non-expired, return isEnrolled: true immediately
    const { data: rawEnrollmentRow } = await admin
      .from("lms_enrollments")
      .select("*")
      .eq("user_id", user.id)
      .eq("course_id", courseId)
      .maybeSingle();

    const enrollmentRow = await resolveEnrollmentWithRequestFallback(admin, rawEnrollmentRow);

    const isExpired = Boolean(
      enrollmentRow &&
        (enrollmentRow.status === "expired" ||
          (enrollmentRow.status === "active" && isEnrollmentExpired(enrollmentRow)))
    );

    if (enrollmentRow && enrollmentRow.status === "active" && !isExpired) {
      return {
        isPending: false,
        isEnrolled: true,
        expiresAt: getEffectiveEnrollmentExpiry(enrollmentRow),
      };
    }

    const { data: reqs } = await admin
      .from("lms_enrollment_requests")
      .select("id, course_ids, course_title, selected_all, utr_number, amount_inr, requested_at, upi_id, payment_gateway")
      .eq("user_id", user.id)
      .eq("status", "pending")
      .order("requested_at", { ascending: false });

    // Ignore unpaid/abandoned Cashfree gateway orders so students can always retry checkout
    const manualPendingReqs = (reqs || []).filter((r: any) => {
      const isCashfree =
        r.payment_gateway === "cashfree" ||
        (typeof r.upi_id === "string" && r.upi_id.toLowerCase().includes("cashfree"));
      return !isCashfree;
    });

    if (manualPendingReqs.length > 0) {
      const matched = manualPendingReqs.find(
        (r: any) =>
          r.selected_all ||
          (Array.isArray(r.course_ids) && r.course_ids.includes(courseId)) ||
          (courseTitle &&
            typeof r.course_title === "string" &&
            r.course_title.toLowerCase().includes(courseTitle.toLowerCase()))
      );

      if (matched) {
        return {
          isPending: true,
          isEnrolled: false,
          utrNumber: matched.utr_number || "Payment proof submitted",
          amount: matched.amount_inr,
          courseTitle: matched.course_title,
          requestedAt: matched.requested_at,
        };
      }
    }

    // 2. Check if a recent request for this course was rejected
    const { data: rejectedReqs } = await admin
      .from("lms_enrollment_requests")
      .select("id, course_ids, course_title, selected_all, utr_number, amount_inr, requested_at, admin_note")
      .eq("user_id", user.id)
      .eq("status", "rejected")
      .order("requested_at", { ascending: false })
      .limit(3);

    const matchedRejected = (rejectedReqs || []).find(
      (r: any) =>
        r.selected_all ||
        (Array.isArray(r.course_ids) && r.course_ids.includes(courseId)) ||
        (courseTitle &&
          typeof r.course_title === "string" &&
          r.course_title.toLowerCase().includes(courseTitle.toLowerCase()))
    );

    if (matchedRejected) {
      return {
        isPending: false,
        isEnrolled: false,
        isRejected: true,
        adminNote: matchedRejected.admin_note || "Payment details could not be verified.",
        utrNumber: matchedRejected.utr_number,
        amount: matchedRejected.amount_inr,
        courseTitle: matchedRejected.course_title,
      };
    }

    return { isPending: false, isEnrolled: false };
  } catch (err) {
    console.warn("[checkCoursePendingStatus] Error:", err);
    return { isPending: false, isEnrolled: false };
  }
}
