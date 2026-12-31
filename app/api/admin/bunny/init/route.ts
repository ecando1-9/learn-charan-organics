import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkUserIsAdmin } from "@/lib/supabase/profile";
import { getBunnyLibraryId, getBunnyStreamApiKey } from "@/lib/bunny";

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
 * Creates a video placeholder strictly inside this project's configured Bunny Stream library
 * (NEXT_PUBLIC_BUNNY_LIBRARY_ID, e.g. 768113), links the returned Video ID to lms_videos,
 * and returns a short-lived SHA-256 signed TUS upload session so the browser streams
 * large HD video files directly to Bunny without exposing the API key.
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
        {
          error:
            "Bunny Stream credentials missing. Please configure BUNNY_STREAM_API_KEY and NEXT_PUBLIC_BUNNY_LIBRARY_ID.",
        },
        { status: 500 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const rawTitle = typeof body?.title === "string" ? body.title.trim() : "";
    const videoTitle = (rawTitle || "Course Lesson Video").slice(0, 180);
    const courseId = typeof body?.courseId === "string" ? body.courseId.trim() : "";
    const lessonId = typeof body?.lessonId === "string" ? body.lessonId.trim() : "";

    // 1. Create video strictly in this project's configured Bunny Stream library
    const bunnyRes = await fetch(
      `https://video.bunnycdn.com/library/${encodeURIComponent(libraryId)}/videos`,
      {
        method: "POST",
        headers: {
          AccessKey: apiKey,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ title: videoTitle }),
      }
    );

    if (!bunnyRes.ok) {
      const errText = await bunnyRes.text().catch(() => "");
      console.error("[bunny/init] Create video failed:", bunnyRes.status, errText);
      return NextResponse.json(
        {
          error: `Bunny Stream rejected video creation (${bunnyRes.status}). Verify BUNNY_STREAM_API_KEY belongs to Library ${libraryId}.`,
        },
        { status: 502 }
      );
    }

    const created = (await bunnyRes.json()) as {
      guid?: string;
      videoLibraryId?: number | string;
    };

    const videoId = created?.guid?.trim();
    if (!videoId) {
      return NextResponse.json(
        { error: "Bunny Stream did not return a video ID." },
        { status: 502 }
      );
    }

    // Hard safety guard: verify Bunny placed the video in our EXACT library ID
    if (
      created.videoLibraryId !== undefined &&
      String(created.videoLibraryId) !== String(libraryId)
    ) {
      console.error(
        `[bunny/init] Library mismatch! Expected ${libraryId}, got ${created.videoLibraryId}`
      );
      return NextResponse.json(
        {
          error: `Library mismatch: expected ${libraryId} but Bunny returned ${created.videoLibraryId}. Upload aborted.`,
        },
        { status: 500 }
      );
    }

    // 2. Link the new Bunny Video ID & Library ID to the course's lesson immediately
    if (lessonId) {
      const admin = createAdminClient();
      const { data: existingVideo } = await admin
        .from("lms_videos")
        .select("id")
        .eq("lesson_id", lessonId)
        .maybeSingle();

      const payload = {
        bunny_video_id: videoId,
        bunny_library_id: String(libraryId),
      };

      if (existingVideo) {
        await admin.from("lms_videos").update(payload).eq("lesson_id", lessonId);
      } else {
        await admin
          .from("lms_videos")
          .insert({ lesson_id: lessonId, youtube_video_id: "", ...payload });
      }
    } else if (courseId) {
      // Fallback: find first lesson for this courseId if lessonId wasn't passed
      const admin = createAdminClient();
      const { data: mods } = await admin
        .from("lms_modules")
        .select("id")
        .eq("course_id", courseId)
        .order("sort_order", { ascending: true })
        .limit(1);
      const firstModId = mods?.[0]?.id;
      if (firstModId) {
        const { data: lessons } = await admin
          .from("lms_lessons")
          .select("id")
          .eq("module_id", firstModId)
          .order("sort_order", { ascending: true })
          .limit(1);
        const firstLessonId = lessons?.[0]?.id;
        if (firstLessonId) {
          const { data: existingVideo } = await admin
            .from("lms_videos")
            .select("id")
            .eq("lesson_id", firstLessonId)
            .maybeSingle();
          const payload = {
            bunny_video_id: videoId,
            bunny_library_id: String(libraryId),
          };
          if (existingVideo) {
            await admin.from("lms_videos").update(payload).eq("lesson_id", firstLessonId);
          } else {
            await admin
              .from("lms_videos")
              .insert({ lesson_id: firstLessonId, youtube_video_id: "", ...payload });
          }
        }
      }
    }

    // 3. Sign TUS upload authorization (SHA256 of libraryId + apiKey + expire + videoId)
    const expirationTime = Math.floor(Date.now() / 1000) + 6 * 3600; // 6 hours
    const signature = createHash("sha256")
      .update(`${libraryId}${apiKey}${expirationTime}${videoId}`)
      .digest("hex");

    return NextResponse.json({
      success: true,
      libraryId: String(libraryId),
      videoId,
      signature,
      expirationTime,
      tusEndpoint: "https://video.bunnycdn.com/tusupload",
    });
  } catch (err: any) {
    console.error("[bunny/init] Unhandled error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to initialize Bunny Stream upload." },
      { status: 500 }
    );
  }
}
