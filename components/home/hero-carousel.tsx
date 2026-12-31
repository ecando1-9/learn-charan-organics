"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { BookOpen, Users, Sparkles, PlayCircle, ChevronLeft, ChevronRight, Leaf, LogIn, GraduationCap, Star, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Banner, StudentReview } from "@/lib/types";
import { parseReviewRole, splitReviewQuote } from "@/lib/share";

const DEFAULT_SLIDES = [
  {
    id: "courses",
    title: "Master Natural Organic Product Manufacturing",
    description: "Expert-led video lessons complete with PDF formulation sheets, ingredient breakdowns, and step-by-step batch guides.",
    primaryAction: { label: "Browse Courses", href: "/courses", icon: BookOpen },
    secondaryAction: { label: "Watch Free Classes", href: "/#free-classes", icon: PlayCircle },
    badge: "Certified Formulation Training",
    icon: BookOpen,
    image: "https://images.unsplash.com/photo-1608248543803-ba4f8c70ae0b?q=75&w=1200&auto=format&fit=crop",
    gradient: "from-[#0a2318] via-[#05140e] to-emerald-950"
  },
  {
    id: "community",
    title: "A Thriving Community of Organic Product Makers",
    description: "Join hundreds of formulation students. Share your progress, get expert feedback, and launch your brand together.",
    primaryAction: { label: "Join the Community", href: "/community", icon: Users },
    secondaryAction: { label: "Learn More", href: "/about" },
    badge: "Exclusive Student Network",
    icon: Users,
    image: "https://images.unsplash.com/photo-1528698827591-e19ccd7bc23d?q=75&w=1200&auto=format&fit=crop",
    gradient: "from-[#081e15] via-[#04100b] to-teal-950"
  },
  {
    id: "features",
    title: "Everything You Need to Launch Your Brand",
    description: "Protected HD video streaming, verifiable completion certificates, and lifetime access to enrolled formulation batches.",
    primaryAction: { label: "Get Started", href: "/register", icon: Sparkles },
    secondaryAction: { label: "View Catalog", href: "/courses" },
    badge: "Professional Certification",
    icon: Sparkles,
    image: "https://images.unsplash.com/photo-1556228578-0d85b1a4d571?q=75&w=1200&auto=format&fit=crop",
    gradient: "from-[#09291b] via-[#061810] to-forest"
  }
];

interface HeroCarouselProps {
  customBanners?: Banner[];
  reviews?: StudentReview[];
  totalReviewCount?: number;
}

export function HeroCarousel({ customBanners, reviews = [], totalReviewCount }: HeroCarouselProps) {
  const slides = useMemo(() => {
    if (customBanners && customBanners.length > 0) {
      return customBanners.map((b) => ({
        id: b.id,
        title: b.title,
        description: b.description || "Explore our latest handcrafted natural product formulation workshops and courses.",
        primaryAction: {
          label: b.ctaText?.trim() || "Explore Now",
          href: b.ctaLink?.trim() || "/courses",
          icon: Sparkles,
        },
        secondaryAction: {
          label: "View All Courses",
          href: "/courses",
          icon: BookOpen,
        },
        badge: "Special Highlight",
        icon: Sparkles,
        image: b.imageUrl,
        gradient: "from-[#0a2318] via-[#05140e] to-emerald-950",
      }));
    }
    return DEFAULT_SLIDES;
  }, [customBanners]);

  const [current, setCurrent] = useState(0);
  const [reviewIdx, setReviewIdx] = useState(0);
  const [reviewPaused, setReviewPaused] = useState(false);
  const [reviewVisible, setReviewVisible] = useState(true);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [user, setUser] = useState<any>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isPaused, setIsPaused] = useState(false);

  const validReviews = useMemo(
    () => reviews.filter((r) => r && r.quote && r.quote.trim().length > 0),
    [reviews]
  );
  const displayReviewTotal =
    typeof totalReviewCount === "number" && totalReviewCount > validReviews.length
      ? totalReviewCount
      : validReviews.length;

  useEffect(() => {
    if (reviewIdx >= validReviews.length) {
      setReviewIdx(0);
    }
  }, [validReviews.length, reviewIdx]);

  // Cycle ONE review every 7 seconds in an infinite loop
  useEffect(() => {
    if (reviewPaused || validReviews.length <= 1) return;
    let fadeTimer: ReturnType<typeof setTimeout> | null = null;
    const interval = setInterval(() => {
      setReviewVisible(false);
      fadeTimer = setTimeout(() => {
        setReviewIdx((prev) => (prev + 1) % validReviews.length);
        setReviewVisible(true);
      }, 240);
    }, 7000);

    return () => {
      clearInterval(interval);
      if (fadeTimer) clearTimeout(fadeTimer);
    };
  }, [reviewPaused, validReviews.length]);

  function stepReview(dir: 1 | -1) {
    if (validReviews.length <= 1) return;
    setReviewVisible(false);
    setTimeout(() => {
      setReviewIdx((prev) => (prev + dir + validReviews.length) % validReviews.length);
      setReviewVisible(true);
    }, 180);
  }

  const activeReview = validReviews[reviewIdx] || null;
  const activeReviewMeta = activeReview ? parseReviewRole(activeReview.role) : null;
  const activeReviewQuote = activeReview ? splitReviewQuote(activeReview.quote) : null;
  const activeReviewHref = activeReview?.id
    ? `/reviews?review=${encodeURIComponent(activeReview.id)}`
    : "/reviews";
  const activeReviewIsLong = Boolean(
    activeReviewQuote &&
      (activeReviewQuote.primary.length > 90 || (activeReviewQuote.telugu?.length ?? 0) > 85)
  );

  // Swipe / Drag gesture tracking
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [touchStartY, setTouchStartY] = useState<number | null>(null);
  const [touchEndX, setTouchEndX] = useState<number | null>(null);
  const [touchEndY, setTouchEndY] = useState<number | null>(null);
  const [mouseStartX, setMouseStartX] = useState<number | null>(null);
  const [isMouseDown, setIsMouseDown] = useState(false);

  useEffect(() => {
    // Reset index if slides change and current is out of range
    if (current >= slides.length) {
      setCurrent(0);
    }
  }, [slides.length, current]);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      setUser(data?.user || null);
      setAuthLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user || null);
      setAuthLoading(false);
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  // Auto-play timer that pauses when user is interacting
  useEffect(() => {
    if (isPaused || slides.length <= 1) return;

    const timer = setInterval(() => {
      setCurrent((prev) => (prev + 1) % slides.length);
    }, 5500);

    return () => clearInterval(timer);
  }, [isPaused, slides.length]);

  function nextSlide() {
    if (slides.length <= 1) return;
    setCurrent((prev) => (prev + 1) % slides.length);
  }

  function prevSlide() {
    if (slides.length <= 1) return;
    setCurrent((prev) => (prev - 1 + slides.length) % slides.length);
  }

  function handleImageError(id: string) {
    setFailedImages((prev) => ({ ...prev, [id]: true }));
  }

  // Touch Swipe Handlers
  function handleTouchStart(e: React.TouchEvent) {
    setIsPaused(true);
    setTouchStartX(e.touches[0].clientX);
    setTouchStartY(e.touches[0].clientY);
    setTouchEndX(null);
    setTouchEndY(null);
  }

  function handleTouchMove(e: React.TouchEvent) {
    setTouchEndX(e.touches[0].clientX);
    setTouchEndY(e.touches[0].clientY);
  }

  function handleTouchEnd() {
    setIsPaused(false);
    if (touchStartX === null || touchEndX === null) return;

    const deltaX = touchStartX - touchEndX;
    const deltaY = (touchStartY ?? 0) - (touchEndY ?? 0);

    // Ensure swipe was primarily horizontal with minimum 40px threshold
    if (Math.abs(deltaX) > 40 && Math.abs(deltaX) > Math.abs(deltaY)) {
      if (deltaX > 0) {
        // Swiped left -> next slide
        nextSlide();
      } else {
        // Swiped right -> previous slide
        prevSlide();
      }
    }

    setTouchStartX(null);
    setTouchStartY(null);
    setTouchEndX(null);
    setTouchEndY(null);
  }

  // Mouse Drag Handlers (for desktop trackpad/mouse swipe)
  function handleMouseDown(e: React.MouseEvent) {
    setIsMouseDown(true);
    setMouseStartX(e.clientX);
  }

  function handleMouseUp(e: React.MouseEvent) {
    if (isMouseDown && mouseStartX !== null) {
      const deltaX = mouseStartX - e.clientX;
      if (Math.abs(deltaX) > 50) {
        if (deltaX > 0) {
          nextSlide();
        } else {
          prevSlide();
        }
      }
    }
    setIsMouseDown(false);
    setMouseStartX(null);
  }

  function handleMouseLeave() {
    setIsMouseDown(false);
    setMouseStartX(null);
    setIsPaused(false);
  }

  return (
    <>
    <div
      className="relative min-h-[340px] sm:min-h-[440px] sm:h-[58svh] max-h-[600px] w-full overflow-hidden bg-[#07140f] group touch-pan-y select-none cursor-grab active:cursor-grabbing"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseLeave}
      onMouseEnter={() => setIsPaused(true)}
    >
      {slides.map((slide, index) => {
        const hasFailed = failedImages[slide.id];
        const isActive = index === current;

        return (
          <div
            key={slide.id}
            className={`absolute inset-0 transition-opacity duration-700 ${
              isActive ? "opacity-100 z-10 pointer-events-auto" : "opacity-0 z-0 pointer-events-none"
            }`}
          >
            {/* Background Layer — Vibrant Image & High Contrast Vignette */}
            <div className="absolute inset-0 bg-[#07140f] overflow-hidden">
              {/* Primary High-Resolution Image */}
              {!hasFailed ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={slide.image}
                  alt={slide.title}
                  loading={index === 0 ? "eager" : "lazy"}
                  decoding="async"
                  onError={() => handleImageError(slide.id)}
                  className="absolute inset-0 h-full w-full object-cover opacity-90 transition-transform duration-10000 ease-out scale-105 pointer-events-none"
                />
              ) : (
                <div className={`absolute inset-0 bg-gradient-to-br ${slide.gradient} opacity-95`} />
              )}

              {/* Ambient Radial Accent */}
              <div className="absolute right-10 top-1/2 -translate-y-1/2 opacity-10 pointer-events-none hidden lg:block">
                <Leaf size={320} className="text-emerald-300" />
              </div>

              {/* Precision Left Vignette Overlay (Dark under text, 100% transparent over image right side) */}
              <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/50 to-transparent pointer-events-none" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/20 pointer-events-none" />
            </div>

            {/* Slide Content */}
            <div className="relative z-20 flex h-full items-center pb-9 pt-5 sm:py-0">
              <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="max-w-xl lg:max-w-[480px] xl:max-w-xl space-y-2.5 sm:space-y-4">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/30 px-2.5 py-1 sm:px-3.5 sm:py-1.5 text-[10px] sm:text-xs font-black text-emerald-200 backdrop-blur-md border border-emerald-400/40 shadow-lg">
                      <slide.icon size={12} className="sm:size-[14px]" /> {slide.badge}
                    </span>

                    {/* Prominent Sign In badge if guest */}
                    {!user && !authLoading && (
                      <Link
                        href="/login"
                        className="inline-flex items-center gap-1 rounded-full bg-amber-400/25 hover:bg-amber-400/35 px-2.5 py-1 sm:px-3.5 sm:py-1.5 text-[10px] sm:text-xs font-black text-amber-200 backdrop-blur-md border border-amber-400/40 shadow-lg transition active:scale-95"
                      >
                        <LogIn size={11} className="sm:size-[13px]" />
                        <span>Sign In / Register →</span>
                      </Link>
                    )}
                  </div>

                  {/* Crisp White Title with AAA Contrast Shadow */}
                  <h1 className="text-xl sm:text-4xl lg:text-5xl font-black leading-tight text-white tracking-tight line-clamp-2 sm:line-clamp-none drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
                    {slide.title}
                  </h1>

                  <p className="text-xs sm:text-base leading-relaxed text-gray-100 max-w-xl line-clamp-2 sm:line-clamp-none font-semibold drop-shadow-[0_1px_5px_rgba(0,0,0,0.9)]">
                    {slide.description}
                  </p>

                  <div className="pt-1 sm:pt-2 flex flex-row flex-wrap items-center gap-2 sm:gap-3">
                    <Link href={slide.primaryAction.href} className="w-auto">
                      <Button className="min-h-9 sm:min-h-11 bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-1.5 sm:px-5 sm:py-2.5 text-[11px] sm:text-sm font-bold shadow-xl border border-emerald-400/30">
                        {slide.primaryAction.icon && <slide.primaryAction.icon size={13} className="mr-1.5 sm:mr-2 sm:size-[15px]" />}
                        {slide.primaryAction.label}
                      </Button>
                    </Link>

                    {/* High-visibility Sign In CTA if user is not signed in */}
                    {!user && !authLoading ? (
                      <Link href="/login" className="w-auto">
                        <Button className="min-h-9 sm:min-h-11 bg-white hover:bg-cream text-forest px-3.5 py-1.5 sm:px-5 sm:py-2.5 text-[11px] sm:text-sm font-black shadow-2xl border border-white transition active:scale-95">
                          <LogIn size={13} className="mr-1 sm:mr-1.5 sm:size-[15px]" />
                          Sign In
                        </Button>
                      </Link>
                    ) : user ? (
                      <Link href="/dashboard/courses" className="w-auto">
                        <Button className="min-h-9 sm:min-h-11 bg-leaf hover:bg-forest text-white px-3.5 py-1.5 sm:px-5 sm:py-2.5 text-[11px] sm:text-sm font-black shadow-xl border border-leaf/40">
                          <GraduationCap size={13} className="mr-1 sm:mr-1.5 sm:size-[15px]" />
                          My Learning
                        </Button>
                      </Link>
                    ) : null}

                    <Link href={slide.secondaryAction.href} className="w-auto">
                      <Button
                        variant="secondary"
                        className="min-h-9 sm:min-h-11 border-white/40 bg-black/40 text-white hover:bg-black/60 px-3.5 py-1.5 sm:px-5 sm:py-2.5 text-[11px] sm:text-sm font-bold backdrop-blur-md shadow-lg"
                      >
                        {slide.secondaryAction.icon && <slide.secondaryAction.icon size={13} className="mr-1.5 sm:mr-2 sm:size-[15px]" />}
                        {slide.secondaryAction.label}
                      </Button>
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })}

      {/* Navigation Arrow Buttons — only if more than 1 slide */}
      {slides.length > 1 && (
        <>
          <button
            onClick={(e) => {
              e.stopPropagation();
              prevSlide();
            }}
            className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 z-30 grid size-8 sm:size-11 place-items-center rounded-full bg-black/50 sm:bg-black/60 text-white hover:bg-black/90 backdrop-blur-md transition sm:opacity-0 sm:group-hover:opacity-100 opacity-80 border border-white/20 shadow-xl active:scale-90"
            aria-label="Previous slide"
          >
            <ChevronLeft size={18} className="sm:size-[22px]" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              nextSlide();
            }}
            className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 z-30 grid size-8 sm:size-11 place-items-center rounded-full bg-black/50 sm:bg-black/60 text-white hover:bg-black/90 backdrop-blur-md transition sm:opacity-0 sm:group-hover:opacity-100 opacity-80 border border-white/20 shadow-xl active:scale-90"
            aria-label="Next slide"
          >
            <ChevronRight size={18} className="sm:size-[22px]" />
          </button>

          {/* Slide Dots Bar & Swipe Hint */}
          <div className="absolute bottom-3 sm:bottom-4 left-0 right-0 z-30 flex flex-col items-center gap-1.5">
            <div className="flex justify-center gap-2">
              {slides.map((_, index) => (
                <button
                  key={index}
                  onClick={(e) => {
                    e.stopPropagation();
                    setCurrent(index);
                  }}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    index === current ? "w-8 bg-emerald-400 shadow-md" : "w-3 bg-white/50 hover:bg-white/80"
                  }`}
                  aria-label={`Slide ${index + 1}`}
                />
              ))}
            </div>
            <span className="sm:hidden text-[10px] font-bold text-white/60 tracking-wider">
              👈 Swipe to explore 👉
            </span>
          </div>
        </>
      )}

      {/* Desktop Right-Side Single Review Card — auto-cycles every 7s in a loop */}
      {activeReview && (
        <aside
          onMouseEnter={() => setReviewPaused(true)}
          onMouseLeave={() => setReviewPaused(false)}
          onMouseDown={(e) => e.stopPropagation()}
          onMouseUp={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          className="hidden lg:flex absolute right-10 xl:right-14 top-1/2 -translate-y-1/2 z-30 w-[390px] xl:w-[440px] flex-col rounded-2xl border border-white/20 bg-[#092118]/80 px-5 py-3.5 text-cream shadow-2xl backdrop-blur-xl cursor-default"
        >
          {/* Compact header: eyebrow + inline stars + prev/next */}
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/12">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-emerald-300 shrink-0">
                <Sparkles size={11} />
                <span>Review</span>
              </span>
              <div className="flex items-center gap-0.5 text-amber-300">
                {Array.from({ length: 5 }).map((_, i) => {
                  const filled = i < Math.max(1, Math.min(5, Math.round(activeReview.rating || 5)));
                  return (
                    <Star
                      key={i}
                      size={12}
                      fill={filled ? "currentColor" : "none"}
                      className={filled ? "text-amber-300" : "text-white/20"}
                    />
                  );
                })}
              </div>
            </div>

            {validReviews.length > 1 && (
              <div className="flex items-center gap-1 shrink-0">
                <span className="text-[10px] font-bold text-cream/60 mr-0.5">
                  {reviewIdx + 1}/{validReviews.length}
                </span>
                <button
                  type="button"
                  aria-label="Previous student review"
                  onClick={() => stepReview(-1)}
                  className="grid size-5 place-items-center rounded-full bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
                >
                  <ChevronLeft size={12} />
                </button>
                <button
                  type="button"
                  aria-label="Next student review"
                  onClick={() => stepReview(1)}
                  className="grid size-5 place-items-center rounded-full bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
                >
                  <ChevronRight size={12} />
                </button>
              </div>
            )}
          </div>

          {/* Shorter, wider review body with clean ellipsis + See more link */}
          <div
            className={`pt-2.5 space-y-2 transition-all duration-300 ${
              reviewVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-1"
            }`}
          >
            <div className="space-y-1.5">
              <p className="text-xs sm:text-[13px] leading-[1.45] text-cream/95 italic line-clamp-2">
                &ldquo;{activeReviewQuote?.primary || activeReview.quote}&rdquo;
              </p>
              {activeReviewQuote?.telugu && (
                <div className="rounded-lg bg-white/[0.07] border border-white/10 px-2.5 py-1.5 overflow-hidden">
                  <p className="text-[11px] leading-[1.55] text-emerald-100 line-clamp-2 overflow-hidden">
                    <span className="font-black text-emerald-300 mr-1.5">తెలుగు:</span>
                    {activeReviewQuote.telugu}
                  </p>
                </div>
              )}
              {activeReviewIsLong && (
                <Link
                  href={activeReviewHref}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300 hover:text-emerald-200 underline underline-offset-2"
                >
                  <span>See more</span>
                  <ArrowRight size={10} />
                </Link>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-2 min-w-0">
                <div className="grid size-7 shrink-0 place-items-center rounded-full bg-emerald-500 text-[10px] font-black text-white shadow">
                  {activeReview.avatar}
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-black text-white truncate leading-tight">{activeReview.name}</p>
                  <p className="text-[10px] font-semibold text-emerald-300 truncate leading-tight">
                    {activeReviewMeta?.courseLabel || activeReviewMeta?.roleLabel || "Student Maker"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Link
                  href="/reviews#give-review"
                  className="text-[10px] font-bold text-cream/75 hover:text-white transition"
                >
                  Add
                </Link>
                <Link
                  href="/reviews"
                  className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/30 px-2.5 py-1 text-[10px] font-black text-emerald-200 transition"
                >
                  <span>All ({displayReviewTotal.toLocaleString("en-IN")})</span>
                  <ArrowRight size={10} />
                </Link>
              </div>
            </div>
          </div>
        </aside>
      )}
    </div>

    {/* Mobile / Tablet bordered single review card right below hero (auto-cycles every 7s) */}
    {activeReview && (
      <div className="lg:hidden bg-linen dark:bg-[#07140f] px-3.5 py-3 border-b border-forest/10 dark:border-white/10">
        <div
          onTouchStart={() => setReviewPaused(true)}
          onTouchEnd={() => setReviewPaused(false)}
          className="mx-auto max-w-2xl rounded-2xl border-2 border-emerald-500/45 bg-gradient-to-br from-[#0e2f23] via-forest to-[#164a35] px-4 py-3.5 text-cream shadow-lg ring-1 ring-emerald-300/20 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/12">
            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-0.5 text-amber-300">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star
                    key={i}
                    size={12}
                    fill={i < Math.max(1, Math.min(5, Math.round(activeReview.rating || 5))) ? "currentColor" : "none"}
                  />
                ))}
              </div>
              <span className="text-[10px] font-black text-emerald-300 uppercase tracking-wider">
                Student Review
              </span>
            </div>
            <Link
              href="/reviews"
              className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-black text-emerald-200 hover:bg-emerald-500/35 transition"
            >
              <span>See All ({displayReviewTotal.toLocaleString("en-IN")})</span>
              <ArrowRight size={10} />
            </Link>
          </div>

          <div
            className={`space-y-1.5 transition-all duration-300 ${
              reviewVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-0.5"
            }`}
          >
            <p className="text-xs leading-[1.45] text-cream/95 italic line-clamp-2">
              &ldquo;{activeReviewQuote?.primary || activeReview.quote}&rdquo;
            </p>
            {activeReviewQuote?.telugu && (
              <div className="rounded-lg border border-white/10 bg-white/[0.07] px-2.5 py-1.5 overflow-hidden">
                <p className="text-[11px] leading-[1.55] text-emerald-100 line-clamp-2 overflow-hidden">
                  <span className="font-black text-emerald-300 mr-1">తెలుగు:</span>
                  {activeReviewQuote.telugu}
                </p>
              </div>
            )}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-2 min-w-0">
                <div className="grid size-6 shrink-0 place-items-center rounded-full bg-emerald-500 text-[9px] font-black text-white shadow">
                  {activeReview.avatar}
                </div>
                <p className="text-[11px] font-bold text-emerald-300 truncate">
                  {activeReview.name}
                </p>
              </div>
              {activeReviewIsLong && (
                <Link
                  href={activeReviewHref}
                  className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-emerald-300 hover:text-emerald-200 underline underline-offset-2"
                >
                  <span>See more</span>
                  <ArrowRight size={10} />
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>
    )}
    </>
  );
}