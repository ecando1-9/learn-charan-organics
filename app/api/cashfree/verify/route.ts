import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { checkUserIsAdmin } from "@/lib/supabase/profile";
import { fulfillCashfreeOrder, isValidCashfreeOrderId } from "@/lib/cashfree";
import { rateLimit, getIP } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

async function handleVerify(request: NextRequest, rawOrderId: string) {
  const rl = rateLimit(`cf_verify:${getIP(request)}`, {
    maxRequests: 25,
    windowMs: 60 * 1000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: "Too many requests. Please wait a moment and retry." },
      { status: 429 }
    );
  }

  const supabase = await createClient();
  let {
    data: { user },
  } = await supabase.auth.getUser();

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
      { success: false, error: "Please sign in to verify your payment." },
      { status: 401 }
    );
  }

  const orderId = rawOrderId.trim();
  if (!isValidCashfreeOrderId(orderId)) {
    return NextResponse.json(
      { success: false, error: "Invalid or missing order ID." },
      { status: 400 }
    );
  }

  const isAdmin = await checkUserIsAdmin(user.id, user.email);
  const result = await fulfillCashfreeOrder(orderId, {
    userId: user.id,
    isAdmin,
  });

  const statusCode =
    result.status === "UNAUTHORIZED"
      ? 403
      : result.success
      ? 200
      : 400;

  return NextResponse.json(result, { status: statusCode });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    const orderId = String(body?.orderId || body?.order_id || "");
    return await handleVerify(request, orderId);
  } catch (error: any) {
    console.error("[cashfree/verify] Error:", error);
    return NextResponse.json(
      {
        success: false,
        paid: false,
        status: "ERROR",
        error: "Could not verify payment status.",
      },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    const orderId = request.nextUrl.searchParams.get("order_id") || "";
    return await handleVerify(request, orderId);
  } catch (error: any) {
    console.error("[cashfree/verify GET] Error:", error);
    return NextResponse.json(
      {
        success: false,
        paid: false,
        status: "ERROR",
        error: "Could not verify payment status.",
      },
      { status: 500 }
    );
  }
}
