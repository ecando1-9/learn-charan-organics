import { ImageResponse } from "next/og";
import { transformCloudinaryOgImage } from "@/lib/share";

export const runtime = "edge";
export const alt = "Course Preview — Charan Organics Academy";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

type CourseRow = {
  title?: string | null;
  description?: string | null;
  category_id?: string | null;
  thumbnail_url?: string | null;
  youtube_url?: string | null;
  price_inr?: number | null;
  is_free?: boolean | null;
  language?: string | null;
  duration_minutes?: number | null;
  availability_status?: string | null;
};

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function fetchSafeThumbnailDataUri(url?: string | null): Promise<string | null> {
  if (!url || !url.startsWith("https://")) return null;
  const target = transformCloudinaryOgImage(url) || url;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(target, { signal: controller.signal, cache: "no-store" });
    clearTimeout(timer);

    if (!res.ok) return null;
    const type = (res.headers.get("content-type") || "").toLowerCase();
    if (!type.includes("image/jpeg") && !type.includes("image/jpg") && !type.includes("image/png")) {
      return null;
    }

    const buf = await res.arrayBuffer();
    if (buf.byteLength === 0 || buf.byteLength > 2_500_000) return null;

    const mime = type.includes("png") ? "image/png" : "image/jpeg";
    return `data:${mime};base64,${arrayBufferToBase64(buf)}`;
  } catch {
    return null;
  }
}

function getYoutubeThumb(url?: string | null): string | null {
  if (!url) return null;
  const id =
    url.match(/youtu\.be\/([a-zA-Z0-9_-]+)/)?.[1] ??
    url.match(/[?&]v=([a-zA-Z0-9_-]+)/)?.[1] ??
    url.match(/embed\/([a-zA-Z0-9_-]+)/)?.[1] ??
    null;
  return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : null;
}

async function fetchCourseWithCategory(slug: string): Promise<{
  course: CourseRow | null;
  categoryName: string | null;
}> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey || !slug) {
    return { course: null, categoryName: null };
  }

  const headers = {
    apikey: supabaseKey,
    Authorization: `Bearer ${supabaseKey}`,
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const encoded = encodeURIComponent(slug);
    const res = await fetch(
      `${supabaseUrl}/rest/v1/lms_courses?slug=eq.${encoded}&select=title,description,category_id,thumbnail_url,youtube_url,price_inr,is_free,language,duration_minutes,availability_status&limit=1`,
      { headers, signal: controller.signal, cache: "no-store" }
    );
    clearTimeout(timer);

    if (!res.ok) return { course: null, categoryName: null };
    const rows = (await res.json()) as CourseRow[];
    const course = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    if (!course) return { course: null, categoryName: null };

    let categoryName: string | null = null;
    if (course.category_id) {
      try {
        const catRes = await fetch(
          `${supabaseUrl}/rest/v1/lms_course_categories?id=eq.${encodeURIComponent(course.category_id)}&select=name&limit=1`,
          { headers, cache: "no-store" }
        );
        if (catRes.ok) {
          const catRows = (await catRes.json()) as Array<{ name?: string | null }>;
          categoryName = catRows?.[0]?.name?.trim() || null;
        }
      } catch {
        // Non-fatal fallback
      }
    }

    return { course, categoryName };
  } catch {
    return { course: null, categoryName: null };
  }
}

export default async function CourseOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const { course, categoryName } = await fetchCourseWithCategory(slug);

  const title = course?.title?.trim() || "Charan Organics Academy Course";
  const category =
    categoryName && categoryName.toLowerCase() !== title.toLowerCase()
      ? categoryName
      : "Formulation Course";
  const rawDesc =
    course?.description?.trim() ||
    "Learn natural product formulation step-by-step with video lessons, PDF notes & certificate.";
  const desc = rawDesc.length > 130 ? `${rawDesc.slice(0, 127).trim()}...` : rawDesc;

  const isFree = Boolean(course?.is_free) || Number(course?.price_inr ?? -1) === 0;
  const isUpcoming = course?.availability_status === "upcoming";
  const priceNum = Number(course?.price_inr ?? 0);
  // Use ASCII "Rs." because Satori's default bundled font omits the Rupee glyph
  const priceLabel = isUpcoming
    ? "Pre-Booking Open"
    : isFree
      ? "FREE CLASS"
      : priceNum > 0
        ? `Rs. ${Math.round(priceNum).toLocaleString("en-IN")}`
        : "Online Course";

  const language = course?.language?.trim() || "Online";
  const duration =
    course?.duration_minutes && course.duration_minutes > 0
      ? `${course.duration_minutes} min`
      : "Video Lesson";

  const thumbUrl = course?.thumbnail_url || getYoutubeThumb(course?.youtube_url);
  const thumbDataUri = await fetchSafeThumbnailDataUri(thumbUrl);

  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "row",
          background: "linear-gradient(135deg, #092118 0%, #12382a 60%, #1c533c 100%)",
          color: "#fffaf0",
          padding: "48px 54px",
          fontFamily: "sans-serif",
          gap: "40px",
          alignItems: "center",
        }}
      >
        {/* Left info column */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            flex: 1,
            height: "100%",
          }}
        >
          {/* Category + Price */}
          <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px" }}>
              <div
                style={{
                  display: "flex",
                  padding: "8px 18px",
                  borderRadius: "9999px",
                  background: "rgba(134, 239, 172, 0.16)",
                  border: "1.5px solid rgba(134, 239, 172, 0.4)",
                  color: "#86efac",
                  fontSize: "17px",
                  fontWeight: 800,
                }}
              >
                {category}
              </div>
              <div
                style={{
                  display: "flex",
                  padding: "8px 18px",
                  borderRadius: "9999px",
                  background: isFree
                    ? "#16a34a"
                    : isUpcoming
                      ? "#d97706"
                      : "rgba(251, 191, 36, 0.2)",
                  border: isFree || isUpcoming ? "none" : "1.5px solid rgba(251, 191, 36, 0.5)",
                  color: isFree || isUpcoming ? "#ffffff" : "#fde68a",
                  fontSize: "17px",
                  fontWeight: 900,
                }}
              >
                {priceLabel}
              </div>
            </div>

            <div
              style={{
                display: "flex",
                fontSize: title.length > 48 ? "40px" : title.length > 32 ? "46px" : "52px",
                fontWeight: 900,
                lineHeight: 1.09,
                letterSpacing: "-0.02em",
                color: "#ffffff",
              }}
            >
              {title}
            </div>

            <div
              style={{
                display: "flex",
                fontSize: "21px",
                lineHeight: 1.4,
                color: "rgba(255, 250, 240, 0.84)",
              }}
            >
              {desc}
            </div>
          </div>

          {/* Bottom meta */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "12px",
              borderTop: "1px solid rgba(255,255,255,0.16)",
              paddingTop: "18px",
            }}
          >
            <div
              style={{
                display: "flex",
                gap: "16px",
                fontSize: "18px",
                fontWeight: 700,
                color: "#d1fae5",
              }}
            >
              <span>{language}</span>
              <span style={{ color: "rgba(255,255,255,0.35)" }}>•</span>
              <span>{duration}</span>
              <span style={{ color: "rgba(255,255,255,0.35)" }}>•</span>
              <span>Notes &amp; Guide</span>
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontSize: "17px",
                color: "#86efac",
                fontWeight: 800,
              }}
            >
              <span>Charan Organics Academy</span>
              <span style={{ color: "rgba(255,250,240,0.65)", fontWeight: 600 }}>
                learn.charanorganics.com
              </span>
            </div>
          </div>
        </div>

        {/* Right thumbnail frame */}
        <div
          style={{
            display: "flex",
            width: "390px",
            height: "390px",
            borderRadius: "32px",
            overflow: "hidden",
            border: "3px solid rgba(134, 239, 172, 0.35)",
            background: "rgba(255, 255, 255, 0.08)",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
            boxShadow: "0 20px 60px rgba(0, 0, 0, 0.45)",
          }}
        >
          {thumbDataUri ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={thumbDataUri}
              alt={title}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
                background: "#0b261c",
              }}
            />
          ) : (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: "12px",
                padding: "32px",
                textAlign: "center",
              }}
            >
              <div
                style={{
                  width: "96px",
                  height: "96px",
                  borderRadius: "9999px",
                  background: "rgba(134, 239, 172, 0.16)",
                  border: "2px solid rgba(134, 239, 172, 0.4)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "48px",
                  fontWeight: 900,
                  color: "#86efac",
                }}
              >
                C
              </div>
              <div style={{ fontSize: "24px", fontWeight: 900, color: "#ffffff" }}>
                Charan Organics
              </div>
              <div
                style={{
                  fontSize: "14px",
                  letterSpacing: "0.2em",
                  textTransform: "uppercase",
                  color: "#86efac",
                  fontWeight: 700,
                }}
              >
                Academy
              </div>
            </div>
          )}
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
