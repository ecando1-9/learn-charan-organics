"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUserIsAdmin } from "@/lib/supabase/profile";
import {
  sanitizeWhatsappGroupLink,
  saveCourseWhatsappLinkFallback,
} from "@/lib/course-whatsapp";

export async function saveCourseWhatsappLink(
  courseId: string,
  whatsappGroupLink?: string | null
) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { error: "Not authenticated" };

    const isAdmin =
      (await checkUserIsAdmin(user.id, user.email)) ||
      user.user_metadata?.role === "admin";
    if (!isAdmin) return { error: "Not authorized" };

    const cleanLink = sanitizeWhatsappGroupLink(whatsappGroupLink);
    const admin = createAdminClient();

    const { error } = await admin
      .from("lms_courses")
      .update({ whatsapp_group_link: cleanLink })
      .eq("id", courseId);

    if (error) {
      const lower = error.message.toLowerCase();
      if (
        lower.includes("whatsapp_group_link") &&
        (lower.includes("does not exist") ||
          lower.includes("schema cache") ||
          lower.includes("could not find"))
      ) {
        saveCourseWhatsappLinkFallback(courseId, cleanLink);
        revalidateTag("courses");
        revalidatePath("/admin/upcoming-courses");
        revalidatePath("/admin/courses");
        return { success: true, usedFallback: true };
      }
      return { error: error.message };
    }

    // Also clear fallback entry since DB column succeeded
    saveCourseWhatsappLinkFallback(courseId, null);
    revalidateTag("courses");
    revalidatePath("/admin/upcoming-courses");
    revalidatePath("/admin/courses");
    revalidatePath("/dashboard/courses");
    revalidatePath("/courses/[slug]", "page");
    return { success: true };
  } catch (err: any) {
    return { error: err?.message || "Failed to save WhatsApp group link" };
  }
}
