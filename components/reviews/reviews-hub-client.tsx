"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  MessageSquareHeart,
  PlayCircle,
  Search,
  Share2,
  Sparkles,
  Star,
  Upload,
  X,
} from "lucide-react";
import {
  getPaginatedReviewsAction,
  submitTestimonialReview,
  type ReviewFilterMode,
  type ReviewImage,
  type ReviewSortBy,
  type ReviewStats,
  type StudentReview,
} from "@/app/actions/testimonials";
import { uploadImageAction } from "@/app/actions/cloudinary";
import { ShareSheetModal, type ShareOption } from "@/components/share/share-sheet";
import {
  buildReviewsShareMessage,
  buildReviewsSharePath,
  parseReviewRole,
  splitReviewQuote,
} from "@/lib/share";
import { cn, formatISTDate } from "@/lib/utils";

export type ReviewCourseOption = {
  slug: string;
  title: string;
  category?: string;
};

interface ReviewsHubClientProps {
  initialReviews: StudentReview[];
  initialTotal: number;
  initialPage: number;
  initialStats: ReviewStats;
  highlightedReview?: StudentReview | null;
  courses: ReviewCourseOption[];
  initialCourseSlug?: string;
  initialOpenWrite?: boolean;
  initialReviewId?: string;
}

const RATING_LABELS: Record<number, string> = {
  1: "Needs work",
  2: "Okay",
  3: "Good",
  4: "Great",
  5: "Loved it!",
};

const QUICK_PHRASES = [
  "Easy to follow",
  "Clear video",
  "Great formula",
  "Helpful notes",
  "Good support",
];

const REVIEWS_PER_PAGE = 9;

function matchCourseFromLabel(
  courseLabel: string | null,
  courses: ReviewCourseOption[]
): ReviewCourseOption | null {
  if (!courseLabel) return null;
  const q = courseLabel.toLowerCase().trim();
  return (
    courses.find((c) => c.title.toLowerCase().trim() === q) ||
    courses.find(
      (c) =>
        q.includes(c.title.toLowerCase().trim()) ||
        c.title.toLowerCase().trim().includes(q)
    ) ||
    null
  );
}

/**
 * Generates compact page items with ellipsis for 1 to 1,000+ pages
 * e.g. [1, "ellipsis", 4, 5, 6, "ellipsis", 112]
 */
function buildPageItems(current: number, total: number): Array<number | "ellipsis"> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  const items: Array<number | "ellipsis"> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);

  if (left > 2) items.push("ellipsis");
  for (let p = left; p <= right; p++) {
    items.push(p);
  }
  if (right < total - 1) items.push("ellipsis");

  items.push(total);
  return items;
}

export function ReviewsHubClient({
  initialReviews,
  initialTotal,
  initialPage,
  initialStats,
  highlightedReview,
  courses,
  initialCourseSlug,
  initialOpenWrite = false,
  initialReviewId,
}: ReviewsHubClientProps) {
  const [stats, setStats] = useState<ReviewStats>(initialStats);
  const [reviews, setReviews] = useState<StudentReview[]>(initialReviews);
  const [totalMatching, setTotalMatching] = useState<number>(initialTotal);
  const [currentPage, setCurrentPage] = useState<number>(initialPage);
  const [loadingList, setLoadingList] = useState(false);

  const [filterMode, setFilterMode] = useState<ReviewFilterMode>("all");
  const [selectedCourseSlug, setSelectedCourseSlug] = useState<string>(
    initialCourseSlug && courses.some((c) => c.slug === initialCourseSlug)
      ? initialCourseSlug
      : "all"
  );
  const [sortBy, setSortBy] = useState<ReviewSortBy>("newest");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const didMountFilterRef = useRef(false);

  // Give Your Review form state (placed FIRST right below Hero for effortless mobile/desktop UX!)
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [formCourseSlug, setFormCourseSlug] = useState(
    initialCourseSlug && courses.some((c) => c.slug === initialCourseSlug)
      ? initialCourseSlug
      : ""
  );
  const [quote, setQuote] = useState("");
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [uploadedImages, setUploadedImages] = useState<ReviewImage[]>([]);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);
  const [lastCreatedReview, setLastCreatedReview] = useState<StudentReview | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  // Share modal
  const [shareOpen, setShareOpen] = useState(false);
  const [shareInitialId, setShareInitialId] = useState<string | undefined>(undefined);
  const [singleShareReview, setSingleShareReview] = useState<StudentReview | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  function toggleExpanded(key: string) {
    setExpandedIds((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  // Lightbox
  const [lightboxState, setLightboxState] = useState<{
    images: ReviewImage[];
    index: number;
    author: string;
  } | null>(null);

  const totalPages = Math.max(1, Math.ceil(totalMatching / REVIEWS_PER_PAGE));
  const startItem = totalMatching === 0 ? 0 : (currentPage - 1) * REVIEWS_PER_PAGE + 1;
  const endItem = Math.min(totalMatching, (currentPage - 1) * REVIEWS_PER_PAGE + reviews.length);
  const pageItems = useMemo(
    () => buildPageItems(currentPage, totalPages),
    [currentPage, totalPages]
  );

  function scrollToSection(id: string) {
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function focusForm() {
    setSubmittedSuccess(false);
    setFormError(null);
    scrollToSection("give-review");
    setTimeout(() => {
      nameInputRef.current?.focus({ preventScroll: true });
    }, 350);
  }

  function syncUrlPage(pageNum: number) {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (pageNum <= 1) {
      url.searchParams.delete("page");
    } else {
      url.searchParams.set("page", String(pageNum));
    }
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
  }

  async function fetchPage(
    pageNum: number,
    opts?: {
      scrollTop?: boolean;
      overrideFilter?: ReviewFilterMode;
      overrideCourseSlug?: string;
      overrideSearch?: string;
      overrideSort?: ReviewSortBy;
    }
  ) {
    const activeFilter = opts?.overrideFilter ?? filterMode;
    const activeCourseSlug = opts?.overrideCourseSlug ?? selectedCourseSlug;
    const activeSearch = opts?.overrideSearch ?? debouncedSearch;
    const activeSort = opts?.overrideSort ?? sortBy;
    const courseObj =
      activeCourseSlug !== "all"
        ? courses.find((c) => c.slug === activeCourseSlug)
        : undefined;

    const targetPage = Math.max(1, pageNum);
    setLoadingList(true);

    try {
      const res = await getPaginatedReviewsAction({
        offset: (targetPage - 1) * REVIEWS_PER_PAGE,
        limit: REVIEWS_PER_PAGE,
        filterMode: activeFilter,
        courseTitle: courseObj?.title,
        searchQuery: activeSearch || undefined,
        sortBy: activeSort,
      });

      setReviews(res.items);
      setTotalMatching(res.total);
      setCurrentPage(targetPage);
      syncUrlPage(targetPage);

      if (opts?.scrollTop) {
        scrollToSection("all-reviews");
      }
    } finally {
      setLoadingList(false);
    }
  }

  // Debounce search query
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 280);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // Refetch page 1 whenever filters/sort/search change
  useEffect(() => {
    if (!didMountFilterRef.current) {
      didMountFilterRef.current = true;
      return;
    }
    fetchPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterMode, selectedCourseSlug, debouncedSearch, sortBy]);

  // Auto-focus form when arriving via /reviews?write=1
  useEffect(() => {
    if (initialOpenWrite) {
      const timer = setTimeout(() => {
        nameInputRef.current?.focus({ preventScroll: true });
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [initialOpenWrite]);

  // Scroll to shared review highlight (?review=<id>)
  useEffect(() => {
    if (!initialReviewId) return;
    const timer = setTimeout(() => {
      const el = document.getElementById(`review-${initialReviewId}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [initialReviewId]);

  // Keyboard navigation for lightbox
  useEffect(() => {
    if (!lightboxState) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxState(null);
      } else if (e.key === "ArrowRight") {
        setLightboxState((curr) =>
          curr ? { ...curr, index: (curr.index + 1) % curr.images.length } : null
        );
      } else if (e.key === "ArrowLeft") {
        setLightboxState((curr) =>
          curr
            ? {
                ...curr,
                index: (curr.index - 1 + curr.images.length) % curr.images.length,
              }
            : null
        );
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [lightboxState]);

  const avgStr = stats.avg !== null ? stats.avg.toFixed(1) : null;
  const has3StarReviews = stats.distribution.some((d) => d.stars === 3 && d.count > 0);
  const hasActiveFilters =
    filterMode !== "all" || selectedCourseSlug !== "all" || searchQuery.trim().length > 0;
  const showPinnedHighlightedReview = Boolean(
    highlightedReview &&
      highlightedReview.id &&
      !reviews.some((r) => r.id === highlightedReview.id)
  );

  const activeCourseObj =
    selectedCourseSlug !== "all"
      ? courses.find((c) => c.slug === selectedCourseSlug) || null
      : null;

  const pageShareOptions: ShareOption[] = useMemo(() => {
    const browsePath = buildReviewsSharePath(
      activeCourseObj ? { courseSlug: activeCourseObj.slug } : undefined
    );
    const writePath = buildReviewsSharePath({
      courseSlug: activeCourseObj?.slug,
      write: true,
    });

    return [
      {
        id: "reviews-browse",
        tabLabel: "Read Reviews",
        hint: "Share with new people so they can see reviews & batch photos.",
        path: browsePath,
        title: activeCourseObj
          ? `${activeCourseObj.title} — Student Reviews`
          : "Student Reviews — Charan Organics Academy",
        description:
          stats.count > 0 && avgStr
            ? `Rated ${avgStr}/5 across ${stats.count.toLocaleString("en-IN")} ${stats.count === 1 ? "review" : "reviews"}. Real feedback & batch photos from makers across India.`
            : "Read authentic feedback and formulation photos from Charan Organics Academy learners.",
        message: buildReviewsShareMessage({
          url: "{{URL}}",
          mode: "browse",
          avgRating: avgStr,
          count: stats.count,
          courseTitle: activeCourseObj?.title,
        }),
        badge: activeCourseObj ? activeCourseObj.category || "Course Reviews" : "Student Reviews",
        ratingLabel: avgStr || "5.0",
        statsLine:
          stats.count > 0
            ? `${stats.count.toLocaleString("en-IN")} ${stats.count === 1 ? "review" : "reviews"}${stats.photoCount > 0 ? ` • ${stats.photoCount} with photos` : ""}`
            : "Community stories",
      },
      {
        id: "reviews-write",
        tabLabel: "Ask for Review",
        hint: "Send to students — opens right on the easy review form.",
        path: writePath,
        title: activeCourseObj
          ? `Share Your Review — ${activeCourseObj.title}`
          : "Write a Review — Charan Organics Academy",
        description:
          "Takes less than a minute! Share your rating, feedback, and batch photos to help new learners.",
        message: buildReviewsShareMessage({
          url: "{{URL}}",
          mode: "write",
          courseTitle: activeCourseObj?.title,
        }),
        badge: "Quick Review Form",
        statsLine: "1-min submission",
      },
    ];
  }, [activeCourseObj, stats, avgStr]);

  const singleReviewShareOptions: ShareOption[] = useMemo(() => {
    if (!singleShareReview) return pageShareOptions;
    const path = buildReviewsSharePath({ reviewId: singleShareReview.id });
    const parsed = parseReviewRole(singleShareReview.role);
    const snippet =
      singleShareReview.quote.length > 140
        ? `${singleShareReview.quote.slice(0, 137).trim()}...`
        : singleShareReview.quote;
    const firstPhoto = singleShareReview.images?.[0]?.url || null;

    return [
      {
        id: `review-${singleShareReview.id || "item"}`,
        tabLabel: "Share Review",
        path,
        title: `${singleShareReview.name} reviewed Charan Organics Academy`,
        description: `"${snippet}"`,
        message: buildReviewsShareMessage({
          url: "{{URL}}",
          mode: "single",
          reviewerName: singleShareReview.name,
          quote: singleShareReview.quote,
        }),
        badge: parsed.courseLabel || "Student Review",
        ratingLabel: `${singleShareReview.rating || 5}.0`,
        statsLine: "★".repeat(Math.max(1, Math.min(5, singleShareReview.rating || 5))),
        thumbnailUrl: firstPhoto,
      },
    ];
  }, [singleShareReview, pageShareOptions]);

  function openPageShare(tabId: "reviews-browse" | "reviews-write" = "reviews-browse") {
    setSingleShareReview(null);
    setShareInitialId(tabId);
    setShareOpen(true);
  }

  function openSingleReviewShare(review: StudentReview) {
    if (!review.id) {
      openPageShare("reviews-browse");
      return;
    }
    setSingleShareReview(review);
    setShareInitialId(`review-${review.id}`);
    setShareOpen(true);
  }

  function appendQuickPhrase(phrase: string) {
    setQuote((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return `${phrase}. `;
      if (trimmed.toLowerCase().includes(phrase.toLowerCase())) return prev;
      const sep = /[.!?]$/.test(trimmed) ? " " : ". ";
      return `${trimmed}${sep}${phrase}. `;
    });
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (uploadedImages.length + files.length > 5) {
      setFormError("You can add up to 5 photos.");
      return;
    }

    setUploadingImage(true);
    setFormError(null);

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.size > 5 * 1024 * 1024) {
          setFormError("Each photo must be under 5MB.");
          continue;
        }
        const formData = new FormData();
        formData.append("file", file);
        formData.append("folder", "reviews");
        const res = await uploadImageAction(formData);
        if (res.success && res.url) {
          setUploadedImages((prev) => [
            ...prev,
            { url: res.url!, publicId: res.publicId },
          ]);
        } else {
          setFormError(res.error || "Could not upload photo. Please try again.");
        }
      }
    } catch (err: any) {
      setFormError(err?.message || "Photo upload failed.");
    } finally {
      setUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanQuote = quote.trim();

    if (!cleanName) {
      setFormError("Please enter your name.");
      return;
    }
    if (cleanQuote.length < 5) {
      setFormError("Please write a short review (at least 5 characters).");
      return;
    }

    setSubmitting(true);
    setFormError(null);

    const chosenCourse = courses.find((c) => c.slug === formCourseSlug);

    try {
      const res = await submitTestimonialReview(
        cleanName,
        role.trim(),
        cleanQuote,
        rating,
        chosenCourse?.title,
        chosenCourse?.slug,
        uploadedImages
      );

      if (res?.error) {
        setFormError(res.error);
      } else {
        const initials = cleanName
          .split(" ")
          .map((n) => n[0])
          .filter(Boolean)
          .join("")
          .substring(0, 2)
          .toUpperCase();

        const created: StudentReview = res?.review ?? {
          name: cleanName,
          role: chosenCourse
            ? `${role.trim() || "Student"} • ${chosenCourse.title}`
            : role.trim() || "Student Maker",
          quote: cleanQuote,
          avatar: initials || "ST",
          rating,
          images: uploadedImages,
          created_at: new Date().toISOString(),
          isNew: true,
        };

        if (!res?.duplicate) {
          const nextItem = { ...created, isNew: true };
          setReviews((prev) =>
            currentPage === 1 && !hasActiveFilters
              ? [nextItem, ...prev].slice(0, REVIEWS_PER_PAGE)
              : prev
          );
          setTotalMatching((prev) => (hasActiveFilters ? prev : prev + 1));
          setStats((prev) => {
            const newCount = prev.count + 1;
            const star = Math.max(1, Math.min(5, Math.round(rating || 5)));
            const newDist = prev.distribution.map((d) => {
              const n = d.stars === star ? d.count + 1 : d.count;
              return { stars: d.stars, count: n, pct: Math.round((n / newCount) * 100) };
            });
            const weighted = newDist.reduce((acc, d) => acc + d.stars * d.count, 0);
            return {
              count: newCount,
              avg: Number((weighted / newCount).toFixed(1)),
              photoCount:
                uploadedImages.length > 0 ? prev.photoCount + 1 : prev.photoCount,
              distribution: newDist,
            };
          });
          if (currentPage !== 1 || hasActiveFilters) {
            fetchPage(1);
          }
        }
        setLastCreatedReview(created);
        setSubmittedSuccess(true);
        setName("");
        setRole("");
        setQuote("");
        setRating(5);
        setUploadedImages([]);
      }
    } catch (err: any) {
      setFormError(err?.message || "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  function renderReviewCard(
    item: StudentReview,
    idx: number,
    opts?: { isPinnedHighlight?: boolean }
  ) {
    const hasImages = Array.isArray(item.images) && item.images.length > 0;
    const parsed = parseReviewRole(item.role);
    const quoteParts = splitReviewQuote(item.quote);
    const cardKey = `${opts?.isPinnedHighlight ? "pinned-" : ""}${item.id || item.name}-${idx}`;
    const isExpanded = Boolean(expandedIds[cardKey]);
    const isLong =
      quoteParts.primary.length > 110 || (quoteParts.telugu?.length ?? 0) > 100;
    const matchedCourse = matchCourseFromLabel(parsed.courseLabel, courses);
    const isHighlighted = Boolean(
      opts?.isPinnedHighlight || (initialReviewId && item.id === initialReviewId)
    );
    const isTopRecent = currentPage === 1 && !hasActiveFilters && sortBy === "newest" && idx < 3;
    const starsCount = Math.max(1, Math.min(5, Math.round(item.rating || 5)));

    return (
      <article
        key={cardKey}
        id={!opts?.isPinnedHighlight && item.id ? `review-${item.id}` : undefined}
        className={cn(
          "group flex h-full flex-col justify-between gap-4 min-h-[230px] rounded-[1.75rem] border p-5 transition-all duration-200",
          isHighlighted
            ? "border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/30 shadow-lg dark:bg-emerald-950/30 dark:border-emerald-400"
            : item.isNew
              ? "border-emerald-400/60 bg-emerald-50/50 shadow-md dark:bg-emerald-950/20 dark:border-emerald-500/40"
              : "border-forest/10 bg-white shadow-sm hover:shadow-md hover:border-leaf/30 dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-emerald-400/30"
        )}
      >
        <div className="space-y-3.5">
          {/* Top row: Stars + Badge */}
          <div className="flex items-center justify-between gap-2">
            <div
              className="flex items-center gap-0.5 text-amber-400"
              aria-label={`${starsCount} out of 5 stars`}
            >
              {Array.from({ length: 5 }).map((_, i) => (
                <Star
                  key={i}
                  size={15}
                  fill={i < starsCount ? "currentColor" : "none"}
                  className={i < starsCount ? "text-amber-400" : "text-ink/15 dark:text-cream/15"}
                />
              ))}
            </div>

            {isHighlighted ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                <Sparkles size={10} /> Shared Review
              </span>
            ) : item.isNew ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                <Sparkles size={10} /> Just Posted
              </span>
            ) : isTopRecent ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-leaf/12 dark:bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-bold text-leaf dark:text-emerald-300">
                <Clock size={10} /> Recent
              </span>
            ) : item.user_id ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 size={10} /> Verified Member
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-linen dark:bg-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-ink/60 dark:text-cream/65">
                Student Review
              </span>
            )}
          </div>

          {/* Quote — cleanly clamped for uniform card height with See more toggle */}
          <div className="space-y-2">
            <p
              className={cn(
                "text-sm leading-relaxed text-ink/85 dark:text-cream/90 whitespace-pre-line",
                !isExpanded && "line-clamp-3"
              )}
            >
              &ldquo;{quoteParts.primary}&rdquo;
            </p>
            {quoteParts.telugu && (
              <div className="rounded-xl bg-linen/70 dark:bg-white/[0.05] border border-forest/8 dark:border-white/10 px-3 py-2 space-y-0.5">
                <span className="inline-block text-[9px] font-black uppercase tracking-wider text-leaf dark:text-emerald-300">
                  తెలుగు
                </span>
                <p
                  className={cn(
                    "text-[13px] leading-relaxed text-forest/90 dark:text-cream/90 whitespace-pre-line",
                    !isExpanded && "line-clamp-2"
                  )}
                >
                  {quoteParts.telugu}
                </p>
              </div>
            )}
            {isLong && (
              <button
                type="button"
                onClick={() => toggleExpanded(cardKey)}
                className="text-xs font-bold text-leaf dark:text-emerald-300 hover:underline underline-offset-2 cursor-pointer"
              >
                {isExpanded ? "Show less" : "See more"}
              </button>
            )}
          </div>

          {/* Batch photos */}
          {hasImages && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {item.images!.slice(0, 4).map((img, imgIdx) => {
                const remaining = item.images!.length - 4;
                const showMoreOverlay = imgIdx === 3 && remaining > 0;
                return (
                  <button
                    key={`${img.url}-${imgIdx}`}
                    type="button"
                    onClick={() =>
                      setLightboxState({
                        images: item.images!,
                        index: imgIdx,
                        author: item.name,
                      })
                    }
                    className="relative size-16 shrink-0 overflow-hidden rounded-xl border border-forest/10 dark:border-white/15 cursor-pointer hover:scale-105 transition"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img.url}
                      alt={`Batch result shared by ${item.name}`}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                    {showMoreOverlay && (
                      <span className="absolute inset-0 grid place-items-center bg-black/60 text-xs font-black text-white">
                        +{remaining}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Course tag pill */}
          {parsed.courseLabel && (
            <div>
              {matchedCourse ? (
                <Link
                  href={`/courses/${matchedCourse.slug}`}
                  className="inline-flex items-center gap-1 rounded-full bg-leaf/10 hover:bg-leaf/18 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 px-3 py-1 text-[11px] font-bold text-leaf dark:text-emerald-300 transition"
                >
                  <span className="truncate max-w-[230px]">{matchedCourse.title}</span>
                  <ArrowRight size={11} className="shrink-0" />
                </Link>
              ) : (
                <span className="inline-flex items-center rounded-full bg-linen dark:bg-white/10 px-3 py-1 text-[11px] font-semibold text-forest/75 dark:text-cream/75 truncate max-w-full">
                  {parsed.courseLabel}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Author footer + share */}
        <div className="flex items-center justify-between gap-3 border-t border-forest/8 dark:border-white/10 pt-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="grid size-9 shrink-0 place-items-center rounded-full bg-forest text-white dark:bg-emerald-600 text-xs font-black shadow-sm">
              {item.avatar}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-forest dark:text-cream truncate">
                {item.name}
              </p>
              <p className="text-[11px] text-ink/55 dark:text-cream/55 truncate">
                {parsed.roleLabel}
                {item.created_at ? ` · ${formatISTDate(item.created_at, false)}` : ""}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openSingleReviewShare(item)}
            aria-label={`Share review by ${item.name}`}
            title="Share this review"
            className="grid size-8 shrink-0 place-items-center rounded-full text-ink/45 hover:bg-forest/8 hover:text-forest dark:text-cream/45 dark:hover:bg-white/10 dark:hover:text-cream transition cursor-pointer"
          >
            <Share2 size={14} />
          </button>
        </div>
      </article>
    );
  }

  return (
    <div className="min-h-screen bg-linen/70 dark:bg-[#07140f]">
      {/* ── Compact Trust Hero Header ── */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#0a2318] via-forest to-[#1c543c] text-cream">
        <div className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-emerald-400/15 blur-3xl" />

        <div className="relative mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-2.5 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/30 bg-emerald-400/15 px-3 py-1 text-[11px] font-bold text-emerald-200">
                <Sparkles size={12} />
                <span>Charan Organics Academy Reviews</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-black leading-tight tracking-tight text-white">
                Share Your Review &amp; Read Stories
              </h1>
              <p className="text-xs sm:text-sm text-cream/80 leading-relaxed">
                Start by giving your review below in under a minute, or jump down to browse all student reviews page by page.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              {stats.count > 0 && avgStr && (
                <div className="inline-flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 px-4 py-2.5 backdrop-blur">
                  <div className="flex items-center gap-1 text-amber-300 font-black text-lg leading-none">
                    <Star size={17} fill="currentColor" />
                    <span className="text-white">{avgStr}</span>
                  </div>
                  <div className="h-5 w-px bg-white/20" />
                  <div className="text-xs font-bold text-cream/90 leading-tight">
                    {stats.count.toLocaleString("en-IN")}{" "}
                    {stats.count === 1 ? "Review" : "Reviews"}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => openPageShare("reviews-browse")}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-white/25 bg-white/10 hover:bg-white/18 px-5 py-2.5 text-xs sm:text-sm font-bold text-white backdrop-blur transition active:scale-[0.98] cursor-pointer"
              >
                <Share2 size={15} />
                <span>Share</span>
              </button>

              <button
                type="button"
                onClick={() => scrollToSection("all-reviews")}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-emerald-500 hover:bg-emerald-400 px-5 py-2.5 text-xs sm:text-sm font-black text-forest shadow-md transition active:scale-[0.98] cursor-pointer"
              >
                <span>See All Reviews</span>
                <ArrowDown size={14} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ── Main Content: 1. Form FIRST → 2. All Reviews with Prev / 1, 2, 3 / Next ── */}
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8 space-y-12">
        {/* Shared Single Review Pin (if opened via ?review=<id>) */}
        {showPinnedHighlightedReview && highlightedReview && (
          <section className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-leaf dark:text-emerald-400 flex items-center gap-1.5">
              <Sparkles size={13} /> Highlighted Shared Review
            </p>
            <div className="max-w-xl">
              {renderReviewCard(highlightedReview, 0, { isPinnedHighlight: true })}
            </div>
          </section>
        )}

        {/* 1. FIRST: Super Easy, User-Friendly "Give Your Review" Form */}
        <section
          id="give-review"
          className="scroll-mt-24 rounded-[2rem] border border-forest/12 dark:border-white/12 bg-white dark:bg-[#0d2119] shadow-soft overflow-hidden"
        >
          <div className="grid lg:grid-cols-[1fr_320px]">
            {/* Left / Main Simple Form */}
            <div className="p-5 sm:p-8">
              <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-leaf/10 dark:bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-leaf dark:text-emerald-300">
                    <MessageSquareHeart size={13} /> Step 1 · Quick 1-Minute Review
                  </span>
                  <h2 className="mt-2 text-2xl sm:text-3xl font-black text-forest dark:text-cream tracking-tight">
                    Give Your Review
                  </h2>
                  <p className="mt-1 text-xs sm:text-sm text-ink/60 dark:text-cream/60">
                    Tap stars, type a few words, and submit — helps new learners choose with confidence.
                  </p>
                </div>
              </div>

              {submittedSuccess ? (
                <div className="rounded-3xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-500/25 px-6 py-10 text-center space-y-4">
                  <div className="mx-auto grid size-16 place-items-center rounded-full bg-emerald-500 text-white shadow-md">
                    <CheckCircle2 size={34} />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-xl sm:text-2xl font-black text-forest dark:text-cream">
                      Thank you for your review!
                    </h3>
                    <p className="text-sm text-ink/65 dark:text-cream/65 max-w-md mx-auto">
                      Your review is now live below on Page 1.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (lastCreatedReview?.id) {
                          openSingleReviewShare(lastCreatedReview);
                        } else {
                          openPageShare("reviews-browse");
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition cursor-pointer"
                    >
                      <Share2 size={15} /> Share My Review
                    </button>
                    <button
                      type="button"
                      onClick={() => scrollToSection("all-reviews")}
                      className="inline-flex items-center gap-1.5 rounded-full border border-forest/15 dark:border-white/15 bg-white dark:bg-white/10 px-5 py-2.5 text-sm font-bold text-forest dark:text-cream hover:bg-forest/5 transition cursor-pointer"
                    >
                      View in Reviews <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={focusForm}
                      className="text-xs font-bold text-leaf dark:text-emerald-400 hover:underline px-2 py-1 cursor-pointer"
                    >
                      Write another
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  {/* Star rating row */}
                  <div className="rounded-2xl bg-linen/70 dark:bg-white/[0.04] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                    <div>
                      <span className="block text-[11px] font-bold uppercase tracking-wider text-ink/55 dark:text-cream/55">
                        Tap Your Rating *
                      </span>
                      <span className="text-sm font-black text-forest dark:text-emerald-300">
                        {RATING_LABELS[hoverRating ?? rating] || `${rating} / 5`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => {
                        const filled = (hoverRating ?? rating) >= star;
                        return (
                          <button
                            key={star}
                            type="button"
                            onClick={() => setRating(star)}
                            onMouseEnter={() => setHoverRating(star)}
                            onMouseLeave={() => setHoverRating(null)}
                            aria-label={`Rate ${star} stars`}
                            className="p-1 transition hover:scale-110 cursor-pointer"
                          >
                            <Star
                              size={34}
                              fill={filled ? "currentColor" : "none"}
                              className={
                                filled
                                  ? "text-amber-400"
                                  : "text-ink/20 dark:text-cream/20"
                              }
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Name, Role, Course */}
                  <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <label
                        htmlFor="review-name"
                        className="block text-xs font-bold text-forest dark:text-cream mb-1.5"
                      >
                        Your Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        ref={nameInputRef}
                        id="review-name"
                        type="text"
                        required
                        maxLength={80}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Lakshmi Devi"
                        className="w-full rounded-xl border border-forest/15 dark:border-white/15 bg-linen/35 dark:bg-white/5 px-3.5 py-2.5 text-sm font-medium text-forest dark:text-cream outline-none focus:ring-2 focus:ring-leaf"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="review-role"
                        className="block text-xs font-bold text-forest dark:text-cream mb-1.5"
                      >
                        City or Role{" "}
                        <span className="text-ink/40 dark:text-cream/40 font-normal">(optional)</span>
                      </label>
                      <input
                        id="review-role"
                        type="text"
                        maxLength={120}
                        value={role}
                        onChange={(e) => setRole(e.target.value)}
                        placeholder="e.g. Hyderabad"
                        className="w-full rounded-xl border border-forest/15 dark:border-white/15 bg-linen/35 dark:bg-white/5 px-3.5 py-2.5 text-sm font-medium text-forest dark:text-cream outline-none focus:ring-2 focus:ring-leaf"
                      />
                    </div>
                    {courses.length > 0 && (
                      <div className="sm:col-span-2 lg:col-span-1">
                        <label
                          htmlFor="review-course"
                          className="block text-xs font-bold text-forest dark:text-cream mb-1.5"
                        >
                          Course{" "}
                          <span className="text-ink/40 dark:text-cream/40 font-normal">(optional)</span>
                        </label>
                        <select
                          id="review-course"
                          value={formCourseSlug}
                          onChange={(e) => setFormCourseSlug(e.target.value)}
                          className="w-full rounded-xl border border-forest/15 dark:border-white/15 bg-linen/35 dark:bg-[#11261d] px-3.5 py-2.5 text-sm font-medium text-forest dark:text-cream outline-none focus:ring-2 focus:ring-leaf cursor-pointer"
                        >
                          <option value="">General / Multiple Courses</option>
                          {courses.map((c) => (
                            <option key={c.slug} value={c.slug}>
                              {c.title}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Quick chips + review textarea */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="review-quote"
                        className="block text-xs font-bold text-forest dark:text-cream"
                      >
                        Your Feedback <span className="text-rose-500">*</span>
                      </label>
                      <span className="text-[11px] text-ink/45 dark:text-cream/45">
                        {quote.length} / 1200
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_PHRASES.map((phrase) => (
                        <button
                          key={phrase}
                          type="button"
                          onClick={() => appendQuickPhrase(phrase)}
                          className="rounded-full border border-forest/12 dark:border-white/12 bg-linen/70 hover:bg-leaf/12 hover:border-leaf/40 dark:bg-white/5 dark:hover:bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold text-forest/80 dark:text-cream/80 transition cursor-pointer"
                        >
                          + {phrase}
                        </button>
                      ))}
                    </div>
                    <textarea
                      id="review-quote"
                      rows={3}
                      required
                      maxLength={1200}
                      value={quote}
                      onChange={(e) => setQuote(e.target.value)}
                      placeholder="Write a short note about the class, formula, or results..."
                      className="w-full rounded-xl border border-forest/15 dark:border-white/15 bg-linen/35 dark:bg-white/5 px-3.5 py-2.5 text-sm font-medium text-forest dark:text-cream outline-none focus:ring-2 focus:ring-leaf resize-none"
                    />
                  </div>

                  {/* Photos + Submit row */}
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pt-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      {uploadedImages.map((img, i) => (
                        <div
                          key={`${img.url}-${i}`}
                          className="relative size-12 overflow-hidden rounded-xl border border-forest/15 dark:border-white/15"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={img.url}
                            alt="Uploaded batch"
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setUploadedImages((prev) => prev.filter((_, idx) => idx !== i))
                            }
                            aria-label="Remove photo"
                            className="absolute right-0.5 top-0.5 rounded-full bg-black/75 p-0.5 text-white hover:bg-rose-600 cursor-pointer"
                          >
                            <X size={10} />
                          </button>
                        </div>
                      ))}

                      {uploadedImages.length < 5 && (
                        <>
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            multiple
                            onChange={handleImageUpload}
                            className="hidden"
                          />
                          <button
                            type="button"
                            disabled={uploadingImage}
                            onClick={() => fileInputRef.current?.click()}
                            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-dashed border-leaf/50 bg-leaf/5 hover:bg-leaf/10 dark:bg-emerald-500/10 dark:border-emerald-400/40 px-4 py-2 text-xs font-bold text-leaf dark:text-emerald-300 transition cursor-pointer disabled:opacity-50"
                          >
                            {uploadingImage ? (
                              <>
                                <Loader2 size={14} className="animate-spin" /> Uploading...
                              </>
                            ) : (
                              <>
                                <Upload size={14} /> Add Photos (Optional)
                              </>
                            )}
                          </button>
                        </>
                      )}
                    </div>

                    <button
                      type="submit"
                      disabled={submitting || uploadingImage}
                      className="w-full sm:w-auto inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-forest hover:bg-leaf dark:bg-emerald-600 dark:hover:bg-emerald-500 px-8 py-3 text-sm font-black text-white shadow-md transition active:scale-[0.98] disabled:opacity-50 cursor-pointer shrink-0"
                    >
                      {submitting ? (
                        <>
                          <Loader2 size={16} className="animate-spin" /> Posting...
                        </>
                      ) : (
                        <>
                          <Sparkles size={15} /> Submit Review
                        </>
                      )}
                    </button>
                  </div>

                  {formError && (
                    <p className="rounded-xl border border-rose-500/20 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 text-xs font-bold text-rose-700 dark:text-rose-300">
                      {formError}
                    </p>
                  )}
                </form>
              )}
            </div>

            {/* Right Compact Rating Breakdown Sidebar */}
            <aside className="bg-linen/55 dark:bg-white/[0.03] border-t lg:border-t-0 lg:border-l border-forest/10 dark:border-white/10 p-6 sm:p-7 flex flex-col justify-between gap-6">
              {stats.count > 0 && avgStr ? (
                <div className="space-y-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-leaf dark:text-emerald-400">
                    Overall Rating
                  </p>
                  <div className="flex items-end justify-between gap-3">
                    <div>
                      <div className="text-4xl font-black leading-none text-forest dark:text-cream">
                        {avgStr}
                      </div>
                      <div className="mt-1.5 flex items-center gap-0.5 text-amber-400">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            size={15}
                            fill={i < Math.round(Number(avgStr)) ? "currentColor" : "none"}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-black text-forest dark:text-cream">
                        {stats.count.toLocaleString("en-IN")}
                      </p>
                      <p className="text-[11px] text-ink/55 dark:text-cream/55">
                        {stats.count === 1 ? "Total review" : "Total reviews"}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-2 border-t border-forest/10 dark:border-white/10">
                    {stats.distribution.map((row) => (
                      <div key={row.stars} className="flex items-center gap-2 text-xs">
                        <span className="w-6 font-bold text-forest/80 dark:text-cream/80 shrink-0">
                          {row.stars}★
                        </span>
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-forest/10 dark:bg-white/10">
                          <div
                            className="h-full rounded-full bg-amber-400 transition-all duration-500"
                            style={{ width: `${row.pct}%` }}
                          />
                        </div>
                        <span className="w-8 text-right font-semibold text-ink/55 dark:text-cream/55 shrink-0">
                          {row.count.toLocaleString("en-IN")}
                        </span>
                      </div>
                    ))}
                  </div>

                  {stats.photoCount > 0 && (
                    <p className="inline-flex items-center gap-1.5 text-xs font-bold text-leaf dark:text-emerald-300">
                      <Camera size={13} /> {stats.photoCount} with student batch photos
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-sm font-black text-forest dark:text-cream">
                    Be the first to review!
                  </p>
                  <p className="text-xs leading-relaxed text-ink/60 dark:text-cream/60">
                    Your honest rating and feedback guide future learners on Charan Organics Academy.
                  </p>
                </div>
              )}

              <div className="space-y-2.5 pt-4 border-t border-forest/10 dark:border-white/10">
                <p className="text-[11px] font-semibold text-ink/60 dark:text-cream/60">
                  Invite others to read or add reviews:
                </p>
                <button
                  type="button"
                  onClick={() => openPageShare("reviews-write")}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-forest hover:bg-leaf dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-4 py-2.5 text-xs font-bold shadow-sm transition cursor-pointer"
                >
                  <Share2 size={14} /> Share Review Form Link
                </button>
              </div>
            </aside>
          </div>
        </section>

        {/* 2. SECOND: All Reviews with Numbered Pagination (Prev | 1 | 2 | 3 ... | Next) */}
        <section id="all-reviews" className="scroll-mt-24 space-y-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-leaf dark:text-emerald-400">
                Step 2 · Browse Feedback
              </p>
              <h2 className="mt-1 text-2xl sm:text-3xl font-black text-forest dark:text-cream tracking-tight flex flex-wrap items-center gap-2.5">
                <span>All Student Reviews</span>
                {stats.count > 0 && (
                  <span className="rounded-full bg-forest/8 dark:bg-white/10 px-3 py-0.5 text-xs font-bold text-forest dark:text-emerald-300">
                    {totalMatching.toLocaleString("en-IN")}
                  </span>
                )}
              </h2>
            </div>

            {totalMatching > 0 && (
              <p className="text-xs font-semibold text-ink/60 dark:text-cream/60">
                Showing{" "}
                <strong className="text-forest dark:text-cream">
                  {startItem.toLocaleString("en-IN")}–{endItem.toLocaleString("en-IN")}
                </strong>{" "}
                of{" "}
                <strong className="text-forest dark:text-cream">
                  {totalMatching.toLocaleString("en-IN")}
                </strong>
                {totalPages > 1 ? ` · Page ${currentPage} of ${totalPages}` : ""}
              </p>
            )}
          </div>

          {/* Filter & Search Bar */}
          {stats.count > 0 && (
            <div className="rounded-3xl border border-forest/10 dark:border-white/10 bg-white dark:bg-white/[0.04] p-4 shadow-sm space-y-3">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { id: "all", label: `All (${stats.count.toLocaleString("en-IN")})` },
                      ...(stats.photoCount > 0
                        ? [{ id: "photos" as const, label: `With Photos (${stats.photoCount})` }]
                        : []),
                      { id: "5", label: "5 Stars" },
                      { id: "4", label: "4 Stars" },
                      ...(has3StarReviews ? [{ id: "3" as const, label: "3 Stars" }] : []),
                    ] as Array<{ id: ReviewFilterMode; label: string }>
                  ).map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setFilterMode(chip.id)}
                      className={cn(
                        "rounded-full px-3.5 py-1.5 text-xs font-bold transition cursor-pointer",
                        filterMode === chip.id
                          ? "bg-forest text-white dark:bg-emerald-600 shadow-sm"
                          : "bg-linen text-forest/80 hover:bg-forest/10 dark:bg-white/10 dark:text-cream/80 dark:hover:bg-white/15"
                      )}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="relative">
                    <Search
                      size={14}
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink/40 dark:text-cream/40"
                    />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search reviews..."
                      className="w-full sm:w-48 rounded-full border border-forest/12 dark:border-white/12 bg-linen/60 dark:bg-white/5 pl-9 pr-3 py-1.5 text-xs font-medium text-forest dark:text-cream outline-none focus:ring-2 focus:ring-leaf"
                    />
                  </div>

                  {courses.length > 0 && (
                    <select
                      value={selectedCourseSlug}
                      onChange={(e) => setSelectedCourseSlug(e.target.value)}
                      aria-label="Filter by course"
                      className="rounded-full border border-forest/12 dark:border-white/12 bg-linen/60 dark:bg-[#11261d] px-3.5 py-1.5 text-xs font-bold text-forest dark:text-cream outline-none focus:ring-2 focus:ring-leaf cursor-pointer max-w-[220px]"
                    >
                      <option value="all">All Courses</option>
                      {courses.map((c) => (
                        <option key={c.slug} value={c.slug}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  )}

                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as ReviewSortBy)}
                    aria-label="Sort reviews"
                    className="rounded-full border border-forest/12 dark:border-white/12 bg-linen/60 dark:bg-[#11261d] px-3.5 py-1.5 text-xs font-bold text-forest dark:text-cream outline-none focus:ring-2 focus:ring-leaf cursor-pointer"
                  >
                    <option value="newest">Newest First</option>
                    <option value="highest">Highest Rated</option>
                    <option value="photos">With Photos</option>
                  </select>
                </div>
              </div>

              {hasActiveFilters && (
                <div className="flex items-center justify-between pt-2 border-t border-forest/8 dark:border-white/8 text-xs">
                  <span className="text-ink/60 dark:text-cream/60">
                    <strong className="text-forest dark:text-cream">
                      {totalMatching.toLocaleString("en-IN")}
                    </strong>{" "}
                    matching reviews
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setFilterMode("all");
                      setSelectedCourseSlug("all");
                      setSearchQuery("");
                    }}
                    className="font-bold text-leaf dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Grid */}
          {loadingList ? (
            <div className="flex items-center justify-center gap-2 py-20 text-sm font-semibold text-ink/60 dark:text-cream/60">
              <Loader2 size={18} className="animate-spin text-leaf" />
              <span>Loading page {currentPage}...</span>
            </div>
          ) : stats.count === 0 ? (
            <div className="rounded-[2rem] border border-dashed border-forest/20 dark:border-white/15 bg-white dark:bg-white/[0.03] px-6 py-14 text-center space-y-3">
              <MessageSquareHeart className="mx-auto size-10 text-leaf/60" />
              <h3 className="text-lg font-black text-forest dark:text-cream">
                No reviews yet
              </h3>
              <p className="text-sm text-ink/60 dark:text-cream/60">
                Be the first to share your experience using the form above!
              </p>
            </div>
          ) : reviews.length === 0 ? (
            <div className="rounded-[2rem] border border-forest/10 dark:border-white/10 bg-white dark:bg-white/[0.03] p-12 text-center space-y-3">
              <p className="text-base font-bold text-forest dark:text-cream">
                No reviews match your filter
              </p>
              <button
                type="button"
                onClick={() => {
                  setFilterMode("all");
                  setSelectedCourseSlug("all");
                  setSearchQuery("");
                }}
                className="rounded-full bg-forest text-white px-5 py-2 text-xs font-bold hover:bg-leaf transition cursor-pointer"
              >
                Show All Reviews
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 items-stretch gap-4 sm:gap-5 md:grid-cols-2 lg:grid-cols-3">
              {reviews.map((item, idx) => renderReviewCard(item, idx))}
            </div>
          )}

          {/* Classic Numbered Pagination: Prev | 1 | 2 | 3 ... | Next */}
          {totalPages > 1 && (
            <nav
              aria-label="Reviews pagination"
              className="rounded-3xl border border-forest/10 dark:border-white/10 bg-white dark:bg-white/[0.04] px-4 py-4 shadow-sm flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <p className="text-xs font-medium text-ink/60 dark:text-cream/60 text-center sm:text-left">
                Page <strong className="text-forest dark:text-cream">{currentPage}</strong> of{" "}
                <strong className="text-forest dark:text-cream">{totalPages}</strong> ·{" "}
                {startItem.toLocaleString("en-IN")}–{endItem.toLocaleString("en-IN")} of{" "}
                {totalMatching.toLocaleString("en-IN")} reviews
              </p>

              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage <= 1 || loadingList}
                  onClick={() => fetchPage(currentPage - 1, { scrollTop: true })}
                  className="inline-flex min-h-10 items-center gap-1 rounded-full border border-forest/15 dark:border-white/15 bg-linen/70 dark:bg-white/5 px-3.5 py-2 text-xs font-bold text-forest dark:text-cream hover:bg-forest/10 dark:hover:bg-white/15 transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <ChevronLeft size={15} />
                  <span>Prev</span>
                </button>

                {pageItems.map((entry, idx) =>
                  entry === "ellipsis" ? (
                    <span
                      key={`dots-${idx}`}
                      className="px-2 text-xs font-bold text-ink/40 dark:text-cream/40 select-none"
                    >
                      …
                    </span>
                  ) : (
                    <button
                      key={entry}
                      type="button"
                      disabled={loadingList}
                      aria-current={entry === currentPage ? "page" : undefined}
                      onClick={() => {
                        if (entry !== currentPage) {
                          fetchPage(entry, { scrollTop: true });
                        }
                      }}
                      className={cn(
                        "grid min-h-10 min-w-10 place-items-center rounded-full px-3 text-xs font-black transition cursor-pointer",
                        entry === currentPage
                          ? "bg-forest text-white shadow-sm dark:bg-emerald-600"
                          : "border border-forest/12 dark:border-white/12 bg-white dark:bg-white/5 text-forest dark:text-cream hover:bg-forest/8 dark:hover:bg-white/15"
                      )}
                    >
                      {entry}
                    </button>
                  )
                )}

                <button
                  type="button"
                  disabled={currentPage >= totalPages || loadingList}
                  onClick={() => fetchPage(currentPage + 1, { scrollTop: true })}
                  className="inline-flex min-h-10 items-center gap-1 rounded-full border border-forest/15 dark:border-white/15 bg-linen/70 dark:bg-white/5 px-3.5 py-2 text-xs font-bold text-forest dark:text-cream hover:bg-forest/10 dark:hover:bg-white/15 transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight size={15} />
                </button>
              </div>
            </nav>
          )}
        </section>

        {/* Bottom CTA */}
        <section className="rounded-[2rem] border border-forest/10 dark:border-white/10 bg-white dark:bg-white/[0.04] p-7 sm:p-9 shadow-sm flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1 max-w-xl">
            <h2 className="text-xl sm:text-2xl font-black text-forest dark:text-cream">
              Ready to start learning?
            </h2>
            <p className="text-sm text-ink/65 dark:text-cream/65">
              Explore our step-by-step courses with formulation notes, or try a free class first.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              href="/free-classes"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-forest/15 bg-linen hover:bg-forest/5 dark:border-white/15 dark:bg-white/5 dark:hover:bg-white/10 px-5 py-2.5 text-sm font-bold text-forest dark:text-cream transition"
            >
              <PlayCircle size={16} className="text-leaf" />
              <span>Free Classes</span>
            </Link>
            <Link
              href="/courses"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-forest hover:bg-leaf dark:bg-emerald-600 dark:hover:bg-emerald-500 px-6 py-2.5 text-sm font-bold text-white shadow-md transition"
            >
              <span>Browse Courses</span>
              <ArrowRight size={16} />
            </Link>
          </div>
        </section>
      </div>

      {/* Share Sheet Modal */}
      <ShareSheetModal
        isOpen={shareOpen}
        onClose={() => {
          setShareOpen(false);
          setSingleShareReview(null);
        }}
        heading={singleShareReview ? "Share Student Review" : "Share Reviews Page"}
        options={singleShareReview ? singleReviewShareOptions : pageShareOptions}
        initialOptionId={shareInitialId}
      />

      {/* Keyboard-Friendly Photo Lightbox */}
      {lightboxState && (
        <div
          onClick={() => setLightboxState(null)}
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/88 p-4 backdrop-blur-md animate-in fade-in"
          role="dialog"
          aria-modal="true"
          aria-label="Photo preview"
        >
          <button
            type="button"
            onClick={() => setLightboxState(null)}
            aria-label="Close photo preview"
            className="absolute right-4 top-4 z-10 grid size-10 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 transition cursor-pointer"
          >
            <X size={20} />
          </button>

          {lightboxState.images.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxState((curr) =>
                    curr
                      ? {
                          ...curr,
                          index: (curr.index - 1 + curr.images.length) % curr.images.length,
                        }
                      : null
                  );
                }}
                aria-label="Previous photo"
                className="absolute left-3 sm:left-6 z-10 grid size-10 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 transition cursor-pointer"
              >
                <ChevronLeft size={22} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxState((curr) =>
                    curr ? { ...curr, index: (curr.index + 1) % curr.images.length } : null
                  );
                }}
                aria-label="Next photo"
                className="absolute right-3 sm:right-6 z-10 grid size-10 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25 transition cursor-pointer"
              >
                <ChevronRight size={22} />
              </button>
            </>
          )}

          <div
            className="flex flex-col items-center gap-3 max-w-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxState.images[lightboxState.index]?.url}
              alt={`Batch result by ${lightboxState.author}`}
              className="max-h-[80vh] w-auto rounded-2xl object-contain shadow-2xl"
            />
            <p className="text-xs font-semibold text-white/80">
              Shared by {lightboxState.author}
              {lightboxState.images.length > 1
                ? ` · ${lightboxState.index + 1} / ${lightboxState.images.length}`
                : ""}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
