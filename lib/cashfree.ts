import crypto from "crypto";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { allocateCourseAmounts } from "@/lib/enrollment-amounts";
import {
  calculateExpiresAt,
  formatDurationLabel,
  getRequestCourseDurationsFallback,
  insertEnrollmentRequestWithDurations,
  resolvePlanFromRequestData,
  upsertEnrollmentsWithExpiry,
} from "@/lib/enrollment-expiry";
import { getCourseWhatsappLinkFallback } from "@/lib/course-whatsapp";
import {
  getAdminNotificationEmails,
  getAdminNotificationSettings,
  getAdminNotificationWhatsappNumbers,
} from "@/lib/admin-settings";
import { sendEnrollmentApprovalEmail, sendAdminCourseAccessRequestEmail } from "@/lib/email";
import {
  sendCourseEnrollmentWhatsapp,
  sendAdminEnrollmentWhatsapp,
} from "@/lib/whatsapp";
import { createUserNotification } from "@/app/actions/notifications";
import { getServerAppUrl } from "@/lib/site-url";

export const CASHFREE_API_VERSION = "2025-01-01";
export const ACADEMY_BRAND_LABEL = "Charan Organics Academy";
export const CASHFREE_ORDER_EXPIRY_MINUTES = 20;
export const CASHFREE_REUSE_MIN_REMAINING_MS = 3 * 60 * 1000;
const CASHFREE_ORDER_ID_RE = /^[A-Za-z0-9_-]{4,64}$/;

/**
 * Generates an ISO-8601 UTC expiry timestamp (without milliseconds) for Cashfree PG.
 * Cashfree requires expiry at least 15 minutes in the future; we default to 20 minutes.
 */
export function buildCashfreeOrderExpiryIso(
  minutes = CASHFREE_ORDER_EXPIRY_MINUTES
): string {
  const safeMinutes = Math.max(15, Math.min(60 * 24, Math.round(minutes)));
  const expiresAt = new Date(Date.now() + safeMinutes * 60 * 1000);
  return expiresAt.toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function isValidCashfreeOrderId(orderId?: string | null): boolean {
  if (!orderId) return false;
  return CASHFREE_ORDER_ID_RE.test(orderId.trim());
}

export type CashfreeMode = "production" | "sandbox";

export function getCashfreeConfig() {
  const prodId = process.env.CASHFREE_PRODUCTION_CLIENT_ID?.trim();
  const prodSecret = process.env.CASHFREE_PRODUCTION_CLIENT_SECRET?.trim();
  const sandboxId = process.env.CASHFREE_SANDBOX_CLIENT_ID?.trim();
  const sandboxSecret = process.env.CASHFREE_SANDBOX_CLIENT_SECRET?.trim();

  const clientId = prodId || sandboxId || "";
  const clientSecret = prodSecret || sandboxSecret || "";
  const isProduction = Boolean(prodId && prodSecret);
  const mode: CashfreeMode = isProduction ? "production" : "sandbox";
  const baseUrl = isProduction
    ? "https://api.cashfree.com/pg"
    : "https://sandbox.cashfree.com/pg";

  const configured = Boolean(clientId && clientSecret);

  return {
    clientId,
    clientSecret,
    mode,
    baseUrl,
    configured,
    apiVersion: CASHFREE_API_VERSION,
  };
}

/**
 * Resolves the public HTTPS base URL for Cashfree return_url & notify_url.
 * Prefers the LMS app URL (learn.charanorganics.com) so return & webhook routes
 * hit this Next.js application.
 */
export function getCashfreePublicBaseUrl(requestOrigin?: string | null): string {
  const candidates = [
    process.env.APP_BASE_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    requestOrigin,
    process.env.CASHFREE_PUBLIC_BASE_URL,
    getServerAppUrl(),
    "https://learn.charanorganics.com",
  ];

  for (const raw of candidates) {
    const clean = raw?.trim().replace(/\/$/, "");
    if (!clean) continue;
    if (clean.startsWith("https://")) {
      return clean;
    }
  }

  // Fallback for local dev sandbox if no https URL is configured
  const firstNonEmpty = candidates.find((c) => c && c.trim());
  return (firstNonEmpty || "https://learn.charanorganics.com").trim().replace(/\/$/, "");
}

/**
 * Sanitizes a Cashfree order_tag value (Cashfree max 255 chars, string only).
 */
export function sanitizeOrderTagValue(value: string, maxLen = 250): string {
  const cleaned = value.replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLen) return cleaned;
  return cleaned.slice(0, maxLen - 3).trim() + "...";
}

/**
 * Builds the Cashfree order_note clearly labeling the payment as coming from
 * "Charan Organics Academy" and the specific course(s) purchased.
 * Cashfree allows up to 200 characters for order_note.
 */
export function buildAcademyOrderNote(courseNamesWithPlans: string[]): string {
  const joined = courseNamesWithPlans.join(", ");
  const raw = `${ACADEMY_BRAND_LABEL} | ${joined}`.replace(/\s+/g, " ").trim();
  if (raw.length <= 195) return raw;
  return raw.slice(0, 192).trim() + "...";
}

/**
 * Generates a unique, readable Cashfree order_id prefixed with COA_ (Charan Organics Academy).
 * Allowed chars: alphanumeric, underscore, hyphen (max 45 chars).
 */
export function generateCashfreeOrderId(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `COA_${ts}_${rand}`;
}

/**
 * Creates an order via Cashfree PG REST API (v2025-01-01).
 */
export async function createCashfreeOrder(payload: Record<string, any>) {
  const cfg = getCashfreeConfig();
  if (!cfg.configured) {
    throw new Error("Cashfree Payment Gateway credentials are not configured.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`${cfg.baseUrl}/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-version": cfg.apiVersion,
        "x-client-id": cfg.clientId,
        "x-client-secret": cfg.clientSecret,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
      cache: "no-store",
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg =
        data?.message ||
        data?.error_description ||
        `Cashfree order creation failed (HTTP ${res.status})`;
      throw new Error(msg);
    }

    return { data, mode: cfg.mode };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Best-effort cancels/terminates an unpaid ACTIVE Cashfree order so stale checkout
 * sessions cannot be paid later after being superseded or expired.
 */
export async function terminateCashfreeOrder(orderId: string): Promise<boolean> {
  if (!isValidCashfreeOrderId(orderId)) return false;
  const cfg = getCashfreeConfig();
  if (!cfg.configured) return false;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(
      `${cfg.baseUrl}/orders/${encodeURIComponent(orderId.trim())}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-api-version": cfg.apiVersion,
          "x-client-id": cfg.clientId,
          "x-client-secret": cfg.clientSecret,
        },
        body: JSON.stringify({ order_status: "TERMINATED" }),
        signal: controller.signal,
        cache: "no-store",
      }
    );
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Runs post-enrollment side effects (Email, WhatsApp, Admin alert, in-app notif)
 * AFTER the HTTP response is sent using Next.js 15 `after()`.
 * - Zero extra Vercel invocations (same lambda execution, no cron polling, no paid queue).
 * - Instant checkout success screen for the student.
 * - Falls back cleanly to awaiting if invoked outside a request scope.
 */
async function runPostEnrollmentTasks(tasks: () => Promise<void>) {
  try {
    after(async () => {
      await tasks();
    });
  } catch {
    await tasks();
  }
}

/**
 * Fetches an order directly from Cashfree PG API to verify payment status server-side.
 */
export async function fetchCashfreeOrder(orderId: string) {
  const cfg = getCashfreeConfig();
  if (!cfg.configured) {
    throw new Error("Cashfree Payment Gateway credentials are not configured.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${cfg.baseUrl}/orders/${encodeURIComponent(orderId)}`, {
      method: "GET",
      headers: {
        "x-api-version": cfg.apiVersion,
        "x-client-id": cfg.clientId,
        "x-client-secret": cfg.clientSecret,
      },
      signal: controller.signal,
      cache: "no-store",
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.message || `Cashfree order lookup failed (HTTP ${res.status})`;
      throw new Error(msg);
    }
    return data;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Fetches all payment attempts for a Cashfree order (to extract cf_payment_id, bank_reference, method).
 */
export async function fetchCashfreeOrderPayments(orderId: string): Promise<any[]> {
  const cfg = getCashfreeConfig();
  if (!cfg.configured) return [];

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(
      `${cfg.baseUrl}/orders/${encodeURIComponent(orderId)}/payments`,
      {
        method: "GET",
        headers: {
          "x-api-version": cfg.apiVersion,
          "x-client-id": cfg.clientId,
          "x-client-secret": cfg.clientSecret,
        },
        signal: controller.signal,
        cache: "no-store",
      }
    );
    if (!res.ok) return [];
    const data = await res.json().catch(() => []);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Verifies Cashfree webhook HMAC-SHA256 signature using the raw request body string.
 */
export function verifyCashfreeWebhookSignature(
  rawBody: string,
  timestamp: string | null,
  signature: string | null
): boolean {
  const cfg = getCashfreeConfig();
  if (!cfg.clientSecret || !timestamp || !signature || !rawBody) {
    return false;
  }

  try {
    const signedPayload = `${timestamp}${rawBody}`;
    const expected = crypto
      .createHmac("sha256", cfg.clientSecret)
      .update(signedPayload)
      .digest("base64");

    const sigBuf = Buffer.from(signature, "utf8");
    const expBuf = Buffer.from(expected, "utf8");
    if (sigBuf.length !== expBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(sigBuf, expBuf);
  } catch {
    return false;
  }
}

export type FulfilledCourseInfo = {
  id: string;
  slug: string;
  title: string;
  thumbnail_url: string | null;
  price_inr: number;
  planName: string;
  isUpcoming: boolean;
  launchDate: string | null;
  whatsappGroupLink: string | null;
};

export type FulfillCashfreeResult = {
  success: boolean;
  alreadyFulfilled?: boolean;
  paid: boolean;
  status: string;
  orderId: string;
  paymentId?: string | null;
  bankReference?: string | null;
  paymentMethod?: string | null;
  amount: number;
  courses: FulfilledCourseInfo[];
  error?: string;
};

function formatPaymentGroup(payment: any): string {
  if (!payment) return "Cashfree PG";
  const group = payment.payment_group || "";
  if (typeof group === "string" && group.trim()) {
    return group.replace(/_/g, " ").toUpperCase();
  }
  const method = payment.payment_method;
  if (method && typeof method === "object") {
    const firstKey = Object.keys(method)[0];
    if (firstKey) return firstKey.replace(/_/g, " ").toUpperCase();
  }
  return "ONLINE";
}

/**
 * Finds an enrollment request row created for a Cashfree order_id.
 * Supports both new `gateway_order_id` column and `utr_number` fallback.
 */
async function findRequestByOrderId(admin: any, orderId: string) {
  // 1. Try gateway_order_id first (if migrated)
  const { data: byGateway, error: gwErr } = await admin
    .from("lms_enrollment_requests")
    .select("*")
    .eq("gateway_order_id", orderId)
    .maybeSingle();

  if (!gwErr && byGateway) return byGateway;

  // 2. Fallback to utr_number matching orderId
  const { data: byUtr } = await admin
    .from("lms_enrollment_requests")
    .select("*")
    .eq("utr_number", orderId)
    .maybeSingle();

  if (byUtr) return byUtr;

  // 3. Fallback: search admin_note containing orderId (in case utr_number was already updated to CF payment ID)
  const { data: byNote } = await admin
    .from("lms_enrollment_requests")
    .select("*")
    .ilike("admin_note", `%${orderId}%`)
    .order("requested_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return byNote || null;
}

/**
 * Verifies an order directly against Cashfree API and idempotently unlocks
 * purchased courses in Supabase (NO manual verification required).
 */
export async function fulfillCashfreeOrder(
  orderId: string,
  ownerCheck?: { userId: string; isAdmin?: boolean }
): Promise<FulfillCashfreeResult> {
  const cleanOrderId = (orderId || "").trim();
  if (!isValidCashfreeOrderId(cleanOrderId)) {
    return {
      success: false,
      paid: false,
      status: "INVALID",
      orderId: cleanOrderId,
      amount: 0,
      courses: [],
      error: "Invalid or missing order ID.",
    };
  }

  const admin = createAdminClient();

  // 1. Check local DB FIRST (cheap!) — if already approved, skip extra Cashfree payments lookup!
  let reqRow = await findRequestByOrderId(admin, cleanOrderId);

  // Enforce ownership early if a local DB row exists
  if (ownerCheck && !ownerCheck.isAdmin && reqRow?.user_id && reqRow.user_id !== ownerCheck.userId) {
    return {
      success: false,
      paid: false,
      status: "UNAUTHORIZED",
      orderId: cleanOrderId,
      amount: 0,
      courses: [],
      error: "You are not authorized to access this order.",
    };
  }

  // 2. Verify order directly with Cashfree API (never trust client claims)
  const cfOrder = await fetchCashfreeOrder(cleanOrderId);
  const orderStatus = String(cfOrder?.order_status || "UNKNOWN").toUpperCase();
  const orderAmount = Number(cfOrder?.order_amount || 0);

  // Enforce ownership against Cashfree's customer_id too (prevents IDOR even if local row is missing!)
  const cfCustomerId = String(cfOrder?.customer_details?.customer_id || "").trim();
  const normalizedCallerId = ownerCheck
    ? ownerCheck.userId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48)
    : "";
  if (
    ownerCheck &&
    !ownerCheck.isAdmin &&
    !reqRow?.user_id &&
    cfCustomerId &&
    cfCustomerId !== normalizedCallerId
  ) {
    return {
      success: false,
      paid: false,
      status: "UNAUTHORIZED",
      orderId: cleanOrderId,
      amount: 0,
      courses: [],
      error: "You are not authorized to access this order.",
    };
  }

  if (orderStatus !== "PAID") {
    return {
      success: true,
      paid: false,
      status: orderStatus,
      orderId: cleanOrderId,
      amount: orderAmount,
      courses: [],
    };
  }

  // Server-side integrity check: never unlock if Cashfree-verified paid amount is less than expected order amount
  const expectedAmount = Number(reqRow?.amount_inr || 0);
  if (expectedAmount > 0 && orderAmount + 0.01 < expectedAmount) {
    console.error("[fulfillCashfreeOrder] Amount mismatch!", {
      orderId: cleanOrderId,
      expectedAmount,
      orderAmount,
    });
    return {
      success: false,
      paid: false,
      status: "AMOUNT_MISMATCH",
      orderId: cleanOrderId,
      amount: orderAmount,
      courses: [],
      error: "Payment amount did not match the order total. Please contact Academy support.",
    };
  }

  // 3. Only fetch payment attempt details when not yet fulfilled (saves API latency & Vercel duration)
  const payments = reqRow?.status === "approved"
    ? []
    : await fetchCashfreeOrderPayments(cleanOrderId);
  const successPayment =
    payments.find((p) => String(p?.payment_status || "").toUpperCase() === "SUCCESS") ||
    payments[0] ||
    null;

  const cfPaymentId = successPayment?.cf_payment_id
    ? String(successPayment.cf_payment_id)
    : reqRow?.gateway_payment_id || null;
  const bankReference = successPayment?.bank_reference
    ? String(successPayment.bank_reference)
    : null;
  const paymentMethodLabel = successPayment
    ? formatPaymentGroup(successPayment)
    : reqRow?.gateway_payment_method || "Cashfree PG";

  // Extract metadata from Cashfree order_tags as fallback if DB row is missing
  const orderTags = cfOrder?.order_tags || {};
  const userId: string | null =
    reqRow?.user_id ||
    cfOrder?.customer_details?.customer_id ||
    null;

  let courseIds: string[] = Array.isArray(reqRow?.course_ids)
    ? reqRow.course_ids.filter(Boolean)
    : [];

  if (courseIds.length === 0 && typeof orderTags?.course_ids === "string") {
    courseIds = orderTags.course_ids
      .split(",")
      .map((s: string) => s.trim())
      .filter(Boolean);
  }

  if (courseIds.length === 0 && reqRow?.course_id) {
    courseIds = [reqRow.course_id];
  }

  if (!userId || courseIds.length === 0) {
    console.error("[fulfillCashfreeOrder] Missing userId or courseIds for paid order:", cleanOrderId);
    return {
      success: false,
      paid: true,
      status: "PAID",
      orderId: cleanOrderId,
      paymentId: cfPaymentId,
      bankReference,
      paymentMethod: paymentMethodLabel,
      amount: orderAmount,
      courses: [],
      error: "Payment succeeded, but order metadata could not be matched. Please contact support with Order ID " + cleanOrderId,
    };
  }

  // 4. Fetch courses (including whatsapp_group_link if migrated)
  const { data: coursesData } = await admin
    .from("lms_courses")
    .select("*")
    .in("id", courseIds);

  const fetchedCourses = (coursesData ?? []) as any[];
  const coursePrices = new Map<string, number>();
  fetchedCourses.forEach((c) => coursePrices.set(c.id, Number(c.price_inr) || 0));

  const requestCourseDurations =
    (reqRow as any)?.course_durations ||
    (reqRow?.id ? getRequestCourseDurationsFallback(reqRow.id) : null);

  const fulfilledCourses: FulfilledCourseInfo[] = fetchedCourses.map((c) => {
    const resolvedPlan = resolvePlanFromRequestData({
      courseDurations: requestCourseDurations,
      courseTitleField: reqRow?.course_title || orderTags?.course_names || null,
      courseId: c.id,
      courseTitle: c.title,
    });

    const whatsappGroupLink = getCourseWhatsappLinkFallback(
      c.id,
      c.whatsapp_group_link ?? null
    );

    return {
      id: c.id,
      slug: c.slug,
      title: c.title,
      thumbnail_url: c.thumbnail_url || null,
      price_inr: Number(c.price_inr) || 0,
      planName: resolvedPlan.planName || formatDurationLabel(resolvedPlan.durationDays),
      isUpcoming: c.availability_status === "upcoming",
      launchDate: c.launch_date || null,
      whatsappGroupLink,
    };
  });

  // 5. Idempotency check: if already approved, return unlocked courses + WhatsApp links right away
  if (reqRow && reqRow.status === "approved") {
    return {
      success: true,
      alreadyFulfilled: true,
      paid: true,
      status: "PAID",
      orderId: cleanOrderId,
      paymentId: cfPaymentId || reqRow.gateway_payment_id || null,
      bankReference: bankReference || null,
      paymentMethod: paymentMethodLabel || reqRow.gateway_payment_method || null,
      amount: Number(reqRow.amount_inr) || orderAmount,
      courses: fulfilledCourses,
    };
  }

  // 6. Auto-enroll the student IMMEDIATELY into every purchased course
  const nowIso = new Date().toISOString();
  const validCourseIds = fetchedCourses.map((c) => c.id);
  const effectiveAmount = Math.round(orderAmount || Number(reqRow?.amount_inr || 0));

  const courseAmounts = allocateCourseAmounts({
    courseIds: validCourseIds,
    totalAmount: effectiveAmount,
    coursePrices,
    selectedAll: Boolean(reqRow?.selected_all),
  });

  const courseExpiresMap = new Map<string, string | null>();
  for (const c of fetchedCourses) {
    const resolvedPlan = resolvePlanFromRequestData({
      courseDurations: requestCourseDurations,
      courseTitleField: reqRow?.course_title || null,
      courseId: c.id,
      courseTitle: c.title,
    });
    // For upcoming courses launching in the future, start expiry countdown from launch_date
    // so pre-booking students never lose paid days before lessons open!
    const launchMs = c.launch_date ? new Date(c.launch_date).getTime() : NaN;
    const expiryStartIso =
      c.availability_status === "upcoming" &&
      !Number.isNaN(launchMs) &&
      launchMs > Date.now()
        ? c.launch_date
        : nowIso;
    const expiresAt = calculateExpiresAt(resolvedPlan.durationDays, expiryStartIso);
    courseExpiresMap.set(c.id, expiresAt);

    const upsertRes = await upsertEnrollmentsWithExpiry(admin, {
      userId,
      courseIds: [c.id],
      enrolledAt: nowIso,
      expiresAt,
      amountByCourse: courseAmounts,
    });

    if (upsertRes.error) {
      console.error("[fulfillCashfreeOrder] Enrollment upsert error:", upsertRes.error);
      return {
        success: false,
        paid: true,
        status: "PAID",
        orderId: cleanOrderId,
        paymentId: cfPaymentId,
        bankReference,
        paymentMethod: paymentMethodLabel,
        amount: effectiveAmount,
        courses: fulfilledCourses,
        error: "Payment verified, but enrollment activation failed: " + upsertRes.error,
      };
    }
  }

  // 7. Atomically mark request approved (prevents duplicate emails/WhatsApp when webhook + verify fire together!)
  const displayRef = bankReference
    ? `${bankReference}`
    : cfPaymentId
    ? `CF-${cfPaymentId}`
    : cleanOrderId;

  const courseSummary = fetchedCourses.map((c) => c.title).join(", ");
  const adminNoteLabel = [
    ACADEMY_BRAND_LABEL,
    `Cashfree PG (${paymentMethodLabel})`,
    `Order: ${cleanOrderId}`,
    cfPaymentId ? `Payment ID: ${cfPaymentId}` : null,
    bankReference ? `Bank Ref: ${bankReference}` : null,
    `Course: ${courseSummary}`,
  ]
    .filter(Boolean)
    .join(" | ");

  let shouldSendNotifications = true;

  if (reqRow?.id) {
    const updatePayload: Record<string, any> = {
      status: "approved",
      upi_id: `Cashfree PG (${paymentMethodLabel})`,
      utr_number: displayRef,
      amount_inr: effectiveAmount,
      admin_note: adminNoteLabel,
      reviewed_at: nowIso,
      payment_gateway: "cashfree",
      gateway_order_id: cleanOrderId,
      gateway_payment_id: cfPaymentId,
      gateway_payment_method: paymentMethodLabel,
    };

    const { data: claimedRows, error: updErr } = await admin
      .from("lms_enrollment_requests")
      .update(updatePayload)
      .eq("id", reqRow.id)
      .neq("status", "approved")
      .select("id");

    if (updErr) {
      // Fallback if migration 28 gateway_* columns aren't added yet
      const { data: fallbackClaimed } = await admin
        .from("lms_enrollment_requests")
        .update({
          status: "approved",
          upi_id: `Cashfree PG (${paymentMethodLabel})`,
          utr_number: displayRef,
          amount_inr: effectiveAmount,
          admin_note: adminNoteLabel,
          reviewed_at: nowIso,
        })
        .eq("id", reqRow.id)
        .neq("status", "approved")
        .select("id");
      shouldSendNotifications = Array.isArray(fallbackClaimed) && fallbackClaimed.length > 0;
    } else {
      shouldSendNotifications = Array.isArray(claimedRows) && claimedRows.length > 0;
    }
  } else {
    // Recovery insert if order existed in Cashfree without a local pending row
    const insertRes = await insertEnrollmentRequestWithDurations(admin, {
      user_id: userId,
      course_id: validCourseIds.length === 1 ? validCourseIds[0] : null,
      course_title: courseSummary || `${ACADEMY_BRAND_LABEL} Course`,
      course_ids: validCourseIds,
      amount_inr: effectiveAmount,
      upi_id: `Cashfree PG (${paymentMethodLabel})`,
      utr_number: displayRef,
      payment_proof_url: null,
      selected_all: false,
      status: "approved",
      admin_note: adminNoteLabel,
      requested_at: nowIso,
      reviewed_at: nowIso,
    });
    if (insertRes.id) {
      reqRow = { id: insertRes.id, course_title: courseSummary };
    }
  }

  // If another concurrent call (e.g. webhook) already marked this approved, return unlocked courses immediately!
  if (!shouldSendNotifications) {
    return {
      success: true,
      alreadyFulfilled: true,
      paid: true,
      status: "PAID",
      orderId: cleanOrderId,
      paymentId: cfPaymentId,
      bankReference,
      paymentMethod: paymentMethodLabel,
      amount: effectiveAmount,
      courses: fulfilledCourses,
    };
  }

  // 8–10. Execute In-App Notification + Student Email + WhatsApp + Admin Alert AFTER sending HTTP response
  //       using Next.js `after()` — instant UX, zero extra Vercel invocations, zero cron jobs, zero extra cost!
  await runPostEnrollmentTasks(async () => {
    const hasWhatsappGroup = fulfilledCourses.some((c) => Boolean(c.whatsappGroupLink));
    let studentEmail = cfOrder?.customer_details?.customer_email || null;
    let studentName = cfOrder?.customer_details?.customer_name || null;
    let studentPhone = cfOrder?.customer_details?.customer_phone || null;

    try {
      const { data: profile } = await admin
        .from("lms_profiles")
        .select("full_name, email")
        .eq("id", userId)
        .maybeSingle();

      if (!studentEmail && profile?.email) studentEmail = profile.email;
      if (!studentName && profile?.full_name) studentName = profile.full_name;
    } catch {
      // ignore
    }

    if (!studentPhone) {
      try {
        const { data: authUserData } = await admin.auth.admin.getUserById(userId);
        studentPhone =
          authUserData?.user?.user_metadata?.phone ||
          authUserData?.user?.phone ||
          null;
      } catch {
        // ignore
      }
    }

    const notifyTasks: Promise<any>[] = [
      createUserNotification(
        userId,
        "Payment Confirmed & Access Unlocked! 🎉",
        `Your Cashfree payment for "${courseSummary}" (Order: ${cleanOrderId}) succeeded. ${
          hasWhatsappGroup
            ? "Open My Courses to join your batch WhatsApp group!"
            : "You can start learning immediately!"
        }`,
        "/dashboard/courses"
      ).catch((e) => console.warn("[fulfillCashfreeOrder] Notification warning:", e)),
    ];

    if (studentEmail) {
      notifyTasks.push(
        sendEnrollmentApprovalEmail({
          studentEmail,
          studentName: studentName || studentEmail.split("@")[0] || "Valued Learner",
          studentPhone: studentPhone || null,
          courses: fulfilledCourses.map((c) => ({
            id: c.id,
            title: c.title,
            price: courseAmounts.get(c.id) ?? effectiveAmount,
            slug: c.slug,
            thumbnail_url: c.thumbnail_url,
            planName: c.planName,
            expiresAt: courseExpiresMap.get(c.id) ?? null,
            whatsappGroupLink: c.whatsappGroupLink,
            isUpcoming: c.isUpcoming,
            launchDate: c.launchDate,
          })),
          totalAmount: effectiveAmount,
          utrNumber: displayRef,
          requestId: cleanOrderId,
          paymentId: cfPaymentId,
          requestedCourseTitles: courseSummary,
          paymentGatewayLabel: `Cashfree Payment Gateway (${paymentMethodLabel})`,
        }).catch((err) =>
          console.warn("[fulfillCashfreeOrder] Student email warning:", err?.message)
        )
      );
    }

    if (studentPhone) {
      for (const c of fulfilledCourses) {
        notifyTasks.push(
          sendCourseEnrollmentWhatsapp({
            toPhone: studentPhone,
            studentName: studentName || studentEmail?.split("@")[0] || "Student",
            courseTitle: c.title,
            courseSlug: c.slug,
            amountPaid: courseAmounts.get(c.id) ?? effectiveAmount,
            accessDuration: c.planName,
            whatsappGroupLink: c.whatsappGroupLink,
            isUpcoming: c.isUpcoming,
          }).catch((err) =>
            console.warn("[fulfillCashfreeOrder] WhatsApp send warning:", err?.message)
          )
        );
      }
    }

    notifyTasks.push(
      (async () => {
        try {
          const adminSettings = await getAdminNotificationSettings();
          const adminTasks: Promise<any>[] = [];

          if (adminSettings.emailOnCourseRequest !== false) {
            adminTasks.push(
              (async () => {
                const adminEmails = await getAdminNotificationEmails();
                if (adminEmails.length > 0 && studentEmail) {
                  await sendAdminCourseAccessRequestEmail({
                    adminEmails,
                    studentName: studentName || studentEmail.split("@")[0],
                    studentEmail,
                    courseTitles: `[AUTO-UNLOCKED • Cashfree PG] ${courseSummary}`,
                    amount: effectiveAmount,
                    utrNumber: `${displayRef} (Order: ${cleanOrderId})`,
                    paymentProofUrl: null,
                    requestId: reqRow?.id,
                  });
                }
              })()
            );
          }

          if (adminSettings.whatsappOnCoursePurchase !== false) {
            adminTasks.push(
              (async () => {
                const adminPhones = await getAdminNotificationWhatsappNumbers();
                if (adminPhones.length > 0) {
                  const contactParts = [studentPhone, studentEmail].filter(Boolean);
                  const planSummary =
                    fulfilledCourses.length === 1
                      ? fulfilledCourses[0].planName
                      : `${fulfilledCourses.length} Courses`;
                  await sendAdminEnrollmentWhatsapp({
                    adminPhones,
                    studentName: studentName || studentEmail?.split("@")[0] || "Student",
                    studentContact: contactParts.join(" • ") || "Not provided",
                    courseTitles: courseSummary,
                    amountPaid: effectiveAmount,
                    accessDuration: planSummary,
                    orderRef: `${cleanOrderId} (${paymentMethodLabel})`,
                  });
                }
              })()
            );
          }

          if (adminTasks.length > 0) {
            await Promise.allSettled(adminTasks);
          }
        } catch {
          // ignore admin notification errors
        }
      })()
    );

    await Promise.allSettled(notifyTasks);
  });

  // 11. Revalidate relevant paths
  try {
    revalidatePath("/admin/enrollments");
    revalidatePath("/admin/payments");
    revalidatePath("/admin/students");
    revalidatePath(`/admin/students/${userId}`);
    revalidatePath("/admin/upcoming-courses");
    revalidatePath("/dashboard");
    revalidatePath("/dashboard/courses");
    revalidatePath("/dashboard/certificates");
    revalidatePath("/courses");
    revalidatePath("/enroll");
    revalidatePath("/");
    fulfilledCourses.forEach((c) => {
      if (c.slug) {
        revalidatePath(`/courses/${c.slug}`);
        revalidatePath(`/learn/${c.slug}/main-video`);
      }
    });
  } catch {
    // ignore revalidate errors inside webhook context if any
  }

  return {
    success: true,
    alreadyFulfilled: false,
    paid: true,
    status: "PAID",
    orderId: cleanOrderId,
    paymentId: cfPaymentId,
    bankReference,
    paymentMethod: paymentMethodLabel,
    amount: effectiveAmount,
    courses: fulfilledCourses,
  };
}
