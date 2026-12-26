import { NextResponse, type NextRequest } from "next/server";
import { fulfillCashfreeOrder, verifyCashfreeWebhookSignature } from "@/lib/cashfree";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    // Capture raw request body string BEFORE parsing JSON (required for Cashfree HMAC-SHA256 verification)
    const rawBody = await request.text();
    const timestamp = request.headers.get("x-webhook-timestamp");
    const signature = request.headers.get("x-webhook-signature");

    if (!verifyCashfreeWebhookSignature(rawBody, timestamp, signature)) {
      console.warn("[cashfree/webhook] Invalid webhook signature rejected.");
      return NextResponse.json(
        { success: false, error: "Invalid webhook signature." },
        { status: 401 }
      );
    }

    const payload = JSON.parse(rawBody || "{}");
    const eventType = String(payload?.type || "").toUpperCase();
    const orderId = String(payload?.data?.order?.order_id || "").trim();

    if (!orderId) {
      return NextResponse.json({ received: true, skipped: "no_order_id" });
    }

    // Only auto-fulfill on payment success events (or verify order status directly via Cashfree API)
    if (
      eventType === "PAYMENT_SUCCESS_WEBHOOK" ||
      eventType === "PAYMENT_CHARGES_SETTLED" ||
      payload?.data?.payment?.payment_status === "SUCCESS"
    ) {
      const result = await fulfillCashfreeOrder(orderId);
      return NextResponse.json({
        received: true,
        orderId,
        paid: result.paid,
        alreadyFulfilled: Boolean(result.alreadyFulfilled),
      });
    }

    return NextResponse.json({ received: true, eventType, orderId });
  } catch (error: any) {
    console.error("[cashfree/webhook] Error:", error);
    return NextResponse.json(
      { success: false, error: error?.message || "Webhook processing error." },
      { status: 500 }
    );
  }
}
