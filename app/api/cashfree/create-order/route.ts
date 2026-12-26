import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureLmsProfile } from "@/lib/supabase/profile";
import { parseDurationVariants, getSelectedVariant } from "@/lib/course-variants";
import { parseDurationDaysFromText } from "@/lib/duration-utils";
import { insertEnrollmentRequestWithDurations } from "@/lib/enrollment-expiry";
import { rateLimit, getIP } from "@/lib/rate-limit";
import {
  ACADEMY_BRAND_LABEL,
  buildAcademyOrderNote,
  createCashfreeOrder,
  generateCashfreeOrderId,
  getCashfreeConfig,
  getCashfreePublicBaseUrl,
  sanitizeOrderTagValue,
} from "@/lib/cashfree";

export const dynamic = "force-dynamic";

type RequestedItem = {
  courseId: string;
  planId?: string;
};

export async function POST(request: NextRequest) {
  try {
    const cfg = getCashfreeConfig();
    if (!cfg.configured) {
      return NextResponse.json(
        {
          success: false,
          error: "Cashfree Payment Gateway is not configured on the server yet.",
        },
        { status: 503 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          error: "Please sign in or create an account to complete your purchase.",
        },
        { status: 401 }
      );
    }

    // Rate limit per user + IP to prevent order creation spam
    const rl = rateLimit(`cf_order:${user.id}:${getIP(request)}`, {
      maxRequests: 10,
      windowMs: 5 * 60 * 1000,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: "Too many checkout attempts. Please wait a few minutes and try again.",
        },
        { status: 429 }
      );
    }

    // Non-blocking profile sync & save customer phone number for WhatsApp updates/receipts
    ensureLmsProfile(user).catch((e) =>
      console.warn("[cashfree/create-order] Profile sync notice:", e?.message)
    );
    const admin = createAdminClient();

    const body = await request.json().catch(() => null);
    if (!body || !Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json(
        { success: false, error: "Please select at least one course to purchase." },
        { status: 400 }
      );
    }

    // Validate phone number (required by Cashfree)
    const rawPhone = String(body.customerPhone || "").replace(/\D/g, "");
    const cleanPhone = rawPhone.length > 10 ? rawPhone.slice(-10) : rawPhone;
    if (!/^[6-9]\d{9}$/.test(cleanPhone) && cleanPhone.length !== 10) {
      return NextResponse.json(
        {
          success: false,
          error: "Please enter a valid 10-digit mobile number for payment receipt.",
        },
        { status: 400 }
      );
    }

    const rawName = String(
      body.customerName ||
        user.user_metadata?.full_name ||
        user.user_metadata?.name ||
        user.email?.split("@")[0] ||
        "Student"
    )
      .trim()
      .slice(0, 100);

    const customerEmail = (user.email || String(body.customerEmail || "")).trim();
    if (!customerEmail || !customerEmail.includes("@")) {
      return NextResponse.json(
        { success: false, error: "A valid student email is required." },
        { status: 400 }
      );
    }

    const items: RequestedItem[] = body.items
      .filter((it: any) => it && typeof it.courseId === "string" && it.courseId.trim())
      .map((it: any) => ({
        courseId: it.courseId.trim(),
        planId: typeof it.planId === "string" ? it.planId.trim() : undefined,
      }));

    // Deduplicate course IDs
    const uniqueCourseIds = Array.from(new Set(items.map((i) => i.courseId)));
    if (uniqueCourseIds.length === 0) {
      return NextResponse.json(
        { success: false, error: "No valid courses selected." },
        { status: 400 }
      );
    }

    // Persist phone number on auth user metadata so it's saved for future checkouts & WhatsApp enrollment messages
    admin.auth.admin
      .updateUserById(user.id, {
        user_metadata: {
          ...(user.user_metadata || {}),
          full_name: user.user_metadata?.full_name || rawName,
          phone: cleanPhone,
        },
      })
      .catch((e) =>
        console.warn("[cashfree/create-order] Save phone metadata notice:", e?.message)
      );

    // Authoritative server-side price lookup from Supabase (never trust client amounts!)
    const { data: dbCourses, error: dbErr } = await admin
      .from("lms_courses")
      .select("*")
      .in("id", uniqueCourseIds);

    if (dbErr || !dbCourses || dbCourses.length === 0) {
      return NextResponse.json(
        { success: false, error: "Could not find the selected course(s)." },
        { status: 404 }
      );
    }

    const courseMap = new Map<string, any>();
    dbCourses.forEach((c: any) => courseMap.set(c.id, c));

    let totalAmount = 0;
    const courseDurations: Record<
      string,
      { planId: string; planName: string; durationDays: number | null }
    > = {};
    const courseLabels: string[] = [];
    const plainCourseNames: string[] = [];
    const planSummaryParts: string[] = [];
    const resolvedCourseIds: string[] = [];

    for (const item of items) {
      if (resolvedCourseIds.includes(item.courseId)) continue;
      const course = courseMap.get(item.courseId);
      if (!course) continue;
      if (course.published === false) continue; // Never allow purchasing hidden/draft courses
      if (course.is_free || Number(course.price_inr) <= 0) continue;

      const basePrice = Number(course.price_inr) || 0;
      const variants = parseDurationVariants(
        course.duration_variants,
        basePrice,
        course.price_1year_inr
      );
      const selectedVar = getSelectedVariant(variants, item.planId) || {
        id: "plan_default",
        name: "Standard Access",
        price: basePrice,
        isDefault: true,
      };

      const rawPrice = Number(selectedVar.price ?? basePrice);
      if (!Number.isFinite(rawPrice) || rawPrice < 1) continue;
      const itemPrice = Math.round(rawPrice);
      totalAmount += itemPrice;
      resolvedCourseIds.push(course.id);
      plainCourseNames.push(course.title);
      courseLabels.push(`${course.title} (${selectedVar.name})`);
      planSummaryParts.push(`${selectedVar.name}`);
      courseDurations[course.id] = {
        planId: selectedVar.id,
        planName: selectedVar.name,
        durationDays: parseDurationDaysFromText(selectedVar.name),
      };
    }

    if (resolvedCourseIds.length === 0 || totalAmount <= 0) {
      return NextResponse.json(
        { success: false, error: "Selected course(s) are not available for paid checkout." },
        { status: 400 }
      );
    }

    const orderId = generateCashfreeOrderId();
    const requestOrigin = request.headers.get("origin") || request.nextUrl.origin;
    const publicBaseUrl = getCashfreePublicBaseUrl(requestOrigin);
    const returnUrl = `${publicBaseUrl}/enroll/status?order_id={order_id}`;
    const notifyUrl = publicBaseUrl.startsWith("https://")
      ? `${publicBaseUrl}/api/cashfree/webhook`
      : undefined;

    const courseTitleFormatted = courseLabels.join(", ");
    const orderNote = buildAcademyOrderNote(courseLabels);

    // Rich Cashfree metadata so every transaction clearly shows
    // "Charan Organics Academy" and the exact course name(s) in Cashfree dashboard & settlements
    const orderTags: Record<string, string> = {
      academy: ACADEMY_BRAND_LABEL,
      source: "learn.charanorganics.com",
      course_names: sanitizeOrderTagValue(plainCourseNames.join(", ")),
      course_ids: sanitizeOrderTagValue(resolvedCourseIds.join(",")),
      plan_summary: sanitizeOrderTagValue(planSummaryParts.join(", ")),
      student_email: sanitizeOrderTagValue(customerEmail),
      student_name: sanitizeOrderTagValue(rawName),
    };

    const cashfreePayload: Record<string, any> = {
      order_id: orderId,
      order_amount: Number(totalAmount.toFixed(2)),
      order_currency: "INR",
      order_note: orderNote,
      order_tags: orderTags,
      customer_details: {
        customer_id: user.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48),
        customer_name: rawName,
        customer_email: customerEmail,
        customer_phone: cleanPhone,
      },
      order_meta: {
        return_url: returnUrl,
        ...(notifyUrl ? { notify_url: notifyUrl } : {}),
      },
    };

    const { data: cfData, mode } = await createCashfreeOrder(cashfreePayload);

    if (!cfData?.payment_session_id) {
      throw new Error("Cashfree did not return a payment session ID.");
    }

    // Store pending Cashfree order in DB (auto-approved on verification/webhook)
    const adminNoteLabel = `${ACADEMY_BRAND_LABEL} | Cashfree PG | Order: ${orderId} | Course: ${plainCourseNames.join(", ")}`;
    const insertRes = await insertEnrollmentRequestWithDurations(
      admin,
      {
        user_id: user.id,
        course_id: resolvedCourseIds.length === 1 ? resolvedCourseIds[0] : null,
        course_title: courseTitleFormatted,
        course_ids: resolvedCourseIds,
        amount_inr: totalAmount,
        upi_id: "Cashfree PG",
        utr_number: orderId,
        payment_proof_url: null,
        selected_all: false,
        status: "pending",
        admin_note: adminNoteLabel,
        payment_gateway: "cashfree",
        gateway_order_id: orderId,
      },
      courseDurations
    );

    if (insertRes.error) {
      // Retry without migration 28 optional columns if not yet added to DB
      const fallbackInsert = await insertEnrollmentRequestWithDurations(
        admin,
        {
          user_id: user.id,
          course_id: resolvedCourseIds.length === 1 ? resolvedCourseIds[0] : null,
          course_title: courseTitleFormatted,
          course_ids: resolvedCourseIds,
          amount_inr: totalAmount,
          upi_id: "Cashfree PG",
          utr_number: orderId,
          payment_proof_url: null,
          selected_all: false,
          status: "pending",
          admin_note: adminNoteLabel,
        },
        courseDurations
      );
      if (fallbackInsert.error) {
        console.warn("[cashfree/create-order] DB tracking insert warning:", fallbackInsert.error);
      }
    }

    return NextResponse.json({
      success: true,
      orderId,
      paymentSessionId: cfData.payment_session_id,
      cfOrderId: cfData.cf_order_id || null,
      amount: totalAmount,
      currency: "INR",
      mode,
      orderNote,
    });
  } catch (error: any) {
    console.error("[cashfree/create-order] Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: error?.message || "Could not initiate payment gateway order.",
      },
      { status: 500 }
    );
  }
}
