"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Lock,
  MessageCircle,
  PackageCheck,
  Phone,
  PlayCircle,
  Plus,
  ShieldCheck,
  Smartphone,
  Sparkles,
  User as UserIcon,
  X,
  AlertCircle,
  Zap,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { formatCurrency, formatISTDate } from "@/lib/utils";
import { syncUserProfile } from "@/app/actions/sync-profile";
import {
  CourseDurationVariant,
  getSelectedVariant,
} from "@/lib/course-variants";
import { PAYMENT_CONFIG } from "@/lib/payment-config";
import {
  CashfreeSuccessCard,
  type VerifyResult,
} from "@/components/course/cashfree-status-view";
import { PaymentMethodLogos } from "@/components/payment/payment-method-logos";

declare global {
  interface Window {
    Cashfree?: (options: { mode: "sandbox" | "production" }) => {
      checkout: (options: {
        paymentSessionId: string;
        redirectTarget?: "_self" | "_blank" | "_modal";
      }) => Promise<{ error?: any; redirect?: boolean; paymentDetails?: any }>;
    };
  }
}

export type CheckoutCourse = {
  id: string;
  title: string;
  slug: string;
  description?: string | null;
  level?: string | null;
  duration_minutes?: number | null;
  thumbnail_url: string | null;
  youtube_url: string | null;
  price_inr: number;
  duration_variants?: any;
  is_free: boolean;
  isUpcoming?: boolean;
  launchDate?: string | null;
  variants: CourseDurationVariant[];
};

interface Props {
  initialCourses: CheckoutCourse[];
  initialPreselectSlug?: string;
  initialPlanId?: string;
  userEmail?: string | null;
  userFullName?: string | null;
  userPhone?: string | null;
  isAuthenticated?: boolean;
}

function getThumbnail(c: CheckoutCourse) {
  if (c.thumbnail_url) return c.thumbnail_url;
  const match =
    c.youtube_url?.match(/youtu\.be\/([a-zA-Z0-9_-]+)/)?.[1] ??
    c.youtube_url?.match(/[?&]v=([a-zA-Z0-9_-]+)/)?.[1];
  return match
    ? `https://img.youtube.com/vi/${match}/hqdefault.jpg`
    : "https://res.cloudinary.com/dur6fkyoz/image/upload/v1773331762/charan-emblem-tight_c2mcw3.png";
}

function loadCashfreeSdk(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") {
      resolve(false);
      return;
    }
    if (typeof window.Cashfree === "function") {
      resolve(true);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://sdk.cashfree.com/js/v3/cashfree.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(typeof window.Cashfree === "function"));
      existing.addEventListener("error", () => resolve(false));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
    script.async = true;
    script.onload = () => resolve(typeof window.Cashfree === "function");
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function CourseCheckout({
  initialCourses,
  initialPreselectSlug,
  initialPlanId,
  userEmail,
  userFullName,
  userPhone,
  isAuthenticated = false,
}: Props) {
  const router = useRouter();
  const [courses] = useState<CheckoutCourse[]>(initialCourses);

  // Selected course IDs
  const [selected, setSelected] = useState<Set<string>>(() => {
    if (initialPreselectSlug) {
      const found = initialCourses.find((c) => c.slug === initialPreselectSlug);
      if (found) return new Set([found.id]);
    }
    return initialCourses.length > 0 ? new Set([initialCourses[0].id]) : new Set();
  });

  // Selected duration variant per course (courseId -> variantId)
  const [durations, setDurations] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    initialCourses.forEach((c) => {
      if (initialPreselectSlug && c.slug === initialPreselectSlug && initialPlanId) {
        const matched = c.variants.find((v) => v.id === initialPlanId);
        if (matched) {
          map[c.id] = matched.id;
          return;
        }
      }
      const def = c.variants.find((v) => v.isDefault) || c.variants[0];
      if (def) {
        map[c.id] = def.id;
      }
    });
    return map;
  });

  const [customerName, setCustomerName] = useState(
    userFullName || (userEmail ? userEmail.split("@")[0] : "")
  );
  const [customerPhone, setCustomerPhone] = useState(
    (userPhone || "").replace(/\D/g, "").slice(-10)
  );
  const [paying, setPaying] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [verifiedResult, setVerifiedResult] = useState<VerifyResult | null>(null);
  const [error, setError] = useState("");
  const [showOtherCourses, setShowOtherCourses] = useState(false);
  const [showAddCoursePicker, setShowAddCoursePicker] = useState(false);
  const [draftSelected, setDraftSelected] = useState<Set<string>>(new Set());
  const [draftDurations, setDraftDurations] = useState<Record<string, string>>({});
  const [checkoutStep, setCheckoutStep] = useState<"bundle" | "payment">("bundle");
  const errorRef = useRef<HTMLDivElement>(null);

  // Auth modal state
  const [authenticated, setAuthenticated] = useState(isAuthenticated);
  const [currentUserEmail, setCurrentUserEmail] = useState(userEmail);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authTab, setAuthTab] = useState<"login" | "register">("login");
  const [authFullName, setAuthFullName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccessMsg, setAuthSuccessMsg] = useState<string | null>(null);

  // Preload Cashfree SDK so checkout opens instantaneously on click
  useEffect(() => {
    loadCashfreeSdk();
  }, []);

  useEffect(() => {
    setAuthenticated(isAuthenticated);
    setCurrentUserEmail(userEmail);
  }, [isAuthenticated, userEmail]);

  // Live Supabase session sync (prevents stale "Sign in required" banner on mobile Safari/Chrome/resume)
  useEffect(() => {
    const supabase = createClient();
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active || !data?.session?.user) return;
      setAuthenticated(true);
      setCurrentUserEmail(data.session.user.email ?? userEmail ?? null);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (session?.user) {
        setAuthenticated(true);
        setCurrentUserEmail(session.user.email ?? null);
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [userEmail]);

  /**
   * Sends an authenticated POST to Cashfree API routes with BOTH cookies (`credentials: "include"`)
   * AND the Supabase Bearer access token. If a mobile cookie rotated and the server returns 401,
   * automatically refreshes the Supabase session once and retries seamlessly!
   */
  async function postWithAuthRetry(url: string, body: Record<string, any>) {
    const supabase = createClient();
    const { data: sessionData } = await supabase.auth.getSession();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (sessionData?.session?.access_token) {
      headers.Authorization = `Bearer ${sessionData.session.access_token}`;
    }

    let res = await fetch(url, {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify(body),
      cache: "no-store",
    });

    if (res.status === 401) {
      const { data: refreshed } = await supabase.auth.refreshSession();
      if (refreshed?.session?.access_token) {
        setAuthenticated(true);
        setCurrentUserEmail(refreshed.session.user?.email ?? currentUserEmail ?? null);
        res = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${refreshed.session.access_token}`,
          },
          credentials: "include",
          body: JSON.stringify(body),
          cache: "no-store",
        });
      }
    }

    return res;
  }

  function getCourseActiveVariant(c: CheckoutCourse): CourseDurationVariant {
    const activeId = durations[c.id];
    return (
      getSelectedVariant(c.variants, activeId) || {
        id: "plan_default",
        name: "Standard Access",
        price: Number(c.price_inr) || 499,
        isDefault: true,
      }
    );
  }

  function getCoursePrice(c: CheckoutCourse): number {
    return getCourseActiveVariant(c).price;
  }

  function toggleCourse(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        if (next.size > 1) next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function setVariant(courseId: string, variantId: string) {
    setDurations((prev) => ({
      ...prev,
      [courseId]: variantId,
    }));
  }

  const selectedCourses = courses.filter((c) => selected.has(c.id));
  const totalAmount = selectedCourses.reduce((sum, c) => sum + getCoursePrice(c), 0);

  const primaryCourse = initialPreselectSlug
    ? courses.find((c) => c.slug === initialPreselectSlug) || courses[0]
    : courses[0];

  const otherCourses = primaryCourse
    ? courses.filter((c) => c.id !== primaryCourse.id)
    : [];

  const checkoutUrl =
    typeof window !== "undefined"
      ? window.location.pathname + window.location.search
      : `/enroll${initialPreselectSlug ? `?course=${initialPreselectSlug}` : ""}`;

  async function handleModalAuth(e: React.FormEvent) {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    setAuthSuccessMsg(null);
    const supabase = createClient();

    try {
      if (authTab === "register") {
        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: authEmail.trim(),
          password: authPassword,
          options: {
            data: { full_name: authFullName.trim() },
            emailRedirectTo: `${typeof window !== "undefined" ? window.location.origin : ""}/auth/callback?next=${encodeURIComponent(checkoutUrl)}`,
          },
        });
        if (signUpErr) {
          setAuthError(signUpErr.message);
          setAuthLoading(false);
          return;
        }
        if (data.user) {
          try { await syncUserProfile(); } catch {}
        }
        if (data.session) {
          setAuthenticated(true);
          setCurrentUserEmail(data.user?.email || authEmail.trim());
          if (!customerName && authFullName.trim()) setCustomerName(authFullName.trim());
          setShowAuthModal(false);
          setAuthLoading(false);
          router.refresh();
          return;
        }
        setAuthSuccessMsg("Account created! You can now sign in with your credentials.");
        setAuthTab("login");
        setAuthLoading(false);
        return;
      }

      const { data, error: signInErr } = await supabase.auth.signInWithPassword({
        email: authEmail.trim(),
        password: authPassword,
      });

      if (signInErr) {
        setAuthError(signInErr.message);
        setAuthLoading(false);
        return;
      }

      if (data.user) {
        try { await syncUserProfile(); } catch {}
      }

      setAuthenticated(true);
      setCurrentUserEmail(data.user?.email || authEmail.trim());
      setShowAuthModal(false);
      setAuthLoading(false);
      router.refresh();
    } catch (err: any) {
      setAuthError(err?.message || "Authentication failed. Please try again.");
      setAuthLoading(false);
    }
  }

  async function handleModalGoogleLogin() {
    setAuthLoading(true);
    setAuthError(null);
    const supabase = createClient();
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    if (typeof window !== "undefined") {
      sessionStorage.setItem("authRedirectNext", checkoutUrl);
    }
    const { error: oAuthErr } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${origin}/auth/callback` },
    });
    if (oAuthErr) {
      setAuthError(oAuthErr.message);
      setAuthLoading(false);
    }
  }

  async function verifyOrderOnServer(orderId: string) {
    setVerifying(true);
    setStatusMessage("Confirming payment & unlocking your course…");
    setError("");

    try {
      const res = await postWithAuthRetry("/api/cashfree/verify", { orderId });
      const data = (await res.json().catch(() => ({}))) as VerifyResult;

      if (data?.paid && data?.success) {
        setVerifiedResult(data);
        setVerifying(false);
        setPaying(false);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      setVerifying(false);
      setPaying(false);
      if (data?.status && data.status !== "ACTIVE") {
        setError(
          data.error ||
            `Payment status: ${data.status}. If your money was debited, please check your status or retry.`
        );
      } else {
        setError(
          "Payment was not completed. Please click Pay Now to try again, or contact support if money was debited."
        );
      }
      // Offer status page link if user paid externally
      if (data?.status && data.status !== "CANCELLED") {
        router.push(`/enroll/status?order_id=${encodeURIComponent(orderId)}`);
      }
    } catch {
      setVerifying(false);
      setPaying(false);
      router.push(`/enroll/status?order_id=${encodeURIComponent(orderId)}`);
    }
  }

  async function handlePayWithCashfree() {
    if (selected.size === 0) {
      setError("Please select at least one course to enroll.");
      errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    if (!authenticated) {
      setShowAuthModal(true);
      setError("Please sign in or create an account to continue.");
      return;
    }

    const cleanName = customerName.trim();
    if (cleanName.length < 2) {
      setError("Please enter your full name.");
      errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    const cleanPhone = customerPhone.replace(/\D/g, "").slice(-10);
    if (cleanPhone.length !== 10) {
      setError("Please enter a valid 10-digit mobile number (required by Cashfree for your receipt).");
      errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    setError("");
    setPaying(true);
    setStatusMessage("Creating secure Cashfree payment session…");

    try {
      const items = selectedCourses.map((c) => {
        const activeVar = getCourseActiveVariant(c);
        return {
          courseId: c.id,
          planId: activeVar.id,
        };
      });

      const res = await postWithAuthRetry("/api/cashfree/create-order", {
        items,
        customerName: cleanName,
        customerPhone: cleanPhone,
      });

      if (res.status === 401) {
        setAuthenticated(false);
        setShowAuthModal(true);
        setPaying(false);
        setStatusMessage("");
        setError("Your session expired. Please sign in once to proceed to payment.");
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success && data?.alreadyPaid && data?.orderId) {
        setStatusMessage("Existing payment confirmed! Unlocking your course…");
        await verifyOrderOnServer(data.orderId);
        return;
      }

      if (!res.ok || !data?.success || !data?.paymentSessionId) {
        throw new Error(data?.error || "Could not create payment session. Please try again.");
      }

      setStatusMessage(
        data.reused
          ? "Resuming your active Cashfree payment session…"
          : "Opening Cashfree secure payment gateway…"
      );
      const sdkLoaded = await loadCashfreeSdk();
      if (!sdkLoaded || typeof window.Cashfree !== "function") {
        throw new Error(
          "Could not load Cashfree checkout. Please disable ad blockers or check your internet connection."
        );
      }

      const mode: "production" | "sandbox" =
        data.mode === "sandbox" ? "sandbox" : "production";
      const cashfree = window.Cashfree({ mode });

      const checkoutResult = await cashfree.checkout({
        paymentSessionId: data.paymentSessionId,
        redirectTarget: "_modal",
      });

      if (checkoutResult?.error) {
        setPaying(false);
        setStatusMessage("");
        const errMsg =
          checkoutResult.error?.message ||
          "Payment window was closed or cancelled.";
        setError(errMsg);
        return;
      }

      if (checkoutResult?.paymentDetails || !checkoutResult?.redirect) {
        await verifyOrderOnServer(data.orderId);
      }
    } catch (err: any) {
      setPaying(false);
      setVerifying(false);
      setStatusMessage("");
      setError(
        err?.message || "Something went wrong while launching the payment gateway."
      );
      setTimeout(() => {
        errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 50);
    }
  }

  /* ══════════════ SUCCESS SCREEN (AUTO-UNLOCKED + WHATSAPP GROUP LINK) ══════════════ */
  if (verifiedResult) {
    return (
      <div className="flex min-h-[75vh] items-center justify-center px-4 py-12 bg-linen/30 dark:bg-transparent">
        <CashfreeSuccessCard result={verifiedResult} />
      </div>
    );
  }

  /* ══════════════ EMPTY COURSES FALLBACK ══════════════ */
  if (!courses || courses.length === 0) {
    return (
      <div className="mx-auto max-w-md rounded-3xl bg-white p-10 text-center shadow-soft dark:bg-white/5 my-12 border border-forest/10 dark:border-white/10">
        <div className="mx-auto grid size-16 place-items-center rounded-full bg-amber-500/10 text-amber-500">
          <AlertCircle size={32} />
        </div>
        <h2 className="mt-4 text-xl font-black text-forest dark:text-cream">
          No Paid Courses Active
        </h2>
        <p className="mt-2 text-sm text-ink/60 dark:text-cream/60 leading-relaxed">
          There are currently no published paid courses available for enrollment. Explore our free formulation classes!
        </p>
        <Link
          href="/free-classes"
          className="mt-6 inline-flex items-center gap-2 rounded-full bg-forest px-6 py-2.5 text-xs font-bold text-white hover:bg-leaf transition"
        >
          <PlayCircle size={15} /> View Free Classes
        </Link>
      </div>
    );
  }

  /* ══════════════ MAIN CHECKOUT SCREEN ══════════════ */
  return (
    <div className="min-h-screen pb-20 bg-linen/30 dark:bg-transparent">
      {/* ── Top Header ── */}
      <div className="border-b border-forest/10 bg-white/80 backdrop-blur-md dark:bg-white/5 dark:border-white/10 sticky top-0 z-30">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                if (checkoutStep === "payment") {
                  setCheckoutStep("bundle");
                } else if (primaryCourse) {
                  router.push(`/courses/${primaryCourse.slug}`);
                } else {
                  router.back();
                }
              }}
              className="grid size-9 place-items-center rounded-full bg-forest/5 hover:bg-forest/10 dark:bg-white/10 transition cursor-pointer"
              title="Back"
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <h1 className="text-base sm:text-lg font-black text-forest dark:text-cream leading-tight">
                {checkoutStep === "bundle"
                  ? "Step 1: Choose Masterclasses & Plans"
                  : "Step 2: Secure Online Payment"}
              </h1>
              <p className="text-[11px] text-ink/55 dark:text-cream/55">
                {checkoutStep === "bundle"
                  ? "Charan Organics Academy · Select courses & access duration"
                  : "Powered by Cashfree PG · Instant Automatic Access Unlock"}
              </p>
            </div>
          </div>

          <a
            href={`https://wa.me/${PAYMENT_CONFIG.supportWhatsapp}`}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-1.5 rounded-full hover:bg-emerald-100 transition"
          >
            <Phone size={13} /> Helpline: {PAYMENT_CONFIG.supportPhone}
          </a>
        </div>
      </div>

      {/* ── Top 2-Step Progress Indicator ── */}
      <div className="border-b border-forest/10 bg-white/60 backdrop-blur-xs dark:bg-white/[0.02] dark:border-white/10">
        <div className="mx-auto flex max-w-xl items-center justify-center gap-4 sm:gap-8 px-4 py-3 text-xs sm:text-sm font-bold">
          <button
            type="button"
            onClick={() => setCheckoutStep("bundle")}
            className={`flex items-center gap-2 pb-1 border-b-2 transition cursor-pointer ${
              checkoutStep === "bundle"
                ? "border-emerald-600 text-emerald-700 dark:text-emerald-400 font-black"
                : "border-transparent text-ink/50 dark:text-cream/50 hover:text-emerald-600"
            }`}
          >
            <span
              className={`size-5 rounded-full text-[11px] grid place-items-center text-white ${
                checkoutStep === "bundle" ? "bg-emerald-600" : "bg-ink/30"
              }`}
            >
              1
            </span>
            <span>Choose Courses</span>
          </button>

          <div className="h-0.5 w-8 sm:w-16 bg-forest/15 dark:bg-white/15" />

          <button
            type="button"
            onClick={() => {
              if (selected.size === 0) {
                setError("Please select at least one course to enroll.");
                return;
              }
              if (!authenticated) {
                setShowAuthModal(true);
                return;
              }
              setError("");
              setCheckoutStep("payment");
            }}
            className={`flex items-center gap-2 pb-1 border-b-2 transition cursor-pointer ${
              checkoutStep === "payment"
                ? "border-emerald-600 text-emerald-700 dark:text-emerald-400 font-black"
                : "border-transparent text-ink/50 dark:text-cream/50 hover:text-emerald-600"
            }`}
          >
            <span
              className={`size-5 rounded-full text-[11px] grid place-items-center text-white ${
                checkoutStep === "payment" ? "bg-emerald-600" : "bg-ink/30"
              }`}
            >
              2
            </span>
            <span>Pay &amp; Unlock Instantly</span>
          </button>
        </div>
      </div>

      {/* ══════════ STEP 1: BUNDLE & COURSE CUSTOMIZATION ══════════ */}
      {checkoutStep === "bundle" ? (
        <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 space-y-6">
          {/* Primary Selected Masterclass Card */}
          {primaryCourse && (
            <div className="rounded-3xl bg-white p-5 sm:p-6 shadow-soft dark:bg-white/5 border border-forest/10 dark:border-white/10 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[11px] font-black px-3 py-0.5">
                    <CheckCircle2 size={13} /> Selected Masterclass
                  </span>
                  {primaryCourse.isUpcoming && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[11px] font-black px-2.5 py-0.5">
                      <Sparkles size={11} /> Upcoming Pre-Booking
                    </span>
                  )}
                </div>
                <span className="text-xs font-bold text-leaf dark:text-emerald-400">
                  Charan Organics Academy
                </span>
              </div>

              <div className="flex items-center gap-3.5 pb-4 border-b border-forest/10 dark:border-white/10">
                <img
                  src={getThumbnail(primaryCourse)}
                  alt={primaryCourse.title}
                  className="size-16 sm:size-20 shrink-0 rounded-2xl object-cover border border-forest/10 dark:border-white/10 shadow-xs"
                />
                <div className="min-w-0 flex-1">
                  <h2 className="text-base sm:text-lg font-black text-forest dark:text-cream leading-snug">
                    {primaryCourse.title}
                  </h2>
                  <p className="text-[11px] text-ink/60 dark:text-cream/60 mt-0.5 line-clamp-1">
                    {primaryCourse.isUpcoming
                      ? "Pre-book now — get instant confirmation & WhatsApp batch group access after payment."
                      : "Certified botanical cosmetic formulation course with printable recipes & notes."}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] font-bold text-leaf dark:text-emerald-400">
                    <span className="bg-leaf/10 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <PlayCircle size={11} /> Video Masterclass
                    </span>
                    <span className="bg-leaf/10 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <FileText size={11} /> Formulation Notes
                    </span>
                    <span className="bg-leaf/10 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <Award size={11} /> Certificate
                    </span>
                    {primaryCourse.isUpcoming && primaryCourse.launchDate && (
                      <span className="bg-amber-500/15 text-amber-800 dark:text-amber-300 px-2 py-0.5 rounded-full flex items-center gap-1">
                        <Calendar size={11} /> Launches {formatISTDate(primaryCourse.launchDate, true)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Duration Plan Options */}
              {primaryCourse.variants && primaryCourse.variants.length > 0 && (
                <div className="space-y-2.5">
                  <p className="font-bold text-forest dark:text-cream text-xs flex items-center gap-1.5">
                    <Clock size={13} className="text-leaf" /> Select Access Duration:
                  </p>

                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {primaryCourse.variants.map((v) => {
                      const activeVar = getCourseActiveVariant(primaryCourse);
                      const isCurrent = activeVar.id === v.id;

                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setVariant(primaryCourse.id, v.id)}
                          className={`relative flex items-center justify-between p-3 rounded-2xl text-left transition-all border-2 cursor-pointer ${
                            isCurrent
                              ? "border-emerald-600 bg-emerald-50/70 shadow-xs dark:border-emerald-500 dark:bg-emerald-950/30"
                              : "border-forest/10 bg-white hover:border-forest/25 dark:border-white/10 dark:bg-white/5"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0 pr-1">
                            <div
                              className={`size-4 rounded-full border-2 grid place-items-center shrink-0 transition ${
                                isCurrent
                                  ? "border-emerald-600 bg-emerald-600 dark:border-emerald-500"
                                  : "border-forest/30 dark:border-cream/30"
                              }`}
                            >
                              {isCurrent && <div className="size-1.5 rounded-full bg-white" />}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 flex-wrap">
                                <span className="text-xs font-black text-forest dark:text-cream">
                                  {v.name}
                                </span>
                                {v.isBestValue && (
                                  <span className="rounded-full bg-amber-500 text-white text-[8px] font-black px-1.5 py-0.5 shadow-xs">
                                    BEST VALUE
                                  </span>
                                )}
                              </div>
                              {v.monthlyRate ? (
                                <p className="text-[10px] text-ink/50 dark:text-cream/50 mt-0.5">
                                  Only ₹{v.monthlyRate}/mo
                                </p>
                              ) : null}
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <span className="text-sm font-black text-leaf dark:text-emerald-400">
                              ₹{v.price.toLocaleString("en-IN")}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Compact Add Course Trigger & Draft Picker (OK / Cancel) */}
          {otherCourses.length > 0 && (
            <div className="rounded-3xl bg-white p-4 sm:p-5 shadow-soft dark:bg-white/5 border border-forest/10 dark:border-white/10 space-y-4">
              {!showAddCoursePicker ? (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs sm:text-sm font-bold text-forest dark:text-cream">
                    Want to add another course?{" "}
                    <span className="text-ink/50 dark:text-cream/50 font-semibold">
                      ({otherCourses.length} available)
                    </span>
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftSelected(new Set(selected));
                      setDraftDurations({ ...durations });
                      setShowAddCoursePicker(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full bg-forest hover:bg-leaf dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white px-4 py-2 text-xs font-bold transition shadow-xs shrink-0 cursor-pointer"
                  >
                    <Plus size={14} />
                    <span>Add Course</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3 pb-3 border-b border-forest/10 dark:border-white/10">
                    <h3 className="text-sm sm:text-base font-black text-forest dark:text-cream">
                      Select Courses to Add
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowAddCoursePicker(false)}
                      className="rounded-full p-1.5 text-ink/50 hover:bg-forest/5 dark:text-cream/60 dark:hover:bg-white/10 cursor-pointer"
                      aria-label="Close"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <div className="grid gap-3">
                    {otherCourses.map((c) => {
                      const isAdded = draftSelected.has(c.id);
                      const activeVar =
                        getSelectedVariant(c.variants, draftDurations[c.id]) || {
                          id: "plan_default",
                          name: "Standard Access",
                          price: Number(c.price_inr) || 499,
                          isDefault: true,
                        };
                      const currentPrice = activeVar.price;

                      return (
                        <div
                          key={c.id}
                          className={`rounded-2xl border p-3.5 sm:p-4 transition-all space-y-3 ${
                            isAdded
                              ? "border-emerald-600 bg-emerald-50/50 dark:border-emerald-500 dark:bg-emerald-950/25 ring-1 ring-emerald-500/20"
                              : "border-forest/10 bg-linen/15 dark:border-white/10 dark:bg-white/5"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={getThumbnail(c)}
                                alt={c.title}
                                className="size-12 sm:size-14 rounded-xl object-cover shrink-0 border border-forest/10"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <h4 className="text-xs sm:text-sm font-bold text-forest dark:text-cream truncate">
                                    {c.title}
                                  </h4>
                                  {c.isUpcoming && (
                                    <span className="rounded-full bg-amber-500 text-white text-[9px] font-black px-2 py-0.5 shrink-0">
                                      UPCOMING
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs font-black text-leaf dark:text-emerald-400 mt-0.5">
                                  ₹{currentPrice.toLocaleString("en-IN")}
                                </p>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setDraftSelected((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(c.id)) {
                                    if (next.size > 1) next.delete(c.id);
                                  } else {
                                    next.add(c.id);
                                  }
                                  return next;
                                });
                              }}
                              className={`shrink-0 px-4 py-2 rounded-full text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                                isAdded
                                  ? "bg-emerald-600 text-white hover:bg-emerald-700"
                                  : "bg-forest/10 text-forest hover:bg-forest hover:text-white dark:bg-white/10 dark:text-cream dark:hover:bg-emerald-600"
                              }`}
                            >
                              {isAdded ? (
                                <>
                                  <Check size={13} /> Added
                                </>
                              ) : (
                                <>
                                  <Plus size={13} /> Add
                                </>
                              )}
                            </button>
                          </div>

                          {c.variants && c.variants.length > 1 && (
                            <div className="grid gap-2 grid-cols-2 sm:grid-cols-3 pt-2 border-t border-forest/10 dark:border-white/10">
                              {c.variants.map((v) => {
                                const isVarSelected = activeVar.id === v.id;
                                return (
                                  <button
                                    key={v.id}
                                    type="button"
                                    onClick={() =>
                                      setDraftDurations((prev) => ({
                                        ...prev,
                                        [c.id]: v.id,
                                      }))
                                    }
                                    className={`flex items-center justify-between p-2 rounded-xl text-left transition border cursor-pointer ${
                                      isVarSelected
                                        ? "border-emerald-600 bg-white dark:bg-stone-900 shadow-xs"
                                        : "border-forest/10 bg-white/70 dark:border-white/10 dark:bg-white/5"
                                    }`}
                                  >
                                    <span className="text-[11px] font-bold text-forest dark:text-cream truncate pr-1">
                                      {v.name}
                                    </span>
                                    <span className="text-[11px] font-black text-leaf dark:text-emerald-400 shrink-0">
                                      ₹{v.price.toLocaleString("en-IN")}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* OK & Cancel Action Bar */}
                  <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-forest/10 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => setShowAddCoursePicker(false)}
                      className="rounded-full border border-forest/20 dark:border-white/20 px-5 py-2 text-xs font-bold text-forest dark:text-cream hover:bg-forest/5 dark:hover:bg-white/10 transition cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (draftSelected.size > 0) {
                          setSelected(new Set(draftSelected));
                        }
                        setDurations({ ...draftDurations });
                        setShowAddCoursePicker(false);
                      }}
                      className="rounded-full bg-emerald-600 hover:bg-emerald-700 text-white px-6 py-2 text-xs font-bold shadow-xs transition cursor-pointer"
                    >
                      OK
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Order Summary Card & Proceed Button */}
          <div className="rounded-3xl bg-white p-5 sm:p-6 shadow-soft dark:bg-white/5 border border-forest/10 dark:border-white/10 space-y-4">
            <div className="flex items-center justify-between border-b border-forest/10 pb-4 dark:border-white/10">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-ink/50 dark:text-cream/50">
                  Total Order Amount
                </span>
                <p className="text-2xl sm:text-3xl font-black text-forest dark:text-cream mt-0.5">
                  {formatCurrency(totalAmount)}
                </p>
              </div>
              <span className="rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 px-3 py-1 text-xs font-black">
                {selected.size} {selected.size === 1 ? "Course" : "Courses"} Selected
              </span>
            </div>

            <div className="space-y-1.5">
              {selectedCourses.map((c, i) => {
                const v = getCourseActiveVariant(c);
                return (
                  <div
                    key={c.id}
                    className="flex items-center justify-between text-xs py-1 text-ink/75 dark:text-cream/75"
                  >
                    <span className="truncate pr-2">
                      {i + 1}. <strong>{c.title}</strong> ({v.name})
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-bold text-forest dark:text-cream">
                        ₹{v.price.toLocaleString("en-IN")}
                      </span>
                      {selected.size > 1 && (
                        <button
                          type="button"
                          onClick={() => toggleCourse(c.id)}
                          className="text-[10px] text-red-500 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                if (selected.size === 0) {
                  setError("Please select at least one course to enroll.");
                  return;
                }
                if (!authenticated) {
                  setShowAuthModal(true);
                  return;
                }
                setError("");
                setCheckoutStep("payment");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-emerald-600 hover:bg-emerald-700 py-3.5 sm:py-4 text-sm sm:text-base font-black text-white shadow-lg transition cursor-pointer"
            >
              <span>Proceed to Secure Payment ({formatCurrency(totalAmount)})</span>
              <ArrowRight size={18} />
            </button>
            <p className="text-center text-[11px] text-ink/50 dark:text-cream/50">
              UPI, GPay, PhonePe, Cards &amp; NetBanking via Cashfree &middot; Instant Course Unlock
            </p>
          </div>
        </div>
      ) : (
        /* ══════════ STEP 2: CASHFREE INSTANT ONLINE PAYMENT ══════════ */
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
          <div className="grid gap-6 lg:grid-cols-[1.08fr_1fr] items-start">
            {/* LEFT COLUMN: Selected Courses Summary */}
            <div className="space-y-4">
              <div className="rounded-3xl bg-white p-5 sm:p-6 shadow-soft dark:bg-white/5 border border-forest/10 dark:border-white/10 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-forest/5 text-forest dark:bg-white/10 dark:text-cream text-[11px] font-bold px-3 py-0.5">
                    <Sparkles size={12} className="text-leaf" /> Charan Organics Academy Order
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCheckoutStep("bundle");
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft size={13} /> Modify Courses
                  </button>
                </div>

                <div className="space-y-3 divide-y divide-forest/10 dark:divide-white/10">
                  {selectedCourses.map((c) => {
                    const activeVar = getCourseActiveVariant(c);
                    return (
                      <div key={c.id} className="flex items-center gap-3.5 pt-3 first:pt-0">
                        <img
                          src={getThumbnail(c)}
                          alt={c.title}
                          className="size-16 shrink-0 rounded-2xl object-cover border border-forest/10 dark:border-white/10"
                        />
                        <div className="min-w-0 flex-1">
                          <h3 className="text-sm sm:text-base font-black text-forest dark:text-cream leading-snug">
                            {c.title}
                          </h3>
                          <p className="text-[11px] font-semibold text-leaf dark:text-emerald-400 mt-0.5">
                            {activeVar.name}
                          </p>
                          {c.isUpcoming && (
                            <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400 mt-0.5 flex items-center gap-1">
                              <MessageCircle size={11} className="text-[#25D366]" />
                              WhatsApp group link shown immediately after payment
                            </p>
                          )}
                        </div>
                        <span className="text-sm sm:text-base font-black text-forest dark:text-cream shrink-0">
                          {formatCurrency(activeVar.price)}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between border-t border-forest/10 dark:border-white/10 pt-3.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-ink/55 dark:text-cream/55">
                    Total Payable
                  </span>
                  <span className="text-2xl font-black text-forest dark:text-cream">
                    {formatCurrency(totalAmount)}
                  </span>
                </div>
              </div>

              {/* Optional Add More */}
              {otherCourses.length > 0 && (
                <div className="rounded-3xl bg-white p-4 sm:p-5 shadow-soft dark:bg-white/5 border border-forest/10 dark:border-white/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-forest dark:text-cream">
                      Add More Courses (+{otherCourses.length} available)
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowOtherCourses(!showOtherCourses)}
                      className="text-xs font-bold text-leaf hover:underline cursor-pointer"
                    >
                      {showOtherCourses ? "Hide" : "Show"}
                    </button>
                  </div>
                  {showOtherCourses && (
                    <div className="space-y-2 pt-2 border-t border-forest/10 dark:border-white/10">
                      {otherCourses.map((c) => {
                        const isChecked = selected.has(c.id);
                        const price = getCoursePrice(c);
                        return (
                          <div
                            key={c.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-forest/10 dark:border-white/10 p-2.5"
                          >
                            <span className="text-xs font-bold text-forest dark:text-cream truncate">
                              {c.title}
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-xs font-black text-leaf">₹{price}</span>
                              <button
                                type="button"
                                onClick={() => toggleCourse(c.id)}
                                className={`px-2.5 py-1 rounded-full text-[10px] font-bold cursor-pointer ${
                                  isChecked
                                    ? "bg-emerald-600 text-white"
                                    : "bg-forest/10 text-forest dark:bg-white/10 dark:text-cream"
                                }`}
                              >
                                {isChecked ? "Added" : "+ Add"}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Direct Support */}
              <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/40 p-3.5 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Phone size={15} className="text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <div>
                    <p className="font-bold">Need help with enrollment?</p>
                    <p className="text-[11px] opacity-80">
                      Helpline: <strong>{PAYMENT_CONFIG.supportPhone}</strong>
                    </p>
                  </div>
                </div>
                <a
                  href={`https://wa.me/${PAYMENT_CONFIG.supportWhatsapp}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 underline"
                >
                  WhatsApp &rarr;
                </a>
              </div>
            </div>

            {/* RIGHT COLUMN: Cashfree Payment Form */}
            <div className="rounded-3xl bg-white p-5 sm:p-7 shadow-soft dark:bg-white/5 border border-forest/10 dark:border-white/10 space-y-5 lg:sticky lg:top-20">
              {/* Logged-in banner */}
              {authenticated ? (
                <div className="flex items-center justify-between rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  <div className="flex items-center gap-2 min-w-0 pr-1">
                    <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                    <span className="truncate">
                      Enrolling as <strong>{currentUserEmail}</strong>
                    </span>
                  </div>
                  <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-900/60 px-2 py-0.5 rounded-full shrink-0">
                    Verified
                  </span>
                </div>
              ) : (
                <div className="rounded-2xl bg-amber-500/10 border border-amber-500/20 p-3.5 text-xs space-y-2">
                  <p className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                    <Lock size={13} /> Sign in required before payment
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowAuthModal(true)}
                    className="px-4 py-1.5 rounded-full bg-forest text-white text-[11px] font-bold hover:bg-leaf cursor-pointer"
                  >
                    Sign In / Create Account
                  </button>
                </div>
              )}

              {/* Heading */}
              <div className="space-y-1 border-b border-forest/10 dark:border-white/10 pb-3.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-black text-emerald-700 dark:text-emerald-400">
                    <Zap size={14} /> Instant Online Checkout
                  </span>
                  <span className="text-[10px] font-bold text-ink/50 dark:text-cream/50 uppercase">
                    Cashfree Secure PG
                  </span>
                </div>
                <p className="text-2xl sm:text-3xl font-black text-forest dark:text-cream">
                  {formatCurrency(totalAmount)}
                </p>
                <p className="text-[11px] text-ink/60 dark:text-cream/60">
                  Paid to <strong>Charan Organics Academy</strong> &middot; Auto-unlocks immediately with zero manual verification
                </p>
              </div>

              {/* Student Details required by Cashfree */}
              <div className="space-y-3">
                <div>
                  <label className="block mb-1 text-[11px] font-bold uppercase tracking-wide text-forest dark:text-cream">
                    Full Name *
                  </label>
                  <div className="relative">
                    <UserIcon
                      size={15}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/40 dark:text-cream/40"
                    />
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full rounded-2xl border border-forest/15 bg-linen pl-10 pr-4 py-3 text-sm font-semibold outline-none focus:border-emerald-600 dark:bg-white/5 dark:border-white/15 dark:text-cream"
                    />
                  </div>
                </div>

                <div>
                  <label className="block mb-1 text-[11px] font-bold uppercase tracking-wide text-forest dark:text-cream">
                    WhatsApp / Mobile Number (10 digits) *
                  </label>
                  <div className="relative">
                    <Smartphone
                      size={15}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink/40 dark:text-cream/40"
                    />
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      required
                      value={customerPhone}
                      onChange={(e) =>
                        setCustomerPhone(e.target.value.replace(/\D/g, "").slice(0, 10))
                      }
                      placeholder="e.g. 9876543210"
                      className="w-full rounded-2xl border border-forest/15 bg-linen pl-10 pr-4 py-3 text-sm font-semibold outline-none focus:border-emerald-600 dark:bg-white/5 dark:border-white/15 dark:text-cream"
                    />
                  </div>
                  <p className="mt-1 text-[10px] text-ink/50 dark:text-cream/50">
                    Used to send your Cashfree payment receipt &amp; WhatsApp batch group link after enrollment.
                  </p>
                </div>
              </div>

              {/* Payment Methods Chips */}
              <div className="rounded-2xl bg-linen/70 dark:bg-white/[0.03] border border-forest/10 dark:border-white/10 p-3.5 space-y-2">
                <p className="text-[11px] font-bold text-forest dark:text-cream flex items-center gap-1.5">
                  <CreditCard size={13} className="text-leaf" /> Accepted Payment Methods:
                </p>
                <PaymentMethodLogos compact />
                <p className="text-[10px] text-ink/50 dark:text-cream/50 leading-relaxed">
                  Supports UPI (GPay, PhonePe, Paytm), Visa, Mastercard, RuPay &amp; Maestro (Credit, Debit, Prepaid, Corporate, Elite &amp; Premium), NetBanking &amp; Wallets. Amex &amp; Diners Club not supported.
                </p>
              </div>

              {/* Error Banner */}
              {error && (
                <div
                  ref={errorRef}
                  className="rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-500/20 p-3.5 text-xs font-semibold text-red-600 dark:text-red-400 flex items-center gap-2.5"
                >
                  <AlertCircle size={17} className="shrink-0 text-red-500" />
                  <span>{error}</span>
                </div>
              )}

              {/* Processing / Verifying indicator */}
              {(paying || verifying) && (
                <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-2.5">
                  <Loader2 size={16} className="animate-spin shrink-0" />
                  <span>{statusMessage || "Processing secure payment…"}</span>
                </div>
              )}

              {/* Primary Pay Button */}
              <button
                type="button"
                onClick={handlePayWithCashfree}
                disabled={paying || verifying || selected.size === 0}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-emerald-600 hover:bg-emerald-700 py-4 text-sm sm:text-base font-black text-white shadow-lg transition active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                {paying || verifying ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    <span>{verifying ? "Unlocking Course…" : "Opening Payment Gateway…"}</span>
                  </>
                ) : (
                  <>
                    <Lock size={16} />
                    <span>Pay Securely {formatCurrency(totalAmount)}</span>
                    <ArrowRight size={17} />
                  </>
                )}
              </button>

              <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-ink/55 dark:text-cream/55">
                <ShieldCheck size={14} className="text-emerald-600" />
                <span>256-bit SSL Secured &middot; Instant Automated Enrollment</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══════════════ AUTH MODAL ══════════════ */}
      {showAuthModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
          onClick={() => {
            setShowAuthModal(false);
            setAuthError(null);
            setAuthSuccessMsg(null);
          }}
        >
          <div
            className="relative w-full max-w-md rounded-3xl bg-white dark:bg-stone-900 border border-forest/15 dark:border-white/10 shadow-2xl p-6 sm:p-7 space-y-4 max-h-[92vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                setShowAuthModal(false);
                setAuthError(null);
                setAuthSuccessMsg(null);
              }}
              className="absolute right-4 top-4 grid size-8 place-items-center rounded-full bg-forest/5 hover:bg-forest/10 dark:bg-white/10 text-forest dark:text-cream cursor-pointer"
            >
              <X size={16} />
            </button>

            <div className="text-center space-y-1.5 pt-1">
              <div className="mx-auto size-12 rounded-2xl bg-forest/5 dark:bg-white/10 grid place-items-center mb-2">
                <img
                  src="https://res.cloudinary.com/dur6fkyoz/image/upload/v1773331762/charan-emblem-tight_c2mcw3.png"
                  alt="Charan Organics"
                  className="size-8 object-contain"
                />
              </div>
              <h3 className="text-xl font-black text-forest dark:text-cream">
                {authTab === "login" ? "Sign In to Your Account" : "Create Student Account"}
              </h3>
              <p className="text-xs text-ink/60 dark:text-cream/60">
                Link your purchase so your course unlocks instantly.
              </p>
            </div>

            <div className="grid grid-cols-2 p-1 rounded-2xl bg-forest/5 dark:bg-white/5 border border-forest/10 dark:border-white/10 text-xs font-bold">
              <button
                type="button"
                onClick={() => { setAuthTab("login"); setAuthError(null); setAuthSuccessMsg(null); }}
                className={`py-2 rounded-xl cursor-pointer ${
                  authTab === "login"
                    ? "bg-white text-forest shadow-xs dark:bg-stone-800 dark:text-cream"
                    : "text-ink/60 dark:text-cream/60"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => { setAuthTab("register"); setAuthError(null); setAuthSuccessMsg(null); }}
                className={`py-2 rounded-xl cursor-pointer ${
                  authTab === "register"
                    ? "bg-white text-forest shadow-xs dark:bg-stone-800 dark:text-cream"
                    : "text-ink/60 dark:text-cream/60"
                }`}
              >
                Create Account
              </button>
            </div>

            <button
              type="button"
              disabled={authLoading}
              onClick={handleModalGoogleLogin}
              className="flex w-full items-center justify-center gap-3 rounded-2xl border border-forest/15 dark:border-white/12 bg-white dark:bg-white/[0.06] px-4 py-2.5 text-xs font-bold text-ink dark:text-cream shadow-xs hover:bg-forest/5 disabled:opacity-60 cursor-pointer"
            >
              <span>Continue with Google</span>
            </button>

            <form onSubmit={handleModalAuth} className="space-y-3">
              {authTab === "register" && (
                <input
                  type="text"
                  required
                  value={authFullName}
                  onChange={(e) => setAuthFullName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full rounded-2xl border border-forest/15 bg-linen px-3.5 py-2.5 text-xs font-semibold outline-none focus:border-leaf dark:bg-white/5 dark:border-white/15 dark:text-cream"
                />
              )}
              <input
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="Email Address"
                className="w-full rounded-2xl border border-forest/15 bg-linen px-3.5 py-2.5 text-xs font-semibold outline-none focus:border-leaf dark:bg-white/5 dark:border-white/15 dark:text-cream"
              />
              <div className="relative flex items-center">
                <input
                  type={showAuthPassword ? "text" : "password"}
                  required
                  minLength={6}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="Password (min 6 characters)"
                  className="w-full rounded-2xl border border-forest/15 bg-linen px-3.5 py-2.5 pr-10 text-xs font-semibold outline-none focus:border-leaf dark:bg-white/5 dark:border-white/15 dark:text-cream"
                />
                <button
                  type="button"
                  onClick={() => setShowAuthPassword(!showAuthPassword)}
                  className="absolute right-3 text-ink/40 hover:text-forest cursor-pointer"
                >
                  {showAuthPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>

              {authError && (
                <div className="rounded-xl bg-red-50 p-2.5 text-xs font-semibold text-red-600 dark:bg-red-950/30 dark:text-red-400">
                  {authError}
                </div>
              )}
              {authSuccessMsg && (
                <div className="rounded-xl bg-emerald-50 p-2.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300">
                  {authSuccessMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-forest hover:bg-leaf py-3 text-xs font-bold text-white shadow-md disabled:opacity-50 cursor-pointer"
              >
                {authLoading ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : authTab === "login" ? (
                  "Sign In & Continue"
                ) : (
                  "Create Account & Continue"
                )}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
