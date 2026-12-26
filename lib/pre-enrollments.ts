import { createAdminClient } from "@/lib/supabase/admin";
import { createUserNotification } from "@/app/actions/notifications";
import { revalidatePath, revalidateTag } from "next/cache";
import { sendCourseAccessGrantedEmail } from "@/lib/email";
import { sendCourseEnrollmentWhatsapp } from "@/lib/whatsapp";
import { getCourseWhatsappLinkFallback } from "@/lib/course-whatsapp";
import {
  calculateExpiresAt,
  clearPreEnrollmentMetaFallback,
  formatDurationLabel,
  getPreEnrollmentDurationFallback,
  getPreEnrollmentMetaFallback,
  logManualGrantToPaymentRecords,
  savePreEnrollmentDurationFallback,
  upsertEnrollmentsWithExpiry,
} from "@/lib/enrollment-expiry";

/**
 * Claims any pending pre-enrollments when a user registers or logs in.
 * STRICT REQUIREMENT:
 * - Access duration / enrolled_at begins on the exact date and time the user
 *   creates their account / signs in, NOT the earlier admin grant date.
 * - Immediately notifies the user in-app AND sends an email confirming
 *   which course(s) are unlocked in their account and their duration/expiry.
 */
export async function claimPreEnrollments(user: {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, any>;
}) {
  if (!user.email) return;

  try {
    const admin = createAdminClient();
    const cleanEmail = user.email.toLowerCase().trim();

    // Check for pending pre-enrollments matching this user's email
    const { data: pendingList, error: queryErr } = await admin
      .from("lms_pre_enrollments")
      .select("*")
      .ilike("email", cleanEmail)
      .eq("status", "pending");

    if (queryErr || !pendingList || pendingList.length === 0) {
      return;
    }

    // STRICT: The access start date is NOW (the exact day/time the user created account / signed in)
    const effectiveRegistrationDate = new Date().toISOString();

    const claimedEmailCourses: {
      id: string;
      title: string;
      slug?: string;
      thumbnail_url?: string | null;
      durationLabel?: string;
      expiresAt?: string | null;
      amountPaid?: number;
      whatsappGroupLink?: string | null;
      isUpcoming?: boolean;
    }[] = [];

    for (const pre of pendingList) {
      const courseIds = (pre.course_ids ?? []) as string[];
      if (courseIds.length === 0) continue;

      const durationDays = getPreEnrollmentDurationFallback(cleanEmail, (pre as any).duration_days);
      const expiresAt = calculateExpiresAt(durationDays, effectiveRegistrationDate);
      const durationLabel = formatDurationLabel(durationDays);

      // Fetch course details
      const { data: courses } = await admin
        .from("lms_courses")
        .select("*")
        .in("id", courseIds);

      const validCourses = courses ?? [];
      const validIds = validCourses.map((c) => c.id);
      const savedMeta = getPreEnrollmentMetaFallback(cleanEmail);

      if (validIds.length > 0) {
        const metaAmount = savedMeta?.amountInr ?? 0;
        const perCourseAmount =
          metaAmount > 0 && validIds.length > 0 ? Math.round(metaAmount / validIds.length) : 0;
        const amountByCourse =
          perCourseAmount > 0
            ? new Map(validIds.map((id) => [id, perCourseAmount]))
            : undefined;

        await upsertEnrollmentsWithExpiry(admin, {
          userId: user.id,
          courseIds: validIds,
          enrolledAt: effectiveRegistrationDate,
          expiresAt,
          amountByCourse,
        });

        await logManualGrantToPaymentRecords(admin, {
          userId: user.id,
          courses: validCourses.map((c) => ({
            id: c.id,
            title: c.title,
            durationDays,
          })),
          utrNumber: savedMeta?.utrNumber || (pre as any).note || "Pre-Enroll Activated",
          amountInr: metaAmount,
          adminNote: savedMeta?.note || (pre as any).note || "Pre-enrollment claimed on signup",
          upiId: "Admin Pre-Enroll",
          grantedAt: effectiveRegistrationDate,
        });

        const durationSuffix = durationDays && durationDays > 0
          ? ` (${durationLabel} starting today)`
          : "";

        // Send celebration notifications
        for (const course of validCourses as any[]) {
          claimedEmailCourses.push({
            id: course.id,
            title: course.title,
            slug: course.slug,
            thumbnail_url: course.thumbnail_url,
            durationLabel,
            expiresAt,
            amountPaid: perCourseAmount,
            whatsappGroupLink: getCourseWhatsappLinkFallback(course.id, course.whatsapp_group_link ?? null),
            isUpcoming: course.availability_status === "upcoming",
          });

          try {
            await createUserNotification(
              user.id,
              "Course Access Activated! 🎉",
              `Welcome to Charan Organics Academy! Your access to "${course.title}" has been activated${durationSuffix}. Start learning now!`,
              `/learn/${course.slug}/main-video`
            );
          } catch {
            // Notification fallback
          }
        }
      }

      // Mark the pre-enrollment as claimed
      await admin
        .from("lms_pre_enrollments")
        .update({
          status: "claimed",
          claimed_at: effectiveRegistrationDate,
          claimed_user_id: user.id,
        })
        .eq("id", pre.id);

      savePreEnrollmentDurationFallback(cleanEmail, null);
      clearPreEnrollmentMetaFallback(cleanEmail);
    }

    // Send Welcome Course Access Email to the student confirming unlocked courses & validity
    if (claimedEmailCourses.length > 0) {
      try {
        const studentName =
          user.user_metadata?.full_name ||
          user.user_metadata?.name ||
          cleanEmail.split("@")[0];

        await sendCourseAccessGrantedEmail({
          studentEmail: cleanEmail,
          studentName,
          courses: claimedEmailCourses,
          activatedAt: effectiveRegistrationDate,
          isFromSignupClaim: true,
        });

        const studentPhone = (user.user_metadata?.phone as string) || null;
        if (studentPhone) {
          for (const c of claimedEmailCourses) {
            sendCourseEnrollmentWhatsapp({
              toPhone: studentPhone,
              studentName,
              courseTitle: c.title,
              courseSlug: c.slug,
              amountPaid: c.amountPaid ?? 0,
              accessDuration: c.durationLabel,
              whatsappGroupLink: c.whatsappGroupLink,
              isUpcoming: c.isUpcoming,
            }).catch(() => {});
          }
        }
      } catch (emailErr) {
        console.warn("[claimPreEnrollments] Course access email warning:", emailErr);
      }
    }

    try {
      revalidateTag("courses");
      revalidatePath("/dashboard");
      revalidatePath("/dashboard/courses");
      revalidatePath("/admin/enrollments");
      revalidatePath("/admin/payments");
      revalidatePath("/admin/courses");
      revalidatePath("/admin/students");
    } catch {
      // Revalidation inside non-request contexts
    }
  } catch (err) {
    console.warn("[claimPreEnrollments] Notice:", err);
  }
}
