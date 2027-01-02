"use client";

import { useState, useEffect, useMemo, useRef, useId, useCallback } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  CheckCircle2, Image as ImageIcon, IndianRupee,
  Link2, Loader2, Pencil, Plus, Trash2, Upload, UploadCloud, Video, X, Youtube, Eye, EyeOff, FileText, Clock, Sparkles, ExternalLink, Calendar, MessageCircle, AlertTriangle, Save
} from "lucide-react";
import {
  formatBytesCompact,
  useBunnyUploads,
  type BunnyAutoPublishMode,
} from "@/components/admin/bunny-upload-context";
import { createClient } from "@/lib/supabase/client";
import { formatCurrency } from "@/lib/utils";
import type { Course } from "@/lib/types";
import { notifyAllUsersNewCourse } from "@/app/actions/notifications";
import { computeVariantEnhancements } from "@/lib/course-variants";
import { parsePdfResources, CoursePdfResource } from "@/lib/course-pdfs";
import { uploadImageAction } from "@/app/actions/cloudinary";
import { formatISTDate } from "@/lib/course-data";
import { shiftCourseOrderConflict, revalidateCourseCaches } from "@/app/actions/courses";
import { saveCourseWhatsappLink } from "@/app/actions/course-whatsapp";
import { isValidWhatsappGroupLinkInput } from "@/lib/course-whatsapp";

export type PdfMaterialItem = {
  id: string;
  title: string;
  url: string;
  description?: string;
  size?: string;
};

export function parseInitialPdfs(rawPdfResources: any, fallbackPdfUrl?: string | null, courseTitle?: string): PdfMaterialItem[] {
  const parsed = parsePdfResources(rawPdfResources, fallbackPdfUrl, courseTitle);
  return parsed.map((p, idx) => ({
    id: p.id || `pdf_${idx + 1}`,
    title: p.title || `Formulation Material ${idx + 1}`,
    url: p.url,
    description: p.description || "",
    size: p.size || "",
  }));
}

/* ─────────────────── helpers ─────────────────── */
function slugify(v: string) {
  return v.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
function getYoutubeId(url: string) {
  const t = url.trim();
  return t.match(/youtu\.be\/([a-zA-Z0-9_-]+)/)?.[1]
    ?? t.match(/[?&]v=([a-zA-Z0-9_-]+)/)?.[1]
    ?? t.match(/embed\/([a-zA-Z0-9_-]+)/)?.[1]
    ?? t;
}

/* ─────────────────── shared field ─────────────────── */
function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block mb-1.5 text-xs font-bold text-ink/60 dark:text-cream/60 uppercase tracking-wide">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-[10px] text-ink/40 dark:text-cream/40">{hint}</p>}
    </div>
  );
}

/* ─────────────────── shared input styles ─────────────────── */
const inputCls = "min-h-11 w-full bg-transparent text-sm outline-none dark:text-cream dark:placeholder:text-cream/40";
const wrapCls = "flex items-center gap-3 rounded-2xl border border-forest/15 bg-linen px-4 dark:bg-white/5 dark:border-white/15";
const standaloneCls = "w-full rounded-2xl border border-forest/15 bg-linen px-4 py-3 text-sm font-semibold outline-none focus:border-leaf transition dark:bg-white/5 dark:border-white/15 dark:text-cream dark:placeholder:text-cream/40";

export type DurationVariantItem = {
  id: string;
  name: string;
  price: string;
  isDefault?: boolean;
};

const DEFAULT_VARIANTS: DurationVariantItem[] = [
  { id: "var_6m", name: "6 Months Access", price: "199", isDefault: true },
  { id: "var_1y", name: "1 Year Access", price: "299", isDefault: false },
];

/* ─────────────────── ADD modal ─────────────────── */
type CourseDraftPayload = {
  title: string;
  youtubeUrl: string;
  bunnyVideoId: string;
  pdfUrl: string;
  pdfMaterials: PdfMaterialItem[];
  isFree: boolean;
  price: string;
  price1Year: string;
  variants: DurationVariantItem[];
  published: boolean;
  thumbnailUrl: string;
  description: string;
  sortOrder: string;
  availabilityStatus: "available" | "upcoming";
  launchDate: string;
  whatsappGroupLink: string;
  savedAt: string;
};

export function AddCourseModal({ defaultUpcoming = false }: { defaultUpcoming?: boolean }) {
  const router = useRouter();
  const { startUpload } = useBunnyUploads();
  const draftKey = defaultUpcoming
    ? "coa_add_course_draft_upcoming"
    : "coa_add_course_draft_available";

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [bunnyVideoId, setBunnyVideoId] = useState("");
  const [bunnyVideoFile, setBunnyVideoFile] = useState<File | null>(null);
  const [autoPublishMode, setAutoPublishMode] = useState<BunnyAutoPublishMode>("after_encoding");
  const [pdfUrl, setPdfUrl] = useState("");
  const [pdfMaterials, setPdfMaterials] = useState<PdfMaterialItem[]>([]);
  const [isFree, setIsFree] = useState(false);
  const [price, setPrice] = useState("199");
  const [price1Year, setPrice1Year] = useState("");
  const [variants, setVariants] = useState<DurationVariantItem[]>(DEFAULT_VARIANTS);
  const [published, setPublished] = useState(true);
  const [thumbnailUrl, setThumbnailUrl] = useState("");
  const [description, setDescription] = useState("");
  const [sortOrder, setSortOrder] = useState("1");
  const [availabilityStatus, setAvailabilityStatus] = useState<"available" | "upcoming">(
    defaultUpcoming ? "upcoming" : "available"
  );
  const [launchDate, setLaunchDate] = useState("");
  const [whatsappGroupLink, setWhatsappGroupLink] = useState("");
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [draftRestored, setDraftRestored] = useState(false);
  const [hasSavedDraftBadge, setHasSavedDraftBadge] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [mounted, setMounted] = useState(false);
  const pushedHistoryRef = useRef(false);

  useEffect(() => {
    setMounted(true);
    try {
      setHasSavedDraftBadge(Boolean(localStorage.getItem(draftKey)));
    } catch {
      // ignore storage errors
    }
  }, [draftKey]);

  const hasDraftData = useMemo(() => {
    return Boolean(
      title.trim() ||
        youtubeUrl.trim() ||
        bunnyVideoId.trim() ||
        pdfUrl.trim() ||
        pdfMaterials.length > 0 ||
        thumbnailUrl.trim() ||
        description.trim() ||
        launchDate.trim() ||
        whatsappGroupLink.trim() ||
        isFree ||
        price !== "199" ||
        price1Year.trim()
    );
  }, [
    title,
    youtubeUrl,
    bunnyVideoId,
    pdfUrl,
    pdfMaterials,
    thumbnailUrl,
    description,
    launchDate,
    whatsappGroupLink,
    isFree,
    price,
    price1Year,
  ]);

  const clearDraftStorage = useCallback(() => {
    try {
      localStorage.removeItem(draftKey);
    } catch {
      // ignore
    }
    setHasSavedDraftBadge(false);
    setDraftRestored(false);
  }, [draftKey]);

  const saveDraftNow = useCallback(() => {
    if (!hasDraftData) return;
    try {
      const payload: CourseDraftPayload = {
        title,
        youtubeUrl,
        bunnyVideoId,
        pdfUrl,
        pdfMaterials,
        isFree,
        price,
        price1Year,
        variants,
        published,
        thumbnailUrl,
        description,
        sortOrder,
        availabilityStatus,
        launchDate,
        whatsappGroupLink,
        savedAt: new Date().toISOString(),
      };
      localStorage.setItem(draftKey, JSON.stringify(payload));
      setHasSavedDraftBadge(true);
    } catch {
      // ignore quota errors
    }
  }, [
    draftKey,
    hasDraftData,
    title,
    youtubeUrl,
    bunnyVideoId,
    pdfUrl,
    pdfMaterials,
    isFree,
    price,
    price1Year,
    variants,
    published,
    thumbnailUrl,
    description,
    sortOrder,
    availabilityStatus,
    launchDate,
    whatsappGroupLink,
  ]);

  // Auto-save draft whenever any field changes while modal is open
  useEffect(() => {
    if (!open || !hasDraftData) return;
    const t = setTimeout(saveDraftNow, 250);
    return () => clearTimeout(t);
  }, [open, hasDraftData, saveDraftNow]);

  // Restore saved draft when opening modal
  function openModal() {
    setMessage(null);
    setShowExitConfirm(false);
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<CourseDraftPayload>;
        if (parsed && typeof parsed === "object") {
          setTitle(parsed.title ?? "");
          setYoutubeUrl(parsed.youtubeUrl ?? "");
          setBunnyVideoId(parsed.bunnyVideoId ?? "");
          setPdfUrl(parsed.pdfUrl ?? "");
          setPdfMaterials(Array.isArray(parsed.pdfMaterials) ? parsed.pdfMaterials : []);
          setIsFree(Boolean(parsed.isFree));
          setPrice(parsed.price ?? "199");
          setPrice1Year(parsed.price1Year ?? "");
          setVariants(
            Array.isArray(parsed.variants) && parsed.variants.length > 0
              ? parsed.variants
              : DEFAULT_VARIANTS
          );
          setPublished(parsed.published !== false);
          setThumbnailUrl(parsed.thumbnailUrl ?? "");
          setDescription(parsed.description ?? "");
          setSortOrder(parsed.sortOrder ?? "1");
          setAvailabilityStatus(
            parsed.availabilityStatus === "upcoming" || parsed.availabilityStatus === "available"
              ? parsed.availabilityStatus
              : defaultUpcoming
              ? "upcoming"
              : "available"
          );
          setLaunchDate(parsed.launchDate ?? "");
          setWhatsappGroupLink(parsed.whatsappGroupLink ?? "");
          setDraftRestored(true);
        }
      }
    } catch {
      // ignore corrupted draft
    }
    setOpen(true);
  }

  function reset() {
    setTitle(""); setYoutubeUrl(""); setBunnyVideoId(""); setPdfUrl(""); setPdfMaterials([]);
    setIsFree(false); setPrice("199"); setPrice1Year(""); setVariants(DEFAULT_VARIANTS); setPublished(true);
    setThumbnailUrl(""); setDescription(""); setSortOrder("1");
    setAvailabilityStatus(defaultUpcoming ? "upcoming" : "available");
    setLaunchDate(""); setWhatsappGroupLink(""); setMessage(null);
    setDraftRestored(false);
  }

  function releaseHistorySentinel() {
    if (pushedHistoryRef.current) {
      pushedHistoryRef.current = false;
      try {
        if (window.history.state?.coaAddCourseModal) {
          window.history.back();
        }
      } catch {
        // ignore
      }
    }
  }

  function closeKeepDraft() {
    saveDraftNow();
    setShowExitConfirm(false);
    setOpen(false);
    releaseHistorySentinel();
  }

  function closeDiscardDraft() {
    clearDraftStorage();
    reset();
    setShowExitConfirm(false);
    setOpen(false);
    releaseHistorySentinel();
  }

  function requestClose() {
    if (loading) return;
    if (hasDraftData) {
      setShowExitConfirm(true);
      return;
    }
    setOpen(false);
    releaseHistorySentinel();
  }

  // Intercept browser Back button + Escape key + tab close while modal is open
  useEffect(() => {
    if (!open) return;

    if (!pushedHistoryRef.current) {
      try {
        window.history.pushState({ coaAddCourseModal: true }, "", window.location.href);
        pushedHistoryRef.current = true;
      } catch {
        // ignore
      }
    }

    const onPopState = () => {
      if (hasDraftData) {
        // Re-push sentinel so user stays on page until they choose Save Draft / Discard / Keep Editing
        try {
          window.history.pushState({ coaAddCourseModal: true }, "", window.location.href);
          pushedHistoryRef.current = true;
        } catch {
          // ignore
        }
        setShowExitConfirm(true);
      } else {
        pushedHistoryRef.current = false;
        setOpen(false);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (showExitConfirm) {
          setShowExitConfirm(false);
        } else if (hasDraftData) {
          setShowExitConfirm(true);
        } else {
          setOpen(false);
          releaseHistorySentinel();
        }
      }
    };

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasDraftData) return;
      saveDraftNow();
      e.preventDefault();
      e.returnValue = "";
    };

    window.addEventListener("popstate", onPopState);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("popstate", onPopState);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [open, hasDraftData, showExitConfirm, saveDraftNow]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!title.trim()) {
      setMessage({ type: "error", text: "Course name is required." });
      return;
    }

    if (availabilityStatus === "available" && !youtubeUrl && !bunnyVideoId && !bunnyVideoFile) {
      setMessage({ type: "error", text: "Please upload a video file, enter a Bunny Video ID, or add a YouTube link." });
      return;
    }

    if (availabilityStatus === "upcoming" && !launchDate) {
      setMessage({ type: "error", text: "Please set a course launch date for upcoming courses." });
      return;
    }

    if (!isFree && !whatsappGroupLink.trim()) {
      setMessage({ type: "error", text: "WhatsApp Group Invite Link is mandatory for all paid courses." });
      return;
    }

    if (whatsappGroupLink.trim() && !isValidWhatsappGroupLinkInput(whatsappGroupLink)) {
      setMessage({ type: "error", text: "Please enter a valid WhatsApp invite link (e.g. https://chat.whatsapp.com/...)." });
      return;
    }

    setLoading(true); setMessage(null);
    const supabase = createClient();
    const courseSlug = slugify(title);
    const videoId = youtubeUrl ? getYoutubeId(youtubeUrl) : "";
    const finalThumb = thumbnailUrl.trim() || (youtubeUrl && videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : "");
    const defaultVar = variants.find((v) => v.isDefault) || variants[0];
    const finalPrice = isFree ? 0 : (Number(defaultVar?.price) || Number(price) || 0);
    const oneYearVar = variants.find((v) => v.name.toLowerCase().includes("1 year") || v.name.toLowerCase().includes("12 month"));
    const final1YearPrice = isFree ? null : (oneYearVar ? Number(oneYearVar.price) : (price1Year ? Number(price1Year) : null));
    const variantsPayload = isFree
      ? []
      : variants.map((v, i) => ({
          id: v.id || `plan_${i + 1}`,
          name: v.name.trim(),
          price_inr: Number(v.price) || 0,
          is_default: Boolean(v.isDefault),
        }));

    const validPdfs = pdfMaterials.filter((p) => p.url && p.url.trim().length > 0);
    const primaryPdfUrl = validPdfs[0]?.url || (pdfUrl.trim() || null);

    let categoryId: string | null = null;
    try {
      const { data: category } = await supabase
        .from("lms_course_categories")
        .upsert({ name: title, slug: courseSlug }, { onConflict: "slug" })
        .select("id").maybeSingle();
      categoryId = category?.id ?? null;
    } catch (e) {
      // Category upsert optional fallback
    }

    const targetOrder = Number(sortOrder) || 1;
    await shiftCourseOrderConflict(targetOrder, isFree);

    // Keep course hidden as draft while a direct Bunny video upload is in flight
    const effectivePublished = bunnyVideoFile ? false : published;

    const basePayload: any = {
      category_id: categoryId,
      title,
      slug: courseSlug,
      description,
      thumbnail_url: finalThumb || null,
      youtube_url: youtubeUrl || null,
      pdf_url: primaryPdfUrl,
      pdf_resources: validPdfs,
      price_inr: finalPrice,
      price_1year_inr: final1YearPrice,
      duration_variants: variantsPayload,
      published: effectivePublished,
      sort_order: targetOrder,
      availability_status: availabilityStatus,
      launch_date: launchDate ? new Date(launchDate).toISOString() : null,
      whatsapp_group_link: whatsappGroupLink.trim() || null,
    };

    let course: any = null;
    let courseErr: any = null;
    let whatsappFallbackNeeded = false;

    // Try upsert with all modern columns, with defensive rollbacks if schema is transitioning
    let res = await supabase
      .from("lms_courses")
      .upsert({ ...basePayload, is_free: isFree }, { onConflict: "slug" })
      .select("id")
      .single();

    if (res.error && res.error.message.includes("whatsapp_group_link")) {
      delete basePayload.whatsapp_group_link;
      whatsappFallbackNeeded = true;
      res = await supabase
        .from("lms_courses")
        .upsert({ ...basePayload, is_free: isFree }, { onConflict: "slug" })
        .select("id")
        .single();
    }

    if (res.error && (res.error.message.includes("availability_status") || res.error.message.includes("launch_date"))) {
      delete basePayload.availability_status;
      delete basePayload.launch_date;
      res = await supabase
        .from("lms_courses")
        .upsert({ ...basePayload, is_free: isFree }, { onConflict: "slug" })
        .select("id")
        .single();
    }

    if (res.error && res.error.message.includes("pdf_resources")) {
      delete basePayload.pdf_resources;
      res = await supabase
        .from("lms_courses")
        .upsert({ ...basePayload, is_free: isFree }, { onConflict: "slug" })
        .select("id")
        .single();
    }

    if (res.error && res.error.message.includes("duration_variants")) {
      delete basePayload.duration_variants;
      res = await supabase
        .from("lms_courses")
        .upsert({ ...basePayload, is_free: isFree }, { onConflict: "slug" })
        .select("id")
        .single();
    }

    if (res.error && res.error.message.includes("price_1year_inr")) {
      delete basePayload.price_1year_inr;
      res = await supabase
        .from("lms_courses")
        .upsert({ ...basePayload, is_free: isFree }, { onConflict: "slug" })
        .select("id")
        .single();
    }

    if (res.error && res.error.message.includes("is_free")) {
      delete basePayload.is_free;
      const fallbackRes = await supabase
        .from("lms_courses")
        .upsert(basePayload, { onConflict: "slug" })
        .select("id")
        .single();
      course = fallbackRes.data;
      courseErr = fallbackRes.error;
    } else {
      course = res.data;
      courseErr = res.error;
    }

    if (courseErr || !course) {
      setMessage({ type: "error", text: courseErr?.message || "Failed to create course." });
      setLoading(false);
      return;
    }

    if (whatsappFallbackNeeded && whatsappGroupLink.trim()) {
      await saveCourseWhatsappLink(course.id, whatsappGroupLink.trim());
    }

    // Create module and lesson container
    const { data: mod, error: modErr } = await supabase
      .from("lms_modules")
      .insert({ course_id: course.id, title: "Course Video", sort_order: 1 })
      .select("id").single();
    if (modErr) { setMessage({ type: "error", text: modErr.message }); setLoading(false); return; }

    const { data: lesson, error: lesErr } = await supabase
      .from("lms_lessons")
      .insert({ module_id: mod.id, title, slug: "main-video", description, sort_order: 1, published: true })
      .select("id").single();
    if (lesErr) { setMessage({ type: "error", text: lesErr.message }); setLoading(false); return; }

    // If video is provided (optional for upcoming courses), insert it
    if (youtubeUrl || bunnyVideoId) {
      const videoPayload: any = {
        lesson_id: lesson.id,
        youtube_video_id: (youtubeUrl && videoId) ? videoId : "",
        bunny_video_id: bunnyVideoId.trim() || null,
      };

      await supabase.from("lms_videos").insert(videoPayload);
    }

    // Insert PDFs into lms_pdf_resources table
    if (validPdfs.length > 0) {
      for (const pdfItem of validPdfs) {
        await supabase.from("lms_pdf_resources").insert({
          lesson_id: lesson.id,
          course_id: course.id,
          title: pdfItem.title || `${title} notes`,
          storage_path: pdfItem.url,
          downloadable: true,
        });
      }
    } else if (primaryPdfUrl) {
      await supabase.from("lms_pdf_resources").insert({
        lesson_id: lesson.id,
        course_id: course.id,
        title: `${title} notes`,
        storage_path: primaryPdfUrl,
        downloadable: true,
      });
    }

    // Trigger notification only if published right away (otherwise bunny/complete notifies when ready)
    if (effectivePublished) {
      try {
        await notifyAllUsersNewCourse(title, courseSlug);
      } catch (err) {
        console.error("Error creating new course notification:", err);
      }
    }

    // If a video file was selected, create it strictly inside Bunny Stream Library #768113
    // and stream it directly from the browser with live grayed-out card progress!
    if (bunnyVideoFile) {
      try {
        const initRes = await fetch("/api/admin/bunny/init", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            courseId: course.id,
            lessonId: lesson.id,
          }),
        });
        const initJson = await initRes.json().catch(() => ({}));
        if (!initRes.ok || !initJson?.videoId) {
          throw new Error(initJson?.error || "Failed to create video in Bunny Stream.");
        }

        const fileToUpload = bunnyVideoFile;
        const desiredPub = published;
        const courseTitleSnapshot = title;

        await revalidateCourseCaches(courseSlug);
        setLoading(false);
        setBunnyVideoFile(null);
        clearDraftStorage();
        closeDiscardDraft();

        startUpload({
          courseId: course.id,
          courseTitle: courseTitleSnapshot,
          file: fileToUpload,
          session: {
            endpoint: initJson.tusEndpoint,
            libraryId: String(initJson.libraryId),
            videoId: initJson.videoId,
            signature: initJson.signature,
            expirationTime: initJson.expirationTime,
          },
          desiredPublished: desiredPub,
          autoPublishMode,
          isNewCourse: true,
        });

        router.refresh();
        return;
      } catch (bunnyErr: any) {
        setMessage({
          type: "error",
          text: `Course saved as draft, but Bunny upload failed to start: ${bunnyErr?.message || "unknown error"}`,
        });
        setLoading(false);
        await revalidateCourseCaches(courseSlug);
        router.refresh();
        return;
      }
    }

    await revalidateCourseCaches(courseSlug);
    setLoading(false);
    clearDraftStorage();
    setMessage({ type: "success", text: `"${title}" added successfully! Refreshing…` });
    setTimeout(() => { closeDiscardDraft(); window.location.reload(); }, 1000);
  }

  return (
    <>
      <button
        onClick={openModal}
        className="inline-flex items-center gap-2 rounded-full bg-forest px-5 py-2.5 text-sm font-bold text-white shadow-soft hover:bg-leaf transition active:scale-95 cursor-pointer"
      >
        <Plus size={18} /> {defaultUpcoming ? "New Upcoming Course" : "New course"}
        {hasSavedDraftBadge && (
          <span className="ml-1 rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black text-black">
            Draft
          </span>
        )}
      </button>

      {open && (
        <CourseModal
          title={defaultUpcoming ? "Create Upcoming Course (Pre-Booking)" : "Add New Course"}
          subtitle="Fill in the details — configure pricing, launch date, and videos."
          topNotice={
            draftRestored ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/40 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                <span>Draft restored automatically so your entered details are not lost.</span>
                <button
                  type="button"
                  onClick={() => {
                    clearDraftStorage();
                    reset();
                  }}
                  className="font-black underline hover:opacity-80 cursor-pointer"
                >
                  Clear Draft
                </button>
              </div>
            ) : null
          }
          fields={{
            title, youtubeUrl, bunnyVideoId, pdfUrl, pdfMaterials, isFree,
            price, price1Year, variants, published, thumbnailUrl, description,
            sortOrder, availabilityStatus, launchDate, whatsappGroupLink,
            bunnyVideoFile, autoPublishMode,
          }}
          setters={{
            setTitle, setYoutubeUrl, setBunnyVideoId, setPdfUrl, setPdfMaterials,
            setIsFree: (val: boolean) => {
              setIsFree(val);
              if (val) { setPrice("0"); setPrice1Year(""); }
              else if (price === "0") setPrice("199");
            },
            setPrice, setPrice1Year, setVariants,
            setPublished, setThumbnailUrl, setDescription, setSortOrder,
            setAvailabilityStatus, setLaunchDate, setWhatsappGroupLink,
            setBunnyVideoFile, setAutoPublishMode,
          }}
          loading={loading}
          message={message}
          submitLabel={
            bunnyVideoFile
              ? "Save & Upload Video"
              : availabilityStatus === "upcoming"
              ? "Create Upcoming Course"
              : "Add Course"
          }
          requireWhatsappLink={!isFree}
          onClose={requestClose}
          onSubmit={handleSubmit}
        />
      )}

      {/* Back / Close Unsaved Draft Confirmation Popup */}
      {mounted && showExitConfirm && createPortal(
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setShowExitConfirm(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#0e1f18] p-6 shadow-2xl border border-forest/15 dark:border-white/15 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="grid size-10 shrink-0 place-items-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <AlertTriangle size={20} />
              </div>
              <div>
                <h3 className="text-base font-black text-forest dark:text-cream">
                  Leave course creation?
                </h3>
                <p className="mt-1 text-xs text-ink/65 dark:text-cream/65 leading-relaxed">
                  You have unsaved course details. Save as draft to resume later without losing anything, or discard your draft.
                </p>
              </div>
            </div>

            <div className="grid gap-2">
              <button
                type="button"
                onClick={closeKeepDraft}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-forest hover:bg-leaf text-white py-2.5 px-4 text-xs font-bold transition cursor-pointer"
              >
                <Save size={14} /> Save Draft &amp; Close
              </button>
              <button
                type="button"
                onClick={() => setShowExitConfirm(false)}
                className="w-full rounded-full border border-forest/20 dark:border-white/20 py-2.5 px-4 text-xs font-bold text-forest dark:text-cream hover:bg-forest/5 dark:hover:bg-white/10 transition cursor-pointer"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={closeDiscardDraft}
                className="w-full rounded-full py-2 px-4 text-xs font-bold text-rose-600 hover:bg-rose-500/10 transition cursor-pointer"
              >
                Discard Draft &amp; Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

/* ─────────────────── EDIT modal ─────────────────── */
function parseInitialVariants(rawVariants: any, basePrice: number, price1Year?: number): DurationVariantItem[] {
  if (Array.isArray(rawVariants) && rawVariants.length > 0) {
    return rawVariants.map((v, i) => ({
      id: String(v.id || `plan_${i + 1}`),
      name: String(v.name || "Access Plan"),
      price: String(v.price_inr ?? v.price ?? basePrice),
      isDefault: Boolean(v.is_default ?? v.isDefault ?? i === 0),
    }));
  }
  const items: DurationVariantItem[] = [
    { id: "var_6m", name: "6 Months Access", price: String(basePrice || 199), isDefault: true },
  ];
  if (price1Year && Number(price1Year) > 0) {
    items.push({ id: "var_1y", name: "1 Year Access", price: String(price1Year), isDefault: false });
  } else {
    items.push({ id: "var_1y", name: "1 Year Access", price: String(Math.round((basePrice || 199) * 1.5)), isDefault: false });
  }
  return items;
}

export type EditableCourse = {
  id: string;
  slug: string;
  title: string;
  youtubeUrl: string;
  bunnyVideoId?: string;
  pdfUrl: string;
  pdfResources?: any;
  price: number;
  price1Year?: number;
  durationVariants?: any;
  published: boolean;
  thumbnailUrl: string;
  description: string;
  sortOrder: number;
  availabilityStatus?: "available" | "upcoming";
  launchDate?: string | null;
  whatsappGroupLink?: string | null;
};

export function EditCourseModal({ course, onDone }: { course: EditableCourse; onDone: () => void }) {
  const router = useRouter();
  const { startUpload } = useBunnyUploads();
  const [open, setOpen] = useState(true);
  const [title, setTitle] = useState(course.title);
  const [youtubeUrl, setYoutubeUrl] = useState(course.youtubeUrl);
  const [bunnyVideoId, setBunnyVideoId] = useState(course.bunnyVideoId ?? "");
  const [bunnyVideoFile, setBunnyVideoFile] = useState<File | null>(null);
  const [autoPublishMode, setAutoPublishMode] = useState<BunnyAutoPublishMode>("after_encoding");
  const [pdfUrl, setPdfUrl] = useState(course.pdfUrl);
  const [pdfMaterials, setPdfMaterials] = useState<PdfMaterialItem[]>(() =>
    parseInitialPdfs(course.pdfResources, course.pdfUrl, course.title)
  );
  const [isFree, setIsFree] = useState(course.price === 0);
  const [price, setPrice] = useState(String(course.price));
  const [price1Year, setPrice1Year] = useState(course.price1Year ? String(course.price1Year) : "");
  const [variants, setVariants] = useState<DurationVariantItem[]>(() =>
    parseInitialVariants(course.durationVariants, course.price, course.price1Year)
  );
  const [published, setPublished] = useState(course.published ?? true);
  const [thumbnailUrl, setThumbnailUrl] = useState(course.thumbnailUrl);
  const [description, setDescription] = useState(course.description);
  const [sortOrder, setSortOrder] = useState(String(course.sortOrder));
  const [availabilityStatus, setAvailabilityStatus] = useState<"available" | "upcoming">(
    course.availabilityStatus || "available"
  );
  const [launchDate, setLaunchDate] = useState(
    course.launchDate ? new Date(course.launchDate).toISOString().slice(0, 16) : ""
  );
  const [whatsappGroupLink, setWhatsappGroupLink] = useState(course.whatsappGroupLink || "");
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Sync state whenever course prop changes
  useEffect(() => {
    setTitle(course.title);
    setYoutubeUrl(course.youtubeUrl);
    setBunnyVideoId(course.bunnyVideoId ?? "");
    setPdfUrl(course.pdfUrl);
    setPdfMaterials(parseInitialPdfs(course.pdfResources, course.pdfUrl, course.title));
    setIsFree(course.price === 0);
    setPrice(String(course.price));
    setPrice1Year(course.price1Year ? String(course.price1Year) : "");
    setVariants(parseInitialVariants(course.durationVariants, course.price, course.price1Year));
    setPublished(course.published ?? true);
    setThumbnailUrl(course.thumbnailUrl);
    setDescription(course.description ?? "");
    setSortOrder(String(course.sortOrder ?? 1));
    setAvailabilityStatus(course.availabilityStatus || "available");
    setLaunchDate(course.launchDate ? new Date(course.launchDate).toISOString().slice(0, 16) : "");
    setWhatsappGroupLink(course.whatsappGroupLink || "");
    setMessage(null);
    setOpen(true);
  // Only reset form state when opening a different course (not on parent re-renders)
  }, [course.id]);

  function close() {
    setOpen(false);
    setMessage(null);
    onDone?.();
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!title.trim()) {
      setMessage({ type: "error", text: "Course name is required." });
      return;
    }

    if (availabilityStatus === "available" && !youtubeUrl && !bunnyVideoId && !bunnyVideoFile) {
      setMessage({ type: "error", text: "Please upload a video file, enter a Bunny Video ID, or add a YouTube link." });
      return;
    }

    if (whatsappGroupLink.trim() && !isValidWhatsappGroupLinkInput(whatsappGroupLink)) {
      setMessage({ type: "error", text: "Please enter a valid WhatsApp invite link (e.g. https://chat.whatsapp.com/...)." });
      return;
    }

    setLoading(true); setMessage(null);
    const supabase = createClient();
    const videoId = youtubeUrl ? getYoutubeId(youtubeUrl) : null;
    const finalThumb = thumbnailUrl.trim() || (videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : "");
    const defaultVar = variants.find((v) => v.isDefault) || variants[0];
    const finalPrice = isFree ? 0 : (Number(defaultVar?.price) || Number(price) || 0);
    const oneYearVar = variants.find((v) => v.name.toLowerCase().includes("1 year") || v.name.toLowerCase().includes("12 month"));
    const final1YearPrice = isFree ? null : (oneYearVar ? Number(oneYearVar.price) : (price1Year ? Number(price1Year) : null));
    const variantsPayload = isFree
      ? []
      : variants.map((v, i) => ({
          id: v.id || `plan_${i + 1}`,
          name: v.name.trim(),
          price_inr: Number(v.price) || 0,
          is_default: Boolean(v.isDefault),
        }));

    const validPdfs = pdfMaterials.filter((p) => p.url && p.url.trim().length > 0);
    const primaryPdfUrl = validPdfs[0]?.url || (pdfUrl.trim() || null);

    const targetOrder = Number(sortOrder) || 1;
    await shiftCourseOrderConflict(targetOrder, isFree, course.id);

    const effectivePublished = bunnyVideoFile ? false : published;

    const baseUpdate: any = {
      title,
      description,
      thumbnail_url: finalThumb || null,
      youtube_url: youtubeUrl || null,
      pdf_url: primaryPdfUrl,
      pdf_resources: validPdfs,
      price_inr: finalPrice,
      price_1year_inr: final1YearPrice,
      duration_variants: variantsPayload,
      is_free: isFree,
      published: effectivePublished,
      sort_order: targetOrder,
      availability_status: availabilityStatus,
      launch_date: launchDate ? new Date(launchDate).toISOString() : null,
      whatsapp_group_link: whatsappGroupLink.trim() || null,
    };

    let whatsappFallbackNeeded = false;
    let res = await supabase.from("lms_courses").update(baseUpdate).eq("id", course.id);

    if (res.error && res.error.message.includes("whatsapp_group_link")) {
      delete baseUpdate.whatsapp_group_link;
      whatsappFallbackNeeded = true;
      res = await supabase.from("lms_courses").update(baseUpdate).eq("id", course.id);
    }

    if (res.error && (res.error.message.includes("availability_status") || res.error.message.includes("launch_date"))) {
      delete baseUpdate.availability_status;
      delete baseUpdate.launch_date;
      res = await supabase.from("lms_courses").update(baseUpdate).eq("id", course.id);
    }

    if (res.error && res.error.message.includes("pdf_resources")) {
      delete baseUpdate.pdf_resources;
      res = await supabase.from("lms_courses").update(baseUpdate).eq("id", course.id);
    }

    if (res.error && res.error.message.includes("duration_variants")) {
      delete baseUpdate.duration_variants;
      res = await supabase.from("lms_courses").update(baseUpdate).eq("id", course.id);
    }

    if (res.error && res.error.message.includes("price_1year_inr")) {
      delete baseUpdate.price_1year_inr;
      res = await supabase.from("lms_courses").update(baseUpdate).eq("id", course.id);
    }

    if (res.error) {
      setMessage({ type: "error", text: res.error.message });
      setLoading(false);
      return;
    }

    if (whatsappFallbackNeeded) {
      await saveCourseWhatsappLink(course.id, whatsappGroupLink.trim() || null);
    }

    // Update lesson and video
    const { data: existingModules } = await supabase
      .from("lms_modules")
      .select("id")
      .eq("course_id", course.id)
      .order("sort_order", { ascending: true })
      .limit(1);

    let targetModuleId = existingModules?.[0]?.id;
    let lessonId: string | null = null;

    if (targetModuleId) {
      const { data: existingLessons } = await supabase
        .from("lms_lessons")
        .select("id")
        .eq("module_id", targetModuleId)
        .order("sort_order", { ascending: true })
        .limit(1);
      lessonId = existingLessons?.[0]?.id ?? null;
    } else {
      const { data: newModule } = await supabase
        .from("lms_modules")
        .insert({ course_id: course.id, title: "Course Video", sort_order: 1 })
        .select("id").single();
      if (newModule) targetModuleId = newModule.id;
    }

    if (!lessonId && targetModuleId) {
      const { data: newLesson } = await supabase
        .from("lms_lessons")
        .insert({ module_id: targetModuleId, title, slug: "main-video", description, sort_order: 1, published: true })
        .select("id").single();
      if (newLesson) lessonId = newLesson.id;
    }

    // Upsert video if provided
    if (lessonId && (youtubeUrl || bunnyVideoId)) {
      const { data: existingVideo } = await supabase
        .from("lms_videos")
        .select("id")
        .eq("lesson_id", lessonId)
        .maybeSingle();

      const videoPayload: any = {
        youtube_video_id: videoId || "",
        bunny_video_id: bunnyVideoId.trim() || null,
      };

      if (existingVideo) {
        await supabase.from("lms_videos").update(videoPayload).eq("lesson_id", lessonId);
      } else {
        await supabase.from("lms_videos").insert({ lesson_id: lessonId, ...videoPayload });
      }
    }

    // Upsert PDF resources
    if (lessonId) {
      await supabase.from("lms_pdf_resources").delete().eq("course_id", course.id);
      if (validPdfs.length > 0) {
        for (const pdfItem of validPdfs) {
          await supabase.from("lms_pdf_resources").insert({
            course_id: course.id,
            lesson_id: lessonId,
            title: pdfItem.title || `${title} notes`,
            storage_path: pdfItem.url,
            downloadable: true,
          });
        }
      } else if (primaryPdfUrl) {
        await supabase.from("lms_pdf_resources").insert({
          course_id: course.id,
          lesson_id: lessonId,
          title: `${title} notes`,
          storage_path: primaryPdfUrl,
          downloadable: true,
        });
      }
    }

    if (bunnyVideoFile && lessonId) {
      try {
        const initRes = await fetch("/api/admin/bunny/init", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            courseId: course.id,
            lessonId,
          }),
        });
        const initJson = await initRes.json().catch(() => ({}));
        if (!initRes.ok || !initJson?.videoId) {
          throw new Error(initJson?.error || "Failed to create video in Bunny Stream.");
        }

        const fileToUpload = bunnyVideoFile;
        const desiredPub = published;
        const courseTitleSnapshot = title;

        await revalidateCourseCaches(course.slug);
        setLoading(false);
        setBunnyVideoFile(null);
        close();

        startUpload({
          courseId: course.id,
          courseTitle: courseTitleSnapshot,
          file: fileToUpload,
          session: {
            endpoint: initJson.tusEndpoint,
            libraryId: String(initJson.libraryId),
            videoId: initJson.videoId,
            signature: initJson.signature,
            expirationTime: initJson.expirationTime,
          },
          desiredPublished: desiredPub,
          autoPublishMode,
          isNewCourse: false,
        });

        router.refresh();
        return;
      } catch (bunnyErr: any) {
        setMessage({
          type: "error",
          text: `Details saved, but Bunny upload failed to start: ${bunnyErr?.message || "unknown error"}`,
        });
        setLoading(false);
        await revalidateCourseCaches(course.slug);
        router.refresh();
        return;
      }
    }

    await revalidateCourseCaches(course.slug);
    setLoading(false);
    setMessage({ type: "success", text: "Course updated successfully! Refreshing…" });
    setTimeout(() => { close(); onDone(); window.location.reload(); }, 900);
  }

  async function handleDelete() {
    if (!confirm(`Delete "${course.title}"? This cannot be undone.`)) return;
    setDeleting(true);
    const supabase = createClient();
    const { error } = await supabase.from("lms_courses").delete().eq("id", course.id);
    if (error) { alert("Delete failed: " + error.message); setDeleting(false); return; }
    await revalidateCourseCaches(course.slug);
    window.location.reload();
  }

  // Quick action: Publish an upcoming course directly to Available Now
  async function handlePublishImmediately() {
    if (!confirm(`Publish "${course.title}" now as Available Now for all students?`)) return;
    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase
      .from("lms_courses")
      .update({ availability_status: "available", published: true })
      .eq("id", course.id);

    setLoading(false);
    if (error) {
      alert("Failed to publish: " + error.message);
    } else {
      await revalidateCourseCaches(course.slug);
      window.location.reload();
    }
  }

  if (!open) return null;

  return (
    <CourseModal
      title="Edit Course"
      subtitle="Update course details, launch dates, videos, and pricing below."
      fields={{
        title, youtubeUrl, bunnyVideoId, pdfUrl, pdfMaterials, isFree,
        price, price1Year, variants, published, thumbnailUrl, description,
        sortOrder, availabilityStatus, launchDate, whatsappGroupLink,
        bunnyVideoFile, autoPublishMode,
      }}
      setters={{
        setTitle, setYoutubeUrl, setBunnyVideoId, setPdfUrl, setPdfMaterials,
        setIsFree: (val: boolean) => {
          setIsFree(val);
          if (val) { setPrice("0"); setPrice1Year(""); }
          else if (price === "0") setPrice("199");
        },
        setPrice, setPrice1Year, setVariants,
        setPublished, setThumbnailUrl, setDescription, setSortOrder,
        setAvailabilityStatus, setLaunchDate, setWhatsappGroupLink,
        setBunnyVideoFile, setAutoPublishMode,
      }}
      loading={loading}
      message={message}
      submitLabel={bunnyVideoFile ? "Save & Upload Video" : "Save Changes"}
      onClose={close}
      onSubmit={handleSubmit}
      extraFooter={
        <div className="flex items-center gap-2">
          {availabilityStatus === "upcoming" && (
            <button
              type="button"
              onClick={handlePublishImmediately}
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-black text-white shadow-sm transition cursor-pointer"
              title="Change availability to Available Now immediately"
            >
              <CheckCircle2 size={13} /> Publish Now
            </button>
          )}
          <button
            type="button"
            onClick={handleDelete}
            disabled={deleting}
            className="inline-flex items-center gap-1.5 rounded-full border border-red-200 dark:border-red-800 px-4 py-2 text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition disabled:opacity-50 cursor-pointer"
          >
            {deleting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
            Delete course
          </button>
        </div>
      }
    />
  );
}

/* ─────────────────── shared modal shell ─────────────────── */
function CourseModal({
  title, subtitle, topNotice, fields, setters, loading, message, submitLabel, requireWhatsappLink = false, onClose, onSubmit, extraFooter,
}: {
  title: string;
  subtitle: string;
  topNotice?: React.ReactNode;
  requireWhatsappLink?: boolean;
  fields: {
    title: string; youtubeUrl: string; bunnyVideoId: string; pdfUrl: string;
    pdfMaterials: PdfMaterialItem[];
    isFree: boolean; price: string; price1Year: string; variants: DurationVariantItem[]; published: boolean; thumbnailUrl: string;
    description: string; sortOrder: string;
    availabilityStatus: "available" | "upcoming";
    launchDate: string;
    whatsappGroupLink: string;
    bunnyVideoFile?: File | null;
    autoPublishMode?: BunnyAutoPublishMode;
  };
  setters: {
    setTitle: (v: string) => void;
    setYoutubeUrl: (v: string) => void;
    setBunnyVideoId: (v: string) => void;
    setPdfUrl: (v: string) => void;
    setPdfMaterials: (v: PdfMaterialItem[]) => void;
    setIsFree: (v: boolean) => void;
    setPrice: (v: string) => void;
    setPrice1Year: (v: string) => void;
    setVariants: (v: DurationVariantItem[]) => void;
    setPublished: (v: boolean) => void;
    setThumbnailUrl: (v: string) => void;
    setDescription: (v: string) => void;
    setSortOrder: (v: string) => void;
    setAvailabilityStatus: (v: "available" | "upcoming") => void;
    setLaunchDate: (v: string) => void;
    setWhatsappGroupLink: (v: string) => void;
    setBunnyVideoFile?: (f: File | null) => void;
    setAutoPublishMode?: (m: BunnyAutoPublishMode) => void;
  };
  loading: boolean;
  message: { type: "success" | "error"; text: string } | null;
  submitLabel: string;
  onClose: () => void;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  extraFooter?: React.ReactNode;
}) {
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [uploadingThumb, setUploadingThumb] = useState(false);
  const [thumbOptimization, setThumbOptimization] = useState<string | null>(null);
  const [pdfOptimization, setPdfOptimization] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [portalReady, setPortalReady] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const formId = useId();

  const isUploadingAsset = uploadingThumb || uploadingPdf;

  // Warn user if they try to leave/refresh while thumbnail or PDF is uploading
  useEffect(() => {
    if (!isUploadingAsset) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "A file is still uploading. Leaving now will cancel the upload.";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isUploadingAsset]);

  function handleSafeClose() {
    if (isUploadingAsset) {
      const ok = window.confirm(
        "An image or PDF is still uploading. Are you sure you want to go back and cancel the upload?"
      );
      if (!ok) return;
    }
    onClose();
  }

  useEffect(() => {
    setPortalReady(true);
  }, []);

  async function handleThumbnailUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingThumb(true);
    setUploadError(null);
    setThumbOptimization(null);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("folder", "courses");

    const res = await uploadImageAction(formData);
    setUploadingThumb(false);

    if (res.success && res.url) {
      setters.setThumbnailUrl(res.url);
      if (typeof res.originalSizeBytes === "number" && typeof res.sizeBytes === "number") {
        const origMb = (res.originalSizeBytes / (1024 * 1024)).toFixed(2);
        const newMb = (res.sizeBytes / (1024 * 1024)).toFixed(2);
        const savedBytes = Math.max(0, res.originalSizeBytes - res.sizeBytes);
        const savedMb = (savedBytes / (1024 * 1024)).toFixed(2);
        const pct = res.savedPercent ?? 0;
        setThumbOptimization(
          savedBytes > 0
            ? `Optimized: ${origMb} MB → ${newMb} MB (saved ${savedMb} MB · ${pct}%)`
            : `Uploaded: ${newMb} MB (already optimized)`
        );
      }
    } else {
      setUploadError(res.error || "Failed to upload thumbnail to Cloudflare R2.");
    }
  }

  async function handlePdfUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploadingPdf(true);
    setUploadError(null);
    setPdfOptimization(null);
    const uploadedItems: PdfMaterialItem[] = [];
    const errors: string[] = [];
    let totalOrigBytes = 0;
    let totalNewBytes = 0;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      try {
        const formData = new FormData();
        formData.append("file", file);

        const response = await fetch("/api/community/upload", {
          method: "POST",
          body: formData,
        });

        const data = await response.json();
        if (!response.ok || data.error) {
          throw new Error(data.error || `Upload failed with status ${response.status}`);
        }

        const fileUrl = data.url || data.fileUrl;
        if (fileUrl) {
          const origBytes = Number(data.originalSizeBytes ?? file.size ?? 0);
          const finalBytes = Number(data.sizeBytes ?? data.fileSize ?? file.size ?? 0);
          totalOrigBytes += origBytes;
          totalNewBytes += finalBytes;
          const rawName = file.name.replace(/\.[^/.]+$/, "");
          const cleanName = rawName.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
          const sizeLabel = finalBytes
            ? finalBytes >= 1024 * 1024
              ? `${(finalBytes / (1024 * 1024)).toFixed(2)} MB`
              : `${(finalBytes / 1024).toFixed(0)} KB`
            : undefined;
          uploadedItems.push({
            id: `pdf_up_${Date.now()}_${i}`,
            title: cleanName || "Formulation Document",
            url: fileUrl,
            description: "",
            size: sizeLabel,
          });
        } else {
          throw new Error("No URL returned from upload response");
        }
      } catch (err: any) {
        errors.push(`${file.name}: ${err?.message || "Upload error"}`);
      }
    }

    if (errors.length > 0) {
      setUploadError(`Upload issue: ${errors.join("; ")}`);
    }

    if (uploadedItems.length > 0) {
      const merged = [...fields.pdfMaterials, ...uploadedItems];
      setters.setPdfMaterials(merged);
      if (!fields.pdfUrl) {
        setters.setPdfUrl(merged[0]?.url || "");
      }
      if (totalNewBytes > 0) {
        const origMb = (totalOrigBytes / (1024 * 1024)).toFixed(2);
        const newMb = (totalNewBytes / (1024 * 1024)).toFixed(2);
        const savedBytes = Math.max(0, totalOrigBytes - totalNewBytes);
        const savedMb = (savedBytes / (1024 * 1024)).toFixed(2);
        const pct = totalOrigBytes > 0 ? Math.round((savedBytes / totalOrigBytes) * 100) : 0;
        setPdfOptimization(
          savedBytes > 0
            ? `Optimized PDF(s): ${origMb} MB → ${newMb} MB (saved ${savedMb} MB · ${pct}%)`
            : `Uploaded PDF(s) to R2: ${newMb} MB (saved 0.00 MB · lossless)`
        );
      }
    }
    setUploadingPdf(false);
    e.target.value = "";
  }

  function addEmptyPdfItem(presetTitle?: string) {
    const next: PdfMaterialItem[] = [
      ...fields.pdfMaterials,
      {
        id: `pdf_manual_${Date.now()}`,
        title: presetTitle || "New Formulation Notes",
        url: "",
        description: "",
      },
    ];
    setters.setPdfMaterials(next);
  }

  function removePdfItem(index: number) {
    const next = fields.pdfMaterials.filter((_, idx) => idx !== index);
    setters.setPdfMaterials(next);
    setters.setPdfUrl(next[0]?.url || "");
  }

  function updatePdfItem(index: number, patch: Partial<PdfMaterialItem>) {
    const next = fields.pdfMaterials.map((item, idx) => (idx === index ? { ...item, ...patch } : item));
    setters.setPdfMaterials(next);
    if (patch.url && index === 0) {
      setters.setPdfUrl(patch.url);
    }
  }

  const videoId = fields.youtubeUrl ? getYoutubeId(fields.youtubeUrl) : null;
  const previewThumb = fields.thumbnailUrl.trim()
    || (videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : null);

  const liveEnhancedVariants = useMemo(() => {
    const list = fields.variants.map((v) => ({
      id: v.id,
      name: v.name,
      price: Number(v.price) || 0,
      isDefault: v.isDefault,
    }));
    return computeVariantEnhancements(list);
  }, [fields.variants]);

  const isUpcoming = fields.availabilityStatus === "upcoming";

  const modalContent = (
    <div
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center bg-black/65 p-0 sm:p-4 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div
        className="w-full max-w-xl rounded-t-[2rem] sm:rounded-[2.5rem] bg-white shadow-2xl dark:bg-[#0e1f18] max-h-[92dvh] flex flex-col border border-forest/10 dark:border-white/10 overflow-hidden"
        onKeyDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-forest/10 px-5 sm:px-6 py-4 dark:border-white/10 shrink-0">
          <div className="min-w-0 pr-2">
            <h2 className="text-lg sm:text-xl font-black text-forest dark:text-cream truncate">{title}</h2>
            <p className="mt-0.5 text-xs text-ink/55 dark:text-cream/55">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-forest/5 hover:bg-forest/10 transition dark:bg-white/10 cursor-pointer"
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Form Fields */}
        <form id={formId} onSubmit={onSubmit} className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 overscroll-contain">
          {topNotice}

          {/* Thumbnail preview */}
          {previewThumb && (
            <div className="space-y-2">
              <div className="rounded-2xl overflow-hidden border border-forest/10 dark:border-white/10 bg-linen/40 dark:bg-black/20">
                <img
                  src={previewThumb}
                  alt="Thumbnail preview"
                  className="block w-full h-auto"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                />
              </div>
              {isUpcoming && (
                <span className="inline-flex w-fit items-center gap-1 rounded-full bg-amber-500 text-white text-[10px] font-black px-3 py-1">
                  <Sparkles size={11} /> Pre-Booking Open
                </span>
              )}
            </div>
          )}

          {/* 1. COURSE AVAILABILITY SELECTOR */}
          <div className="rounded-2xl bg-linen p-4 dark:bg-white/5 border border-forest/10 dark:border-white/10 space-y-3">
            <div>
              <p className="text-xs font-bold text-forest dark:text-cream uppercase tracking-wide">
                Course Availability &amp; Access Status *
              </p>
              <p className="text-[11px] text-ink/55 dark:text-cream/55 mt-0.5">
                Choose whether this course is already available for video viewing, or an upcoming course for pre-booking.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setters.setAvailabilityStatus("available")}
                className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition cursor-pointer ${
                  fields.availabilityStatus === "available"
                    ? "border-emerald-600 bg-emerald-500/10 text-forest dark:text-cream dark:border-emerald-500 ring-2 ring-emerald-500/20"
                    : "border-forest/15 hover:bg-forest/5 dark:border-white/10"
                }`}
              >
                <div className={`size-4 rounded-full border-2 mt-0.5 shrink-0 grid place-items-center ${
                  fields.availabilityStatus === "available" ? "border-emerald-600 bg-emerald-600" : "border-gray-400"
                }`}>
                  {fields.availabilityStatus === "available" && <div className="size-1.5 rounded-full bg-white" />}
                </div>
                <div>
                  <span className="text-xs font-black block">Available Now</span>
                  <span className="text-[10px] text-ink/50 dark:text-cream/50 leading-tight block">
                    Immediate video streaming upon payment
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setters.setAvailabilityStatus("upcoming")}
                className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition cursor-pointer ${
                  fields.availabilityStatus === "upcoming"
                    ? "border-amber-500 bg-amber-500/15 text-forest dark:text-cream dark:border-amber-400 ring-2 ring-amber-500/20"
                    : "border-forest/15 hover:bg-forest/5 dark:border-white/10"
                }`}
              >
                <div className={`size-4 rounded-full border-2 mt-0.5 shrink-0 grid place-items-center ${
                  fields.availabilityStatus === "upcoming" ? "border-amber-500 bg-amber-500" : "border-gray-400"
                }`}>
                  {fields.availabilityStatus === "upcoming" && <div className="size-1.5 rounded-full bg-white" />}
                </div>
                <div>
                  <span className="text-xs font-black text-amber-700 dark:text-amber-400 flex items-center gap-1">
                    <Sparkles size={12} /> Upcoming (Pre-Booking)
                  </span>
                  <span className="text-[10px] text-ink/50 dark:text-cream/50 leading-tight block">
                    Payment open. Video upload optional.
                  </span>
                </div>
              </button>
            </div>

            {fields.availabilityStatus === "upcoming" && (
              <div className="pt-2 border-t border-forest/10 dark:border-white/10 space-y-2 animate-in fade-in">
                <label className="block text-xs font-bold text-amber-800 dark:text-amber-300">
                  Course Launch Date / Available From (IST) *
                </label>
                <input
                  type="datetime-local"
                  required={fields.availabilityStatus === "upcoming"}
                  value={fields.launchDate}
                  onChange={(e) => setters.setLaunchDate(e.target.value)}
                  className={standaloneCls}
                />
                <p className="text-[10px] text-amber-700 dark:text-amber-400">
                  ⚡ Enrolled students will automatically gain video access once this launch date arrives. You can upload videos now or later.
                </p>
              </div>
            )}

            {/* WhatsApp Group Link (Mandatory for Paid Courses — Shown to students ONLY after paying) */}
            <div className="pt-3 border-t border-forest/10 dark:border-white/10 space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300">
                <MessageCircle size={14} className="text-[#25D366]" />
                <span>
                  WhatsApp Group Invite Link {requireWhatsappLink ? "*" : "(Optional)"}
                </span>
              </label>
              <div className={wrapCls}>
                <MessageCircle size={16} className="shrink-0 text-[#25D366]" />
                <input
                  type="url"
                  required={requireWhatsappLink}
                  value={fields.whatsappGroupLink}
                  onChange={(e) => setters.setWhatsappGroupLink(e.target.value)}
                  placeholder="https://chat.whatsapp.com/..."
                  className={inputCls}
                />
                {fields.whatsappGroupLink && (
                  <button
                    type="button"
                    onClick={() => setters.setWhatsappGroupLink("")}
                    className="text-ink/40 hover:text-red-500 cursor-pointer"
                    title="Clear link"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
              <p className="text-[10px] text-emerald-700 dark:text-emerald-400">
                🔒 Required for paid courses. Automatically sent to every enrolled student on the payment success screen, in My Courses, by Email, and in the Telugu WhatsApp confirmation message.
              </p>
            </div>
          </div>

          <Field label="Course Name *">
            <input
              value={fields.title}
              onChange={(e) => setters.setTitle(e.target.value)}
              required
              placeholder="e.g. Neem Shampoo Making"
              className={standaloneCls}
            />
          </Field>

          {/* Published vs Hidden Toggle */}
          <div className="flex items-center justify-between rounded-2xl bg-linen p-4 dark:bg-white/5 border border-forest/10 dark:border-white/10">
            <div>
              <p className="text-xs font-bold text-forest dark:text-cream uppercase tracking-wide flex items-center gap-1.5">
                {fields.published ? <Eye size={14} className="text-leaf" /> : <EyeOff size={14} className="text-amber-500" />}
                Course Visibility
              </p>
              <p className="text-[11px] text-ink/55 dark:text-cream/55 mt-0.5">
                {fields.published ? "Visible in public catalog for students" : "Hidden (Draft mode) — Only visible to admins"}
              </p>
            </div>
            <label className="relative inline-flex cursor-pointer items-center">
              <input
                type="checkbox"
                checked={fields.published}
                onChange={(e) => setters.setPublished(e.target.checked)}
                className="peer sr-only"
              />
              <div className="peer h-6 w-11 rounded-full bg-slate-300 dark:bg-white/20 after:absolute after:top-0.5 after:left-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-all after:content-[''] peer-checked:bg-leaf peer-checked:after:translate-x-full" />
            </label>
          </div>

          {/* Free Course Checkbox */}
          <div className="flex items-center justify-between rounded-2xl bg-linen p-4 dark:bg-white/5 border border-forest/10 dark:border-white/10">
            <div>
              <p className="text-xs font-bold text-forest dark:text-cream uppercase tracking-wide">
                Free Course Option
              </p>
              <p className="text-[11px] text-ink/55 dark:text-cream/55 mt-0.5">
                Check this if the course is 100% free for all students
              </p>
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={fields.isFree}
                onChange={(e) => setters.setIsFree(e.target.checked)}
                className="size-4 rounded accent-leaf cursor-pointer"
              />
              <span className="text-xs font-black text-leaf uppercase">FREE</span>
            </label>
          </div>

          {/* Direct Upload to Bunny Stream (strictly targets Library #768113) */}
          {setters.setBunnyVideoFile && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.06] dark:bg-amber-950/20 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-black text-forest dark:text-cream uppercase tracking-wide flex items-center gap-1.5">
                    <UploadCloud size={15} className="text-amber-500" />
                    Direct Upload to Bunny Stream
                  </p>
                  <p className="text-[11px] text-ink/60 dark:text-cream/60 mt-0.5">
                    Click Save after picking a video — uploads straight in the background with live % progress on the course card and auto-publishes when done.
                  </p>
                </div>
                <span className="rounded-full bg-forest text-white dark:bg-emerald-600 px-2.5 py-0.5 text-[10px] font-black shrink-0">
                  Library #{process.env.NEXT_PUBLIC_BUNNY_LIBRARY_ID || "768113"}
                </span>
              </div>

              {fields.bunnyVideoFile ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-white dark:bg-white/10 px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Video size={17} className="text-emerald-600 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-forest dark:text-cream truncate">
                          {fields.bunnyVideoFile.name}
                        </p>
                        <p className="text-[10px] text-ink/55 dark:text-cream/55">
                          {formatBytesCompact(fields.bunnyVideoFile.size)} · Ready to upload on Save
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setters.setBunnyVideoFile?.(null)}
                      className="rounded-lg p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                      title="Remove selected video"
                    >
                      <X size={15} />
                    </button>
                  </div>

                  {setters.setAutoPublishMode && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className="font-bold text-ink/60 dark:text-cream/60">Auto-publish:</span>
                      <button
                        type="button"
                        onClick={() => setters.setAutoPublishMode?.("after_encoding")}
                        className={`rounded-full px-2.5 py-1 font-bold transition cursor-pointer ${
                          (fields.autoPublishMode ?? "after_encoding") === "after_encoding"
                            ? "bg-forest text-white dark:bg-emerald-600"
                            : "bg-white dark:bg-white/10 text-forest dark:text-cream border border-forest/15 dark:border-white/15"
                        }`}
                      >
                        After Bunny finishes encoding (Recommended)
                      </button>
                      <button
                        type="button"
                        onClick={() => setters.setAutoPublishMode?.("on_upload")}
                        className={`rounded-full px-2.5 py-1 font-bold transition cursor-pointer ${
                          fields.autoPublishMode === "on_upload"
                            ? "bg-forest text-white dark:bg-emerald-600"
                            : "bg-white dark:bg-white/10 text-forest dark:text-cream border border-forest/15 dark:border-white/15"
                        }`}
                      >
                        As soon as upload hits 100%
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <label className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-amber-500/45 bg-white/80 hover:bg-white dark:bg-white/5 dark:hover:bg-white/10 px-4 py-3 text-xs font-black text-forest dark:text-cream transition cursor-pointer">
                  <UploadCloud size={16} className="text-amber-500" />
                  <span>Select Video File (MP4, MOV, MKV, WEBM)</span>
                  <input
                    type="file"
                    accept="video/*,.mp4,.mov,.mkv,.webm"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setters.setBunnyVideoFile?.(f);
                      e.target.value = "";
                    }}
                  />
                </label>
              )}
            </div>
          )}

          {/* Video fields — Optional when Upcoming Course or uploading a file */}
          <Field
            label={
              fields.bunnyVideoFile
                ? "Bunny Stream Video ID (Auto-filled after Save)"
                : isUpcoming
                ? "Bunny Stream Video ID (Optional for Upcoming Course)"
                : "Bunny Stream Video ID (Or paste existing ID)"
            }
            hint={
              fields.bunnyVideoFile
                ? "A new Video ID will be created automatically in Library #768113 when you click Save."
                : isUpcoming
                ? "Optional now. You can upload or link the video later before launch."
                : "Found in Bunny Stream Library #768113 under Video ID. Priority streaming."
            }
          >
            <div className={wrapCls}>
              <span className="shrink-0 text-sm font-black text-amber-500">🐰</span>
              <input
                value={fields.bunnyVideoId}
                onChange={(e) => setters.setBunnyVideoId(e.target.value)}
                placeholder="e.g. 8f7d9a12-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                className={inputCls}
              />
            </div>
          </Field>

          <Field
            label={isUpcoming ? "YouTube Link (Optional for Upcoming Course)" : "YouTube Link (Fallback / Alternative)"}
            hint={isUpcoming ? "Optional for upcoming course. Leave blank if video not ready." : undefined}
          >
            <div className={wrapCls}>
              <Youtube size={17} className="shrink-0 text-red-500" />
              <input
                value={fields.youtubeUrl}
                onChange={(e) => setters.setYoutubeUrl(e.target.value)}
                placeholder="https://youtu.be/..."
                className={inputCls}
              />
            </div>
          </Field>

          {/* Thumbnail with Cloudflare R2 Upload */}
          <Field
            label="Course Thumbnail (URL or Upload)"
            hint="Upload promotional cover image directly to Cloudflare R2 (auto-optimized to WebP) or paste an image URL."
          >
            <div className="space-y-2">
              <div className={wrapCls}>
                <ImageIcon size={17} className="shrink-0 text-leaf" />
                <input
                  value={fields.thumbnailUrl}
                  onChange={(e) => setters.setThumbnailUrl(e.target.value)}
                  placeholder="https://example.com/image.jpg"
                  className={inputCls}
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={handleThumbnailUpload}
                  disabled={uploadingThumb}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingThumb}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-forest/15 dark:border-white/15 px-3 py-1.5 text-xs font-bold bg-linen hover:bg-forest/10 dark:bg-white/10 text-forest dark:text-cream transition cursor-pointer disabled:opacity-50"
                >
                  {uploadingThumb ? <Loader2 size={13} className="animate-spin text-leaf" /> : <Upload size={13} className="text-leaf" />}
                  {uploadingThumb ? "Optimizing & Uploading to R2..." : "Upload Cover to R2"}
                </button>
                {fields.thumbnailUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setters.setThumbnailUrl("");
                      setThumbOptimization(null);
                    }}
                    className="text-xs text-red-500 hover:underline cursor-pointer"
                  >
                    Clear thumbnail
                  </button>
                )}
              </div>
              {thumbOptimization && (
                <p className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 size={13} />
                  {thumbOptimization}
                </p>
              )}
            </div>
          </Field>

          {/* Multiple PDF Course Materials Manager */}
          <div className="rounded-2xl border border-forest/15 dark:border-white/15 bg-linen/50 dark:bg-white/5 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
              <div>
                <label className="text-xs font-bold text-forest dark:text-cream uppercase tracking-wide flex items-center gap-1.5">
                  <FileText size={14} className="text-leaf" />
                  Course PDF Materials & Guides ({fields.pdfMaterials.length})
                </label>
                <p className="text-[11px] text-ink/55 dark:text-cream/55">
                  Attach formulation sheets, ingredient source lists, or safety guides. Only enrolled students can download them.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  id="multi-pdf-upload-input"
                  accept="application/pdf,.pdf"
                  multiple
                  className="hidden"
                  onChange={handlePdfUpload}
                  disabled={uploadingPdf}
                />
                <label
                  htmlFor="multi-pdf-upload-input"
                  className={`inline-flex items-center gap-1.5 rounded-xl border border-forest/15 dark:border-white/15 px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                    uploadingPdf
                      ? "bg-forest/10 text-forest cursor-wait"
                      : "bg-white dark:bg-white/10 text-forest dark:text-cream hover:bg-forest/5 shadow-xs"
                  }`}
                >
                  {uploadingPdf ? <Loader2 size={13} className="animate-spin text-leaf" /> : <Upload size={13} className="text-leaf" />}
                  {uploadingPdf ? "Uploading..." : "Upload PDF(s)"}
                </label>
                <button
                  type="button"
                  onClick={() => addEmptyPdfItem()}
                  className="inline-flex items-center gap-1 rounded-xl bg-forest/10 hover:bg-forest/15 text-forest dark:bg-white/10 dark:text-cream px-3 py-1.5 text-xs font-bold transition cursor-pointer"
                >
                  <Plus size={13} /> Add Link
                </button>
              </div>
            </div>

            {uploadError && (
              <p className="text-xs font-semibold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30 p-2 rounded-xl border border-red-200 dark:border-red-900/40">
                {uploadError}
              </p>
            )}

            {/* Quick Formulation Presets */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] font-bold text-ink/40 dark:text-cream/40 uppercase">Quick Presets:</span>
              {[
                "Formulation Recipe Sheet",
                "Raw Material Sourcing List",
                "Safety & INCI Specs",
                "Batch Quality Checklist",
              ].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => addEmptyPdfItem(preset)}
                  className="rounded-lg border border-forest/15 bg-white dark:bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-forest dark:text-cream hover:border-leaf/50 hover:text-leaf transition cursor-pointer"
                >
                  + {preset}
                </button>
              ))}
            </div>

            {/* PDF Optimization Status */}
            {pdfOptimization && (
              <p className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 size={13} />
                {pdfOptimization}
              </p>
            )}

            {/* PDF List */}
            {fields.pdfMaterials.length === 0 ? (
              <div className="rounded-xl border border-dashed border-forest/20 dark:border-white/20 p-4 text-center">
                <FileText size={22} className="mx-auto text-ink/30 dark:text-cream/30 mb-1" />
                <p className="text-xs font-semibold text-ink/60 dark:text-cream/60">No PDF documents attached yet.</p>
                <p className="text-[11px] text-ink/40 dark:text-cream/40 mt-0.5">
                  Click <b>Upload PDF(s)</b> to upload files or <b>Add Link</b> to link external document URLs.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 pt-1">
                {fields.pdfMaterials.map((item, idx) => (
                  <div
                    key={item.id || idx}
                    className="p-3 rounded-xl border border-forest/10 bg-white dark:bg-white/5 dark:border-white/10 space-y-2 shadow-xs transition hover:border-forest/20"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-1">
                        <span className="grid size-5 place-items-center rounded-full bg-forest/10 dark:bg-white/10 text-[10px] font-black text-forest dark:text-cream shrink-0">
                          {idx + 1}
                        </span>
                        <input
                          value={item.title}
                          onChange={(e) => updatePdfItem(idx, { title: e.target.value })}
                          placeholder="PDF Name / Display Label (e.g. Formulation Recipe Notes)"
                          className="flex-1 bg-transparent text-xs font-bold text-forest dark:text-cream outline-none placeholder:text-ink/30"
                        />
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.size && (
                          <span className="text-[10px] text-ink/50 dark:text-cream/50 font-mono px-1.5 py-0.5 rounded bg-forest/5 dark:bg-white/5">
                            {item.size}
                          </span>
                        )}
                        {item.url && (
                          <a
                            href={`/api/community/download?url=${encodeURIComponent(item.url)}&name=${encodeURIComponent(item.title || "document")}&view=true`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-leaf hover:underline px-2 py-1 rounded bg-leaf/10"
                            title="Preview PDF"
                          >
                            <ExternalLink size={12} /> Test
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => removePdfItem(idx)}
                          className="text-ink/40 hover:text-red-600 transition p-1 cursor-pointer"
                          title="Remove PDF"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    {/* PDF URL Input */}
                    <div className="flex items-center gap-2 rounded-lg bg-linen/60 dark:bg-white/5 px-2.5 py-1.5 border border-forest/10 dark:border-white/10">
                      <Link2 size={13} className="shrink-0 text-ink/40 dark:text-cream/40" />
                      <input
                        value={item.url}
                        onChange={(e) => updatePdfItem(idx, { url: e.target.value })}
                        placeholder="PDF File URL (https://... or uploaded file)"
                        className="w-full bg-transparent text-[11px] font-mono outline-none text-ink/80 dark:text-cream/80 placeholder:text-ink/30"
                      />
                    </div>

                    {/* Optional Description / Subtitle */}
                    <input
                      value={item.description || ""}
                      onChange={(e) => updatePdfItem(idx, { description: e.target.value })}
                      placeholder="Optional notes for students (e.g. Includes batch formulation percentages & suppliers)"
                      className="w-full bg-transparent text-[11px] text-ink/60 dark:text-cream/60 outline-none placeholder:text-ink/30 italic"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Dynamic Access Duration & Pricing Variants */}
          {!fields.isFree ? (
            <div className="rounded-2xl border border-forest/15 dark:border-white/15 bg-linen/50 dark:bg-white/5 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                <div>
                  <label className="text-xs font-bold text-forest dark:text-cream uppercase tracking-wide flex items-center gap-1.5">
                    <Clock size={14} className="text-leaf" />
                    Access Duration &amp; Pricing Variants
                  </label>
                  <p className="text-[11px] text-ink/55 dark:text-cream/55">
                    {isUpcoming ? "Configure pre-booking fee for each access duration." : "Add flexible duration plans (e.g. 6 Months, 1 Year)."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const newId = `var_${Date.now()}`;
                    setters.setVariants([
                      ...fields.variants,
                      { id: newId, name: "Custom Access", price: "249", isDefault: false },
                    ]);
                  }}
                  className="inline-flex items-center gap-1 self-start sm:self-auto rounded-xl bg-forest/10 hover:bg-forest/15 text-forest dark:bg-white/10 dark:text-cream px-3 py-1.5 text-xs font-bold transition cursor-pointer"
                >
                  <Plus size={13} /> Add Variant
                </button>
              </div>

              {/* Quick Presets */}
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[10px] font-bold text-ink/40 dark:text-cream/40 uppercase">Quick Add:</span>
                {[
                  { name: "3 Months Access", price: "149" },
                  { name: "6 Months Access", price: "199" },
                  { name: "1 Year Access", price: "299" },
                  { name: "Lifetime Access", price: "499" },
                ].map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => {
                      if (fields.variants.some((v) => v.name.toLowerCase() === preset.name.toLowerCase())) return;
                      setters.setVariants([
                        ...fields.variants,
                        { id: `var_${Date.now()}`, name: preset.name, price: preset.price, isDefault: false },
                      ]);
                    }}
                    className="rounded-lg border border-forest/15 bg-white dark:bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-forest dark:text-cream hover:border-leaf/50 hover:text-leaf transition cursor-pointer"
                  >
                    + {preset.name}
                  </button>
                ))}
              </div>

              {/* Variant Rows */}
              <div className="space-y-2 pt-1">
                {fields.variants.map((v, idx) => {
                  const enhanced = liveEnhancedVariants[idx];
                  return (
                    <div
                      key={v.id || idx}
                      className={`flex flex-wrap sm:flex-nowrap items-center gap-2 p-2.5 rounded-xl border transition ${
                        v.isDefault
                          ? "border-leaf/50 bg-leaf/5 shadow-sm"
                          : "border-forest/10 bg-white dark:bg-white/5 dark:border-white/10"
                      }`}
                    >
                      {/* Plan Name */}
                      <div className="flex-1 min-w-[140px] flex items-center gap-1.5 flex-wrap">
                        <input
                          value={v.name}
                          onChange={(e) => {
                            const next = [...fields.variants];
                            next[idx].name = e.target.value;
                            setters.setVariants(next);
                          }}
                          placeholder="e.g. 6 Months Access"
                          className="w-full bg-transparent text-xs font-bold text-forest dark:text-cream outline-none placeholder:text-ink/30"
                        />
                        {/* Live Savings / Best Value indicator pill */}
                        <div className="flex items-center gap-1">
                          {enhanced?.isBestValue && (
                            <span className="rounded bg-amber-500 text-white text-[9px] font-black px-1.5 py-0.5 shadow-sm shrink-0">
                              Best Value
                            </span>
                          )}
                          {enhanced?.savingsLabel && (
                            <span className="rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 text-[9px] font-black px-1.5 py-0.5 border border-emerald-300 dark:border-emerald-700 shrink-0">
                              {enhanced.savingsLabel}
                            </span>
                          )}
                          {enhanced?.monthlyRate ? (
                            <span className="text-[9px] font-semibold text-ink/40 dark:text-cream/40 shrink-0">
                              (₹{enhanced.monthlyRate}/mo)
                            </span>
                          ) : null}
                        </div>
                      </div>

                      {/* Price */}
                      <div className="flex items-center gap-1 bg-linen dark:bg-white/10 px-2.5 py-1 rounded-lg border border-forest/10 dark:border-white/10 w-28 shrink-0">
                        <span className="text-xs font-black text-leaf">₹</span>
                        <input
                          type="number"
                          min="0"
                          value={v.price}
                          onChange={(e) => {
                            const next = [...fields.variants];
                            next[idx].price = e.target.value;
                            setters.setVariants(next);
                          }}
                          placeholder="199"
                          className="w-full bg-transparent text-xs font-bold text-forest dark:text-cream outline-none"
                        />
                      </div>

                      {/* Default Radio */}
                      <button
                        type="button"
                        title="Mark as default plan"
                        onClick={() => {
                          const next = fields.variants.map((item, i) => ({
                            ...item,
                            isDefault: i === idx,
                          }));
                          setters.setVariants(next);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition shrink-0 cursor-pointer ${
                          v.isDefault
                            ? "bg-leaf text-white"
                            : "bg-forest/5 text-ink/50 hover:bg-forest/10 dark:bg-white/10 dark:text-cream/60"
                        }`}
                      >
                        {v.isDefault ? "★ Default" : "Make Default"}
                      </button>

                      {/* Delete Button */}
                      {fields.variants.length > 1 && (
                        <button
                          type="button"
                          title="Remove variant"
                          onClick={() => {
                            const next = fields.variants.filter((_, i) => i !== idx);
                            if (v.isDefault && next.length > 0) {
                              next[0].isDefault = true;
                            }
                            setters.setVariants(next);
                          }}
                          className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition shrink-0 cursor-pointer"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Smart Pricing Live Feedback Banner */}
              {liveEnhancedVariants.some((v) => v.savingsLabel || v.isBestValue) && (
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/20 p-2.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                  <Sparkles size={14} className="shrink-0 text-emerald-600" />
                  <span>
                    <strong>Smart Upsell Active:</strong> Students will see badges like{" "}
                    {liveEnhancedVariants
                      .filter((v) => v.savingsLabel)
                      .map((v) => `"${v.name} (${v.savingsLabel})"`)
                      .join(", ")}{" "}
                    encouraging them to pre-book longer access.
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-leaf/20 bg-leaf/10 p-3.5 text-xs text-leaf font-bold flex items-center gap-2">
              <CheckCircle2 size={16} /> 100% Free Course — Duration is unlimited for all students.
            </div>
          )}

          <Field label="Position (Order)" hint="Lower = appears first (1, 2, 3...)">
            <div className={wrapCls}>
              <span className="shrink-0 text-sm font-black text-leaf">#</span>
              <input
                value={fields.sortOrder}
                onChange={(e) => setters.setSortOrder(e.target.value)}
                type="number" min="1"
                placeholder="1"
                className={inputCls + " font-semibold"}
              />
            </div>
          </Field>

          <Field label="Description">
            <textarea
              value={fields.description}
              onChange={(e) => setters.setDescription(e.target.value)}
              rows={3}
              placeholder="What will students learn in this formulation course?"
              className="w-full rounded-2xl border border-forest/15 bg-linen px-4 py-3 text-sm outline-none focus:border-leaf transition resize-none dark:bg-white/5 dark:border-white/15 dark:text-cream dark:placeholder:text-cream/40"
            />
          </Field>

        </form>

        {/* Pinned Sticky Footer — always visible above mobile bottom nav */}
        <div className="shrink-0 border-t border-forest/10 dark:border-white/10 bg-white dark:bg-[#0e1f18] px-5 sm:px-6 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-2.5">
          {message && (
            <div className={`flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs sm:text-sm font-semibold ${
              message.type === "success"
                ? "bg-leaf/10 text-leaf"
                : "bg-red-50 text-red-600 dark:bg-red-950/30 dark:text-red-400"
            }`}>
              {message.type === "success" && <CheckCircle2 size={16} className="shrink-0" />}
              <span>{message.text}</span>
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            {extraFooter}
            <button
              type="button"
              onClick={handleSafeClose}
              className="flex-1 min-w-[110px] rounded-full border border-forest/15 py-3 text-sm font-bold text-forest hover:bg-forest/5 transition dark:border-white/15 dark:text-cream cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form={formId}
              disabled={loading || isUploadingAsset}
              className="flex-1 min-w-[140px] inline-flex items-center justify-center gap-2 rounded-full bg-forest py-3 text-sm font-bold text-white hover:bg-leaf transition disabled:opacity-60 cursor-pointer shadow-md"
            >
              {loading || isUploadingAsset ? <Loader2 size={16} className="animate-spin" /> : <Link2 size={16} />}
              {isUploadingAsset ? "Uploading…" : loading ? "Saving…" : submitLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  if (!portalReady) return null;
  return createPortal(modalContent, document.body);
}
