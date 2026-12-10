"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getDefaultLmsRole } from "@/lib/supabase/profile";
import {
  getAdminNotificationSettings,
  getAdminNotificationEmails,
  saveAdminNotificationSettings,
  type AdminNotificationSettings,
} from "@/lib/admin-settings";
import { sendAdminCourseAccessRequestEmail } from "@/lib/email";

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

  return { user };
}

export async function fetchAdminNotificationSettings(): Promise<AdminNotificationSettings> {
  try {
    return await getAdminNotificationSettings();
  } catch (err: any) {
    console.warn("[fetchAdminNotificationSettings] Warning:", err);
    return {
      notificationEmails: "ecanconnect@gmail.com",
      emailOnCourseRequest: true,
      emailOnReviewSubmit: false,
      updatedAt: new Date().toISOString(),
    };
  }
}

export async function updateAdminNotificationEmails({
  notificationEmails,
  emailOnCourseRequest = true,
}: {
  notificationEmails: string;
  emailOnCourseRequest?: boolean;
}) {
  try {
    const { user } = await verifyAdmin();

    const cleanEmails = notificationEmails
      .split(/[,\n;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e.includes("@") && e.includes("."));

    if (cleanEmails.length === 0) {
      return {
        error: "Please enter at least one valid email address (e.g. ecanconnect@gmail.com).",
      };
    }

    const formattedString = cleanEmails.join(", ");

    const res = await saveAdminNotificationSettings(
      {
        notificationEmails: formattedString,
        emailOnCourseRequest,
      },
      user.email || "Admin"
    );

    if (!res.success) {
      return { error: res.error || "Failed to update notification emails." };
    }

    revalidatePath("/admin/enrollments");
    revalidatePath("/admin/settings");
    revalidatePath("/admin");

    return {
      success: true,
      message: `Admin notification email(s) updated to: ${formattedString}`,
      emails: formattedString,
    };
  } catch (err: any) {
    return { error: err?.message || "Failed to save settings." };
  }
}

export async function sendTestAdminNotificationAction() {
  try {
    const { user } = await verifyAdmin();
    const recipients = await getAdminNotificationEmails();

    if (recipients.length === 0) {
      return { error: "No admin notification emails configured." };
    }

    const res = await sendAdminCourseAccessRequestEmail({
      adminEmails: recipients,
      studentName: "Test Student (Verification)",
      studentEmail: "test.student@example.com",
      courseTitles: "Fragrance Soaps & Soap Base Making (Test Request)",
      amount: 1499,
      utrNumber: "UPI-TEST-123456",
      requestId: "test-req-" + Date.now().toString(36),
    });

    if (!res.success) {
      return { error: res.error || "Failed to send test email." };
    }

    return {
      success: true,
      message: `Test alert successfully delivered to ${recipients.join(", ")}! Check your inbox.`,
    };
  } catch (err: any) {
    return { error: err?.message || "Failed to send test notification." };
  }
}
