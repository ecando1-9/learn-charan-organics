import { ImageResponse } from "next/og";

export const runtime = "edge";
export const alt = "Student Reviews — Charan Organics Academy";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

type ReviewRow = {
  name?: string | null;
  rating?: number | null;
  quote?: string | null;
  images?: Array<{ url?: string }> | null;
};

function StarSvg({ size: s = 20, color = "#fbbf24", filled = true }: { size?: number; color?: string; filled?: boolean }) {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill={filled ? color : "none"} stroke={color} strokeWidth="2">
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
    </svg>
  );
}

async function fetchLiveReviewStats(): Promise<{
  count: number;
  avg: string;
  photoCount: number;
  featuredQuote: string | null;
  featuredAuthor: string | null;
  featuredRating: number;
}> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return { count: 0, avg: "5.0", photoCount: 0, featuredQuote: null, featuredAuthor: null, featuredRating: 5 };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(
      `${supabaseUrl}/rest/v1/lms_student_reviews?published=eq.true&select=name,rating,quote,images&order=created_at.desc&limit=100`,
      {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
        signal: controller.signal,
        cache: "no-store",
      }
    );
    clearTimeout(timer);

    if (!res.ok) {
      return { count: 0, avg: "5.0", photoCount: 0, featuredQuote: null, featuredAuthor: null, featuredRating: 5 };
    }

    const rows = (await res.json()) as ReviewRow[];
    if (!Array.isArray(rows) || rows.length === 0) {
      return { count: 0, avg: "5.0", photoCount: 0, featuredQuote: null, featuredAuthor: null, featuredRating: 5 };
    }

    const count = rows.length;
    const sum = rows.reduce((acc, r) => acc + Math.max(1, Math.min(5, Number(r.rating) || 5)), 0);
    const avg = (sum / count).toFixed(1);
    const photoCount = rows.filter((r) => Array.isArray(r.images) && r.images.length > 0).length;

    const top =
      rows.find(
        (r) =>
          (Number(r.rating) || 5) >= 5 &&
          typeof r.quote === "string" &&
          r.quote.trim().length >= 25 &&
          r.quote.trim().length <= 160
      ) || rows.find((r) => typeof r.quote === "string" && r.quote.trim().length >= 15);

    const featuredQuote = top?.quote
      ? top.quote.trim().length > 135
        ? `${top.quote.trim().slice(0, 132).trim()}...`
        : top.quote.trim()
      : null;

    return {
      count,
      avg,
      photoCount,
      featuredQuote,
      featuredAuthor: top?.name?.trim() || null,
      featuredRating: Math.max(1, Math.min(5, Math.round(Number(top?.rating) || 5))),
    };
  } catch {
    return { count: 0, avg: "5.0", photoCount: 0, featuredQuote: null, featuredAuthor: null, featuredRating: 5 };
  }
}

export default async function ReviewsOpenGraphImage() {
  const stats = await fetchLiveReviewStats();
  const hasReviews = stats.count > 0;

  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "linear-gradient(135deg, #092118 0%, #12382a 55%, #1d573f 100%)",
          color: "#fffaf0",
          padding: "56px 68px",
          fontFamily: "sans-serif",
          position: "relative",
        }}
      >
        {/* Top bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <div
              style={{
                width: "48px",
                height: "48px",
                borderRadius: "14px",
                background: "rgba(134, 239, 172, 0.16)",
                border: "1.5px solid rgba(134, 239, 172, 0.45)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#86efac",
                fontSize: "24px",
                fontWeight: 900,
              }}
            >
              C
            </div>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "24px", fontWeight: 900, color: "#ffffff" }}>
                Charan Organics Academy
              </span>
              <span
                style={{
                  fontSize: "14px",
                  fontWeight: 700,
                  letterSpacing: "0.18em",
                  textTransform: "uppercase",
                  color: "#86efac",
                }}
              >
                Student Reviews
              </span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              padding: "11px 24px",
              borderRadius: "9999px",
              background: "rgba(251, 191, 36, 0.18)",
              border: "1.5px solid rgba(251, 191, 36, 0.5)",
              color: "#fde68a",
              fontSize: "22px",
              fontWeight: 800,
            }}
          >
            <StarSvg size={22} color="#fbbf24" />
            <span>{hasReviews ? `${stats.avg} / 5.0` : "Share Your Story"}</span>
          </div>
        </div>

        {/* Main Center */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "24px",
            maxWidth: "1040px",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: "62px",
              fontWeight: 900,
              lineHeight: 1.06,
              letterSpacing: "-0.025em",
              color: "#ffffff",
            }}
          >
            {hasReviews
              ? "Real Reviews from Our Makers"
              : "Share & Explore Student Reviews"}
          </div>

          {hasReviews && stats.featuredQuote ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "14px",
                padding: "28px 34px",
                borderRadius: "24px",
                background: "rgba(255, 255, 255, 0.08)",
                border: "1.5px solid rgba(255, 255, 255, 0.16)",
              }}
            >
              <div
                style={{
                  display: "flex",
                  fontSize: "27px",
                  lineHeight: 1.38,
                  color: "#fffaf0",
                }}
              >
                &ldquo;{stats.featuredQuote}&rdquo;
              </div>
              {stats.featuredAuthor && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "14px",
                    fontSize: "19px",
                    fontWeight: 700,
                    color: "#86efac",
                  }}
                >
                  <span>- {stats.featuredAuthor}</span>
                  <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                    {[1, 2, 3, 4, 5].map((i) => (
                      <StarSvg
                        key={i}
                        size={18}
                        color="#fbbf24"
                        filled={i <= stats.featuredRating}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                fontSize: "28px",
                lineHeight: 1.4,
                color: "rgba(255, 250, 240, 0.86)",
              }}
            >
              Read authentic feedback and batch formulation results from students learning soap making, herbal shampoos, skincare &amp; natural cosmetics.
            </div>
          )}
        </div>

        {/* Bottom strip */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(255,255,255,0.16)",
            paddingTop: "24px",
            fontSize: "21px",
            color: "rgba(255, 250, 240, 0.88)",
          }}
        >
          <div style={{ display: "flex", gap: "20px", alignItems: "center" }}>
            <span style={{ fontWeight: 800, color: "#ffffff" }}>
              {hasReviews
                ? `${stats.count} ${stats.count === 1 ? "Student Review" : "Student Reviews"}`
                : "Easy 1-minute review form"}
            </span>
            {stats.photoCount > 0 && (
              <>
                <span style={{ color: "rgba(255,255,255,0.35)" }}>•</span>
                <span>{stats.photoCount} with batch photos</span>
              </>
            )}
          </div>
          <div style={{ display: "flex", fontWeight: 700, color: "#86efac" }}>
            learn.charanorganics.com/reviews
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
