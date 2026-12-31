import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUserIsAdmin } from "@/lib/supabase/profile";
import { getBunnyLibraryId, getBunnyStreamApiKey } from "@/lib/bunny";
import { revalidateCourseCaches } from "@/app/actions/courses";
import { notifyAllUsersNewCourse } from "@/app/actions/notifications";

export const dynamic = "force-dynamic";

async function verifyAdminUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { error: "Authentication required", status: 401 as const };
  }

  const isAdmin =
    (await checkUserIsAdmin(user.id, user.email)) ||
    user.user_metadata?.role === "admin";

  if (!isAdmin) {
    return { error: "Admin privileges required", status: 403 as const };
  }

  return { user };
}

/**
 * Checks real encoding status in this project's Bunny Stream library (e.g. 768113)
 * and optionally publishes the course + updates duration once the video is uploaded/encoded.
 *
 * Bunny status codes:
 *  0=Created, 1=Uploaded, 2=Processing, 3=Transcoding, 4=Finished, 5=Error, 6=UploadFailed
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await verifyAdminUser();
    if ("error" in auth) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const libraryId = getBunnyLibraryId();
    const apiKey = getBunnyStreamApiKey();
    if (!libraryId || !apiKey) {
      return NextResponse.json(
        { error: "Bunny Stream credentials missing." },
        { status: 500 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const courseId = typeof body?.courseId === "string" ? body.courseId.trim() : "";
    const videoId = typeof body?.videoId === "string" ? body.videoId.trim() : "";
    const action = body?.action === "publish" ? "publish" : "status";
    const desiredPublished = body?.desiredPublished !== false;
    const isNewCourse = Boolean(body?.isNewCourse);

    if (!videoId) {
      return NextResponse.json({ error: "videoId is required." }, { status: 400 });
    }

    // Read status strictly from this project's configured Bunny Stream library
    let bunnyStatus = 0;
    let encodeProgress = 0;
    let lengthSeconds = 0;

    try {
      const statusRes = await fetch(
        `https://video.bunnycdn.com/library/${encodeURIComponent(libraryId)}/videos/${encodeURIComponent(videoId)}`,
        {
          headers: {
            AccessKey: apiKey,
            Accept: "application/json",
          },
          cache: "no-store",
        }
      );

      if (statusRes.ok) {
        const info = (await statusRes.json()) as {
          status?: number;
          encodeProgress?: number;
          length?: number;
          videoLibraryId?: number | string;
        };

        if (
          info.videoLibraryId !== undefined &&
          String(info.videoLibraryId) !== String(libraryId)
        ) {
          return NextResponse.json(
            { error: `Library mismatch for video ${videoId}.` },
            { status: 400 }
          );
        }

        bunnyStatus = Number(info.status ?? 0);
        encodeProgress = Math.max(0, Math.min(100, Number(info.encodeProgress ?? 0)));
        lengthSeconds = Math.max(0, Number(info.length ?? 0));
      }
    } catch (err: any) {
      console.warn("[bunny/complete] Status check warning:", err?.message);
    }

    let publishedNow = false;
    let courseSlug: string | undefined;

    if (courseId && (action === "publish" || bunnyStatus === 4)) {
      const shouldPublish = action === "publish" && desiredPublished;
      const admin = createAdminClient();

      const { data: existingCourse } = await admin
        .from("lms_courses")
        .select("id, slug, title, published, duration_minutes")
        .eq("id", courseId)
        .maybeSingle();

      if (existingCourse) {
        courseSlug = existingCourse.slug;
        const durationMinutes =
          lengthSeconds > 0 ? Math.max(1, Math.round(lengthSeconds / 60)) : existingCourse.duration_minutes;

        const updatePayload: Record<string, any> = {
          updated_at: new Date().toISOString(),
        };

        if (lengthSeconds > 0) {
          updatePayload.duration_minutes = durationMinutes;
        }
        if (shouldPublish && !existingCourse.published) {
          updatePayload.published = true;
          publishedNow = true;
        }

        if (Object.keys(updatePayload).length > 1) {
          await admin.from("lms_courses").update(updatePayload).eq("id", courseId);
        }

        if (publishedNow && isNewCourse) {
          try {
            await notifyAllUsersNewCourse(existingCourse.title, existingCourse.slug);
          } catch (notifErr) {
            console.warn("[bunny/complete] New course notify warning:", notifErr);
          }
        }

        await revalidateCourseCaches(existingCourse.slug);
      }
    }

    return NextResponse.json({
      success: true,
      libraryId: String(libraryId),
      videoId,
      status: bunnyStatus,
      encodeProgress,
      lengthSeconds,
      published: publishedNow,
      courseSlug,
    });
  } catch (err: any) {
    console.error("[bunny/complete] Unhandled error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to finalize Bunny Stream upload." },
      { status: 500 }
    );
  }
}
