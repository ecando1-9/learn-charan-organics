import { getBrowserAppUrl } from "@/lib/site-url";
import { SITE_URL } from "@/lib/seo";

export function buildAbsoluteShareUrl(path: string, useCanonical = false): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  const base = useCanonical ? SITE_URL : getBrowserAppUrl();
  return `${base.replace(/\/$/, "")}${normalized}`;
}

export function buildCourseSharePath(slug: string): string {
  return `/courses/${encodeURIComponent(slug)}`;
}

export function buildReviewsSharePath(opts?: {
  courseSlug?: string;
  write?: boolean;
  reviewId?: string;
}): string {
  const params = new URLSearchParams();
  if (opts?.courseSlug) params.set("course", opts.courseSlug);
  if (opts?.write) params.set("write", "1");
  if (opts?.reviewId) params.set("review", opts.reviewId);
  const qs = params.toString();
  return qs ? `/reviews?${qs}` : "/reviews";
}

export function buildCourseShareMessage({
  title,
  url,
  price,
  isFree,
  language,
  category,
}: {
  title: string;
  url: string;
  price?: number;
  isFree?: boolean;
  language?: string;
  category?: string;
}): string {
  const priceLine = isFree || price === 0
    ? "FREE Class"
    : typeof price === "number" && price > 0
      ? `Starts at ₹${Math.round(price).toLocaleString("en-IN")}`
      : null;

  const metaParts = [category, language, priceLine].filter(Boolean);
  const metaLine = metaParts.length > 0 ? `\n${metaParts.join(" • ")}` : "";

  return `Check out "${title}" at Charan Organics Academy!${metaLine}\n\nLearn step-by-step with video lessons & formulation notes:\n${url}`;
}

export function buildReviewsShareMessage({
  url,
  mode = "browse",
  avgRating,
  count,
  courseTitle,
  reviewerName,
  quote,
}: {
  url: string;
  mode?: "browse" | "write" | "single";
  avgRating?: string | null;
  count?: number;
  courseTitle?: string;
  reviewerName?: string;
  quote?: string;
}): string {
  if (mode === "single" && quote) {
    const cleanQuote = quote.length > 160 ? `${quote.slice(0, 157).trim()}...` : quote;
    const byLine = reviewerName ? ` — ${reviewerName}` : "";
    return `"${cleanQuote}"${byLine}\n\nRead more student reviews at Charan Organics Academy:\n${url}`;
  }

  if (mode === "write") {
    const coursePart = courseTitle ? ` for "${courseTitle}"` : "";
    return `Hi! Thank you for learning with Charan Organics Academy.\n\nCould you take 1 minute to share your honest review${coursePart}? It helps new learners a lot!\n\nWrite your review here:\n${url}`;
  }

  const statLine =
    count && count > 0 && avgRating
      ? `\nRated ${avgRating}/5 across ${count} ${count === 1 ? "review" : "reviews"}!`
      : "";
  const courseLine = courseTitle ? ` for ${courseTitle}` : "";
  return `See what students are saying about Charan Organics Academy${courseLine}!${statLine}\n\nRead real reviews & batch photos:\n${url}`;
}

export function parseReviewRole(role?: string | null): {
  roleLabel: string;
  courseLabel: string | null;
} {
  if (!role || !role.trim()) {
    return { roleLabel: "Student Maker", courseLabel: null };
  }

  const parts = role.split("•").map((p) => p.trim()).filter(Boolean);
  if (parts.length >= 2) {
    return {
      roleLabel: parts[0] || "Student Maker",
      courseLabel: parts.slice(1).join(" • "),
    };
  }

  return { roleLabel: parts[0] || "Student Maker", courseLabel: null };
}

export function splitReviewQuote(quote?: string | null): {
  primary: string;
  telugu: string | null;
} {
  if (!quote) return { primary: "", telugu: null };
  const match = quote.split(/\s*తెలుగు:\s*/);
  if (match.length >= 2) {
    return {
      primary: match[0].trim(),
      telugu: match.slice(1).join(" ").trim() || null,
    };
  }
  return { primary: quote.trim(), telugu: null };
}

export function transformCloudinaryOgImage(url?: string | null): string | null {
  if (!url || !url.startsWith("https://")) return null;
  if (url.includes("res.cloudinary.com") && url.includes("/upload/")) {
    const parts = url.split("/upload/");
    if (parts.length === 2) {
      // Request a crisp JPEG preserving the full poster aspect ratio for OG cards
      if (/^v\d+\//.test(parts[1])) {
        return `${parts[0]}/upload/f_jpg,w_720,h_720,c_limit,q_82/${parts[1]}`;
      }
      return `${parts[0]}/upload/f_jpg,q_82/${parts[1]}`;
    }
  }
  return url;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof window === "undefined") return false;

  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy copy
    }
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function getWhatsappShareUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function getTelegramShareUrl(url: string, text: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
}

export function getFacebookShareUrl(url: string): string {
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
}

export function getTwitterShareUrl(url: string, text: string): string {
  return `https://twitter.com/intent/tweet?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
}
