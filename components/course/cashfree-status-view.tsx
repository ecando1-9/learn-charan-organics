"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Loader2,
  MessageCircle,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { formatCurrency, formatISTDate } from "@/lib/utils";
import { PAYMENT_CONFIG } from "@/lib/payment-config";

export type VerifiedCourseItem = {
  id: string;
  slug: string;
  title: string;
  thumbnail_url: string | null;
  price_inr: number;
  planName: string;
  isUpcoming: boolean;
  launchDate: string | null;
  whatsappGroupLink: string | null;
};

export type VerifyResult = {
  success: boolean;
  paid: boolean;
  status: string;
  orderId: string;
  paymentId?: string | null;
  bankReference?: string | null;
  paymentMethod?: string | null;
  amount: number;
  courses: VerifiedCourseItem[];
  error?: string;
};

export function CashfreeSuccessCard({ result }: { result: VerifyResult }) {
  const coursesWithWhatsapp = (result.courses || []).filter(
    (c) => Boolean(c.whatsappGroupLink)
  );
  const firstAvailable = (result.courses || []).find((c) => !c.isUpcoming);
  const hasUpcoming = (result.courses || []).some((c) => c.isUpcoming);

  return (
    <div className="max-w-2xl w-full mx-auto rounded-3xl bg-white p-6 sm:p-10 shadow-soft dark:bg-white/5 border border-emerald-500/25 space-y-6">
      <div className="text-center space-y-2.5">
        <div className="mx-auto grid size-20 place-items-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 size={46} />
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3.5 py-1 text-xs font-black text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
          <ShieldCheck size={13} /> Payment Successful &middot; Instantly Unlocked
        </span>
        <h1 className="text-2xl sm:text-3xl font-black text-forest dark:text-cream">
          {hasUpcoming && !firstAvailable
            ? "Pre-Booking Confirmed!"
            : "Welcome to Charan Organics Academy!"}
        </h1>
        <p className="text-sm leading-relaxed text-ink/70 dark:text-cream/70 max-w-lg mx-auto">
          Your payment has been verified automatically via Cashfree Payment Gateway. No manual verification needed — your enrollment is <strong>active right now</strong>!
        </p>
      </div>

      {/* PROMINENT WHATSAPP GROUP JOIN SECTION (for upcoming / batch courses) */}
      {coursesWithWhatsapp.length > 0 && (
        <div className="space-y-3">
          {coursesWithWhatsapp.map((course) => (
            <div
              key={course.id}
              className="rounded-2xl bg-gradient-to-br from-[#008069]/12 via-emerald-500/8 to-emerald-50 dark:from-[#008069]/25 dark:via-emerald-950/40 dark:to-emerald-950/20 border-2 border-[#008069]/40 p-5 text-left space-y-3 shadow-sm"
            >
              <div className="flex items-start gap-3">
                <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#008069] text-white shadow-md">
                  <MessageCircle size={22} />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-[#008069] dark:text-emerald-300 bg-[#008069]/15 dark:bg-[#008069]/35 px-2.5 py-0.5 rounded-full">
                    <Sparkles size={10} /> {course.isUpcoming ? "Upcoming Batch WhatsApp Group" : "Course WhatsApp Group"}
                  </span>
                  <h2 className="mt-1 text-base sm:text-lg font-black text-forest dark:text-cream">
                    Join {course.title} WhatsApp Group
                  </h2>
                  <p className="text-xs text-ink/75 dark:text-cream/75 mt-0.5 leading-relaxed">
                    {course.isUpcoming && course.launchDate
                      ? `Official batch updates, live session reminders, and Q&A ahead of launch (${formatISTDate(course.launchDate, true)}).`
                      : "Connect directly with the academy and fellow batch students for updates and formulation support."}
                  </p>
                </div>
              </div>

              <a
                href={course.whatsappGroupLink!}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#008069] hover:bg-[#016B57] text-white px-5 py-3 text-sm font-semibold tracking-[0.01em] shadow-sm transition active:scale-[0.98]"
              >
                <MessageCircle size={18} />
                <span>Join WhatsApp Group Now</span>
                <ArrowRight size={16} />
              </a>
            </div>
          ))}
        </div>
      )}

      {/* Unlocked Courses List */}
      {result.courses && result.courses.length > 0 && (
        <div className="space-y-2.5 text-left">
          <p className="text-xs font-black uppercase tracking-wider text-ink/55 dark:text-cream/55">
            Unlocked Courses ({result.courses.length})
          </p>
          <div className="space-y-2.5">
            {result.courses.map((course) => (
              <div
                key={course.id}
                className="rounded-2xl bg-linen/70 dark:bg-white/5 border border-forest/10 dark:border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {course.thumbnail_url && (
                    <img
                      src={course.thumbnail_url}
                      alt={course.title}
                      className="size-12 rounded-xl object-cover shrink-0 border border-forest/10"
                    />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-black text-forest dark:text-cream truncate">
                      {course.title}
                    </p>
                    <p className="text-[11px] font-semibold text-leaf dark:text-emerald-400">
                      Plan: {course.planName}
                    </p>
                    {course.isUpcoming && course.launchDate && (
                      <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1 mt-0.5">
                        <Calendar size={11} /> Launches {formatISTDate(course.launchDate, true)}
                      </p>
                    )}
                  </div>
                </div>

                <Link
                  href={
                    course.isUpcoming
                      ? "/dashboard/courses"
                      : `/learn/${course.slug}/main-video`
                  }
                  className="inline-flex items-center justify-center gap-1.5 rounded-full bg-forest hover:bg-leaf text-white px-4 py-2 text-xs font-bold transition shrink-0"
                >
                  <PlayCircle size={14} />
                  {course.isUpcoming ? "View in My Courses" : "Start Learning"}
                </Link>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Payment Receipt Details */}
      <div className="rounded-2xl bg-linen/60 dark:bg-white/[0.03] border border-forest/10 dark:border-white/10 p-4 text-left space-y-2 text-xs">
        <p className="font-black text-forest dark:text-cream uppercase tracking-wider text-[11px] border-b border-forest/10 dark:border-white/10 pb-2">
          Charan Organics Academy &middot; Payment Receipt
        </p>
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <div>
            <p className="text-ink/50 dark:text-cream/50 text-[10px] uppercase font-bold">Order ID</p>
            <p className="font-mono font-bold text-forest dark:text-cream break-all">{result.orderId}</p>
          </div>
          <div>
            <p className="text-ink/50 dark:text-cream/50 text-[10px] uppercase font-bold">Amount Paid</p>
            <p className="font-black text-emerald-700 dark:text-emerald-400 text-sm">
              {formatCurrency(result.amount)}
            </p>
          </div>
          {(result.bankReference || result.paymentId) && (
            <div>
              <p className="text-ink/50 dark:text-cream/50 text-[10px] uppercase font-bold">
                {result.bankReference ? "Bank Ref / UTR" : "Cashfree Payment ID"}
              </p>
              <p className="font-mono font-bold text-forest dark:text-cream break-all">
                {result.bankReference || result.paymentId}
              </p>
            </div>
          )}
          {result.paymentMethod && (
            <div>
              <p className="text-ink/50 dark:text-cream/50 text-[10px] uppercase font-bold">Payment Method</p>
              <p className="font-bold text-forest dark:text-cream">{result.paymentMethod}</p>
            </div>
          )}
        </div>
      </div>

      {/* Primary Action Buttons */}
      <div className="flex flex-col sm:flex-row gap-3 pt-1">
        {firstAvailable ? (
          <Link
            href={`/learn/${firstAvailable.slug}/main-video`}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-emerald-600 hover:bg-emerald-700 px-6 py-3.5 text-sm font-black text-white shadow-md transition"
          >
            <PlayCircle size={17} /> Start Watching Now
          </Link>
        ) : (
          <Link
            href="/dashboard/courses"
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-forest hover:bg-leaf px-6 py-3.5 text-sm font-black text-white shadow-md transition"
          >
            Go to My Courses <ArrowRight size={16} />
          </Link>
        )}
        <Link
          href="/dashboard/courses"
          className="flex-1 inline-flex items-center justify-center gap-2 rounded-full border border-forest/15 px-6 py-3.5 text-sm font-bold text-forest hover:bg-forest/5 dark:text-cream dark:border-white/15 transition"
        >
          Open Student Dashboard
        </Link>
      </div>

      <p className="text-[11px] text-center text-ink/50 dark:text-cream/50">
        A confirmation receipt (including WhatsApp group link if available) has been emailed to you. Need help? WhatsApp{" "}
        <a
          href={`https://wa.me/${PAYMENT_CONFIG.supportWhatsapp}`}
          target="_blank"
          rel="noopener noreferrer"
          className="font-bold text-emerald-700 dark:text-emerald-400 underline"
        >
          {PAYMENT_CONFIG.supportPhone}
        </a>
        .
      </p>
    </div>
  );
}

export function CashfreeStatusView({
  orderId,
  initialResult = null,
}: {
  orderId: string;
  initialResult?: VerifyResult | null;
}) {
  const [loading, setLoading] = useState(!initialResult && Boolean(orderId));
  const [result, setResult] = useState<VerifyResult | null>(initialResult);
  const [error, setError] = useState<string | null>(initialResult?.error || null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!orderId) {
      setLoading(false);
      setError("No payment order ID was found in this link.");
      return;
    }

    // If the server already verified this order during SSR (paid OR final status), skip redundant browser fetch!
    if (attempt === 0 && initialResult) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch("/api/cashfree/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId }),
      cache: "no-store",
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok && !data?.paid) {
          setError(data?.error || "Could not verify your payment status.");
        } else {
          setResult(data as VerifyResult);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError("Network error while verifying payment. Please tap Retry.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [orderId, attempt, initialResult]);

  if (loading) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center px-4 py-12">
        <div className="max-w-md w-full rounded-3xl bg-white dark:bg-white/5 border border-forest/10 dark:border-white/10 p-8 text-center shadow-soft space-y-4">
          <Loader2 size={42} className="mx-auto animate-spin text-emerald-600" />
          <h1 className="text-xl font-black text-forest dark:text-cream">
            Verifying Your Payment…
          </h1>
          <p className="text-xs text-ink/65 dark:text-cream/65 leading-relaxed">
            Confirming your transaction directly with Cashfree Payment Gateway and unlocking your course access automatically.
          </p>
          <p className="text-[11px] font-mono text-ink/50 dark:text-cream/50">
            Order: {orderId}
          </p>
        </div>
      </div>
    );
  }

  if (result?.paid && result?.success) {
    return (
      <div className="flex min-h-[75vh] items-center justify-center px-4 py-10">
        <CashfreeSuccessCard result={result} />
      </div>
    );
  }

  const statusText = result?.status || "PENDING";
  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4 py-12">
      <div className="max-w-md w-full rounded-3xl bg-white dark:bg-white/5 border border-amber-500/30 p-7 sm:p-9 text-center shadow-soft space-y-5">
        <div className="mx-auto grid size-16 place-items-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
          <AlertCircle size={34} />
        </div>
        <div className="space-y-1.5">
          <span className="inline-block rounded-full bg-amber-500/15 px-3 py-0.5 text-[10px] font-black uppercase text-amber-800 dark:text-amber-300">
            Payment Status: {statusText}
          </span>
          <h1 className="text-xl sm:text-2xl font-black text-forest dark:text-cream">
            Payment Not Completed Yet
          </h1>
          <p className="text-xs sm:text-sm text-ink/70 dark:text-cream/70 leading-relaxed">
            {error ||
              result?.error ||
              "If money was debited from your bank/UPI app, wait a few seconds and click Check Status Again below. Your course unlocks automatically once confirmed."}
          </p>
          {orderId && (
            <p className="text-[11px] font-mono text-ink/50 dark:text-cream/50 pt-1">
              Order ID: {orderId}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => setAttempt((a) => a + 1)}
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white py-3 text-sm font-black transition cursor-pointer"
          >
            <RefreshCw size={15} /> Check Status Again
          </button>
          <Link
            href="/enroll"
            className="w-full inline-flex items-center justify-center gap-2 rounded-full border border-forest/15 dark:border-white/15 py-3 text-xs font-bold text-forest dark:text-cream hover:bg-forest/5 transition"
          >
            Return to Checkout
          </Link>
          <a
            href={`https://wa.me/${PAYMENT_CONFIG.supportWhatsapp}?text=${encodeURIComponent(
              `Hi Charan Organics Academy, I need help with my Cashfree payment. Order ID: ${orderId}`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline pt-1"
          >
            <MessageCircle size={14} /> Need Help? WhatsApp {PAYMENT_CONFIG.supportPhone}
          </a>
        </div>
      </div>
    </div>
  );
}
