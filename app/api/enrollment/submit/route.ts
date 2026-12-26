import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Manual UPI screenshot/UTR submission has been replaced by instant online
 * payments through Cashfree Payment Gateway (no manual verification needed).
 */
export async function POST() {
  return NextResponse.json(
    {
      success: false,
      error:
        "Manual UPI verification has been discontinued. Please pay directly via the Cashfree online payment gateway on the checkout page for instant automatic course access.",
    },
    { status: 410 }
  );
}
