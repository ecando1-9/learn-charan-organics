"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUserIsAdmin, syncAuthUsersToLmsProfiles } from "@/lib/supabase/profile";
import { createUserNotification } from "@/app/actions/notifications";
import crypto from "crypto";
import { sendCourseAccessGrantedEmail, sendCoursePreEnrollmentInviteEmail, sendStudentWelcomeCredentialsEmail } from "@/lib/email";
import {
  calculateExpiresAt,
  formatDurationLabel,
  getEffectiveEnrollmentExpiry,
  getPreEnrollmentDurationFallback,
  isEnrollmentExpired,
  logManualGrantToPaymentRecords,
  resolveEnrollmentWithRequestFallback,
  savePreEnrollmentMetaFallback,
  upsertEnrollmentsWithExpiry,
  upsertPreEnrollmentWithDuration,
} from "@/lib/enrollment-expiry";

async function verifyAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new Error("Unauthorized: Please log in.");
  }

  const isAdmin =
    (await checkUserIsAdmin(user.id, user.email)) ||
    user.user_metadata?.role === "admin";

  if (!isAdmin) {
    throw new Error("Admin privileges required.");
  }

  return { admin: createAdminClient(), user };
}

export type CourseEnrolledPerson = {
  userId: string;
  name: string;
  email: string;
  status: "active" | "expired" | "revoked";
  enrolledAt: string;
  expiresAt: string | null;
  isExpired: boolean;
  remainingMs: number | null;
};

export type CoursePendingPerson = {
  id: string;
  email: string;
  durationDays: number | null;
  createdAt: string;
  grantedBy: string | null;
  note: string | null;
};

export type CourseAccessOverviewData = {
  course: {
    id: string;
    title: string;
    slug: string;
    price_inr: number;
    is_free: boolean;
  };
  registeredStudents: { id: string; full_name: string | null; email: string }[];
  enrolledPeople: CourseEnrolledPerson[];
  pendingPeople: CoursePendingPerson[];
};

/**
 * Fetches full access details for a single course:
 * - All registered site accounts (for live Green/Red email chip detection)
 * - Enrolled users with exact start date, end date, and remaining time
 * - Pending pre-enrolled emails (not yet registered on site)
 */
export async function getCourseAccessOverview(
  courseId: string
): Promise<{ data?: CourseAccessOverviewData; error?: string }> {
  try {
    const { admin } = await verifyAdmin();

    // Sync any newly created auth users into lms_profiles first
    try {
      await syncAuthUsersToLmsProfiles();
    } catch {
      // ignore non-critical sync warning
    }

    const [
      { data: course, error: courseErr },
      { data: profiles },
      { data: rawEnrollments },
      { data: rawPreEnrollments },
    ] = await Promise.all([
      admin
        .from("lms_courses")
        .select("id, title, slug, price_inr, is_free")
        .eq("id", courseId)
        .maybeSingle(),
      admin
        .from("lms_profiles")
        .select("id, full_name, email")
        .order("created_at", { ascending: false }),
      admin
        .from("lms_enrollments")
        .select("*")
        .eq("course_id", courseId)
        .in("status", ["active", "expired"])
        .order("enrolled_at", { ascending: false }),
      admin
        .from("lms_pre_enrollments")
        .select("*")
        .eq("status", "pending")
        .order("created_at", { ascending: false }),
    ]);

    if (courseErr || !course) {
      return { error: "Course not found." };
    }

    const profileMap = new Map<string, { id: string; full_name: string | null; email: string }>();
    const registeredStudents: { id: string; full_name: string | null; email: string }[] = [];

    (profiles ?? []).forEach((p: any) => {
      if (p.email) {
        const clean = {
          id: p.id,
          full_name: p.full_name || null,
          email: p.email,
        };
        profileMap.set(p.id, clean);
        registeredStudents.push(clean);
      }
    });

    const nowMs = Date.now();
    const enrolledPeople: CourseEnrolledPerson[] = [];

    for (const rawEnr of rawEnrollments ?? []) {
      const enr = (await resolveEnrollmentWithRequestFallback(admin, rawEnr)) || rawEnr;
      const expiresAt = getEffectiveEnrollmentExpiry(enr);
      const expired =
        enr.status === "expired" ||
        (enr.status === "active" && isEnrollmentExpired(enr));

      let remainingMs: number | null = null;
      if (expiresAt) {
        remainingMs = new Date(expiresAt).getTime() - nowMs;
      }

      let prof = profileMap.get(enr.user_id);
      if (!prof && enr.user_id) {
        try {
          const { data: authU } = await admin.auth.admin.getUserById(enr.user_id);
          if (authU?.user) {
            prof = {
              id: authU.user.id,
              full_name:
                authU.user.user_metadata?.full_name ||
                authU.user.user_metadata?.name ||
                null,
              email: authU.user.email || "Unknown Email",
            };
            if (authU.user.email) registeredStudents.push(prof);
          }
        } catch {
          // ignore
        }
      }

      const displayName =
        prof?.full_name?.trim() ||
        (prof?.email ? prof.email.split("@")[0] : "Student");

      enrolledPeople.push({
        userId: enr.user_id,
        name: displayName,
        email: prof?.email || "Unknown Email",
        status: expired ? "expired" : "active",
        enrolledAt: enr.enrolled_at || new Date().toISOString(),
        expiresAt,
        isExpired: expired,
        remainingMs,
      });
    }

    const enrolledEmails = new Set(
      enrolledPeople.map((p) => p.email.trim().toLowerCase()).filter(Boolean)
    );

    const pendingPeople: CoursePendingPerson[] = (rawPreEnrollments ?? [])
      .filter(
        (pe: any) =>
          Array.isArray(pe.course_ids) &&
          pe.course_ids.includes(courseId) &&
          !enrolledEmails.has(String(pe.email || "").trim().toLowerCase())
      )
      .map((pe: any) => ({
        id: pe.id,
        email: pe.email,
        durationDays: getPreEnrollmentDurationFallback(pe.email, pe.duration_days),
        createdAt: pe.created_at || new Date().toISOString(),
        grantedBy: pe.granted_by || null,
        note: pe.note || null,
      }));

    return {
      data: {
        course: {
          id: course.id,
          title: course.title,
          slug: course.slug,
          price_inr: Number(course.price_inr) || 0,
          is_free: Boolean(course.is_free),
        },
        registeredStudents,
        enrolledPeople,
        pendingPeople,
      },
    };
  } catch (err: any) {
    return { error: err?.message || "Failed to load course access list." };
  }
}

export type TagGrantItemResult = {
  email: string;
  hasAccount: boolean;
  status: "granted_emailed" | "granted_no_email" | "pending_signup" | "error";
  message: string;
};

/**
 * Grants access to a single course for multiple tag-entered emails:
 * - Existing account (Green): activates immediately with duration, notifies + emails student
 * - Unregistered email (Red): saves pre-enrollment with duration starting on signup
 */
export async function grantCourseAccessToTagEmails({
  courseId,
  emails,
  durationDays = null,
  utrOrRef,
  amountInr = 0,
  note,
}: {
  courseId: string;
  emails: string[];
  durationDays?: number | null;
  utrOrRef?: string;
  amountInr?: number;
  note?: string;
}): Promise<{
  success: boolean;
  error?: string;
  message?: string;
  results: TagGrantItemResult[];
}> {
  try {
    const { admin, user: adminUser } = await verifyAdmin();

    const cleanEmails = Array.from(
      new Set(
        (emails ?? [])
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean)
      )
    );

    if (cleanEmails.length === 0) {
      return {
        success: false,
        error: "Please enter at least one valid email address.",
        results: [],
      };
    }

    const { data: course, error: courseErr } = await admin
      .from("lms_courses")
      .select("id, title, slug, thumbnail_url, price_inr, is_free")
      .eq("id", courseId)
      .maybeSingle();

    if (courseErr || !course) {
      return { success: false, error: "Course not found.", results: [] };
    }

    const normalizedDuration =
      durationDays && Number.isFinite(Number(durationDays)) && Number(durationDays) > 0
        ? Math.round(Number(durationDays))
        : null;

    const [{ data: allProfiles }, authRes] = await Promise.all([
      admin.from("lms_profiles").select("id, full_name, email"),
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }).catch(() => ({ data: { users: [] } })),
    ]);

    const emailToAccount = new Map<string, { id: string; full_name: string | null; email: string }>();
    (allProfiles ?? []).forEach((p: any) => {
      if (p.email) {
        emailToAccount.set(String(p.email).toLowerCase().trim(), {
          id: p.id,
          full_name: p.full_name || null,
          email: p.email,
        });
      }
    });
    ((authRes as any)?.data?.users ?? []).forEach((u: any) => {
      if (u.email) {
        const key = String(u.email).toLowerCase().trim();
        if (!emailToAccount.has(key)) {
          emailToAccount.set(key, {
            id: u.id,
            full_name: u.user_metadata?.full_name || u.user_metadata?.name || null,
            email: u.email,
          });
        }
      }
    });

    const nowIso = new Date().toISOString();
    const durationLabel = formatDurationLabel(normalizedDuration);
    const results: TagGrantItemResult[] = [];

    for (const email of cleanEmails) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        results.push({
          email,
          hasAccount: false,
          status: "error",
          message: "Invalid email format",
        });
        continue;
      }

      const existing = emailToAccount.get(email);
      const defaultCoursePrice =
        Boolean((course as any).is_free) || !Number(course.price_inr)
          ? 0
          : Math.round(Number(course.price_inr));
      const cleanAmount =
        typeof amountInr === "number" && Number.isFinite(amountInr) && amountInr > 0
          ? Math.round(amountInr)
          : defaultCoursePrice;

      if (existing) {
        const expiresAt = calculateExpiresAt(normalizedDuration, nowIso);
        const upsertRes = await upsertEnrollmentsWithExpiry(admin, {
          userId: existing.id,
          courseIds: [course.id],
          enrolledAt: nowIso,
          expiresAt,
          amountByCourse: cleanAmount > 0 ? new Map([[course.id, cleanAmount]]) : undefined,
        });

        if (upsertRes.error) {
          results.push({
            email,
            hasAccount: true,
            status: "error",
            message: upsertRes.error,
          });
          continue;
        }

        await logManualGrantToPaymentRecords(admin, {
          userId: existing.id,
          courses: [{ id: course.id, title: course.title, durationDays: normalizedDuration }],
          utrNumber: utrOrRef,
          amountInr: cleanAmount,
          adminNote: note || utrOrRef || null,
          upiId: "Admin Grant",
          reviewedBy: adminUser.id,
          grantedAt: nowIso,
        });

        try {
          await createUserNotification(
            existing.id,
            "Course Access Granted 🎉",
            `You have been granted access to "${course.title}" (${durationLabel}). Open My Courses to start watching!`,
            `/learn/${course.slug}/main-video`
          );
        } catch {
          // ignore
        }

        const emailRes = await sendCourseAccessGrantedEmail({
          studentEmail: email,
          studentName: existing.full_name || email.split("@")[0],
          courses: [
            {
              id: course.id,
              title: course.title,
              slug: course.slug,
              thumbnail_url: course.thumbnail_url,
              durationLabel,
              expiresAt,
            },
          ],
          activatedAt: nowIso,
          isFromSignupClaim: false,
        }).catch(() => ({ success: false }));

        results.push({
          email,
          hasAccount: true,
          status: emailRes?.success ? "granted_emailed" : "granted_no_email",
          message: emailRes?.success
            ? `Active now (${durationLabel}) • Email sent & logged in Payments`
            : `Active now (${durationLabel}) • Email skipped • Logged in Payments`,
        });
      } else {
        const preRes = await upsertPreEnrollmentWithDuration(admin, {
          email,
          courseIds: [course.id],
          grantedBy: adminUser.email || "Admin",
          note: note || utrOrRef || `Course access: ${course.title}`,
          durationDays: normalizedDuration,
        });

        if (preRes.error) {
          results.push({
            email,
            hasAccount: false,
            status: "error",
            message: preRes.error,
          });
          continue;
        }

        savePreEnrollmentMetaFallback(email, {
          utrNumber: utrOrRef,
          amountInr: cleanAmount,
          note: note || `Course access: ${course.title}`,
        });

        const inviteRes = await sendCoursePreEnrollmentInviteEmail({
          studentEmail: email,
          courses: [
            {
              id: course.id,
              title: course.title,
              slug: course.slug,
              durationLabel,
            },
          ],
          note: utrOrRef?.trim() || note?.trim(),
        }).catch(() => ({ success: false }));

        results.push({
          email,
          hasAccount: false,
          status: "pending_signup",
          message: inviteRes?.success
            ? `No account yet — invite email sent (${durationLabel} starts on signup)`
            : `No account yet — saved (${durationLabel} starts on signup, invite email skipped)`,
        });
      }
    }

    revalidatePath("/admin/courses");
    revalidatePath("/admin/enrollments");
    revalidatePath("/admin/payments");
    revalidatePath("/admin/students");
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/courses");
    revalidatePath(`/courses/${course.slug}`);
    revalidateTag("courses");

    const grantedCount = results.filter(
      (r) => r.status === "granted_emailed" || r.status === "granted_no_email"
    ).length;
    const pendingCount = results.filter((r) => r.status === "pending_signup").length;

    return {
      success: grantedCount > 0 || pendingCount > 0,
      message: `Updated "${course.title}": ${grantedCount} activated immediately, ${pendingCount} waiting for signup.`,
      results,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || "Failed to grant course access.",
      results: [],
    };
  }
}

/**
 * Updates or extends an enrolled student's duration for a specific course starting from now.
 */
export async function updateCourseUserDuration({
  courseId,
  userId,
  durationDays,
}: {
  courseId: string;
  userId: string;
  durationDays: number | null;
}): Promise<{ success?: boolean; error?: string }> {
  try {
    const { admin } = await verifyAdmin();
    const normalized =
      durationDays && Number.isFinite(Number(durationDays)) && Number(durationDays) > 0
        ? Math.round(Number(durationDays))
        : null;

    const nowIso = new Date().toISOString();
    const expiresAt = calculateExpiresAt(normalized, nowIso);

    const res = await upsertEnrollmentsWithExpiry(admin, {
      userId,
      courseIds: [courseId],
      enrolledAt: nowIso,
      expiresAt,
    });

    if (res.error) return { error: res.error };

    revalidatePath("/admin/courses");
    revalidatePath("/admin/enrollments");
    revalidatePath("/admin/students");
    revalidatePath(`/admin/students/${userId}`);
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/courses");
    revalidateTag("courses");

    return { success: true };
  } catch (err: any) {
    return { error: err?.message || "Failed to update duration." };
  }
}

/**
 * Revokes a user's access to a specific course.
 */
export async function revokeCourseUserAccess({
  courseId,
  userId,
}: {
  courseId: string;
  userId: string;
}): Promise<{ success?: boolean; error?: string }> {
  try {
    const { admin } = await verifyAdmin();

    const { error } = await admin
      .from("lms_enrollments")
      .update({ status: "revoked" })
      .eq("user_id", userId)
      .eq("course_id", courseId);

    if (error) return { error: error.message };

    revalidatePath("/admin/courses");
    revalidatePath("/admin/enrollments");
    revalidatePath("/admin/students");
    revalidatePath(`/admin/students/${userId}`);
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/courses");
    revalidateTag("courses");

    return { success: true };
  } catch (err: any) {
    return { error: err?.message || "Failed to revoke course access." };
  }
}

/**
 * Removes a pending pre-enrollment entry for a specific course (or cancels the whole pre-enrollment if it only held this course).
 */
export async function removePendingCoursePreEnrollment({
  preEnrollmentId,
  courseId,
}: {
  preEnrollmentId: string;
  courseId: string;
}): Promise<{ success?: boolean; error?: string }> {
  try {
    const { admin } = await verifyAdmin();

    const { data: pre } = await admin
      .from("lms_pre_enrollments")
      .select("id, course_ids")
      .eq("id", preEnrollmentId)
      .maybeSingle();

    if (!pre) return { error: "Pre-enrollment not found." };

    const remaining = ((pre.course_ids ?? []) as string[]).filter((id) => id !== courseId);
    if (remaining.length === 0) {
      await admin
        .from("lms_pre_enrollments")
        .update({ status: "revoked" })
        .eq("id", preEnrollmentId);
    } else {
      await admin
        .from("lms_pre_enrollments")
        .update({ course_ids: remaining })
        .eq("id", preEnrollmentId);
    }

    revalidatePath("/admin/courses");
    revalidatePath("/admin/enrollments");
    revalidatePath("/admin/students");

    return { success: true };
  } catch (err: any) {
    return { error: err?.message || "Failed to remove pending email." };
  }
}

function generateTempPassword(length = 12): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

/**
 * Creates a confirmed Supabase account for a pending pre-enrollment email,
 * enrolls them immediately in the course(s), marks the pre-enrollment claimed,
 * and emails their login email + temporary password via Resend.
 */
export async function createAccountAndSendPasswordForPending({
  preEnrollmentId,
  email,
  courseId,
  durationDays,
}: {
  preEnrollmentId: string;
  email: string;
  courseId: string;
  durationDays: number | null;
}): Promise<{ success?: boolean; emailSent?: boolean; error?: string; message?: string }> {
  try {
    const { admin } = await verifyAdmin();
    const cleanEmail = email.trim().toLowerCase();
    const studentName = cleanEmail.split("@")[0];
    const tempPassword = generateTempPassword(12);

    // 1. Create confirmed Supabase Auth user (or reset password if account already exists for resend)
    let userId: string | null = null;
    const { data: created, error: createErr } = await admin.auth.admin.createUser({
      email: cleanEmail,
      password: tempPassword,
      email_confirm: true,
      user_metadata: { full_name: studentName, role: "student" },
    });

    if (created?.user) {
      userId = created.user.id;
    } else if (createErr?.message?.toLowerCase().includes("already")) {
      const { data: existingProf } = await admin
        .from("lms_profiles")
        .select("id")
        .eq("email", cleanEmail)
        .maybeSingle();

      if (existingProf?.id) {
        const existingUserId: string = existingProf.id;
        userId = existingUserId;
        const { error: updErr } = await admin.auth.admin.updateUserById(existingUserId, {
          password: tempPassword,
          email_confirm: true,
        });
        if (updErr) {
          return { error: updErr.message || "Failed to reset password for resend." };
        }
      } else {
        return { error: createErr?.message || "Account already exists." };
      }
    } else {
      return { error: createErr?.message || "Failed to create student account." };
    }

    // 2. Ensure lms_profiles row exists
    await admin.from("lms_profiles").upsert(
      {
        id: userId,
        email: cleanEmail,
        full_name: studentName,
        role: "student",
      },
      { onConflict: "id" }
    );

    // 3. Gather course details for enrollment & email
    const { data: course } = await admin
      .from("lms_courses")
      .select("id, title, slug, thumbnail_url")
      .eq("id", courseId)
      .maybeSingle();

    const nowIso = new Date().toISOString();
    const expiresAt = calculateExpiresAt(durationDays, nowIso);

    await upsertEnrollmentsWithExpiry(admin, {
      userId,
      courseIds: [courseId],
      enrolledAt: nowIso,
      expiresAt,
    });

    // 4. Mark pre-enrollment claimed for this course
    const { data: pre } = await admin
      .from("lms_pre_enrollments")
      .select("id, course_ids")
      .eq("id", preEnrollmentId)
      .maybeSingle();

    if (pre) {
      const remaining = ((pre.course_ids ?? []) as string[]).filter((id) => id !== courseId);
      if (remaining.length === 0) {
        await admin
          .from("lms_pre_enrollments")
          .update({ status: "claimed", claimed_by: userId, claimed_at: nowIso })
          .eq("id", preEnrollmentId);
      } else {
        await admin
          .from("lms_pre_enrollments")
          .update({ course_ids: remaining })
          .eq("id", preEnrollmentId);
      }
    }

    // 5. Email login credentials + temporary password to the student
    const emailRes = await sendStudentWelcomeCredentialsEmail({
      studentEmail: cleanEmail,
      studentName,
      password: tempPassword,
      courses: course
        ? [{ id: course.id, title: course.title, slug: course.slug }]
        : [],
    }).catch(() => ({ success: false }));

    revalidatePath("/admin/courses");
    revalidatePath("/admin/enrollments");
    revalidatePath("/admin/students");

    return {
      success: true,
      emailSent: Boolean(emailRes?.success),
      message: emailRes?.success
        ? `Account created & password emailed to ${cleanEmail}!`
        : `Account created & enrolled, but email could not be sent.`,
    };
  } catch (err: any) {
    return { error: err?.message || "Failed to create account and send password." };
  }
}
