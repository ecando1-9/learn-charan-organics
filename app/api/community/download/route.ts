import { NextRequest, NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUserIsAdmin } from "@/lib/supabase/profile";
import {
  isEnrollmentExpired,
  resolveEnrollmentWithRequestFallback,
} from "@/lib/enrollment-expiry";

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

export const dynamic = "force-dynamic";

function isAllowedDownloadUrl(fileUrl: string) {
  try {
    const url = new URL(fileUrl);
    if (url.protocol !== "https:") return false;

    const host = url.hostname.toLowerCase();
    const r2PublicHost = process.env.R2_PUBLIC_URL
      ? (() => {
          try {
            return new URL(process.env.R2_PUBLIC_URL).hostname.toLowerCase();
          } catch {
            return "";
          }
        })()
      : "";

    return (
      host === "media.charanorganics.com" ||
      (r2PublicHost !== "" && host === r2PublicHost) ||
      host.endsWith(".r2.dev") ||
      host.endsWith(".r2.cloudflarestorage.com") ||
      host.endsWith("cloudinary.com") ||
      host.endsWith("res.cloudinary.com") ||
      host.endsWith("b-cdn.net")
    );
  } catch {
    return false;
  }
}

function accessDeniedResponse(
  req: NextRequest,
  status: 401 | 403,
  title: string,
  message: string,
  ctaLabel: string,
  ctaHref: string
) {
  const acceptsHtml = (req.headers.get("accept") || "").includes("text/html");
  if (!acceptsHtml) {
    return NextResponse.json({ error: message }, { status });
  }

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title} | Charan Organics Academy</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #f6f4ef; color: #162e23; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 24px; box-sizing: border-box; }
    .card { background: #ffffff; border: 1px solid rgba(22,46,35,0.12); border-radius: 24px; max-width: 440px; width: 100%; padding: 36px 28px; text-align: center; box-shadow: 0 12px 32px rgba(22,46,35,0.08); }
    .icon { width: 52px; height: 52px; border-radius: 50%; background: #fef2f2; color: #dc2626; display: inline-flex; align-items: center; justify-content: center; font-size: 24px; margin-bottom: 16px; }
    h1 { font-size: 22px; margin: 0 0 10px; font-weight: 800; }
    p { font-size: 14px; line-height: 1.55; color: rgba(22,46,35,0.72); margin: 0 0 24px; }
    a { display: inline-block; background: #162e23; color: #fff; text-decoration: none; font-weight: 700; font-size: 14px; padding: 12px 26px; border-radius: 999px; }
    a:hover { background: #2f6f4e; }
  </style>
</head>
<body>
  <div class="card">
    <div class="icon">🔒</div>
    <h1>${title}</h1>
    <p>${message}</p>
    <a href="${ctaHref}">${ctaLabel}</a>
  </div>
</body>
</html>`;

  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(req: NextRequest) {
  try {
    // Require authenticated user before serving any file
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return accessDeniedResponse(
        req,
        401,
        "Please Log In",
        "You don't have access to this file. Please log in to your account to continue.",
        "Log In",
        "/login"
      );
    }

    const { searchParams } = new URL(req.url);
    const fileUrl = searchParams.get("url");
    const requestedName = searchParams.get("name") || "download";
    const wantsView = searchParams.get("view") === "true";

    if (!fileUrl) {
      return NextResponse.json({ error: "Missing file URL" }, { status: 400 });
    }

    if (!isAllowedDownloadUrl(fileUrl)) {
      return NextResponse.json({ error: "Unsupported download URL" }, { status: 400 });
    }

    // Security check: if this URL is attached to a course, require admin or active enrollment
    const admin = createAdminClient();
    const isAdmin = await checkUserIsAdmin(user.id, user.email);

    if (!isAdmin) {
      const { data: matchedPdfRows } = await admin
        .from("lms_pdf_resources")
        .select("course_id")
        .eq("storage_path", fileUrl);

      const matchedCourseIds = new Set<string>(
        (matchedPdfRows ?? []).map((r: any) => r.course_id).filter(Boolean)
      );

      // Also check legacy lms_courses.pdf_url
      const { data: legacyCourses } = await admin
        .from("lms_courses")
        .select("id")
        .eq("pdf_url", fileUrl);

      for (const c of legacyCourses ?? []) {
        if (c?.id) matchedCourseIds.add(c.id);
      }

      if (matchedCourseIds.size > 0) {
        let hasAccess = false;
        for (const courseId of matchedCourseIds) {
          const { data: course } = await admin
            .from("lms_courses")
            .select("id, price_inr, is_free")
            .eq("id", courseId)
            .maybeSingle();

          if (course && (Boolean((course as any).is_free) || Number(course.price_inr) === 0)) {
            hasAccess = true;
            break;
          }

          const { data: rawEnrollment } = await admin
            .from("lms_enrollments")
            .select("*")
            .eq("user_id", user.id)
            .eq("course_id", courseId)
            .maybeSingle();

          const enrollment = await resolveEnrollmentWithRequestFallback(admin, rawEnrollment);
          if (enrollment && enrollment.status === "active" && !isEnrollmentExpired(enrollment)) {
            hasAccess = true;
            break;
          }
        }

        if (!hasAccess) {
          return accessDeniedResponse(
            req,
            403,
            "Course Access Required",
            "You don't have access to this PDF. Please enroll in this course to unlock it.",
            "Browse Courses",
            "/courses"
          );
        }
      }
    }

    let downloadUrl = fileUrl;

    // Handle Cloudinary raw files (e.g. PDFs, docs, zips) with signed URLs
    if (fileUrl.includes("cloudinary.com") && fileUrl.includes("/raw/upload/")) {
      try {
        const cld = getCloudinary();
        const match = fileUrl.match(/\/raw\/upload\/(?:v\d+\/)?(.+)$/);
        if (match && match[1]) {
          const publicId = decodeURIComponent(match[1]);
          downloadUrl = cld.utils.private_download_url(publicId, "", {
            resource_type: "raw",
            type: "upload",
            attachment: !wantsView,
            expires_at: Math.floor(Date.now() / 1000) + 3600,
          });
        }
      } catch (err) {
        console.error("[download] Error generating signed Cloudinary raw URL:", err);
      }
    } else if (fileUrl.includes("cloudinary.com") && fileUrl.includes("/image/upload/")) {
      // For images on Cloudinary, add fl_attachment transformation flag
      try {
        const cld = getCloudinary();
        const match = fileUrl.match(/\/image\/upload\/(?:v\d+\/)?(.+)$/);
        if (match && match[1]) {
          const publicId = decodeURIComponent(match[1]);
          // Strip extension if present in publicId for image
          const cleanPublicId = publicId.replace(/\.[^/.]+$/, "");
          downloadUrl = cld.url(cleanPublicId, {
            resource_type: "image",
            flags: !wantsView ? "attachment" : undefined,
            secure: true,
          });
        }
      } catch (err) {
        console.error("[download] Error transforming Cloudinary image URL:", err);
      }
    }

    // Fetch the target file directly and stream it back with safe attachment headers
    const upstreamRes = await fetch(downloadUrl);

    if (!upstreamRes.ok) {
      // Fallback: if upstream fetch failed, redirect the user directly to downloadUrl
      return NextResponse.redirect(downloadUrl);
    }

    let contentType = upstreamRes.headers.get("content-type") || "application/octet-stream";
    if (requestedName.toLowerCase().endsWith(".pdf") || fileUrl.toLowerCase().includes(".pdf")) {
      contentType = "application/pdf";
    }
    const safeFilename = encodeURIComponent(requestedName).replace(/['()]/g, escape);

    return new Response(upstreamRes.body, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `${wantsView ? "inline" : "attachment"}; filename="${safeFilename}"; filename*=UTF-8''${safeFilename}`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err: any) {
    console.error("[download] Unexpected error:", err);
    return NextResponse.json({ error: err.message || "Failed to download file" }, { status: 500 });
  }
}
