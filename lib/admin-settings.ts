import fs from "fs";
import path from "path";
import { createAdminClient } from "@/lib/supabase/admin";

export interface AdminNotificationSettings {
  notificationEmails: string;
  emailOnCourseRequest: boolean;
  emailOnReviewSubmit?: boolean;
  updatedAt: string;
  updatedBy?: string | null;
}

const SETTINGS_FILE_PATH = path.join(process.cwd(), "data", "admin-settings.json");

const DEFAULT_EMAILS = (
  process.env.ADMIN_NOTIFICATION_EMAILS ||
  process.env.ADMIN_EMAILS ||
  "ecanconnect@gmail.com"
)
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean)
  .join(", ");

function parseSettingsPayload(val: any): AdminNotificationSettings | null {
  if (!val || typeof val !== "object" || !val.notificationEmails) return null;
  const cleaned = String(val.notificationEmails).trim();
  if (!cleaned) return null;
  return {
    notificationEmails: cleaned,
    emailOnCourseRequest: val.emailOnCourseRequest !== false,
    emailOnReviewSubmit: Boolean(val.emailOnReviewSubmit),
    updatedAt: val.updatedAt || new Date().toISOString(),
    updatedBy: val.updatedBy || null,
  };
}

/**
 * Reads admin notification settings with fallback chain:
 * 1. Supabase `app_settings` (`lms_admin_notification_settings` - live DB table)
 * 2. Supabase `lms_settings` (`admin_notification_settings` - if migrated)
 * 3. Persistent local file `data/admin-settings.json`
 * 4. Environment variables / default (`ecanconnect@gmail.com`)
 */
export async function getAdminNotificationSettings(): Promise<AdminNotificationSettings> {
  // 1. Try Supabase app_settings table (live DB table)
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("app_settings")
      .select("value")
      .eq("key", "lms_admin_notification_settings")
      .maybeSingle();

    if (!error && data?.value) {
      const parsed = parseSettingsPayload(data.value);
      if (parsed) return parsed;
    }
  } catch {
    // Ignore DB lookup issue and fall through
  }

  // 2. Try Supabase lms_settings table (if migrated)
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("lms_settings")
      .select("value")
      .eq("key", "admin_notification_settings")
      .maybeSingle();

    if (!error && data?.value) {
      const parsed = parseSettingsPayload(data.value);
      if (parsed) return parsed;
    }
  } catch {
    // Ignore error if table not yet migrated
  }

  // 3. Try persistent local JSON file
  try {
    if (fs.existsSync(SETTINGS_FILE_PATH)) {
      const raw = fs.readFileSync(SETTINGS_FILE_PATH, "utf8");
      const parsed = parseSettingsPayload(JSON.parse(raw));
      if (parsed) return parsed;
    }
  } catch {
    // Ignore file read error
  }

  // 4. Fallback to default email
  return {
    notificationEmails: DEFAULT_EMAILS,
    emailOnCourseRequest: true,
    emailOnReviewSubmit: false,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Returns an array of clean recipient email addresses for admin notifications.
 */
export async function getAdminNotificationEmails(): Promise<string[]> {
  const settings = await getAdminNotificationSettings();
  const emails = settings.notificationEmails
    .split(/[,\n;]+/)
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes("@") && e.includes("."));

  if (emails.length === 0) {
    return DEFAULT_EMAILS.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  }

  return Array.from(new Set(emails));
}

/**
 * Saves admin notification settings to both local JSON storage and Supabase database.
 */
export async function saveAdminNotificationSettings(
  params: Partial<AdminNotificationSettings>,
  updatedByEmail?: string
): Promise<{ success: boolean; message?: string; error?: string }> {
  try {
    const current = await getAdminNotificationSettings();
    const updated: AdminNotificationSettings = {
      ...current,
      ...params,
      notificationEmails: (params.notificationEmails ?? current.notificationEmails).trim(),
      emailOnCourseRequest: params.emailOnCourseRequest !== undefined ? params.emailOnCourseRequest : current.emailOnCourseRequest,
      updatedAt: new Date().toISOString(),
      updatedBy: updatedByEmail || current.updatedBy,
    };

    // 1. Save to local data/admin-settings.json
    try {
      const dir = path.dirname(SETTINGS_FILE_PATH);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(SETTINGS_FILE_PATH, JSON.stringify(updated, null, 2), "utf8");
    } catch (fsErr: any) {
      console.warn("[saveAdminNotificationSettings] local file write warning:", fsErr?.message);
    }

    // 2. Save to Supabase app_settings table (live DB table)
    try {
      const admin = createAdminClient();
      await admin.from("app_settings").upsert(
        {
          key: "lms_admin_notification_settings",
          value: updated,
          description: "Dynamic admin email(s) notified when students request course access",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "key" }
      );
    } catch {
      // Safe fallback to local JSON store
    }

    // 3. Save to Supabase lms_settings table (if migrated)
    try {
      const admin = createAdminClient();
      await admin.from("lms_settings").upsert(
        {
          key: "admin_notification_settings",
          value: updated,
          updated_at: new Date().toISOString(),
          updated_by: updatedByEmail || "Admin",
        },
        { onConflict: "key" }
      );
    } catch {
      // Table might not exist yet; safe to ignore
    }

    return {
      success: true,
      message: "Admin notification email updated successfully!",
    };
  } catch (err: any) {
    console.error("[saveAdminNotificationSettings] Error:", err);
    return {
      success: false,
      error: err?.message || "Failed to save admin notification settings.",
    };
  }
}
