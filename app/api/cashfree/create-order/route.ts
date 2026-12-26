import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { ensureLmsProfile } from "@/lib/supabase/profile";
import { parseDurationVariants, getSelectedVariant } from "@/lib/course-variants";
import { parseDurationDaysFromText } from "@/lib/duration-utils";
import {
  getRequestCourseDurationsFallback,
  insertEnrollmentRequestWithDurations,
} from "@/lib/enrollment-expiry";
import { rateLimit, getIP } from "@/lib/rate-limit";
import {
  ACADEMY_BRAND_LABEL,
  CASHFREE_ORDER_EXPIRY_MINUTES,
  CASHFREE_REUSE_MIN_REMAINING_MS,
  buildAcademyOrderNote,
  buildCashfreeOrderExpiryIso,
  createCashfreeOrder,
  fetchCashfreeOrder,
  fulfillCashfreeOrder,
  generateCashfreeOrderId,
  getCashfreeConfig,
  getCashfreePublicBaseUrl,
  isValidCashfreeOrderId,
  sanitizeOrderTagValue,
  terminateCashfreeOrder,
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
    let {
      data: { user },
    } = await supabase.auth.getUser();

    // Mobile browser / WebView fallback: if cookie was dropped or rotated while client session is live,
    // verify the Bearer access token strictly against Supabase Auth server.
    if (!user) {
      const authHeader = request.headers.get("authorization") || "";
      const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
        ? authHeader.slice(7).trim()
        : "";
      if (bearerToken) {
        const { data: tokenData } = await supabase.auth.getUser(bearerToken);
        user = tokenData?.user ?? null;
      }
    }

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
    const expectedCustomerId = user.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48);
    const sortedCourseIdsKey = [...resolvedCourseIds].sort().join(",");
    const expectedPlanSignature = [...resolvedCourseIds]
      .sort()
      .map((cid) => {
        const d = courseDurations[cid];
        return `${cid}:${d?.planId || ""}:${d?.durationDays ?? "life"}`;
      })
      .join("|");

    // ── Smart Per-User Order Reuse & Auto-Expiry Cleanup ──
    // Strictly scoped to THIS authenticated user (user.id) so multiple users can never collide.
    // Reuses an ACTIVE Cashfree session ONLY if:
    //  1) Same user.id (checked in DB AND Cashfree customer_details.customer_id)
    //  2) Same exact courses, selected plan(s), and server-computed amount
    //  3) Live Cashfree status is ACTIVE with >= 3 minutes remaining before expiry
    // If an old order was actually PAID, fulfill immediately to prevent double-charging.
    // Expired/superseded pending orders are marked `cancelled` (and terminated if still ACTIVE).
    try {
      const { data: userPendingRows } = await admin
        .from("lms_enrollment_requests")
        .select("*")
        .eq("user_id", user.id)
        .eq("status", "pending")
        .order("requested_at", { ascending: false })
        .limit(10);

      const pendingCashfreeRows = (userPendingRows || []).filter((r: any) => {
        return (
          r.payment_gateway === "cashfree" ||
          (typeof r.upi_id === "string" && r.upi_id.toLowerCase().includes("cashfree"))
        );
      });

      const markCancelled = async (row: any, reason: string) => {
        try {
          const prevNote = typeof row.admin_note === "string" ? row.admin_note : "";
          const nextNote = prevNote.includes(reason)
            ? prevNote
            : `${prevNote}${prevNote ? " | " : ""}${reason}`;
          await admin
            .from("lms_enrollment_requests")
            .update({
              status: "cancelled",
              admin_note: nextNote.slice(0, 450),
              reviewed_at: new Date().toISOString(),
            })
            .eq("id", row.id)
            .eq("user_id", user.id)
            .eq("status", "pending");
        } catch {
          // best-effort cleanup
        }
      };

      const maxAgeMs = CASHFREE_ORDER_EXPIRY_MINUTES * 60 * 1000;
      let checkedLiveCount = 0;

      for (const row of pendingCashfreeRows) {
        const candidateOrderId = String(row.gateway_order_id || row.utr_number || "").trim();
        if (!isValidCashfreeOrderId(candidateOrderId)) {
          await markCancelled(row, "Auto-cancelled (invalid order reference)");
          continue;
        }

        const rowCourseIds = Array.isArray(row.course_ids)
          ? (row.course_ids as string[]).filter(Boolean)
          : row.course_id
          ? [row.course_id]
          : [];
        const rowSortedCourseIdsKey = [...rowCourseIds].sort().join(",");
        const rowDurations =
          row.course_durations || getRequestCourseDurationsFallback(row.id) || {};
        const rowPlanSignature = [...rowCourseIds]
          .sort()
          .map((cid) => {
            const d = rowDurations[cid];
            return `${cid}:${d?.planId || ""}:${d?.durationDays ?? "life"}`;
          })
          .join("|");

        const sameCourses = rowSortedCourseIdsKey === sortedCourseIdsKey;
        const sameAmount = Math.round(Number(row.amount_inr) || 0) === totalAmount;
        const samePlan =
          rowPlanSignature === expectedPlanSignature ||
          (row.course_title === courseTitleFormatted && sameAmount);
        const isExactMatch = sameCourses && sameAmount && samePlan;

        const rowAgeMs = row.requested_at
          ? Date.now() - new Date(row.requested_at).getTime()
          : Infinity;

        // Avoid spamming Cashfree API if user accumulated many stale rows
        if (checkedLiveCount >= 3) {
          if (rowAgeMs > maxAgeMs) {
            await markCancelled(row, "Auto-cancelled (expired)");
          }
          continue;
        }

        checkedLiveCount += 1;
        let cfOrder: any = null;
        try {
          cfOrder = await fetchCashfreeOrder(candidateOrderId);
        } catch {
          if (rowAgeMs > maxAgeMs) {
            await markCancelled(row, "Auto-cancelled (expired / unreachable)");
          }
          continue;
        }

        // Strict fail-closed ownership verification against Cashfree customer_id
        const cfCustomerId = String(cfOrder?.customer_details?.customer_id || "").trim();
        if (!cfCustomerId || cfCustomerId !== expectedCustomerId) {
          continue;
        }

        const cfStatus = String(cfOrder?.order_status || "").toUpperCase();

        // If user ALREADY paid this order, fulfill right away (prevents double payment!)
        if (cfStatus === "PAID") {
          const fulfillRes = await fulfillCashfreeOrder(candidateOrderId, {
            userId: user.id,
          });
          if (fulfillRes.paid && fulfillRes.success) {
            return NextResponse.json({
              success: true,
              alreadyPaid: true,
              orderId: candidateOrderId,
              amount: fulfillRes.amount,
              currency: "INR",
              mode: cfg.mode,
            });
          }
          continue;
        }

        // Check expiry timestamp from Cashfree (or fallback to row requested_at + 20m)
        const cfExpiryMs = cfOrder?.order_expiry_time
          ? new Date(cfOrder.order_expiry_time).getTime()
          : row.requested_at
          ? new Date(row.requested_at).getTime() + maxAgeMs
          : 0;
        const remainingMs = cfExpiryMs - Date.now();
        const cfAmountMatches =
          Math.round(Number(cfOrder?.order_amount || 0)) === totalAmount;

        // Reuse ACTIVE matching order if at least 3 minutes remain
        if (
          isExactMatch &&
          cfStatus === "ACTIVE" &&
          cfAmountMatches &&
          remainingMs >= CASHFREE_REUSE_MIN_REMAINING_MS &&
          cfOrder?.payment_session_id
        ) {
          return NextResponse.json({
            success: true,
            reused: true,
            orderId: candidateOrderId,
            paymentSessionId: cfOrder.payment_session_id,
            cfOrderId: cfOrder.cf_order_id || null,
            amount: totalAmount,
            currency: "INR",
            mode: cfg.mode,
            expiresAt: cfOrder.order_expiry_time || new Date(cfExpiryMs).toISOString(),
            orderNote: cfOrder.order_note || orderNote,
          });
        }

        // Otherwise, this old order is expired, too close to expiry, terminated, or superseded
        if (cfStatus === "ACTIVE") {
          await terminateCashfreeOrder(candidateOrderId);
        }
        await markCancelled(
          row,
          cfStatus === "EXPIRED" || remainingMs < CASHFREE_REUSE_MIN_REMAINING_MS
            ? "Auto-cancelled (expired)"
            : "Auto-cancelled (superseded by new checkout)"
        );
      }
    } catch (reuseErr: any) {
      console.warn("[cashfree/create-order] Reuse/cleanup notice:", reuseErr?.message);
    }

    const orderExpiryTime = buildCashfreeOrderExpiryIso(CASHFREE_ORDER_EXPIRY_MINUTES);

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
      order_expiry_time: orderExpiryTime,
      order_note: orderNote,
      order_tags: orderTags,
      customer_details: {
        customer_id: expectedCustomerId,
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
      reused: false,
      orderId,
      paymentSessionId: cfData.payment_session_id,
      cfOrderId: cfData.cf_order_id || null,
      amount: totalAmount,
      currency: "INR",
      mode,
      expiresAt: cfData.order_expiry_time || orderExpiryTime,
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
