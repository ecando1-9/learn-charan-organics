"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Clock,
  Lock,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  X,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  User as UserIcon,
  MessageCircle,
  Zap,
  Calendar,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatCurrency, formatISTDate } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { syncUserProfile } from "@/app/actions/sync-profile";
import { checkCoursePendingStatus } from "@/app/actions/enrollment";
import { PAYMENT_CONFIG } from "@/lib/payment-config";
import type { CourseDurationVariant } from "@/lib/types";

interface Props {
  slug: string;
  basePrice: number;
  variants?: CourseDurationVariant[];
  isAuthenticated?: boolean;
  isUpcoming?: boolean;
  launchDate?: string | null;
  isExpired?: boolean;
  expiredAt?: string | null;
  activePaymentExpiresAt?: string | null;
}

export function CourseEnrollWidget({
  slug,
  basePrice,
  variants = [],
  isAuthenticated = false,
  isUpcoming = false,
  launchDate,
  isExpired = false,
  expiredAt = null,
  activePaymentExpiresAt = null,
}: Props) {
  const router = useRouter();

  // Find initial default variant or fallback
  const defaultVariant = variants.find((v) => v.isDefault) || variants[0];
  const [selectedPlanId, setSelectedPlanId] = useState<string>(
    defaultVariant ? defaultVariant.id : "default"
  );

  // Auth modal states
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authTab, setAuthTab] = useState<"login" | "register">("login");
  const [authFullName, setAuthFullName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [showAuthPassword, setShowAuthPassword] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuccessMsg, setAuthSuccessMsg] = useState<string | null>(null);

  const [navigating, setNavigating] = useState(false);
  const [clientAuthenticated, setClientAuthenticated] = useState(isAuthenticated);
  const [hasActivePayment, setHasActivePayment] = useState(() => {
    if (!activePaymentExpiresAt) return false;
    return new Date(activePaymentExpiresAt).getTime() > Date.now();
  });

  // Automatically flip "Continue Payment" back to "Enroll" the instant the session expires
  useEffect(() => {
    if (!activePaymentExpiresAt) {
      setHasActivePayment(false);
      return;
    }
    const remainingMs = new Date(activePaymentExpiresAt).getTime() - Date.now();
    if (remainingMs <= 0) {
      setHasActivePayment(false);
      return;
    }
    setHasActivePayment(true);
    const timer = setTimeout(() => {
      setHasActivePayment(false);
    }, remainingMs);
    return () => clearTimeout(timer);
  }, [activePaymentExpiresAt]);

  // Keep client auth state strictly synced with the real Supabase session
  // (prevents showing "Sign In" when the user is already logged in!)
  useEffect(() => {
    setClientAuthenticated(isAuthenticated);
  }, [isAuthenticated]);

  useEffect(() => {
    const supabase = createClient();
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (mounted && data?.session?.user) {
        setClientAuthenticated(true);
      }
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      setClientAuthenticated(Boolean(session?.user));
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const [pendingInfo, setPendingInfo] = useState<{
    isPending: boolean;
    isRejected?: boolean;
    adminNote?: string;
    utrNumber?: string;
    amount?: number;
    courseTitle?: string;
  } | null>(null);

  useEffect(() => {
    checkCoursePendingStatus(slug).then((res) => {
      if (res) {
        if (res.isEnrolled) {
          router.refresh();
        } else if (res.isPending || (res as any).isRejected) {
          setPendingInfo(res as any);
        }
      }
    });
  }, [slug, router]);

  useEffect(() => {
    if (showAuthModal) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [showAuthModal]);

  const activePlan = variants.find((v) => v.id === selectedPlanId) || {
    id: "default",
    name: "Full Access",
    price: basePrice,
  };

  const targetEnrollUrl = `/enroll?course=${slug}&plan=${activePlan.id}`;

  async function handleEnrollClick() {
    if (clientAuthenticated) {
      setNavigating(true);
      window.location.assign(targetEnrollUrl);
      return;
    }
    // Double-check live session before ever popping up the Sign In modal
    try {
      const supabase = createClient();
      const { data } = await supabase.auth.getSession();
      if (data?.session?.user) {
        setClientAuthenticated(true);
        setNavigating(true);
        window.location.assign(targetEnrollUrl);
        return;
      }
    } catch {
      // fall through to auth modal
    }
    setShowAuthModal(true);
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    setAuthSuccessMsg(null);

    const supabase = createClient();

    try {
      if (authTab === "login") {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: authEmail.trim(),
          password: authPassword,
        });

        if (error) {
          setAuthError(error.message);
          setAuthLoading(false);
          return;
        }

        if (data.user) {
          try {
            await syncUserProfile();
          } catch (_) {}
          setAuthSuccessMsg("Signed in successfully! Redirecting to checkout…");
          setClientAuthenticated(true);
          setTimeout(() => {
            window.location.assign(targetEnrollUrl);
          }, 400);
        }
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: authEmail.trim(),
          password: authPassword,
          options: {
            data: {
              full_name: authFullName.trim() || undefined,
            },
          },
        });

        if (error) {
          setAuthError(error.message);
          setAuthLoading(false);
          return;
        }

        if (data.user) {
          try {
            await syncUserProfile();
          } catch (_) {}
          setAuthSuccessMsg("Account created successfully! Proceeding to checkout…");
          setClientAuthenticated(true);
          setTimeout(() => {
            window.location.assign(targetEnrollUrl);
          }, 500);
        }
      }
    } catch (err: any) {
      setAuthError(err?.message || "An unexpected error occurred. Please try again.");
      setAuthLoading(false);
    }
  }

  const formattedLaunch = launchDate ? formatISTDate(launchDate, true) : null;

  if (pendingInfo?.isPending) {
    return (
      <div className="space-y-3">
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 text-xs sm:text-sm text-amber-900 dark:text-amber-200 space-y-1.5">
          <div className="flex items-center gap-2 font-black text-amber-600 dark:text-amber-400">
            <Clock size={16} /> Course Access Request Pending
          </div>
          <p className="text-xs leading-relaxed opacity-90">
            You have already requested access for this course. Your payment proof is under verification.
          </p>
          {pendingInfo.utrNumber && (
            <p className="text-[11px] font-mono font-bold text-amber-700 dark:text-amber-300">
              Ref / UTR: {pendingInfo.utrNumber}
            </p>
          )}
        </div>

        {/* Immediate Access WhatsApp Box */}
        <div className="rounded-2xl bg-emerald-500/10 border-2 border-emerald-500/30 p-3.5 space-y-2">
          <p className="text-xs font-black text-forest dark:text-cream flex items-center gap-1.5">
            <Zap size={14} className="text-leaf" /> Want Immediate Access?
          </p>
          <p className="text-[11px] text-ink/75 dark:text-cream/75 leading-relaxed">
            Connect with admissions on WhatsApp to get this course unlocked right away!
          </p>
          <a
            href={`https://wa.me/${PAYMENT_CONFIG.supportWhatsapp}?text=${encodeURIComponent(
              `Hello Charan Organics Academy, I have already submitted payment for "${slug}" (UTR: ${pendingInfo.utrNumber || "Payment Proof"}). Please unlock immediate access for me.`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#008069] hover:bg-[#016B57] py-2.5 px-3 text-xs font-semibold tracking-[0.01em] text-white shadow-sm transition active:scale-95"
          >
            <MessageCircle size={15} /> Unlock Immediate Access on WhatsApp
          </a>
        </div>

        <Link href="/dashboard#access-requests" className="block">
          <Button variant="secondary" className="w-full text-xs min-h-9 py-1 font-bold">
            View Request in Dashboard
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Access Expired Notice */}
      {isExpired && (
        <div className="rounded-2xl bg-rose-500/10 border-2 border-rose-500/35 p-4 text-xs sm:text-sm text-rose-900 dark:text-rose-200 space-y-1.5">
          <div className="flex items-center gap-2 font-black text-rose-600 dark:text-rose-400">
            <AlertCircle size={16} /> Your Course Access Expired
          </div>
          <p className="text-xs leading-relaxed opacity-95">
            {expiredAt
              ? `Your previous access ended on ${formatISTDate(expiredAt, true)}.`
              : "Your course access duration has ended."}{" "}
            If you wish to continue watching video lessons and download formulation PDFs, you can re-enroll below.
          </p>
        </div>
      )}

      {/* Rejected Submission Notice */}
      {pendingInfo?.isRejected && (
        <div className="rounded-2xl bg-red-500/10 border-2 border-red-500/30 p-4 text-xs sm:text-sm text-red-900 dark:text-red-200 space-y-1.5">
          <div className="flex items-center gap-2 font-black text-red-600 dark:text-red-400">
            <AlertCircle size={16} /> Previous Submission Update
          </div>
          <p className="text-xs leading-relaxed opacity-95">
            Your previous request could not be verified. <strong>Reason: {pendingInfo.adminNote || "Payment details could not be matched."}</strong>
          </p>
          <p className="text-[11px] font-bold text-red-700 dark:text-red-300">
            You can re-submit your enrollment with valid transaction proof below or chat with us directly on WhatsApp.
          </p>
        </div>
      )}

      {/* Upcoming Launch Notice Box */}
      {isUpcoming && (
        <div className="rounded-2xl bg-gradient-to-r from-amber-500/15 via-orange-500/10 to-amber-500/15 border border-amber-500/30 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-1">
          <div className="flex items-center gap-1.5 font-black text-amber-700 dark:text-amber-300">
            <Sparkles size={14} className="text-amber-500" />
            <span>Pre-Booking Open &middot; Early Access</span>
          </div>
          <p className="text-[11px] opacity-90 leading-relaxed">
            {formattedLaunch ? (
              <>Official launch date: <b className="text-amber-800 dark:text-amber-200">{formattedLaunch}</b>. Secure your early registration rate today!</>
            ) : (
              <>Pre-book now to lock in the special promotional pricing before course launch.</>
            )}
          </p>
        </div>
      )}

      {/* Price & Plan Count Header */}
      <div className="flex items-baseline justify-between border-b border-forest/10 pb-3 dark:border-white/10">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-ink/50 dark:text-cream/50">
            {variants.length > 1 ? "Selected Plan Price" : isUpcoming ? "Pre-Booking Price" : "Course Fee"}
          </span>
          <div className="text-3xl font-black text-forest dark:text-cream leading-tight">
            {formatCurrency(activePlan.price)}
          </div>
        </div>
        {variants.length > 1 && (
          <span className="text-[11px] font-black text-leaf bg-leaf/10 dark:text-emerald-400 dark:bg-emerald-500/10 px-3 py-1 rounded-full">
            {variants.length} Access Plans Available
          </span>
        )}
      </div>

      {/* Duration Plans Selector */}
      {variants.length > 0 && (
        <div className="space-y-2.5">
          <p className="font-bold text-forest dark:text-cream text-xs flex items-center gap-1.5">
            <Clock size={13} className="text-leaf" /> Choose Access Duration:
          </p>

          <div className="space-y-2">
            {variants.map((v) => {
              const isSelected = v.id === activePlan.id;

              return (
                <div
                  key={v.id}
                  onClick={() => {
                    setSelectedPlanId(v.id);
                  }}
                  className={`group/plan relative flex items-center justify-between p-3.5 rounded-2xl border-2 transition-all cursor-pointer ${
                    isSelected
                      ? "border-emerald-600 bg-emerald-500/10 shadow-sm dark:border-emerald-500 dark:bg-emerald-950/30 ring-2 ring-emerald-500/20"
                      : "border-forest/10 bg-white/70 hover:border-forest/30 dark:border-white/10 dark:bg-white/5"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 pr-2">
                    {/* Radio Indicator */}
                    <div
                      className={`grid size-4 shrink-0 place-items-center rounded-full border-2 transition ${
                        isSelected
                          ? "border-emerald-600 bg-emerald-600 dark:border-emerald-500"
                          : "border-forest/30 dark:border-cream/30"
                      }`}
                    >
                      {isSelected && <div className="size-1.5 rounded-full bg-white" />}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-black text-forest dark:text-cream">
                          {v.name}
                        </span>
                        {v.badge && (
                          <span
                            className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
                              v.isBestValue
                                ? "bg-amber-400 text-stone-900 shadow-xs"
                                : "bg-emerald-600 text-white"
                            }`}
                          >
                            {v.badge}
                          </span>
                        )}
                      </div>
                      {v.savingsLabel && (
                        <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                          {v.savingsLabel}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-sm sm:text-base font-black text-forest dark:text-cream">
                      {formatCurrency(v.price)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Security & Verification Banner */}
      <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
        <span>⚡ Instant Online Payment (UPI, Cards, NetBanking) &middot; Auto-Unlock Access</span>
      </div>

      {/* Primary Proceed CTA Button */}
      <div className="pt-1 space-y-2">
        {clientAuthenticated && hasActivePayment && (
          <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 px-3 py-2 text-[11px] font-semibold text-sky-800 dark:text-sky-300 flex items-center gap-1.5">
            <Clock size={13} className="shrink-0 text-sky-600 dark:text-sky-400" />
            <span>Active payment session found — click below to continue payment.</span>
          </div>
        )}
        {clientAuthenticated ? (
          <Link
            href={targetEnrollUrl}
            onClick={() => setNavigating(true)}
            className={`w-full flex items-center justify-between gap-2 py-3.5 sm:py-4 px-6 text-xs sm:text-sm font-black rounded-full text-white shadow-lg transition-transform hover:scale-[1.01] active:scale-[0.99] cursor-pointer ${
              navigating ? "opacity-80 pointer-events-none" : ""
            } ${
              hasActivePayment
                ? "bg-sky-600 hover:bg-sky-700 shadow-sky-600/25"
                : isUpcoming
                ? "bg-amber-500 hover:bg-amber-600 shadow-amber-600/25"
                : "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-700/25"
            }`}
          >
            <span className="flex items-center gap-2">
              {navigating ? (
                <Loader2 size={16} className="animate-spin" />
              ) : hasActivePayment ? (
                <Clock size={16} />
              ) : (
                <Lock size={16} />
              )}
              <span>
                {navigating
                  ? "Opening Payment Page…"
                  : hasActivePayment
                  ? "Continue Payment"
                  : isUpcoming
                  ? "Pre-Book & Pay Now"
                  : isExpired
                  ? "Re-Enroll & Pay Now"
                  : "Proceed to Pay"}{" "}
                &middot; {formatCurrency(activePlan.price)}
              </span>
            </span>
            <ArrowRight size={16} />
          </Link>
        ) : (
          <button
            type="button"
            onClick={handleEnrollClick}
            className={`w-full flex items-center justify-between gap-2 py-3.5 sm:py-4 px-6 text-xs sm:text-sm font-black rounded-full text-white shadow-lg transition-transform hover:scale-[1.01] active:scale-[0.99] cursor-pointer ${
              isUpcoming
                ? "bg-amber-500 hover:bg-amber-600 shadow-amber-600/25"
                : "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-700/25"
            }`}
          >
            <span className="flex items-center gap-2">
              <Lock size={16} />
              <span>
                {isUpcoming
                  ? "Sign In to Pre-Book"
                  : isExpired
                  ? "Sign In to Re-Enroll"
                  : "Sign In to Enroll"}{" "}
                &middot; {formatCurrency(activePlan.price)}
              </span>
            </span>
            <ArrowRight size={16} />
          </button>
        )}

        {!clientAuthenticated && (
          <p className="text-[11px] text-center text-ink/50 dark:text-cream/50">
            🔒 Student account required &middot; Please sign in to proceed to payment
          </p>
        )}
      </div>

      {/* ══════════════ AUTH MODAL POPUP (Portal escapes sidebar backdrop-filter!) ══════════════ */}
      {showAuthModal && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-in fade-in duration-200"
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
            {/* Close button */}
            <button
              type="button"
              onClick={() => {
                setShowAuthModal(false);
                setAuthError(null);
                setAuthSuccessMsg(null);
              }}
              className="absolute right-4 top-4 grid size-8 place-items-center rounded-full bg-forest/5 hover:bg-forest/10 dark:bg-white/10 text-forest dark:text-cream transition cursor-pointer"
              title="Close"
            >
              <X size={16} />
            </button>

            {/* Header */}
            <div className="text-center space-y-1.5 pt-1">
              <div className="mx-auto size-12 rounded-2xl bg-forest/5 dark:bg-white/10 grid place-items-center mb-2">
                <img
                  src="https://res.cloudinary.com/dur6fkyoz/image/upload/v1773331762/charan-emblem-tight_c2mcw3.png"
                  alt="Charan Organics"
                  className="size-8 object-contain"
                />
              </div>
              <h3 className="text-lg sm:text-xl font-black text-forest dark:text-cream">
                {authTab === "login"
                  ? isUpcoming
                    ? "Sign In to Pre-Book"
                    : "Sign In to Enroll"
                  : isUpcoming
                  ? "Create Student Account to Pre-Book"
                  : "Create Student Account"}
              </h3>
              <p className="text-xs text-ink/60 dark:text-cream/60">
                {isUpcoming
                  ? "Link your pre-booking reservation to your personal student portal."
                  : "Enrollments and certificates are tied to your personal student account."}
              </p>
            </div>

            {/* Tabs */}
            <div className="grid grid-cols-2 rounded-2xl bg-forest/5 p-1 dark:bg-white/5">
              <button
                type="button"
                onClick={() => {
                  setAuthTab("login");
                  setAuthError(null);
                  setAuthSuccessMsg(null);
                }}
                className={`rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
                  authTab === "login"
                    ? "bg-white text-forest shadow-sm dark:bg-emerald-600 dark:text-white"
                    : "text-ink/60 hover:text-forest dark:text-cream/60"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthTab("register");
                  setAuthError(null);
                  setAuthSuccessMsg(null);
                }}
                className={`rounded-xl py-2 text-xs font-bold transition cursor-pointer ${
                  authTab === "register"
                    ? "bg-white text-forest shadow-sm dark:bg-emerald-600 dark:text-white"
                    : "text-ink/60 hover:text-forest dark:text-cream/60"
                }`}
              >
                New Account
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleAuthSubmit} className="space-y-3 pt-1">
              {authTab === "register" && (
                <div>
                  <label className="block mb-1 text-[11px] font-bold text-ink/70 dark:text-cream/70 uppercase tracking-wide">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={authFullName}
                    onChange={(e) => setAuthFullName(e.target.value)}
                    placeholder="Enter your student name"
                    className="w-full rounded-2xl border border-forest/15 bg-linen px-3.5 py-2.5 text-xs font-semibold outline-none focus:border-leaf dark:bg-white/5 dark:border-white/15 dark:text-cream"
                  />
                </div>
              )}

              <div>
                <label className="block mb-1 text-[11px] font-bold text-ink/70 dark:text-cream/70 uppercase tracking-wide">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="student@example.com"
                  className="w-full rounded-2xl border border-forest/15 bg-linen px-3.5 py-2.5 text-xs font-semibold outline-none focus:border-leaf dark:bg-white/5 dark:border-white/15 dark:text-cream"
                />
              </div>

              <div>
                <label className="block mb-1 text-[11px] font-bold text-ink/70 dark:text-cream/70 uppercase tracking-wide">
                  Password *
                </label>
                <div className="relative flex items-center">
                  <input
                    type={showAuthPassword ? "text" : "password"}
                    required
                    minLength={6}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="Enter password (min 6 characters)"
                    className="w-full rounded-2xl border border-forest/15 bg-linen px-3.5 py-2.5 pr-10 text-xs font-semibold outline-none focus:border-leaf dark:bg-white/5 dark:border-white/15 dark:text-cream"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAuthPassword(!showAuthPassword)}
                    className="absolute right-3 text-ink/40 hover:text-forest dark:text-cream/40 cursor-pointer"
                  >
                    {showAuthPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              {authError && (
                <div className="rounded-xl bg-red-50 p-2.5 text-xs font-semibold text-red-600 dark:bg-red-950/30 dark:text-red-400 flex items-center gap-2">
                  <AlertCircle size={14} className="shrink-0" />
                  <span>{authError}</span>
                </div>
              )}

              {authSuccessMsg && (
                <div className="rounded-xl bg-emerald-50 p-2.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 size={14} className="shrink-0" />
                  <span>{authSuccessMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-forest hover:bg-leaf py-3 text-xs font-bold text-white shadow-md transition disabled:opacity-50 cursor-pointer"
              >
                {authLoading ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Please wait...</span>
                  </>
                ) : authTab === "login" ? (
                  <span>Sign In & Proceed to Checkout</span>
                ) : (
                  <span>Create Account & Proceed</span>
                )}
              </button>
            </form>

            <div className="pt-1 text-center">
              <Link
                href={`/login?redirectTo=${encodeURIComponent(targetEnrollUrl)}`}
                className="text-[11px] font-bold text-leaf hover:underline"
              >
                Prefer dedicated login page? Sign in here &rarr;
              </Link>
            </div>

            <p className="text-[10px] text-center text-ink/40 dark:text-cream/40">
              🔒 Secured by Supabase Auth &middot; Charan Organics Academy
            </p>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
