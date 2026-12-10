import fs from "fs";
import path from "path";
import { createAdminClient } from "@/lib/supabase/admin";
import { parsePdfResources } from "@/lib/course-pdfs";
import { checkUserIsAdmin } from "@/lib/supabase/profile";
import { isLaunchDateInFutureIST } from "@/lib/course-data";
import {
  isEnrollmentExpired,
  resolveEnrollmentsWithRequestFallback,
} from "@/lib/enrollment-expiry";

export interface SavedPdfEntry {
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  pdfId: string;
  pdfTitle: string;
  savedAt: string;
}

export interface AccessibleCoursePdfItem {
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  courseCategory: string;
  isFreeCourse: boolean;
  pdfId: string;
  pdfTitle: string;
  description?: string;
  isSaved: boolean;
  savedAt?: string;
}

type SavedPdfStore = Record<string, SavedPdfEntry[]>;

const SAVED_PDFS_FILE = path.join(process.cwd(), "data", "saved-pdfs.json");

function isMissingTableError(msg?: string | null): boolean {
  if (!msg) return false;
  const lower = msg.toLowerCase();
  return lower.includes("does not exist") || lower.includes("not find the table") || lower.includes("pgrst205");
}

function readSavedPdfStore(): SavedPdfStore {
  try {
    if (!fs.existsSync(SAVED_PDFS_FILE)) return {};
    const raw = fs.readFileSync(SAVED_PDFS_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeSavedPdfStore(store: SavedPdfStore) {
  try {
    const dir = path.dirname(SAVED_PDFS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(SAVED_PDFS_FILE, JSON.stringify(store, null, 2), "utf8");
  } catch (err) {
    console.warn("[saved-pdfs] local write warning:", err);
  }
}

export function makeSavedPdfKey(courseSlug: string, pdfId: string): string {
  return `${courseSlug}::${pdfId}`;
}

export async function getUserSavedPdfEntries(userId: string): Promise<SavedPdfEntry[]> {
  if (!userId) return [];

  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from("lms_saved_pdfs")
      .select("course_id, course_slug, course_title, pdf_id, pdf_title, saved_at")
      .eq("user_id", userId)
      .order("saved_at", { ascending: false });

    if (!error && Array.isArray(data)) {
      return data.map((row: any) => ({
        courseId: String(row.course_id || ""),
        courseSlug: String(row.course_slug),
        courseTitle: String(row.course_title),
        pdfId: String(row.pdf_id),
        pdfTitle: String(row.pdf_title),
        savedAt: String(row.saved_at || new Date().toISOString()),
      }));
    }

    if (error && !isMissingTableError(error.message)) {
      console.warn("[getUserSavedPdfEntries] DB warning:", error.message);
    }
  } catch {
    // Fallback to JSON file
  }

  const store = readSavedPdfStore();
  return Array.isArray(store[userId]) ? store[userId] : [];
}

export async function toggleUserSavedPdf(
  userId: string,
  entry: Omit<SavedPdfEntry, "savedAt">,
  forceSave?: boolean
): Promise<{ saved: boolean; error?: string }> {
  if (!userId) return { saved: false, error: "Please log in to save PDFs." };

  const nowIso = new Date().toISOString();

  // Try DB table first if migrated
  let handledInDb = false;
  try {
    const admin = createAdminClient();
    const { data: existing, error: selErr } = await admin
      .from("lms_saved_pdfs")
      .select("id")
      .eq("user_id", userId)
      .eq("course_slug", entry.courseSlug)
      .eq("pdf_id", entry.pdfId)
      .maybeSingle();

    if (!selErr) {
      handledInDb = true;
      if (existing) {
        if (forceSave === true) {
          return { saved: true };
        }
        await admin.from("lms_saved_pdfs").delete().eq("id", existing.id);
        return { saved: false };
      } else {
        if (forceSave === false) {
          return { saved: false };
        }
        const { error: insErr } = await admin.from("lms_saved_pdfs").insert({
          user_id: userId,
          course_id: entry.courseId || null,
          course_slug: entry.courseSlug,
          course_title: entry.courseTitle,
          pdf_id: entry.pdfId,
          pdf_title: entry.pdfTitle,
          saved_at: nowIso,
        });
        if (insErr) return { saved: false, error: insErr.message };
        return { saved: true };
      }
    } else if (!isMissingTableError(selErr.message)) {
      console.warn("[toggleUserSavedPdf] DB warning:", selErr.message);
    }
  } catch {
    // Fallback to JSON
  }

  if (!handledInDb) {
    const store = readSavedPdfStore();
    const list = Array.isArray(store[userId]) ? [...store[userId]] : [];
    const idx = list.findIndex(
      (item) => item.courseSlug === entry.courseSlug && item.pdfId === entry.pdfId
    );

    if (idx >= 0) {
      if (forceSave === true) {
        // Update title metadata in case course title changed
        list[idx] = { ...list[idx], courseTitle: entry.courseTitle, pdfTitle: entry.pdfTitle };
        store[userId] = list;
        writeSavedPdfStore(store);
        return { saved: true };
      }
      list.splice(idx, 1);
      store[userId] = list;
      writeSavedPdfStore(store);
      return { saved: false };
    } else {
      if (forceSave === false) {
        return { saved: false };
      }
      list.unshift({
        ...entry,
        savedAt: nowIso,
      });
      store[userId] = list;
      writeSavedPdfStore(store);
      return { saved: true };
    }
  }

  return { saved: false };
}

/**
 * Returns ALL PDFs strictly from courses that the user is currently enrolled in
 * (active, non-expired enrollments in lms_enrollments + approved request fallback),
 * annotated with whether each PDF is in the user's Saved PDFs list.
 * Courses the user is NOT enrolled in are never shown here.
 */
export async function getUserAccessiblePdfLibrary(
  userId: string,
  userEmail?: string | null
): Promise<{
  accessiblePdfs: AccessibleCoursePdfItem[];
  savedPdfs: AccessibleCoursePdfItem[];
  savedKeys: string[];
}> {
  if (!userId) {
    return { accessiblePdfs: [], savedPdfs: [], savedKeys: [] };
  }

  const admin = createAdminClient();
  const isAdmin = await checkUserIsAdmin(userId, userEmail);

  // 1. Fetch active enrollments for THIS user (exact match with My Enrolled Courses / getUserEnrolledCourseIds)
  const { data: rawEnrollments } = await admin
    .from("lms_enrollments")
    .select("*")
    .eq("user_id", userId)
    .eq("status", "active");

  const resolved = await resolveEnrollmentsWithRequestFallback(
    admin,
    userId,
    rawEnrollments ?? []
  );

  const activeEnrolledSet = new Set<string>();
  for (const e of resolved) {
    if (e.course_id && !isEnrollmentExpired(e)) {
      activeEnrolledSet.add(String(e.course_id));
    }
  }

  // 2. Fetch published courses (plus unpublished if user is enrolled & admin)
  let coursesQuery = admin
    .from("lms_courses")
    .select("*")
    .order("created_at", { ascending: false });

  if (!isAdmin) {
    coursesQuery = coursesQuery.eq("published", true);
  }

  const { data: rawCourses } = await coursesQuery;
  const allCourses = rawCourses ?? [];

  // 3. Strictly filter ONLY to courses the user is actively enrolled in (and not upcoming-locked)
  const accessibleCourses = allCourses.filter((c: any) => {
    const courseIdStr = String(c.id || "");
    if (!courseIdStr) return false;
    const isUpcomingCourse =
      c.availability_status === "upcoming" || Boolean(c.is_upcoming);
    const isUpcomingLocked =
      isUpcomingCourse && isLaunchDateInFutureIST(c.launch_date) && !isAdmin;
    if (isUpcomingLocked) return false;

    return activeEnrolledSet.has(courseIdStr);
  });

  if (accessibleCourses.length === 0) {
    return { accessiblePdfs: [], savedPdfs: [], savedKeys: [] };
  }

  // 4. Fetch extra lms_pdf_resources rows for these courses
  const courseIds = accessibleCourses.map((c: any) => c.id).filter(Boolean);
  const { data: extraResRows } = await admin
    .from("lms_pdf_resources")
    .select("id, course_id, title, storage_path")
    .in("course_id", courseIds);

  const extraByCourse = new Map<string, any[]>();
  (extraResRows ?? []).forEach((row: any) => {
    const cid = String(row.course_id);
    const arr = extraByCourse.get(cid) ?? [];
    arr.push(row);
    extraByCourse.set(cid, arr);
  });

  // 5. Fetch user's saved PDFs
  const savedEntries = await getUserSavedPdfEntries(userId);
  const savedMap = new Map<string, SavedPdfEntry>();
  for (const entry of savedEntries) {
    savedMap.set(makeSavedPdfKey(entry.courseSlug, entry.pdfId), entry);
  }

  const accessiblePdfs: AccessibleCoursePdfItem[] = [];

  for (const c of accessibleCourses) {
    const isFreeCourse = Boolean(c.is_free) || Number(c.price_inr) === 0;
    const resources = parsePdfResources(c.pdf_resources, c.pdf_url, c.title);

    const extras = extraByCourse.get(String(c.id)) ?? [];
    if (extras.length > 0) {
      const seenUrls = new Set(resources.map((r) => r.url));
      extras.forEach((res: any, idx: number) => {
        if (res.storage_path && !seenUrls.has(res.storage_path)) {
          resources.push({
            id: String(res.id || `pdf_res_${idx + 1}`),
            title: res.title || `Formulation Note ${idx + 1}`,
            url: res.storage_path,
          });
          seenUrls.add(res.storage_path);
        }
      });
    }

    for (const pdf of resources) {
      const key = makeSavedPdfKey(c.slug, pdf.id);
      const savedMeta = savedMap.get(key);
      accessiblePdfs.push({
        courseId: String(c.id),
        courseSlug: String(c.slug),
        courseTitle: String(c.title),
        courseCategory: String(c.category || "Formulation"),
        isFreeCourse,
        pdfId: pdf.id,
        pdfTitle: pdf.title || `${c.title} Notes`,
        description: pdf.description,
        isSaved: Boolean(savedMeta),
        savedAt: savedMeta?.savedAt,
      });
    }
  }

  const savedPdfs = accessiblePdfs
    .filter((item) => item.isSaved)
    .sort((a, b) => (b.savedAt || "").localeCompare(a.savedAt || ""));

  const savedKeys = savedPdfs.map((item) => makeSavedPdfKey(item.courseSlug, item.pdfId));

  return { accessiblePdfs, savedPdfs, savedKeys };
}
