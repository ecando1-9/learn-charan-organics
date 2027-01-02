"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import {
  X,
  Users,
  Mail,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Clock,
  CalendarClock,
  Trash2,
  Search,
  Sparkles,
  RefreshCw,
  UserCheck,
  UserX,
  Plus,
  Send,
} from "lucide-react";
import { formatISTDate } from "@/lib/utils";
import {
  getCourseAccessOverview,
  grantCourseAccessToTagEmails,
  revokeCourseUserAccess,
  removePendingCoursePreEnrollment,
  createAccountAndSendPasswordForPending,
  updateCourseUserDuration,
  type CourseAccessOverviewData,
  type TagGrantItemResult,
} from "@/app/actions/course-access";

export type CourseOption = {
  id: string;
  title: string;
  slug: string;
  price_inr: number;
  is_free?: boolean;
};

interface CourseAccessManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  courses: CourseOption[];
  initialCourseId?: string;
}

const DURATION_PRESETS: { label: string; days: number | null }[] = [
  { label: "Lifetime", days: null },
  { label: "7 Days", days: 7 },
  { label: "15 Days", days: 15 },
  { label: "30 Days", days: 30 },
  { label: "90 Days", days: 90 },
  { label: "6 Months (180d)", days: 180 },
  { label: "1 Year (365d)", days: 365 },
];

function formatRemainingTime(remainingMs: number | null, isExpired: boolean): string {
  if (remainingMs === null) return "Lifetime";
  if (isExpired || remainingMs <= 0) {
    const agoMs = Math.abs(remainingMs);
    const agoDays = Math.floor(agoMs / 86_400_000);
    const agoHours = Math.floor((agoMs % 86_400_000) / 3_600_000);
    if (agoDays > 0) return `Expired ${agoDays}d ago`;
    if (agoHours > 0) return `Expired ${agoHours}h ago`;
    return "Expired just now";
  }

  const days = Math.floor(remainingMs / 86_400_000);
  const hours = Math.floor((remainingMs % 86_400_000) / 3_600_000);
  const mins = Math.floor((remainingMs % 3_600_000) / 60_000);

  if (days >= 1) {
    return `${days}d ${hours}h left`;
  }
  if (hours >= 1) {
    return `${hours}h ${mins}m left`;
  }
  return `${Math.max(1, mins)}m left`;
}

export function CourseAccessManagerModal({
  isOpen,
  onClose,
  courses,
  initialCourseId,
}: CourseAccessManagerModalProps) {
  const sortedCourses = useMemo(() => {
    return [...courses].sort((a, b) => {
      const aFree = Boolean(a.is_free) || Number(a.price_inr) === 0;
      const bFree = Boolean(b.is_free) || Number(b.price_inr) === 0;
      if (aFree !== bFree) return aFree ? 1 : -1; // Premium courses first
      return a.title.localeCompare(b.title);
    });
  }, [courses]);

  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    initialCourseId || sortedCourses[0]?.id || ""
  );

  useEffect(() => {
    if (isOpen) {
      if (initialCourseId) {
        setSelectedCourseId(initialCourseId);
      } else if (!selectedCourseId && sortedCourses[0]?.id) {
        setSelectedCourseId(sortedCourses[0].id);
      }
    }
  }, [isOpen, initialCourseId, sortedCourses, selectedCourseId]);

  const [overview, setOverview] = useState<CourseAccessOverviewData | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  // YouTube-style tag input states
  const [emailTags, setEmailTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState("");
  const tagInputRef = useRef<HTMLInputElement>(null);

  // Duration selector state (mandatory: admin must explicitly pick a duration)
  const [durationMode, setDurationMode] = useState<"preset" | "custom">("preset");
  const [selectedDurationDays, setSelectedDurationDays] = useState<number | null>(null);
  const [durationSelected, setDurationSelected] = useState(false);
  const [customDaysInput, setCustomDaysInput] = useState("30");

  // Auto-create account & send password for new emails (checked by default)
  const [autoCreateAccount, setAutoCreateAccount] = useState(true);

  // Payment / UTR logging state
  const [utrOrRef, setUtrOrRef] = useState("");
  const [amountInrInput, setAmountInrInput] = useState("");

  // Grant submission state
  const [submitting, setSubmitting] = useState(false);
  const [grantFeedback, setGrantFeedback] = useState<{
    type: "success" | "error";
    text: string;
    results?: TagGrantItemResult[];
  } | null>(null);

  // People list filter/search
  const [listTab, setListTab] = useState<"all" | "active" | "pending" | "expired">("all");
  const [peopleSearch, setPeopleSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [failedEmailRetry, setFailedEmailRetry] = useState<{
    id: string;
    email: string;
    durationDays: number | null;
  } | null>(null);
  const [editingDurationUserId, setEditingDurationUserId] = useState<string | null>(null);
  const [editingDurationDays, setEditingDurationDays] = useState<string>("30");

  async function loadCourseOverview(courseId: string) {
    if (!courseId) return;
    setLoadingOverview(true);
    setOverviewError(null);
    const res = await getCourseAccessOverview(courseId);
    setLoadingOverview(false);
    if (res.error || !res.data) {
      setOverviewError(res.error || "Failed to load course access details.");
    } else {
      setOverview(res.data);
    }
  }

  useEffect(() => {
    if (isOpen && selectedCourseId) {
      loadCourseOverview(selectedCourseId);
      setGrantFeedback(null);
    }
  }, [isOpen, selectedCourseId]);

  // Registered student map for instant Green / Red badge lookup
  const registeredMap = useMemo(() => {
    const map = new Map<string, { id: string; full_name: string | null; email: string }>();
    (overview?.registeredStudents ?? []).forEach((s) => {
      if (s.email) map.set(s.email.trim().toLowerCase(), s);
    });
    return map;
  }, [overview]);

  // Add parsed emails from raw string into tag chips
  function commitTagsFromString(raw: string) {
    const tokens = raw
      .split(/[,\n;\s]+/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

    if (tokens.length === 0) return;

    setEmailTags((prev) => {
      const next = [...prev];
      tokens.forEach((tok) => {
        if (!next.includes(tok)) {
          next.push(tok);
        }
      });
      return next;
    });
    setTagDraft("");
  }

  function handleTagKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "," || e.key === "Enter" || e.key === "Tab") {
      if (tagDraft.trim()) {
        e.preventDefault();
        commitTagsFromString(tagDraft);
      } else if (e.key === ",") {
        e.preventDefault();
      }
    } else if (e.key === "Backspace" && !tagDraft && emailTags.length > 0) {
      e.preventDefault();
      setEmailTags((prev) => prev.slice(0, -1));
    }
  }

  function handleTagPaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData("text");
    if (pasted && (pasted.includes(",") || pasted.includes("\n") || pasted.includes(";"))) {
      e.preventDefault();
      commitTagsFromString(pasted);
    }
  }

  function removeTag(emailToRemove: string) {
    setEmailTags((prev) => prev.filter((t) => t !== emailToRemove));
  }

  const effectiveDurationDays = useMemo(() => {
    if (durationMode === "custom") {
      const n = Number(customDaysInput);
      return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
    }
    return selectedDurationDays;
  }, [durationMode, selectedDurationDays, customDaysInput]);

  // Combine committed tags + any uncommitted draft preview
  const allStagedEmails = useMemo(() => {
    const draftTokens = tagDraft
      .split(/[,\n;\s]+/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    return Array.from(new Set([...emailTags, ...draftTokens]));
  }, [emailTags, tagDraft]);

  const stagedStats = useMemo(() => {
    let green = 0;
    let red = 0;
    let invalid = 0;
    allStagedEmails.forEach((email) => {
      const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
      if (!valid) invalid++;
      else if (registeredMap.has(email)) green++;
      else red++;
    });
    return { green, red, invalid };
  }, [allStagedEmails, registeredMap]);

  async function handleCreateAccountForPending(pending: {
    id: string;
    email: string;
    durationDays: number | null;
  }) {
    if (
      !confirm(
        `Create an account for ${pending.email}, enroll them in this course, and email their temporary password?`
      )
    ) {
      return;
    }
    setBusyId(pending.id);
    setGrantFeedback(null);
    setFailedEmailRetry(null);
    const res = await createAccountAndSendPasswordForPending({
      preEnrollmentId: pending.id,
      email: pending.email,
      courseId: selectedCourseId,
      durationDays: pending.durationDays,
    });
    setBusyId(null);
    if (res.error) {
      setGrantFeedback({ type: "error", text: res.error });
    } else if (!res.emailSent) {
      setFailedEmailRetry(pending);
      setGrantFeedback({
        type: "error",
        text: `Account created & enrolled for ${pending.email}, but email was NOT sent. Click "Resend Mail" to send a fresh password email.`,
      });
      await loadCourseOverview(selectedCourseId);
    } else {
      setFailedEmailRetry(null);
      setGrantFeedback({
        type: "success",
        text: res.message || `Account created and password emailed to ${pending.email}!`,
      });
      await loadCourseOverview(selectedCourseId);
    }
  }

  async function handleGrantSubmit(e: React.FormEvent) {
    e.preventDefault();
    setGrantFeedback(null);

    // Commit any draft still in input box
    const finalEmails = [...allStagedEmails];
    if (tagDraft.trim()) {
      commitTagsFromString(tagDraft);
    }

    if (finalEmails.length === 0) {
      setGrantFeedback({
        type: "error",
        text: "Please enter at least one email address (separate multiple emails with commas).",
      });
      return;
    }

    if (!durationSelected) {
      setGrantFeedback({
        type: "error",
        text: "Please select an Access Duration before granting access.",
      });
      return;
    }

    const parsedAmount = Number(amountInrInput);
    const cleanAmount =
      amountInrInput.trim() && Number.isFinite(parsedAmount) && parsedAmount >= 0
        ? Math.round(parsedAmount)
        : 0;

    setSubmitting(true);
    const res = await grantCourseAccessToTagEmails({
      courseId: selectedCourseId,
      emails: finalEmails,
      durationDays: effectiveDurationDays,
      utrOrRef: utrOrRef.trim() || undefined,
      amountInr: cleanAmount,
      note: utrOrRef.trim() || undefined,
    });
    setSubmitting(false);

    if (!res.success && !res.results?.length) {
      setGrantFeedback({
        type: "error",
        text: res.error || "Failed to grant course access.",
      });
      return;
    }

    setGrantFeedback({
      type: res.success ? "success" : "error",
      text: res.message || "Updated course access!",
      results: res.results,
    });

    if (res.success) {
      setEmailTags([]);
      setTagDraft("");
      setUtrOrRef("");
      setAmountInrInput("");
      await loadCourseOverview(selectedCourseId);
    }
  }

  async function handleRevokeUser(userId: string, nameOrEmail: string) {
    if (!confirm(`Remove course access for ${nameOrEmail}?`)) return;
    setBusyId(userId);
    await revokeCourseUserAccess({ courseId: selectedCourseId, userId });
    setBusyId(null);
    await loadCourseOverview(selectedCourseId);
  }

  async function handleCancelPending(preId: string, email: string) {
    if (!confirm(`Remove pending access invite for ${email}?`)) return;
    setBusyId(preId);
    await removePendingCoursePreEnrollment({
      preEnrollmentId: preId,
      courseId: selectedCourseId,
    });
    setBusyId(null);
    await loadCourseOverview(selectedCourseId);
  }

  async function handleSaveUserDuration(userId: string, days: number | null) {
    setBusyId(userId);
    await updateCourseUserDuration({
      courseId: selectedCourseId,
      userId,
      durationDays: days,
    });
    setBusyId(null);
    setEditingDurationUserId(null);
    await loadCourseOverview(selectedCourseId);
  }

  const activeEnrolled = useMemo(
    () => (overview?.enrolledPeople ?? []).filter((p) => !p.isExpired),
    [overview]
  );
  const expiredEnrolled = useMemo(
    () => (overview?.enrolledPeople ?? []).filter((p) => p.isExpired),
    [overview]
  );
  const pendingList = useMemo(() => overview?.pendingPeople ?? [], [overview]);

  const filteredEnrolled = useMemo(() => {
    const q = peopleSearch.trim().toLowerCase();
    const list =
      listTab === "active"
        ? activeEnrolled
        : listTab === "expired"
        ? expiredEnrolled
        : listTab === "all"
        ? overview?.enrolledPeople ?? []
        : [];
    if (!q) return list;
    return list.filter(
      (p) => p.email.toLowerCase().includes(q) || p.name.toLowerCase().includes(q)
    );
  }, [overview, activeEnrolled, expiredEnrolled, listTab, peopleSearch]);

  const filteredPending = useMemo(() => {
    if (listTab !== "all" && listTab !== "pending") return [];
    const q = peopleSearch.trim().toLowerCase();
    if (!q) return pendingList;
    return pendingList.filter((p) => p.email.toLowerCase().includes(q));
  }, [pendingList, listTab, peopleSearch]);

  function handleSafeClose() {
    const ok = window.confirm("Are you sure you want to close Manage Access?");
    if (!ok) return;
    onClose();
  }

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="relative w-full max-w-4xl rounded-3xl bg-white dark:bg-[#0d1f17] border border-forest/15 dark:border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[94vh]">

        {/* Header + Course Selector */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-forest/10 dark:border-white/10 p-4 sm:p-5 bg-forest/[0.03] dark:bg-white/[0.02]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="grid size-10 shrink-0 place-items-center rounded-2xl bg-emerald-600 text-white shadow-sm">
              <Users size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black text-forest dark:text-cream truncate">
                Course Access &amp; Student Manager
              </h2>
              <p className="text-[11px] text-ink/60 dark:text-cream/60">
                Add emails like tags (comma-separated), see live Green/Red account status, and track remaining days.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              value={selectedCourseId}
              onChange={(e) => setSelectedCourseId(e.target.value)}
              className="max-w-[240px] sm:max-w-[290px] rounded-xl border border-forest/20 dark:border-white/15 bg-white dark:bg-[#071710] px-3 py-2 text-xs font-bold text-forest dark:text-cream outline-none focus:border-leaf"
            >
              {sortedCourses.map((c) => {
                const isFree = Boolean(c.is_free) || Number(c.price_inr) === 0;
                return (
                  <option key={c.id} value={c.id}>
                    {isFree ? "🌿 [Free] " : "⭐ [Premium] "}
                    {c.title}
                  </option>
                );
              })}
            </select>

            <button
              type="button"
              onClick={() => loadCourseOverview(selectedCourseId)}
              disabled={loadingOverview}
              className="grid size-9 place-items-center rounded-xl border border-forest/15 dark:border-white/15 text-forest dark:text-cream hover:bg-forest/5 dark:hover:bg-white/5 transition cursor-pointer"
              title="Refresh list"
            >
              <RefreshCw size={15} className={loadingOverview ? "animate-spin" : ""} />
            </button>

            <button
              type="button"
              onClick={handleSafeClose}
              className="grid size-9 place-items-center rounded-full text-ink/50 hover:text-ink dark:text-cream/50 dark:hover:text-cream hover:bg-forest/5 dark:hover:bg-white/5 transition cursor-pointer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="overflow-y-auto p-4 sm:p-6 space-y-6 flex-1">
          {overviewError && (
            <div className="rounded-2xl bg-red-500/10 border border-red-500/30 p-3.5 text-xs font-bold text-red-700 dark:text-red-300 flex items-center gap-2">
              <AlertCircle size={16} /> {overviewError}
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════════ */}
          {/* SECTION 1: YOUTUBE-TAG-STYLE EMAIL ACCESS BUILDER */}
          {/* ══════════════════════════════════════════════════════════════════ */}
          <form
            onSubmit={handleGrantSubmit}
            className="rounded-2xl border border-forest/15 dark:border-white/10 bg-forest/[0.02] dark:bg-white/[0.02] p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-forest dark:text-cream flex items-center gap-2">
                  <Mail size={15} className="text-emerald-600" />
                  <span>Add People to &quot;{overview?.course.title || "Selected Course"}&quot;</span>
                </h3>
                <p className="text-[11px] text-ink/60 dark:text-cream/60 mt-0.5">
                  Type or paste emails separated by comma (,) or press Enter — tags turn{" "}
                  <span className="font-bold text-emerald-700 dark:text-emerald-400">Green (Has Account)</span> or{" "}
                  <span className="font-bold text-rose-600 dark:text-rose-400">Red (No Account Yet)</span>.
                </p>
              </div>

              {allStagedEmails.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                  <span className="rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2.5 py-0.5">
                    ● {stagedStats.green} Account Exists
                  </span>
                  <span className="rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 px-2.5 py-0.5">
                    ● {stagedStats.red} No Account
                  </span>
                  {stagedStats.invalid > 0 && (
                    <span className="rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 px-2.5 py-0.5">
                      {stagedStats.invalid} Invalid
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* YouTube-Style Tag Container */}
            <div
              onClick={() => tagInputRef.current?.focus()}
              className="min-h-[82px] w-full rounded-2xl border-2 border-forest/15 dark:border-white/15 bg-white dark:bg-[#071710] p-2.5 flex flex-wrap items-start gap-1.5 focus-within:border-emerald-600 transition cursor-text"
            >
              {emailTags.map((email) => {
                const isValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
                const account = isValid ? registeredMap.get(email) : null;

                return (
                  <span
                    key={email}
                    title={
                      !isValid
                        ? "Invalid email format"
                        : account
                        ? `Registered account: ${account.full_name || account.email} (Will unlock, log in Payments & send email now)`
                        : "No account yet (Sends invite email now & auto-unlocks when user signs up)"
                    }
                    className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-bold border shadow-2xs transition ${
                      !isValid
                        ? "bg-amber-500/15 border-amber-500/50 text-amber-800 dark:text-amber-300"
                        : account
                        ? "bg-emerald-500/15 border-emerald-500/50 text-emerald-800 dark:text-emerald-300"
                        : "bg-rose-500/15 border-rose-500/50 text-rose-800 dark:text-rose-300"
                    }`}
                  >
                    {!isValid ? (
                      <AlertCircle size={12} className="shrink-0" />
                    ) : account ? (
                      <CheckCircle2 size={12} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <UserX size={12} className="text-rose-600 dark:text-rose-400 shrink-0" />
                    )}
                    <span>{email}</span>
                    {account?.full_name && (
                      <span className="opacity-70 font-normal text-[10px]">
                        ({account.full_name})
                      </span>
                    )}
                    {!account && isValid && (
                      <span className="opacity-75 font-normal text-[10px]">(No Account)</span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeTag(email);
                      }}
                      className="ml-0.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 p-0.5 cursor-pointer"
                      aria-label={`Remove ${email}`}
                    >
                      <X size={11} />
                    </button>
                  </span>
                );
              })}

              <input
                ref={tagInputRef}
                type="text"
                value={tagDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val.includes(",")) {
                    commitTagsFromString(val);
                  } else {
                    setTagDraft(val);
                  }
                }}
                onKeyDown={handleTagKeyDown}
                onPaste={handleTagPaste}
                onBlur={() => {
                  if (tagDraft.trim()) commitTagsFromString(tagDraft);
                }}
                placeholder={
                  emailTags.length === 0
                    ? "Enter emails separated by comma (e.g. a@gmail.com, b@gmail.com)…"
                    : "Add another email…"
                }
                className="flex-1 min-w-[200px] bg-transparent py-1 px-1.5 text-xs font-medium text-forest dark:text-cream outline-none placeholder:text-ink/40 dark:placeholder:text-cream/40"
              />
            </div>

            {/* Duration Selection Row */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-forest dark:text-cream flex items-center gap-1.5">
                  <CalendarClock size={14} className="text-amber-600 dark:text-amber-400" />
                  <span>Access Duration for These Emails:</span>
                </label>
                <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-300">
                  {effectiveDurationDays ? `${effectiveDurationDays} Days` : "Lifetime Access"}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {DURATION_PRESETS.map((preset) => {
                  const isActive =
                    durationSelected && durationMode === "preset" && selectedDurationDays === preset.days;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setDurationMode("preset");
                        setSelectedDurationDays(preset.days);
                        setDurationSelected(true);
                      }}
                      className={`rounded-xl px-3 py-1.5 text-[11px] font-bold border transition cursor-pointer ${
                        isActive
                          ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                          : "bg-white dark:bg-white/5 border-forest/15 dark:border-white/10 text-ink/75 dark:text-cream/75 hover:border-leaf"
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    setDurationMode("custom");
                    setDurationSelected(true);
                  }}
                  className={`rounded-xl px-3 py-1.5 text-[11px] font-bold border transition cursor-pointer ${
                    durationMode === "custom"
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                      : "bg-white dark:bg-white/5 border-forest/15 dark:border-white/10 text-ink/75 dark:text-cream/75 hover:border-leaf"
                  }`}
                >
                  Custom Days
                </button>

                {durationMode === "custom" && (
                  <div className="flex items-center gap-1.5 ml-1">
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      value={customDaysInput}
                      onChange={(e) => setCustomDaysInput(e.target.value)}
                      className="w-20 rounded-xl border border-forest/20 dark:border-white/15 bg-white dark:bg-[#071710] px-2.5 py-1 text-xs font-bold outline-none focus:border-leaf"
                    />
                    <span className="text-[11px] text-ink/60 dark:text-cream/60 font-semibold">
                      days
                    </span>
                  </div>
                )}
              </div>

              <p className="text-[11px] text-ink/60 dark:text-cream/60">
                {effectiveDurationDays
                  ? `Green emails activate immediately for ${effectiveDurationDays} days (expires ${formatISTDate(
                      new Date(Date.now() + effectiveDurationDays * 86_400_000),
                      true
                    )}). Red emails receive an invite email immediately and their ${effectiveDurationDays}-day countdown starts on signup!`
                  : "Green emails get immediate Lifetime access & email notification. Red emails receive an invite email now and unlock automatically on signup."}
              </p>
            </div>

            {/* UTR / Payment Reference & Amount (Logged to Payments) */}
            <div className="grid sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <label className="text-[11px] font-black uppercase tracking-wider text-forest dark:text-cream flex items-center justify-between">
                  <span>UTR / Payment Reference Text (Logged in Payments)</span>
                </label>
                <input
                  type="text"
                  value={utrOrRef}
                  onChange={(e) => setUtrOrRef(e.target.value)}
                  placeholder="e.g. UTR 5123456789, Cash received, WhatsApp PhonePe Ref, or Promo"
                  className="w-full rounded-xl border border-forest/15 dark:border-white/10 bg-white dark:bg-[#071710] px-3 py-2 text-xs font-medium text-forest dark:text-cream outline-none focus:border-leaf"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-black uppercase tracking-wider text-forest dark:text-cream">
                  Amount Paid (₹, Optional)
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={amountInrInput}
                  onChange={(e) => setAmountInrInput(e.target.value)}
                  placeholder="0"
                  className="w-full rounded-xl border border-forest/15 dark:border-white/10 bg-white dark:bg-[#071710] px-3 py-2 text-xs font-bold text-forest dark:text-cream outline-none focus:border-leaf"
                />
              </div>
            </div>

            {/* Submit Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-3 text-[11px] text-ink/60 dark:text-cream/60">
                <span className="inline-flex items-center gap-1">
                  <span className="size-2 rounded-full bg-emerald-500" /> Green = Enrolled &amp; Emailed Now
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="size-2 rounded-full bg-rose-500" /> Red = Sends Invite Email Now (Unlocks on Signup)
                </span>
              </div>

              {/* Auto-create account checkbox (checked by default) */}
              <label className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] px-3 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={autoCreateAccount}
                  onChange={(e) => setAutoCreateAccount(e.target.checked)}
                  className="size-4 accent-emerald-600 rounded"
                />
                <span>
                  Create account &amp; send random password automatically for new emails
                </span>
              </label>

              <button
                type="submit"
                disabled={submitting || allStagedEmails.length === 0 || !durationSelected}
                className="inline-flex items-center gap-2 rounded-full bg-emerald-600 hover:bg-emerald-500 active:scale-95 disabled:opacity-40 px-5 py-2.5 text-xs font-black text-white shadow-md transition cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Granting Access...</span>
                  </>
                ) : (
                  <>
                    <Send size={13} />
                    <span>
                      Grant Access ({allStagedEmails.length || 0})
                    </span>
                  </>
                )}
              </button>
            </div>

            {/* Feedback Banner */}
            {grantFeedback && (
              <div
                className={`rounded-2xl p-3.5 border text-xs space-y-2 ${
                  grantFeedback.type === "success"
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200"
                    : "bg-rose-500/10 border-rose-500/30 text-rose-900 dark:text-rose-200"
                }`}
              >
                <p className="font-bold flex items-center gap-2">
                  {grantFeedback.type === "success" ? (
                    <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle size={15} className="text-rose-600 shrink-0" />
                  )}
                  <span>{grantFeedback.text}</span>
                </p>
                {failedEmailRetry && (
                  <button
                    type="button"
                    onClick={() => handleCreateAccountForPending(failedEmailRetry)}
                    disabled={busyId === failedEmailRetry.id}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-3.5 py-1.5 text-[11px] font-bold transition cursor-pointer disabled:opacity-60"
                  >
                    {busyId === failedEmailRetry.id ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Send size={12} />
                    )}
                    <span>Resend Mail</span>
                  </button>
                )}

                {grantFeedback.results && grantFeedback.results.length > 0 && (
                  <div className="space-y-1 pt-1">
                    {grantFeedback.results.map((r) => (
                      <div
                        key={r.email}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/70 dark:bg-black/20 px-3 py-1.5 text-[11px]"
                      >
                        <span className="font-bold">{r.email}</span>
                        <span
                          className={`font-semibold ${
                            r.status === "error"
                              ? "text-rose-600 dark:text-rose-400"
                              : r.hasAccount
                              ? "text-emerald-700 dark:text-emerald-300"
                              : "text-amber-700 dark:text-amber-300"
                          }`}
                        >
                          {r.message}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </form>

          {/* ══════════════════════════════════════════════════════════════════ */}
          {/* SECTION 2: PEOPLE WITH ACCESS & PENDING SIGNUP STATUS */}
          {/* ══════════════════════════════════════════════════════════════════ */}
          <div className="space-y-4">
            {/* Summary Stats */}
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3.5">
                <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Active Access
                </p>
                <p className="text-xl font-black text-forest dark:text-cream mt-0.5">
                  {activeEnrolled.length}
                </p>
              </div>
              <div className="rounded-2xl border border-rose-500/25 bg-rose-500/[0.06] p-3.5">
                <p className="text-[10px] font-black uppercase tracking-wider text-rose-700 dark:text-rose-400">
                  No Account (Waiting)
                </p>
                <p className="text-xl font-black text-forest dark:text-cream mt-0.5">
                  {pendingList.length}
                </p>
              </div>
              <div className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-3.5">
                <p className="text-[10px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400">
                  Expired Access
                </p>
                <p className="text-xl font-black text-forest dark:text-cream mt-0.5">
                  {expiredEnrolled.length}
                </p>
              </div>
            </div>

            {/* Filter Tabs & Search */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5 rounded-full bg-forest/5 p-1 dark:bg-white/5">
                {[
                  {
                    id: "all",
                    label: `All (${activeEnrolled.length + pendingList.length + expiredEnrolled.length})`,
                  },
                  { id: "active", label: `Active (${activeEnrolled.length})` },
                  { id: "pending", label: `No Account (${pendingList.length})` },
                  { id: "expired", label: `Expired (${expiredEnrolled.length})` },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setListTab(t.id as any)}
                    className={`rounded-full px-3.5 py-1.5 text-[11px] font-bold transition cursor-pointer ${
                      listTab === t.id
                        ? "bg-forest text-white dark:bg-emerald-600"
                        : "text-ink/70 hover:text-forest dark:text-cream/70"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <label className="flex items-center gap-2 rounded-full border border-forest/15 dark:border-white/15 bg-white dark:bg-white/5 px-3.5 py-1.5 text-xs">
                <Search size={13} className="text-ink/40 dark:text-cream/40" />
                <input
                  value={peopleSearch}
                  onChange={(e) => setPeopleSearch(e.target.value)}
                  placeholder="Search email or name..."
                  className="bg-transparent outline-none text-xs text-forest dark:text-cream placeholder:text-ink/40 dark:placeholder:text-cream/40 w-44"
                />
              </label>
            </div>

            {/* People Table / List */}
            {loadingOverview ? (
              <div className="flex items-center justify-center py-10 text-xs text-ink/60 dark:text-cream/60 gap-2">
                <Loader2 size={18} className="animate-spin text-emerald-600" />
                <span>Loading access list...</span>
              </div>
            ) : filteredEnrolled.length === 0 && filteredPending.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-forest/15 dark:border-white/15 p-8 text-center text-xs text-ink/55 dark:text-cream/55">
                No users or pending emails found in this view. Add emails above to grant access!
              </div>
            ) : (
              <div className="space-y-2.5">
                {/* Enrolled Users (Active & Expired) */}
                {filteredEnrolled.map((person) => {
                  const remainingText = formatRemainingTime(person.remainingMs, person.isExpired);
                  const isEditingDur = editingDurationUserId === person.userId;

                  return (
                    <div
                      key={person.userId}
                      className={`rounded-2xl border p-3.5 sm:p-4 flex flex-col gap-3 transition ${
                        person.isExpired
                          ? "border-rose-500/25 bg-rose-500/[0.03]"
                          : "border-emerald-500/25 bg-emerald-500/[0.03]"
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-black text-forest dark:text-cream truncate">
                              {person.name}
                            </span>
                            <span className="text-xs font-mono text-ink/60 dark:text-cream/60 truncate">
                              ({person.email})
                            </span>
                            {person.isExpired ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 px-2.5 py-0.5 text-[10px] font-black">
                                <AlertCircle size={11} /> Expired
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2.5 py-0.5 text-[10px] font-black">
                                <UserCheck size={11} /> Active • Has Account
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink/65 dark:text-cream/65">
                            <span>
                              <b>Started:</b> {formatISTDate(person.enrolledAt, true)}
                            </span>
                            <span>
                              <b>Ends:</b>{" "}
                              {person.expiresAt ? formatISTDate(person.expiresAt, true) : "Lifetime"}
                            </span>
                            <span
                              className={`font-black ${
                                person.isExpired
                                  ? "text-rose-600 dark:text-rose-400"
                                  : person.expiresAt
                                  ? "text-amber-700 dark:text-amber-300"
                                  : "text-emerald-700 dark:text-emerald-400"
                              }`}
                            >
                              ⏱️ {remainingText}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDurationUserId(isEditingDur ? null : person.userId);
                              setEditingDurationDays("30");
                            }}
                            className="rounded-xl border border-forest/15 dark:border-white/15 bg-white dark:bg-white/5 hover:bg-forest/5 px-3 py-1.5 text-[11px] font-bold text-forest dark:text-cream transition cursor-pointer"
                          >
                            Set Duration
                          </button>

                          <button
                            type="button"
                            onClick={() => handleRevokeUser(person.userId, person.email)}
                            disabled={busyId === person.userId}
                            className="rounded-xl border border-rose-500/20 bg-rose-500/10 hover:bg-rose-500 hover:text-white text-rose-600 dark:text-rose-300 px-3 py-1.5 text-[11px] font-bold transition cursor-pointer"
                            title="Revoke access"
                          >
                            {busyId === person.userId ? (
                              <Loader2 size={13} className="animate-spin" />
                            ) : (
                              "Revoke"
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Inline Duration Editor */}
                      {isEditingDur && (
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-forest/10 dark:border-white/10 text-xs">
                          <span className="font-bold text-forest dark:text-cream text-[11px]">
                            Set access starting now:
                          </span>
                          {[7, 15, 30, 90, 180, 365].map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => handleSaveUserDuration(person.userId, d)}
                              className="rounded-lg bg-emerald-600/10 hover:bg-emerald-600 hover:text-white text-emerald-800 dark:text-emerald-300 px-2.5 py-1 text-[11px] font-bold transition cursor-pointer"
                            >
                              {d}d
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => handleSaveUserDuration(person.userId, null)}
                            className="rounded-lg bg-forest/10 hover:bg-forest hover:text-white text-forest dark:text-cream px-2.5 py-1 text-[11px] font-bold transition cursor-pointer"
                          >
                            Lifetime
                          </button>
                          <div className="flex items-center gap-1 ml-auto">
                            <input
                              type="number"
                              min={1}
                              max={3650}
                              value={editingDurationDays}
                              onChange={(e) => setEditingDurationDays(e.target.value)}
                              className="w-16 rounded-lg border border-forest/20 dark:border-white/15 bg-white dark:bg-[#071710] px-2 py-1 text-[11px] font-bold"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleSaveUserDuration(
                                  person.userId,
                                  Math.max(1, Number(editingDurationDays) || 30)
                                )
                              }
                              className="rounded-lg bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                            >
                              Apply Days
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Pending Signup Users (No Account Yet - Red) */}
                {filteredPending.map((pending) => (
                  <div
                    key={pending.id}
                    className="rounded-2xl border border-rose-500/30 bg-rose-500/[0.04] p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-forest dark:text-cream truncate">
                          {pending.email}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 px-2.5 py-0.5 text-[10px] font-black">
                          <UserX size={11} /> No Account Yet • Waiting Signup
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink/65 dark:text-cream/65">
                        <span>
                          <b>Duration:</b>{" "}
                          {pending.durationDays
                            ? `${pending.durationDays} Days (starts when user creates account)`
                            : "Lifetime (starts when user creates account)"}
                        </span>
                        <span>
                          <b>Added:</b> {formatISTDate(pending.createdAt, true)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCreateAccountForPending(pending)}
                        disabled={busyId === pending.id}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-[11px] font-bold transition cursor-pointer disabled:opacity-60"
                      >
                        {busyId === pending.id ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <>
                            <Send size={12} /> Create Account &amp; Send Password
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancelPending(pending.id, pending.email)}
                        disabled={busyId === pending.id}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-500/20 bg-white dark:bg-white/5 hover:bg-rose-500 hover:text-white text-rose-600 dark:text-rose-300 px-3 py-1.5 text-[11px] font-bold transition cursor-pointer shrink-0"
                      >
                        {busyId === pending.id ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <>
                            <Trash2 size={12} /> Cancel
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
