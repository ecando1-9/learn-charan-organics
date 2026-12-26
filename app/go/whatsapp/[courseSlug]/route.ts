import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  getCourseWhatsappLinkFallback,
  isValidWhatsappGroupLinkInput,
} from "@/lib/course-whatsapp";
import { PAYMENT_CONFIG } from "@/lib/payment-config";

export const dynamic = "force-dynamic";

function safeWhatsappRedirectUrl(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  if (!isValidWhatsappGroupLinkInput(raw)) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Strict WhatsApp-only redirect route on our own domain for Meta WhatsApp template buttons.
 * Enforces an HTTPS WhatsApp domain allowlist so it can never be abused as an open redirect.
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ courseSlug: string }> }
) {
  const { courseSlug } = await context.params;
  const cleanSlug = decodeURIComponent(courseSlug || "").trim().toLowerCase();

  let targetUrl: string | null = null;

  if (cleanSlug && /^[a-z0-9_-]{1,120}$/.test(cleanSlug)) {
    try {
      const admin = createAdminClient();
      const { data: courseRow } = await admin
        .from("lms_courses")
        .select("*")
        .eq("slug", cleanSlug)
        .maybeSingle();

      if (courseRow) {
        const rawLink = getCourseWhatsappLinkFallback(
          courseRow.id,
          (courseRow as any).whatsapp_group_link ?? null
        );
        targetUrl = safeWhatsappRedirectUrl(rawLink);
      }
    } catch (err: any) {
      console.warn("[go/whatsapp] Lookup warning:", err?.message);
    }
  }

  if (!targetUrl) {
    targetUrl = safeWhatsappRedirectUrl(process.env.WHATSAPP_DEFAULT_GROUP_LINK);
  }

  if (!targetUrl) {
    const label = /^[a-z0-9_-]{1,120}$/.test(cleanSlug)
      ? cleanSlug
      : "my enrolled course";
    targetUrl = `https://wa.me/${PAYMENT_CONFIG.supportWhatsapp}?text=${encodeURIComponent(
      `Hi Charan Organics Academy, please share the WhatsApp group link for "${label}".`
    )}`;
  }

  return NextResponse.redirect(targetUrl, {
    status: 302,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
