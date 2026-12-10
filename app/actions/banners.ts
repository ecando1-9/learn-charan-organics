"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUserIsAdmin } from "@/lib/supabase/profile";
import { deleteFromCloudinary } from "@/lib/cloudinary";
import type { Banner } from "@/lib/types";

async function requireAdmin() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Authentication required");

  const isAdmin =
    (await checkUserIsAdmin(user.id, user.email)) ||
    user.user_metadata?.role === "admin";

  if (!isAdmin) {
    throw new Error("Admin privileges required");
  }

  return { user, admin: createAdminClient() };
}

async function shiftBannerOrderConflict(admin: any, targetOrder: number, excludeId?: string) {
  try {
    if (!targetOrder || targetOrder < 1) return;
    let query = admin.from("lms_banners").select("id, sort_order").eq("sort_order", targetOrder);
    if (excludeId) query = query.neq("id", excludeId);
    const { data: conflicts } = await query;
    if (!conflicts || conflicts.length === 0) return;

    let fetchQuery = admin
      .from("lms_banners")
      .select("id, sort_order")
      .gte("sort_order", targetOrder)
      .order("sort_order", { ascending: false });
    if (excludeId) fetchQuery = fetchQuery.neq("id", excludeId);
    const { data: toShift } = await fetchQuery;
    if (toShift && toShift.length > 0) {
      for (const item of toShift) {
        await admin
          .from("lms_banners")
          .update({ sort_order: (item.sort_order ?? 0) + 1 })
          .eq("id", item.id);
      }
    }
  } catch (e) {
    console.warn("[shiftBannerOrderConflict] error:", e);
  }
}

/**
 * Returns active custom banners within valid start/end dates.
 * Falls back to empty list if table not yet populated or error occurs.
 */
export async function getActiveBanners(): Promise<Banner[]> {
  try {
    const supabase = await createClient();
    const nowIso = new Date().toISOString();

    const { data, error } = await supabase
      .from("lms_banners")
      .select("*")
      .eq("is_active", true)
      .lte("start_date", nowIso)
      .gte("end_date", nowIso)
      .order("sort_order", { ascending: true });

    if (error || !data) {
      return [];
    }

    return data.map((b: any) => ({
      id: b.id,
      title: b.title,
      description: b.description || null,
      imageUrl: b.image_url,
      imagePublicId: b.image_public_id || null,
      ctaText: b.cta_text || "Explore Now",
      ctaLink: b.cta_link || "/courses",
      startDate: b.start_date,
      endDate: b.end_date,
      isActive: b.is_active,
      sortOrder: b.sort_order ?? 0,
      createdAt: b.created_at,
    }));
  } catch (err) {
    console.warn("[getActiveBanners] Notice:", err);
    return [];
  }
}

/**
 * Returns all banners for admin management.
 */
export async function getAllBanners(): Promise<Banner[]> {
  try {
    const { admin } = await requireAdmin();
    const { data, error } = await admin
      .from("lms_banners")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });

    if (error || !data) return [];

    return data.map((b: any) => ({
      id: b.id,
      title: b.title,
      description: b.description || null,
      imageUrl: b.image_url,
      imagePublicId: b.image_public_id || null,
      ctaText: b.cta_text || "Explore Now",
      ctaLink: b.cta_link || "/courses",
      startDate: b.start_date,
      endDate: b.end_date,
      isActive: b.is_active,
      sortOrder: b.sort_order ?? 0,
      createdAt: b.created_at,
    }));
  } catch (err: any) {
    console.error("[getAllBanners] Error:", err?.message || err);
    return [];
  }
}

export async function createBanner(data: {
  title: string;
  description?: string;
  imageUrl: string;
  imagePublicId?: string;
  ctaText?: string;
  ctaLink?: string;
  startDate?: string;
  endDate?: string;
  sortOrder?: number;
  isActive?: boolean;
}) {
  try {
    const { admin } = await requireAdmin();

    if (!data.title.trim() || !data.imageUrl.trim()) {
      return { error: "Banner title and image are required." };
    }

    const targetOrder = Number(data.sortOrder) || 1;
    await shiftBannerOrderConflict(admin, targetOrder);

    const payload = {
      title: data.title.trim(),
      description: data.description?.trim() || null,
      image_url: data.imageUrl.trim(),
      image_public_id: data.imagePublicId?.trim() || null,
      cta_text: data.ctaText?.trim() || "Explore Now",
      cta_link: data.ctaLink?.trim() || "/courses",
      start_date: data.startDate ? new Date(data.startDate).toISOString() : new Date().toISOString(),
      end_date: data.endDate
        ? new Date(data.endDate).toISOString()
        : new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
      sort_order: targetOrder,
      is_active: data.isActive ?? true,
    };

    const { data: inserted, error } = await admin
      .from("lms_banners")
      .insert(payload)
      .select()
      .single();

    if (error) return { error: error.message };

    revalidatePath("/");
    revalidatePath("/admin/banners");
    return { success: true, banner: inserted };
  } catch (err: any) {
    return { error: err?.message || "Failed to create banner." };
  }
}

export async function updateBanner(
  id: string,
  data: {
    title?: string;
    description?: string;
    imageUrl?: string;
    imagePublicId?: string;
    ctaText?: string;
    ctaLink?: string;
    startDate?: string;
    endDate?: string;
    sortOrder?: number;
    isActive?: boolean;
  }
) {
  try {
    const { admin } = await requireAdmin();

    const updatePayload: any = { updated_at: new Date().toISOString() };
    if (data.title !== undefined) updatePayload.title = data.title.trim();
    if (data.description !== undefined) updatePayload.description = data.description.trim() || null;
    if (data.imageUrl !== undefined) updatePayload.image_url = data.imageUrl.trim();
    if (data.imagePublicId !== undefined) updatePayload.image_public_id = data.imagePublicId.trim() || null;
    if (data.ctaText !== undefined) updatePayload.cta_text = data.ctaText.trim() || "Explore Now";
    if (data.ctaLink !== undefined) updatePayload.cta_link = data.ctaLink.trim() || "/courses";
    if (data.startDate !== undefined) updatePayload.start_date = new Date(data.startDate).toISOString();
    if (data.endDate !== undefined) updatePayload.end_date = new Date(data.endDate).toISOString();
    if (data.isActive !== undefined) updatePayload.is_active = data.isActive;

    if (data.sortOrder !== undefined) {
      const targetOrder = Number(data.sortOrder) || 1;
      await shiftBannerOrderConflict(admin, targetOrder, id);
      updatePayload.sort_order = targetOrder;
    }

    const { data: updated, error } = await admin
      .from("lms_banners")
      .update(updatePayload)
      .eq("id", id)
      .select()
      .single();

    if (error) return { error: error.message };

    revalidatePath("/");
    revalidatePath("/admin/banners");
    return { success: true, banner: updated };
  } catch (err: any) {
    return { error: err?.message || "Failed to update banner." };
  }
}

export async function deleteBanner(id: string, imagePublicId?: string | null) {
  try {
    const { admin } = await requireAdmin();

    const { error } = await admin.from("lms_banners").delete().eq("id", id);
    if (error) return { error: error.message };

    if (imagePublicId) {
      try {
        await deleteFromCloudinary(imagePublicId);
      } catch (cloudErr) {
        console.warn("[deleteBanner] Cloudinary deletion notice:", cloudErr);
      }
    }

    revalidatePath("/");
    revalidatePath("/admin/banners");
    return { success: true };
  } catch (err: any) {
    return { error: err?.message || "Failed to delete banner." };
  }
}

export async function toggleBannerActive(id: string, isActive: boolean) {
  try {
    const { admin } = await requireAdmin();

    const { error } = await admin
      .from("lms_banners")
      .update({ is_active: isActive, updated_at: new Date().toISOString() })
      .eq("id", id);

    if (error) return { error: error.message };

    revalidatePath("/");
    revalidatePath("/admin/banners");
    return { success: true };
  } catch (err: any) {
    return { error: err?.message || "Failed to toggle banner status." };
  }
}
