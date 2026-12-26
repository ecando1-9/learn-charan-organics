/**
 * Meta WhatsApp Business Cloud API integration for Charan Organics Academy.
 *
 * Uses ONE single Telugu (`te`) WhatsApp template containing:
 *   - Student Name        {{1}}
 *   - Course Name         {{2}}
 *   - Amount Paid         {{3}}
 *   - Access Duration     {{4}}
 *   - Course Access Link  {{5}}  (direct course dashboard/player URL)
 *   - WhatsApp Group Link {{6}}  (dynamically taken from the course entered by Admin)
 *   - Button 0 (Dynamic URL): https://learn.charanorganics.com/{{1}}
 *   - Button 1 (Dynamic URL): https://chat.whatsapp.com/{{1}}
 *
 * Required env vars (.env.local & Vercel):
 *   WHATSAPP_CLOUD_ACCESS_TOKEN=...
 *   WHATSAPP_PHONE_NUMBER_ID=...
 * Optional env vars:
 *   WHATSAPP_TEMPLATE_NAME=course_access_with_group_te
 *   WHATSAPP_TEMPLATE_LANG=te
 *   WHATSAPP_DEFAULT_GROUP_LINK=https://chat.whatsapp.com/...
 */

import { PAYMENT_CONFIG } from "@/lib/payment-config";

export const DEFAULT_WA_TEMPLATE_NAME = "course_access_with_group_te";
export const DEFAULT_WA_TEMPLATE_LANG = "te";
export const DEFAULT_WA_ADMIN_TEMPLATE_NAME = "charan_admin_course_enrolled_te";
export const DEFAULT_WA_ADMIN_TEMPLATE_LANG = "te";

export function getWhatsappCloudConfig() {
  const enabledFlag = (process.env.WHATSAPP_ENABLED ?? "true").trim().toLowerCase();
  const isEnabled = enabledFlag !== "false" && enabledFlag !== "0";

  const token = (
    process.env.WHATSAPP_TOKEN ||
    process.env.WHATSAPP_CLOUD_ACCESS_TOKEN ||
    process.env.WHATSAPP_ACCESS_TOKEN ||
    process.env.META_WHATSAPP_TOKEN ||
    ""
  ).trim();

  const phoneNumberId = (
    process.env.WHATSAPP_PHONE_NUMBER_ID ||
    process.env.META_WHATSAPP_PHONE_NUMBER_ID ||
    ""
  ).trim();

  const apiVersion = (
    process.env.META_GRAPH_API_VERSION || "v21.0"
  ).trim();

  const templateName = (
    process.env.WHATSAPP_TEMPLATE_NAME ||
    process.env.WHATSAPP_TEMPLATE_COURSE_WITH_GROUP ||
    DEFAULT_WA_TEMPLATE_NAME
  ).trim();

  const languageCode = (
    process.env.WHATSAPP_TEMPLATE_LANG ||
    DEFAULT_WA_TEMPLATE_LANG
  ).trim();

  const adminTemplateName = (
    process.env.WHATSAPP_ADMIN_TEMPLATE_NAME ||
    DEFAULT_WA_ADMIN_TEMPLATE_NAME
  ).trim();

  const adminLanguageCode = (
    process.env.WHATSAPP_ADMIN_TEMPLATE_LANG ||
    DEFAULT_WA_ADMIN_TEMPLATE_LANG
  ).trim();

  const defaultGroupLink = (
    process.env.WHATSAPP_DEFAULT_GROUP_LINK || ""
  ).trim();

  const siteBaseUrl = (
    process.env.APP_BASE_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "https://learn.charanorganics.com"
  )
    .trim()
    .replace(/\/$/, "");

  return {
    configured: Boolean(isEnabled && token && phoneNumberId),
    enabled: isEnabled,
    token,
    phoneNumberId,
    apiVersion,
    templateName,
    languageCode,
    adminTemplateName,
    adminLanguageCode,
    defaultGroupLink,
    siteBaseUrl,
  };
}

/**
 * Normalizes a phone number into digits-only E.164 format for Meta WhatsApp API.
 * Defaults 10-digit Indian numbers to country code `91`.
 */
export function normalizeWhatsappPhone(raw?: string | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

/**
 * Extracts the invite code suffix from `https://chat.whatsapp.com/<CODE>`
 * for Meta's dynamic URL button (`https://chat.whatsapp.com/{{1}}`).
 */
export function extractWhatsappInviteCode(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  const match = trimmed.match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/i);
  return match?.[1] || null;
}

function formatAmountForWhatsapp(amount?: number | null): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num) || num <= 0) {
    return "₹0 (Admin Access)";
  }
  return `₹${Math.round(num).toLocaleString("en-IN")}`;
}

export type SendCourseWhatsappParams = {
  toPhone?: string | null;
  studentName?: string | null;
  courseTitle: string;
  courseSlug?: string | null;
  amountPaid?: number | null;
  accessDuration?: string | null;
  whatsappGroupLink?: string | null;
  isUpcoming?: boolean;
};

export async function sendCourseEnrollmentWhatsapp(
  params: SendCourseWhatsappParams
): Promise<{ success: boolean; skipped?: boolean; reason?: string; messageId?: string }> {
  const cfg = getWhatsappCloudConfig();
  if (!cfg.configured) {
    return {
      success: false,
      skipped: true,
      reason: !cfg.enabled
        ? "WHATSAPP_ENABLED is set to false."
        : "WHATSAPP_TOKEN or WHATSAPP_PHONE_NUMBER_ID not configured.",
    };
  }

  const normalizedPhone = normalizeWhatsappPhone(params.toPhone);
  if (!normalizedPhone) {
    return {
      success: false,
      skipped: true,
      reason: "No valid student mobile number available.",
    };
  }

  const safeName = (params.studentName || "Student")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  const safeCourse = (params.courseTitle || "Charan Organics Course")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  const safeAmount = formatAmountForWhatsapp(params.amountPaid);
  const safeDuration = (params.accessDuration || "Lifetime Access")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);

  // Direct course URL path for Button 0 (open course/player or upcoming overview)
  const coursePath = params.courseSlug
    ? params.isUpcoming
      ? `courses/${params.courseSlug}`
      : `learn/${params.courseSlug}/main-video`
    : "dashboard/courses";

  const components: any[] = [
    {
      type: "body",
      parameters: [
        { type: "text", text: safeName },     // {{1}} Student Name
        { type: "text", text: safeCourse },   // {{2}} Course Name
        { type: "text", text: safeAmount },   // {{3}} Amount Paid
        { type: "text", text: safeDuration }, // {{4}} Access Duration / Months
      ],
    },
    {
      type: "button",
      sub_type: "url",
      index: "0",
      parameters: [{ type: "text", text: coursePath }],
    },
    {
      type: "button",
      sub_type: "url",
      index: "1",
      // Meta blocks direct chat.whatsapp.com URLs in template buttons,
      // so we route via our own domain redirect that dynamically fetches the course group link.
      parameters: [
        {
          type: "text",
          text: params.courseSlug
            ? `go/whatsapp/${encodeURIComponent(params.courseSlug)}`
            : "dashboard/courses",
        },
      ],
    },
  ];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(
      `https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: normalizedPhone,
          type: "template",
          template: {
            name: cfg.templateName,
            language: { code: cfg.languageCode },
            components,
          },
        }),
        signal: controller.signal,
        cache: "no-store",
      }
    );

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg =
        data?.error?.message || `WhatsApp Cloud API failed (HTTP ${res.status})`;
      console.warn("[WhatsApp Cloud API] Send warning:", errMsg);
      return { success: false, reason: errMsg };
    }

    const messageId = data?.messages?.[0]?.id;
    return { success: true, messageId };
  } catch (err: any) {
    console.warn("[WhatsApp Cloud API] Exception:", err?.message || err);
    return { success: false, reason: err?.message || "Network error" };
  } finally {
    clearTimeout(timeout);
  }
}

export type SendAdminEnrollmentWhatsappParams = {
  adminPhones: string[];
  studentName?: string | null;
  studentContact?: string | null;
  courseTitles: string;
  amountPaid?: number | null;
  accessDuration?: string | null;
  orderRef?: string | null;
};

/**
 * Sends an instant WhatsApp purchase/enrollment alert to all configured admin numbers
 * using the dedicated Meta Utility template (`WHATSAPP_ADMIN_TEMPLATE_NAME`).
 */
export async function sendAdminEnrollmentWhatsapp(
  params: SendAdminEnrollmentWhatsappParams
): Promise<{
  success: boolean;
  skipped?: boolean;
  reason?: string;
  sentCount: number;
  total: number;
}> {
  const cfg = getWhatsappCloudConfig();
  if (!cfg.configured) {
    return {
      success: false,
      skipped: true,
      sentCount: 0,
      total: params.adminPhones.length,
      reason: !cfg.enabled
        ? "WHATSAPP_ENABLED is set to false."
        : "WHATSAPP_TOKEN or WHATSAPP_PHONE_NUMBER_ID not configured.",
    };
  }

  const targets = Array.from(
    new Set(
      (params.adminPhones || [])
        .map((p) => normalizeWhatsappPhone(p))
        .filter((p): p is string => Boolean(p))
    )
  );

  if (targets.length === 0) {
    return {
      success: false,
      skipped: true,
      sentCount: 0,
      total: 0,
      reason: "No valid admin WhatsApp numbers configured.",
    };
  }

  const safeStudent = (params.studentName || "Student")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  const safeContact = (params.studentContact || "Not provided")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
  const safeCourses = (params.courseTitles || "Course Enrollment")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);
  const safeAmount = formatAmountForWhatsapp(params.amountPaid);
  const safeDuration = (params.accessDuration || "Standard Access")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 50);
  const safeAmountAndPlan = `${safeAmount} • ${safeDuration}`;
  const safeOrderRef = (params.orderRef || "Verified Payment")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);

  const components = [
    {
      type: "body",
      parameters: [
        { type: "text", text: safeStudent },       // {{1}} Student Name
        { type: "text", text: safeContact },       // {{2}} Phone / Email
        { type: "text", text: safeCourses },       // {{3}} Course(s)
        { type: "text", text: safeAmountAndPlan }, // {{4}} Amount & Plan
        { type: "text", text: safeOrderRef },      // {{5}} Order / Payment Ref
      ],
    },
  ];

  const results = await Promise.allSettled(
    targets.map(async (phone) => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      try {
        const res = await fetch(
          `https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${cfg.token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              messaging_product: "whatsapp",
              to: phone,
              type: "template",
              template: {
                name: cfg.adminTemplateName,
                language: { code: cfg.adminLanguageCode },
                components,
              },
            }),
            signal: controller.signal,
            cache: "no-store",
          }
        );

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(
            data?.error?.message || `WhatsApp Cloud API failed (HTTP ${res.status})`
          );
        }
        return data?.messages?.[0]?.id || "sent";
      } finally {
        clearTimeout(timeout);
      }
    })
  );

  const sentCount = results.filter((r) => r.status === "fulfilled").length;
  const firstErr = results.find((r) => r.status === "rejected") as
    | PromiseRejectedResult
    | undefined;

  if (sentCount === 0 && firstErr) {
    const errMsg = firstErr.reason?.message || String(firstErr.reason);
    console.warn("[WhatsApp Admin Alert] Send warning:", errMsg);
    return {
      success: false,
      sentCount: 0,
      total: targets.length,
      reason: errMsg,
    };
  }

  return {
    success: sentCount > 0,
    sentCount,
    total: targets.length,
    reason:
      sentCount < targets.length && firstErr
        ? firstErr.reason?.message || "Partial delivery failure"
        : undefined,
  };
}
