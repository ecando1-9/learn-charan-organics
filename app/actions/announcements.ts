"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getDefaultLmsRole } from "@/lib/supabase/profile";
import { deleteFromCloudinary } from "@/lib/cloudinary";
import type { Announcement, AnnouncementType } from "@/lib/types";

async function verifyAdmin() {
  const supabase = await createClient();
  const { data: { user }, error: authErr } = await supabase.auth.getUser();
  if (authErr || !user) throw new Error("Unauthorized: Please log in.");

  const isPrimary = getDefaultLmsRole(user.email) === "admin";
  if (!isPrimary) {
    const admin = createAdminClient();
    const { data: profile } = await admin
      .from("lms_profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    const role = profile?.role || user.user_metadata?.role;
    if (role !== "admin") {
      throw new Error("Admin privileges required.");
    }
  }

  const adminClient = createAdminClient();
  return { supabase: adminClient, user };
}

async function shiftAnnouncementPriorityConflict(admin: any, targetPriority: number, excludeId?: string) {
  try {
    if (!targetPriority || targetPriority < 1) return;
    let query = admin.from("lms_announcements").select("id, priority").eq("priority", targetPriority);
    if (excludeId) query = query.neq("id", excludeId);
    const { data: conflicts } = await query;
    if (!conflicts || conflicts.length === 0) return;

    let fetchQuery = admin
      .from("lms_announcements")
      .select("id, priority")
      .gte("priority", targetPriority)
      .order("priority", { ascending: false });
    if (excludeId) fetchQuery = fetchQuery.neq("id", excludeId);
    const { data: toShift } = await fetchQuery;
    if (toShift && toShift.length > 0) {
      for (const item of toShift) {
        await admin
          .from("lms_announcements")
          .update({ priority: (item.priority ?? 0) + 1 })
          .eq("id", item.id);
      }
    }
  } catch (e) {
    console.warn("[shiftAnnouncementPriorityConflict] error:", e);
  }
}

function mapRowToAnnouncement(row: any): Announcement {
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    imageUrl: row.image_url || null,
    imagePublicId: row.image_public_id || null,
    type: (row.type as AnnouncementType) || "General",
    courseId: row.course_id || null,
    courseTitle: row.course?.title || null,
    ctaText: row.cta_text || undefined,
    ctaLink: row.cta_link || undefined,
    startDate: row.start_date,
    endDate: row.end_date,
    isActive: Boolean(row.is_active),
    priority: Number(row.priority) || 0,
    createdAt: row.created_at,
  };
}

export async function getActiveAnnouncements(): Promise<Announcement[]> {
  try {
    const supabase = await createClient();
    const nowIso = new Date().toISOString();

    const { data, error } = await supabase
      .from("lms_announcements")
      .select(`
        *,
        course:lms_courses(id, title, slug)
      `)
      .eq("is_active", true)
      .lte("start_date", nowIso)
      .gte("end_date", nowIso)
      .order("priority", { ascending: false })
      .order("created_at", { ascending: false });

    if (error || !data) {
      return [];
    }

    return data.map(mapRowToAnnouncement);
  } catch (err) {
    console.warn("[getActiveAnnouncements] Notice:", err);
    return [];
  }
}

export async function getAllAnnouncements(): Promise<Announcement[]> {
  try {
    const { supabase } = await verifyAdmin();

    const { data, error } = await supabase
      .from("lms_announcements")
      .select(`
        *,
        course:lms_courses(id, title, slug)
      `)
      .order("priority", { ascending: false })
      .order("created_at", { ascending: false });

    if (error) {
      console.warn("[getAllAnnouncements] fetch warning:", error.message);
      return [];
    }

    return (data || []).map(mapRowToAnnouncement);
  } catch (err: any) {
    console.warn("[getAllAnnouncements] notice:", err?.message || err);
    return [];
  }
}

export interface AnnouncementInput {
  title: string;
  message: string;
  imageUrl?: string | null;
  imagePublicId?: string | null;
  type?: AnnouncementType;
  courseId?: string | null;
  ctaText?: string | null;
  ctaLink?: string | null;
  startDate?: string;
  endDate?: string;
  isActive?: boolean;
  priority?: number;
}

export async function createAnnouncement(input: AnnouncementInput) {
  try {
    const { supabase } = await verifyAdmin();

    if (!input.title?.trim()) {
      return { success: false, error: "Title is required" };
    }
    if (!input.message?.trim()) {
      return { success: false, error: "Message is required" };
    }

    const targetPriority = Number(input.priority) || 0;
    if (targetPriority > 0) {
      await shiftAnnouncementPriorityConflict(supabase, targetPriority);
    }

    const startDate = input.startDate || new Date().toISOString();
    const defaultEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const endDate = input.endDate || defaultEnd;

    const payload: any = {
      title: input.title.trim(),
      message: input.message.trim(),
      image_url: input.imageUrl?.trim() || null,
      image_public_id: input.imagePublicId?.trim() || null,
      type: input.type || "General",
      course_id: input.courseId || null,
      cta_text: input.ctaText?.trim() || null,
      cta_link: input.ctaLink?.trim() || null,
      start_date: startDate,
      end_date: endDate,
      is_active: input.isActive !== undefined ? input.isActive : true,
      priority: targetPriority,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from("lms_announcements")
      .insert([payload])
      .select()
      .single();

    if (error) {
      console.error("[createAnnouncement] Insert error:", error);
      return { success: false, error: error.message };
    }

    revalidatePath("/");
    revalidatePath("/admin/announcements");
    return { success: true, announcement: mapRowToAnnouncement(data) };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to create announcement" };
  }
}

export async function updateAnnouncement(id: string, input: Partial<AnnouncementInput>) {
  try {
    const { supabase } = await verifyAdmin();

    const payload: any = {
      updated_at: new Date().toISOString(),
    };

    if (input.title !== undefined) payload.title = input.title.trim();
    if (input.message !== undefined) payload.message = input.message.trim();
    if (input.imageUrl !== undefined) payload.image_url = input.imageUrl?.trim() || null;
    if (input.imagePublicId !== undefined) payload.image_public_id = input.imagePublicId?.trim() || null;
    if (input.type !== undefined) payload.type = input.type;
    if (input.courseId !== undefined) payload.course_id = input.courseId || null;
    if (input.ctaText !== undefined) payload.cta_text = input.ctaText?.trim() || null;
    if (input.ctaLink !== undefined) payload.cta_link = input.ctaLink?.trim() || null;
    if (input.startDate !== undefined) payload.start_date = input.startDate;
    if (input.endDate !== undefined) payload.end_date = input.endDate;
    if (input.isActive !== undefined) payload.is_active = input.isActive;

    if (input.priority !== undefined) {
      const targetPriority = Number(input.priority) || 0;
      if (targetPriority > 0) {
        await shiftAnnouncementPriorityConflict(supabase, targetPriority, id);
      }
      payload.priority = targetPriority;
    }

    const { data, error } = await supabase
      .from("lms_announcements")
      .update(payload)
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error("[updateAnnouncement] Update error:", error);
      return { success: false, error: error.message };
    }

    revalidatePath("/");
    revalidatePath("/admin/announcements");
    return { success: true, announcement: mapRowToAnnouncement(data) };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to update announcement" };
  }
}

export async function toggleAnnouncementActive(id: string, isActive: boolean) {
  try {
    const { supabase } = await verifyAdmin();

    const { error } = await supabase
      .from("lms_announcements")
      .update({ is_active: isActive, updated_at: new Date().toISOString() })
      .eq("id", id);

    if (error) {
      return { success: false, error: error.message };
    }

    revalidatePath("/");
    revalidatePath("/admin/announcements");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to toggle announcement" };
  }
}

export async function deleteAnnouncement(id: string, imagePublicId?: string | null) {
  try {
    const { supabase } = await verifyAdmin();

    if (imagePublicId) {
      try {
        await deleteFromCloudinary(imagePublicId);
      } catch (err) {
        console.warn("[deleteAnnouncement] Cloudinary cleanup warning:", err);
      }
    }

    const { error } = await supabase
      .from("lms_announcements")
      .delete()
      .eq("id", id);

    if (error) {
      return { success: false, error: error.message };
    }

    revalidatePath("/");
    revalidatePath("/admin/announcements");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Failed to delete announcement" };
  }
}
