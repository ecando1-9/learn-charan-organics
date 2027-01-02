"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getDefaultLmsRole } from "@/lib/supabase/profile";
import { createUserNotification } from "@/app/actions/notifications";
import {
  sendStudentWelcomeCredentialsEmail,
  sendCourseAccessGrantedEmail,
  sendCoursePreEnrollmentInviteEmail,
} from "@/lib/email";
import { sendCourseEnrollmentWhatsapp } from "@/lib/whatsapp";
import { getCourseWhatsappLinkFallback } from "@/lib/course-whatsapp";
import { generateRandomStudentPassword } from "@/lib/utils";
import {
  calculateExpiresAt,
  formatDurationLabel,
  logManualGrantToPaymentRecords,
  savePreEnrollmentMetaFallback,
  upsertEnrollmentsWithExpiry,
  upsertPreEnrollmentWithDuration,
} from "@/lib/enrollment-expiry";

async function verifyAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authErr,
  } = await supabase.auth.getUser();

  if (authErr || !user) throw new Error("Unauthorized: Please log in.");

  const isPrimary = getDefaultLmsRole(user.email) === "admin";
  if (!isPrimary) {
    const admin = createAdminClient();
    const { data: profile } = await admin
      .from("lms_profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    const role = profile?.role || user.user_metadata?.role;
    if (role !== "admin") {
      throw new Error("Admin privileges required.");
    }
  }

  const adminClient = createAdminClient();
  return { admin: adminClient, user };
}

export type GrantAccessParams = {
  emailOrUserId: string;
  courseIds: string[];
  durationDays?: number | null;
  utrNumber?: string;
  amountInr?: number;
  note?: string;
};

/**
 * Grants course access to an existing student OR schedules a pre-enrollment
 * for a new/unregistered email that automatically activates when the student signs up.
 * Access timestamp strictly starts on their account creation / claim date.
 */
export async function grantManualCourseAccess({
  emailOrUserId,
  courseIds,
  durationDays = null,
  utrNumber,
  amountInr = 0,
  note,
}: GrantAccessParams) {
  try {
    const { admin, user: adminUser } = await verifyAdmin();

    const target = emailOrUserId.trim();
    if (!target) {
      return { error: "Please enter a valid student email or select a student." };
    }

    if (!courseIds || courseIds.length === 0) {
      return { error: "Please select at least one course to grant access to." };
    }

    // 1. Fetch course details to retrieve titles and slugs for notifications
    const { data: courses } = await admin
      .from("lms_courses")
      .select("*")
      .in("id", courseIds);

    const validCourses = courses ?? [];
    if (validCourses.length === 0) {
      return { error: "Selected courses could not be found." };
    }

    const normalizedDuration =
      durationDays && Number.isFinite(Number(durationDays)) && Number(durationDays) > 0
        ? Math.round(Number(durationDays))
        : null;

    // 2. Determine if the target is an existing user (by profile ID or email)
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target);
    let matchedProfile: { id: string; full_name: string | null; email: string } | null = null;

    if (isUuid) {
      const { data: p } = await admin
        .from("lms_profiles")
        .select("id, full_name, email")
        .eq("id", target)
        .maybeSingle();
      if (p) matchedProfile = p;
    }

    if (!matchedProfile) {
      const { data: p } = await admin
        .from("lms_profiles")
        .select("id, full_name, email")
        .ilike("email", target)
        .maybeSingle();
      if (p) matchedProfile = p;
    }

    // Also check auth.users list if not in profiles yet
    if (!matchedProfile && target.includes("@")) {
      try {
        const { data: authData } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
        const foundAuthUser = authData.users.find(
          (u) => u.email?.toLowerCase() === target.toLowerCase()
        );
        if (foundAuthUser) {
          matchedProfile = {
            id: foundAuthUser.id,
            full_name: foundAuthUser.user_metadata?.full_name || foundAuthUser.user_metadata?.name || null,
            email: foundAuthUser.email || target,
          };
        }
      } catch (err) {
        console.warn("[grantManualCourseAccess] auth.users lookup notice:", err);
      }
    }

    // ══════════════════════════════════════════════════════════════
    // CASE A: EXISTING USER FOUND - GRANT IMMEDIATE ACCESS
    // ══════════════════════════════════════════════════════════════
    const cleanAmount =
      typeof amountInr === "number" && Number.isFinite(amountInr) && amountInr >= 0
        ? Math.round(amountInr)
        : 0;

    if (matchedProfile) {
      const userId = matchedProfile.id;
      const effectiveStartDate = new Date().toISOString();
      const expiresAt = calculateExpiresAt(normalizedDuration, effectiveStartDate);
      const perCourseAmount =
        cleanAmount > 0 && validCourses.length > 0 ? Math.round(cleanAmount / validCourses.length) : 0;
      const amountByCourse =
        perCourseAmount > 0
          ? new Map(validCourses.map((c) => [c.id, perCourseAmount]))
          : undefined;

      const upsertRes = await upsertEnrollmentsWithExpiry(admin, {
        userId,
        courseIds: validCourses.map((c) => c.id),
        enrolledAt: effectiveStartDate,
        expiresAt,
        amountByCourse,
      });

      if (upsertRes.error) {
        return { error: `Failed to create active enrollments: ${upsertRes.error}` };
      }

      await logManualGrantToPaymentRecords(admin, {
        userId,
        courses: validCourses.map((c) => ({
          id: c.id,
          title: c.title,
          durationDays: normalizedDuration,
        })),
        utrNumber,
        amountInr: cleanAmount,
        adminNote: note || utrNumber || null,
        upiId: "Admin Grant",
        reviewedBy: adminUser.id,
        grantedAt: effectiveStartDate,
      });

      const durationText = normalizedDuration
        ? ` Valid for ${formatDurationLabel(normalizedDuration)}.`
        : "";

      // Notify the user in-app for each course granted
      for (const course of validCourses) {
        await createUserNotification(
          userId,
          "Course Access Granted 🎉",
          `Admin has granted you access to "${course.title}".${durationText} Start watching the workshop lessons now!`,
          `/learn/${course.slug}/main-video`
        );
      }

      // Send email confirmation to the existing user (including WhatsApp group link if set)
      const coursesForNotify = validCourses.map((c: any) => ({
        id: c.id,
        title: c.title,
        slug: c.slug,
        durationLabel: formatDurationLabel(normalizedDuration),
        expiresAt,
        whatsappGroupLink: getCourseWhatsappLinkFallback(c.id, c.whatsapp_group_link ?? null),
        isUpcoming: c.availability_status === "upcoming",
      }));

      if (matchedProfile.email) {
        await sendCourseAccessGrantedEmail({
          studentEmail: matchedProfile.email,
          studentName: matchedProfile.full_name || matchedProfile.email.split("@")[0],
          courses: coursesForNotify,
          activatedAt: effectiveStartDate,
          isFromSignupClaim: false,
        }).catch(() => {});
      }

      // Send WhatsApp message if student has a saved mobile number
      try {
        const { data: authData } = await admin.auth.admin.getUserById(userId);
        const studentPhone =
          (authData?.user?.user_metadata?.phone as string) ||
          authData?.user?.phone ||
          null;
        if (studentPhone) {
          for (const c of coursesForNotify) {
            sendCourseEnrollmentWhatsapp({
              toPhone: studentPhone,
              studentName: matchedProfile.full_name || matchedProfile.email?.split("@")[0] || "Student",
              courseTitle: c.title,
              courseSlug: c.slug,
              amountPaid: perCourseAmount,
              accessDuration: c.durationLabel,
              whatsappGroupLink: c.whatsappGroupLink,
              isUpcoming: c.isUpcoming,
            }).catch(() => {});
          }
        }
      } catch {
        // ignore phone lookup notice
      }

      revalidatePath("/admin/enrollments");
      revalidatePath("/admin/payments");
      revalidatePath("/admin/students");
      revalidatePath(`/admin/students/${userId}`);
      revalidatePath("/dashboard");
      revalidatePath("/dashboard/courses");
      revalidateTag("courses");

      return {
        success: true,
        isNewUser: false,
        expiresAt,
        message: `Successfully granted ${formatDurationLabel(normalizedDuration)} to ${validCourses.length} course(s) for ${matchedProfile.full_name || matchedProfile.email}.`,
      };
    }

    // ══════════════════════════════════════════════════════════════
    // CASE B: UNREGISTERED / FUTURE USER - SCHEDULE PRE-ENROLLMENT
    // ══════════════════════════════════════════════════════════════
    const cleanEmail = target.toLowerCase();
    if (!cleanEmail.includes("@") || !cleanEmail.includes(".")) {
      return { error: "Please enter a valid email address (e.g. student@gmail.com)." };
    }

    const preRes = await upsertPreEnrollmentWithDuration(admin, {
      email: cleanEmail,
      courseIds: validCourses.map((c) => c.id),
      grantedBy: adminUser.email || "Admin",
      note: note || utrNumber || "Admin manual grant",
      durationDays: normalizedDuration,
    });

    if (preRes.error) {
      return { error: `Failed to save pre-enrollment: ${preRes.error}` };
    }

    savePreEnrollmentMetaFallback(cleanEmail, {
      utrNumber,
      amountInr: cleanAmount,
      note: note || "Admin manual grant",
    });

    const inviteRes = await sendCoursePreEnrollmentInviteEmail({
      studentEmail: cleanEmail,
      courses: validCourses.map((c) => ({
        id: c.id,
        title: c.title,
        slug: c.slug,
        durationLabel: formatDurationLabel(normalizedDuration),
      })),
      note: utrNumber?.trim() || note?.trim(),
    }).catch(() => ({ success: false }));

    revalidatePath("/admin/enrollments");
    revalidatePath("/admin/payments");
    revalidatePath("/admin/students");

    const durLabel = normalizedDuration
      ? ` (${formatDurationLabel(normalizedDuration)} starting on their signup date)`
      : " (Lifetime access)";

    return {
      success: true,
      isNewUser: true,
      message: `Pre-enrollment registered for ${cleanEmail}${durLabel}!${inviteRes?.success ? " Invitation email sent." : ""} When this student creates their account, access to ${validCourses.length} course(s) will activate automatically.`,
    };
  } catch (err: any) {
    console.error("[grantManualCourseAccess] Error:", err);
    return { error: err?.message || "Failed to grant course access." };
  }
}

export type BulkEmailGrantItemResult = {
  email: string;
  accountExists: boolean;
  status: "granted" | "pre_enrolled" | "error";
  message: string;
  expiresAt?: string | null;
};

export type BulkGrantByEmailsResult = {
  success: boolean;
  error?: string;
  message?: string;
  results: BulkEmailGrantItemResult[];
};

/**
 * Grants course access to multiple comma-separated emails at once.
 * - For existing accounts (green): unlocks immediately with optional expiration duration.
 * - For unregistered accounts (red): creates pre-enrollments whose duration countdown
 *   strictly begins on the day the user creates their account.
 */
export async function grantBulkCourseAccessByEmails({
  emails,
  courseIds,
  durationDays = null,
  utrNumber,
  amountInr = 0,
  note,
}: {
  emails: string[];
  courseIds: string[];
  durationDays?: number | null;
  utrNumber?: string;
  amountInr?: number;
  note?: string;
}): Promise<BulkGrantByEmailsResult> {
  try {
    const { admin, user: adminUser } = await verifyAdmin();

    const cleanEmails = Array.from(
      new Set(
        (emails || [])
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

    if (!courseIds || courseIds.length === 0) {
      return {
        success: false,
        error: "Please select at least one course to grant access to.",
        results: [],
      };
    }

    const { data: courses } = await admin
      .from("lms_courses")
      .select("*")
      .in("id", courseIds);

    const validCourses = courses ?? [];
    if (validCourses.length === 0) {
      return { success: false, error: "Selected courses could not be found.", results: [] };
    }

    const normalizedDuration =
      durationDays && Number.isFinite(Number(durationDays)) && Number(durationDays) > 0
        ? Math.round(Number(durationDays))
        : null;

    // Fetch existing profiles + auth users once to match all emails cleanly
    const [{ data: allProfiles }, authRes] = await Promise.all([
      admin.from("lms_profiles").select("id, full_name, email"),
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }).catch(() => ({ data: { users: [] } })),
    ]);

    const emailToAccount = new Map<string, { id: string; full_name: string | null; email: string; phone?: string | null }>();

    (allProfiles ?? []).forEach((p: any) => {
      if (p.email) {
        emailToAccount.set(String(p.email).toLowerCase().trim(), {
          id: p.id,
          full_name: p.full_name || null,
          email: p.email,
          phone: null,
        });
      }
    });

    ((authRes as any)?.data?.users ?? []).forEach((u: any) => {
      if (u.email) {
        const key = String(u.email).toLowerCase().trim();
        const authPhone = (u.user_metadata?.phone as string) || u.phone || null;
        if (!emailToAccount.has(key)) {
          emailToAccount.set(key, {
            id: u.id,
            full_name: u.user_metadata?.full_name || u.user_metadata?.name || null,
            email: u.email,
            phone: authPhone,
          });
        } else if (authPhone) {
          emailToAccount.get(key)!.phone = authPhone;
        }
      }
    });

    const effectiveStartDate = new Date().toISOString();
    const validCourseIds = validCourses.map((c) => c.id);
    const results: BulkEmailGrantItemResult[] = [];

    for (const email of cleanEmails) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        results.push({
          email,
          accountExists: false,
          status: "error",
          message: "Invalid email format",
        });
        continue;
      }

      const existing = emailToAccount.get(email);
      const cleanAmount =
        typeof amountInr === "number" && Number.isFinite(amountInr) && amountInr >= 0
          ? Math.round(amountInr)
          : 0;
      const perCourseAmount =
        cleanAmount > 0 && validCourseIds.length > 0 ? Math.round(cleanAmount / validCourseIds.length) : 0;
      const amountByCourse =
        perCourseAmount > 0
          ? new Map(validCourseIds.map((id) => [id, perCourseAmount]))
          : undefined;

      if (existing) {
        const expiresAt = calculateExpiresAt(normalizedDuration, effectiveStartDate);
        const upsertRes = await upsertEnrollmentsWithExpiry(admin, {
          userId: existing.id,
          courseIds: validCourseIds,
          enrolledAt: effectiveStartDate,
          expiresAt,
          amountByCourse,
        });

        if (upsertRes.error) {
          results.push({
            email,
            accountExists: true,
            status: "error",
            message: upsertRes.error,
          });
          continue;
        }

        await logManualGrantToPaymentRecords(admin, {
          userId: existing.id,
          courses: validCourses.map((c) => ({
            id: c.id,
            title: c.title,
            durationDays: normalizedDuration,
          })),
          utrNumber,
          amountInr: cleanAmount,
          adminNote: note || utrNumber || null,
          upiId: "Admin Grant",
          reviewedBy: adminUser.id,
          grantedAt: effectiveStartDate,
        });

        const durationText = normalizedDuration
          ? ` Valid for ${formatDurationLabel(normalizedDuration)}.`
          : "";

        for (const course of validCourses) {
          try {
            await createUserNotification(
              existing.id,
              "Course Access Granted 🎉",
              `Admin has granted you access to "${course.title}".${durationText} Start watching the workshop lessons now!`,
              `/learn/${course.slug}/main-video`
            );
          } catch {
            // ignore notification error
          }
        }

        const bulkCoursesForNotify = validCourses.map((c: any) => ({
          id: c.id,
          title: c.title,
          slug: c.slug,
          durationLabel: formatDurationLabel(normalizedDuration),
          expiresAt,
          whatsappGroupLink: getCourseWhatsappLinkFallback(c.id, c.whatsapp_group_link ?? null),
          isUpcoming: c.availability_status === "upcoming",
        }));

        const emailSendRes = await sendCourseAccessGrantedEmail({
          studentEmail: email,
          studentName: existing.full_name || email.split("@")[0],
          courses: bulkCoursesForNotify,
          activatedAt: effectiveStartDate,
          isFromSignupClaim: false,
        }).catch(() => ({ success: false }));

        if (existing.phone) {
          for (const c of bulkCoursesForNotify) {
            sendCourseEnrollmentWhatsapp({
              toPhone: existing.phone,
              studentName: existing.full_name || email.split("@")[0],
              courseTitle: c.title,
              courseSlug: c.slug,
              amountPaid: perCourseAmount,
              accessDuration: c.durationLabel,
              whatsappGroupLink: c.whatsappGroupLink,
              isUpcoming: c.isUpcoming,
            }).catch(() => {});
          }
        }

        results.push({
          email,
          accountExists: true,
          status: "granted",
          expiresAt,
          message: `Account found — ${validCourses.length} course(s) unlocked immediately (${formatDurationLabel(normalizedDuration)})${emailSendRes?.success ? " • Email sent" : ""}.`,
        });
      } else {
        // Auto-create student account with generated password and send welcome credentials email
        const finalPassword = generateRandomStudentPassword();
        const studentName = email.split("@")[0];
        const expiresAt = calculateExpiresAt(normalizedDuration, effectiveStartDate);

        const { data: createdUser, error: createError } = await admin.auth.admin.createUser({
          email,
          password: finalPassword,
          email_confirm: true,
          user_metadata: {
            full_name: studentName,
            name: studentName,
          },
        });

        if (createError || !createdUser?.user) {
          results.push({
            email,
            accountExists: false,
            status: "error",
            message: `Failed to create account: ${createError?.message || "Unknown error"}`,
          });
          continue;
        }

        const newUserId = createdUser.user.id;

        await admin.from("lms_profiles").upsert(
          {
            id: newUserId,
            email,
            full_name: studentName,
            role: getDefaultLmsRole(email),
          },
          { onConflict: "id" }
        );

        const upsertRes = await upsertEnrollmentsWithExpiry(admin, {
          userId: newUserId,
          courseIds: validCourseIds,
          enrolledAt: effectiveStartDate,
          expiresAt,
          amountByCourse,
        });

        if (upsertRes.error) {
          results.push({
            email,
            accountExists: true,
            status: "error",
            message: `Account created, but enrollment failed: ${upsertRes.error}`,
          });
          continue;
        }

        await logManualGrantToPaymentRecords(admin, {
          userId: newUserId,
          courses: validCourses.map((c) => ({
            id: c.id,
            title: c.title,
            durationDays: normalizedDuration,
          })),
          utrNumber,
          amountInr: cleanAmount,
          adminNote: note || utrNumber || "Admin manual bulk grant (auto-created)",
          upiId: "Admin Grant",
          reviewedBy: adminUser.id,
          grantedAt: effectiveStartDate,
        });

        const durationText = normalizedDuration
          ? ` Valid for ${formatDurationLabel(normalizedDuration)}.`
          : "";

        for (const course of validCourses) {
          try {
            await createUserNotification(
              newUserId,
              "Welcome to Charan Organics Academy! 🎉",
              `Your account has been created with access to "${course.title}".${durationText} Start watching the workshop lessons now!`,
              `/learn/${course.slug}/main-video`
            );
          } catch {
            // ignore notification error
          }
        }

        await admin.from("lms_pre_enrollments").delete().ilike("email", email);

        const appUrl =
          process.env.NEXT_PUBLIC_APP_URL ||
          (process.env.NODE_ENV === "development"
            ? "http://localhost:3000"
            : "https://learn.charanorganics.com");

        const welcomeEmailRes = await sendStudentWelcomeCredentialsEmail({
          studentEmail: email,
          studentName,
          password: finalPassword,
          courses: validCourses.map((c) => ({
            id: c.id,
            title: c.title,
            slug: c.slug,
          })),
          appUrl,
          adminNote: note || utrNumber,
        }).catch(() => ({ success: false }));

        results.push({
          email,
          accountExists: true,
          status: "granted",
          expiresAt,
          message: welcomeEmailRes?.success
            ? `Account auto-created, ${validCourses.length} course(s) unlocked & welcome email with login credentials sent (${formatDurationLabel(normalizedDuration)}).`
            : `Account auto-created & ${validCourses.length} course(s) unlocked (${formatDurationLabel(normalizedDuration)}) • Welcome email failed or skipped.`,
        });
      }
    }

    revalidatePath("/admin/enrollments");
    revalidatePath("/admin/payments");
    revalidatePath("/admin/students");
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/courses");
    revalidateTag("courses");

    const grantedCount = results.filter((r) => r.status === "granted").length;
    const preCount = results.filter((r) => r.status === "pre_enrolled").length;
    const errCount = results.filter((r) => r.status === "error").length;

    return {
      success: grantedCount > 0 || preCount > 0,
      message: `Processed ${cleanEmails.length} email(s): ${grantedCount} immediate access granted, ${preCount} pre-enrolled for signup${errCount ? `, ${errCount} failed` : ""}.`,
      results,
    };
  } catch (err: any) {
    console.error("[grantBulkCourseAccessByEmails] Error:", err);
    return {
      success: false,
      error: err?.message || "Failed to process bulk email course access.",
      results: [],
    };
  }
}

/**
 * Returns all pending pre-enrollments (unregistered students with pending access)
 */
export async function getPendingPreEnrollments() {
  try {
    const { admin } = await verifyAdmin();
    const { data, error } = await admin
      .from("lms_pre_enrollments")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) return [];
    return data ?? [];
  } catch {
    return [];
  }
}

/**
 * Revokes or cancels a pending pre-enrollment before the user registers
 */
export async function revokePreEnrollment(id: string) {
  try {
    const { admin } = await verifyAdmin();
    const { error } = await admin
      .from("lms_pre_enrollments")
      .update({ status: "revoked" })
      .eq("id", id);

    if (error) return { error: error.message };
    revalidatePath("/admin/enrollments");
    revalidatePath("/admin/students");
    return { success: true };
  } catch (err: any) {
    return { error: err?.message || "Failed to revoke pre-enrollment." };
  }
}

export type CreateStudentAccountParams = {
  email: string;
  fullName?: string;
  password?: string;
  courseIds?: string[];
  durationDays?: number | null;
  sendEmail?: boolean;
  utrNumber?: string;
  amountInr?: number;
  note?: string;
};

export type CreatedStudentResult = {
  success: boolean;
  error?: string;
  message?: string;
  isExistingUser?: boolean;
  emailSent?: boolean;
  emailError?: string | null;
  credentials?: {
    id: string;
    email: string;
    fullName: string;
    password: string;
    loginUrl: string;
    durationDays?: number | null;
    expiresAt?: string | null;
    courses: { id: string; title: string; slug?: string }[];
  };
};

/**
 * Creates a student account directly in Supabase Auth, adds them to lms_profiles,
 * grants any selected course enrollments immediately (with optional duration),
 * and sends the credentials via Resend email while also returning them to display in the admin panel.
 */
export async function createStudentAccountWithCredentials({
  email,
  fullName,
  password,
  courseIds = [],
  durationDays = null,
  sendEmail = true,
  utrNumber,
  amountInr = 0,
  note,
}: CreateStudentAccountParams): Promise<CreatedStudentResult> {
  try {
    const { admin, user: adminUser } = await verifyAdmin();

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes("@") || !cleanEmail.includes(".")) {
      return { success: false, error: "Please enter a valid student email address." };
    }

    const cleanFullName = (fullName || "").trim();
    const finalPassword =
      password && password.trim().length >= 6
        ? password.trim()
        : generateRandomStudentPassword();

    const normalizedDuration =
      durationDays && Number.isFinite(Number(durationDays)) && Number(durationDays) > 0
        ? Math.round(Number(durationDays))
        : null;

    let userId: string | null = null;
    let isExistingUser = false;

    // 1. Attempt to create the user directly in Supabase Auth
    const { data: createdUser, error: createError } = await admin.auth.admin.createUser({
      email: cleanEmail,
      password: finalPassword,
      email_confirm: true,
      user_metadata: {
        full_name: cleanFullName || undefined,
        name: cleanFullName || undefined,
      },
    });

    if (createdUser?.user) {
      userId = createdUser.user.id;
    } else if (createError) {
      // If user already exists in auth, find their user ID and update password
      const isAlreadyRegistered =
        createError.message?.toLowerCase().includes("already") ||
        (createError as any).status === 422;

      if (isAlreadyRegistered) {
        const { data: listData } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
        const existingAuth = (listData?.users ?? []).find(
          (u) => u.email?.toLowerCase() === cleanEmail
        );

        if (existingAuth) {
          userId = existingAuth.id;
          isExistingUser = true;

          // Update password and metadata
          await admin.auth.admin.updateUserById(userId, {
            password: finalPassword,
            email_confirm: true,
            user_metadata: {
              ...(existingAuth.user_metadata || {}),
              full_name: cleanFullName || existingAuth.user_metadata?.full_name,
            },
          });
        } else {
          return {
            success: false,
            error: `User exists but could not retrieve ID: ${createError.message}`,
          };
        }
      } else {
        return {
          success: false,
          error: `Failed to create student account: ${createError.message}`,
        };
      }
    }

    if (!userId) {
      return { success: false, error: "Unable to establish student account ID." };
    }

    // 2. Upsert profile in lms_profiles without downgrading an existing admin role
    const { data: existingProf } = await admin
      .from("lms_profiles")
      .select("role")
      .eq("id", userId)
      .maybeSingle();

    const preservedRole = existingProf?.role || getDefaultLmsRole(cleanEmail);

    const { error: profileErr } = await admin.from("lms_profiles").upsert(
      {
        id: userId,
        email: cleanEmail,
        full_name: cleanFullName || undefined,
        role: preservedRole,
      },
      { onConflict: "id" }
    );

    if (profileErr) {
      console.warn("[createStudentAccount] lms_profiles notice:", profileErr.message);
    }

    // 3. Grant Course Access (if courses selected)
    const validCourses: { id: string; title: string; slug: string }[] = [];
    const effectiveStartDate = new Date().toISOString();
    const expiresAt = calculateExpiresAt(normalizedDuration, effectiveStartDate);

    if (courseIds && courseIds.length > 0) {
      const { data: courses } = await admin
        .from("lms_courses")
        .select("id, title, slug")
        .in("id", courseIds);

      if (courses && courses.length > 0) {
        courses.forEach((c: any) => validCourses.push(c));
        const cleanAmount =
          typeof amountInr === "number" && Number.isFinite(amountInr) && amountInr >= 0
            ? Math.round(amountInr)
            : 0;
        const perCourseAmount =
          cleanAmount > 0 ? Math.round(cleanAmount / validCourses.length) : 0;
        const amountByCourse =
          perCourseAmount > 0
            ? new Map(validCourses.map((c) => [c.id, perCourseAmount]))
            : undefined;

        await upsertEnrollmentsWithExpiry(admin, {
          userId,
          courseIds: validCourses.map((c) => c.id),
          enrolledAt: effectiveStartDate,
          expiresAt,
          amountByCourse,
        });

        await logManualGrantToPaymentRecords(admin, {
          userId,
          courses: validCourses.map((c) => ({
            id: c.id,
            title: c.title,
            durationDays: normalizedDuration,
          })),
          utrNumber,
          amountInr: cleanAmount,
          adminNote: note || utrNumber || null,
          upiId: "Admin Grant",
          reviewedBy: adminUser.id,
          grantedAt: effectiveStartDate,
        });

        const durationText = normalizedDuration
          ? ` Valid for ${formatDurationLabel(normalizedDuration)}.`
          : "";

        // Create in-app notifications
        for (const c of validCourses) {
          await createUserNotification(
            userId,
            "Welcome to Charan Organics Academy! 🎉",
            `Your account has been set up with access to "${c.title}".${durationText} Start watching the formulation lessons now!`,
            `/learn/${c.slug}/main-video`
          );
        }
      }

      // Clean up any pending pre-enrollment for this email
      await admin.from("lms_pre_enrollments").delete().ilike("email", cleanEmail);
    }

    // 4. Send Email via Resend if requested
    let emailSent = false;
    let emailError: string | null = null;
    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      (process.env.NODE_ENV === "development" ? "http://localhost:3000" : "https://learn.charanorganics.com");

    if (sendEmail) {
      const emailRes = await sendStudentWelcomeCredentialsEmail({
        studentEmail: cleanEmail,
        studentName: cleanFullName,
        password: finalPassword,
        courses: validCourses,
        appUrl,
        adminNote: note,
      });

      emailSent = Boolean(emailRes.success);
      if (!emailRes.success) {
        emailError = emailRes.error || "Email delivery failed or skipped.";
      }
    }

    revalidatePath("/admin/students");
    revalidatePath("/admin/enrollments");
    revalidatePath("/admin/payments");
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/courses");
    revalidateTag("courses");

    return {
      success: true,
      isExistingUser,
      emailSent,
      emailError,
      message: isExistingUser
        ? `Existing student updated! New password set and credentials sent to ${cleanEmail}.`
        : `Student account successfully created for ${cleanEmail}!`,
      credentials: {
        id: userId,
        email: cleanEmail,
        fullName: cleanFullName,
        password: finalPassword,
        loginUrl: `${appUrl}/login`,
        durationDays: normalizedDuration,
        expiresAt: validCourses.length > 0 ? expiresAt : null,
        courses: validCourses,
      },
    };
  } catch (err: any) {
    console.error("[createStudentAccountWithCredentials] Error:", err);
    return {
      success: false,
      error: err?.message || "An unexpected error occurred while creating the student account.",
    };
  }
}
