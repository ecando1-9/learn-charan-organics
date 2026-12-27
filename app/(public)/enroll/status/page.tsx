import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { checkUserIsAdmin } from "@/lib/supabase/profile";
import { fulfillCashfreeOrder, isValidCashfreeOrderId } from "@/lib/cashfree";
import {
  CashfreeStatusView,
  type VerifyResult,
} from "@/components/course/cashfree-status-view";

export const metadata: Metadata = {
  title: "Payment Status",
  description:
    "Server-verified Cashfree payment status, unlocked courses, and WhatsApp group access.",
  robots: {
    index: false,
    follow: false,
    googleBot: { index: false, follow: false },
  },
};

export const dynamic = "force-dynamic";

export default async function EnrollStatusPage({
  searchParams,
}: {
  searchParams: Promise<{ order_id?: string }>;
}) {
  const { order_id } = await searchParams;
  const orderId = (order_id || "").trim();

  let initialResult: VerifyResult | null = null;

  // Verify directly on the SERVER from Cashfree API before sending HTML (never trust the browser!)
  if (isValidCashfreeOrderId(orderId)) {
    try {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const isAdmin = await checkUserIsAdmin(user.id, user.email);
        initialResult = (await fulfillCashfreeOrder(orderId, {
          userId: user.id,
          isAdmin,
        })) as VerifyResult;
      }
    } catch {
      initialResult = {
        success: false,
        paid: false,
        status: "ERROR",
        orderId,
        amount: 0,
        courses: [],
        error: "Could not verify payment status with Cashfree. Please retry.",
      };
    }
  } else if (orderId) {
    initialResult = {
      success: false,
      paid: false,
      status: "INVALID",
      orderId,
      amount: 0,
      courses: [],
      error: "Invalid order ID format.",
    };
  }

  return <CashfreeStatusView orderId={orderId} initialResult={initialResult} />;
}
