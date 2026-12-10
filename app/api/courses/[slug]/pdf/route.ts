import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parsePdfResources, CoursePdfResource } from "@/lib/course-pdfs";
import { checkUserIsAdmin } from "@/lib/supabase/profile";
import { isLaunchDateInFutureIST } from "@/lib/course-data";
import {
  isEnrollmentExpired,
  resolveEnrollmentWithRequestFallback,
} from "@/lib/enrollment-expiry";
import { v2 as cloudinary } from "cloudinary";

export const dynamic = "force-dynamic";

type CachedPdfEntry = {
  bytes: Uint8Array;
  expiresAt: number;
};

const PDF_CACHE_TTL_MS = 15 * 60 * 1000;
const PDF_CACHE_MAX_ENTRIES = 25;

function getServerPdfCache(): Map<string, CachedPdfEntry> {
  const g = globalThis as unknown as { __lmsPdfBufferCache?: Map<string, CachedPdfEntry> };
  if (!g.__lmsPdfBufferCache) {
    g.__lmsPdfBufferCache = new Map();
  }
  return g.__lmsPdfBufferCache;
}

function getCachedPdfBytes(url: string): Uint8Array | null {
  const cache = getServerPdfCache();
  const entry = cache.get(url);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(url);
    return null;
  }
  return entry.bytes;
}

function setCachedPdfBytes(url: string, bytes: Uint8Array) {
  // Skip caching huge files (> 25 MB) to keep server RAM lean
  if (bytes.byteLength > 25 * 1024 * 1024) return;
  const cache = getServerPdfCache();
  if (cache.size >= PDF_CACHE_MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey) cache.delete(oldestKey);
  }
  cache.set(url, { bytes, expiresAt: Date.now() + PDF_CACHE_TTL_MS });
}

function getCloudinary() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("Cloudinary credentials missing");
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });

  return cloudinary;
}

function getSignedPdfUrl(fileUrl: string, isDownload: boolean): string {
  try {
    if (fileUrl.includes("cloudinary.com") && fileUrl.includes("/raw/upload/")) {
      const cld = getCloudinary();
      const match = fileUrl.match(/\/raw\/upload\/(?:v\d+\/)?(.+)$/);
      if (match && match[1]) {
        const publicId = decodeURIComponent(match[1]);
        return cld.utils.private_download_url(publicId, "", {
          resource_type: "raw",
          type: "upload",
          attachment: isDownload,
          expires_at: Math.floor(Date.now() / 1000) + 3600,
        });
      }
    } else if (fileUrl.includes("cloudinary.com") && fileUrl.includes("/image/upload/")) {
      const cld = getCloudinary();
      const match = fileUrl.match(/\/image\/upload\/(?:v\d+\/)?(.+)$/);
      if (match && match[1]) {
        const publicId = decodeURIComponent(match[1]).replace(/\.[^/.]+$/, "");
        return cld.url(publicId, {
          resource_type: "image",
          flags: isDownload ? "attachment" : undefined,
          secure: true,
        });
      }
    }
  } catch (err) {
    console.error("[course-pdf] Error signing Cloudinary URL:", err);
  }
  return fileUrl;
}

function safePdfFilename(title?: string | null) {
  const base = (title || "course-notes")
    .replace(/[^a-z0-9\s._-]/gi, "")
    .trim()
    .replace(/\s+/g, " ")
    || "course-notes";
  return base.toLowerCase().endsWith(".pdf") ? base : `${base}.pdf`;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const admin = createAdminClient();
    const supabase = await createClient();

    // 1. Run course lookup and user auth check in parallel to cut latency
    const [courseRes, authRes] = await Promise.all([
      admin.from("lms_courses").select("*").eq("slug", slug).maybeSingle(),
      supabase.auth.getUser(),
    ]);

    const { data: course, error: courseError } = courseRes;
    const user = authRes.data?.user;

    if (courseError) {
      console.error("[Course PDF Access] Course lookup error:", courseError.message);
      return NextResponse.json({ error: "Failed to look up course." }, { status: 500 });
    }

    if (!course) {
      return NextResponse.json({ error: "Course not found." }, { status: 404 });
    }

    if (!user) {
      return NextResponse.json(
        { error: "Access restricted. Please log in to view formulation notes." },
        { status: 401 }
      );
    }

    // 2. Query extra PDF resources and check admin role in parallel
    const [extraResResult, isAdmin] = await Promise.all([
      admin.from("lms_pdf_resources").select("id, title, storage_path").eq("course_id", course.id),
      checkUserIsAdmin(user.id, user.email),
    ]);
    const extraResources = extraResResult.data;

    // Combine all PDF resources
    const allResources: CoursePdfResource[] = parsePdfResources(
      course.pdf_resources,
      course.pdf_url,
      course.title
    );

    if (extraResources && extraResources.length > 0) {
      const seen = new Set(allResources.map((r) => r.url));
      extraResources.forEach((res: any, idx: number) => {
        if (res.storage_path && !seen.has(res.storage_path)) {
          allResources.push({
            id: String(res.id || `pdf_res_${idx + 1}`),
            title: res.title || `Formulation Note ${idx + 1}`,
            url: res.storage_path,
          });
          seen.add(res.storage_path);
        }
      });
    }

    if (allResources.length === 0) {
      return NextResponse.json(
        { error: "No formulation PDF handbook attached to this course yet." },
        { status: 404 }
      );
    }

    // 3. Check course access rights:
    const isFreeCourse = Boolean(course.is_free) || Number(course.price_inr) === 0;
    const isUpcomingCourse =
      course.availability_status === "upcoming" || Boolean(course.is_upcoming);
    const isUpcomingLocked =
      isUpcomingCourse && isLaunchDateInFutureIST(course.launch_date) && !isAdmin;

    if (isUpcomingLocked) {
      return NextResponse.json(
        { error: "This course launches soon. PDF materials unlock on the launch date." },
        { status: 403 }
      );
    }

    if (!isAdmin && !isFreeCourse) {
      // Verify active non-expired enrollment in lms_enrollments
      const { data: rawEnrollment } = await admin
        .from("lms_enrollments")
        .select("*")
        .eq("user_id", user.id)
        .eq("course_id", course.id)
        .maybeSingle();

      const enrollment = await resolveEnrollmentWithRequestFallback(admin, rawEnrollment);

      let hasApprovedRequest = false;
      if (!enrollment) {
        const { data: reqs } = await admin
          .from("lms_enrollment_requests")
          .select("id, status, course_ids, selected_all")
          .eq("user_id", user.id)
          .in("status", ["approved", "active"]);

        hasApprovedRequest = Boolean(
          (reqs ?? []).some(
            (r: any) =>
              r.selected_all ||
              (Array.isArray(r.course_ids) && r.course_ids.includes(course.id))
          )
        );
      }

      if (
        !hasApprovedRequest &&
        (!enrollment || enrollment.status !== "active" || isEnrollmentExpired(enrollment))
      ) {
        const isExpired = Boolean(
          enrollment && (enrollment.status === "expired" || isEnrollmentExpired(enrollment))
        );
        return NextResponse.json(
          {
            error: isExpired
              ? "Your access to this course has expired. Please re-enroll to view formulation PDFs."
              : "Access restricted. Only enrolled students can view formulation notes and PDFs for this course.",
          },
          { status: 403 }
        );
      }
    }

    // 4. Resolve which PDF was requested
    const requestedId = req.nextUrl.searchParams.get("id");
    const requestedIndex = req.nextUrl.searchParams.get("index");

    let targetPdf: CoursePdfResource = allResources[0];

    if (requestedId) {
      const found = allResources.find((r) => r.id === requestedId || r.url === requestedId);
      if (found) targetPdf = found;
    } else if (requestedIndex !== null && !isNaN(Number(requestedIndex))) {
      const idx = Number(requestedIndex);
      if (idx >= 0 && idx < allResources.length) {
        targetPdf = allResources[idx];
      }
    }

    const wantsDownload = req.nextUrl.searchParams.get("download") === "true";
    const filename = safePdfFilename(targetPdf.title || course.title);
    const encodedFilename = encodeURIComponent(filename);

    // Serve from server memory cache when available (auth & enrollment already verified above)
    let pdfBytes = getCachedPdfBytes(targetPdf.url);
    if (!pdfBytes) {
      const targetUrl = getSignedPdfUrl(targetPdf.url, wantsDownload);
      const upstreamRes = await fetch(targetUrl);

      if (!upstreamRes.ok || !upstreamRes.body) {
        if (wantsDownload) {
          return NextResponse.redirect(targetUrl);
        }
        return NextResponse.json(
          { error: "Unable to load PDF preview right now. Please try again." },
          { status: 502 }
        );
      }

      const buf = await upstreamRes.arrayBuffer();
      pdfBytes = new Uint8Array(buf);
      setCachedPdfBytes(targetPdf.url, pdfBytes);
    }

    return new Response(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Length": String(pdfBytes.byteLength),
        "Content-Disposition": `${wantsDownload ? "attachment" : "inline"}; filename="${filename}"; filename*=UTF-8''${encodedFilename}`,
        "Cache-Control": "private, max-age=180",
        "Vary": "Cookie",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err: any) {
    console.error("[Course PDF Access] Error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to process PDF request." },
      { status: 500 }
    );
  }
}
