"use client";

import { useState, useMemo, useEffect } from "react";
import {
  X,
  UserCheck,
  UserPlus,
  Mail,
  BookOpen,
  Check,
  AlertCircle,
  Loader2,
  Sparkles,
  Info,
  Clock,
  Trash2,
  CheckCircle2,
  RefreshCw,
  Eye,
  EyeOff,
  Copy,
  Share2,
  ExternalLink,
  KeyRound,
  ShieldCheck,
  CalendarClock,
} from "lucide-react";
import {
  grantManualCourseAccess,
  grantBulkCourseAccessByEmails,
  revokePreEnrollment,
  createStudentAccountWithCredentials,
  type CreatedStudentResult,
  type BulkEmailGrantItemResult,
} from "@/app/actions/manual-access";
import { formatCurrency, formatISTDate, generateRandomStudentPassword } from "@/lib/utils";

export type MinimalStudent = {
  id: string;
  full_name: string | null;
  email: string;
};

export type MinimalCourse = {
  id: string;
  title: string;
  price_inr: number;
  slug: string;
  is_free?: boolean;
};

export type PreEnrollmentItem = {
  id: string;
  email: string;
  course_ids: string[];
  granted_by?: string | null;
  note?: string | null;
  duration_days?: number | null;
  status: string;
  created_at: string;
};

interface GrantAccessModalProps {
  isOpen: boolean;
  onClose: () => void;
  students: MinimalStudent[];
  courses: MinimalCourse[];
  pendingPreEnrollments?: PreEnrollmentItem[];
  preSelectedStudentId?: string;
  initialTab?: "create_account" | "existing" | "new_email" | "pending_invites";
  onSuccess?: () => void;
}

type ParsedEmailStatus = {
  email: string;
  isValid: boolean;
  account: MinimalStudent | null;
};

const DURATION_PRESETS: { label: string; days: number | null }[] = [
  { label: "Lifetime", days: null },
  { label: "7 Days", days: 7 },
  { label: "15 Days", days: 15 },
  { label: "30 Days", days: 30 },
  { label: "90 Days", days: 90 },
  { label: "180 Days", days: 180 },
  { label: "1 Year", days: 365 },
];

function parseEmailsWithStatus(
  rawInput: string,
  studentMap: Map<string, MinimalStudent>
): ParsedEmailStatus[] {
  const parts = rawInput
    .split(/[,\n;]+/)
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);

  const unique = Array.from(new Set(parts));
  return unique.map((email) => {
    const isValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    const account = isValid ? studentMap.get(email) ?? null : null;
    return { email, isValid, account };
  });
}

export function GrantAccessModal({
  isOpen,
  onClose,
  students,
  courses,
  pendingPreEnrollments = [],
  preSelectedStudentId,
  initialTab = "create_account",
  onSuccess,
}: GrantAccessModalProps) {
  const [tab, setTab] = useState<"create_account" | "existing" | "new_email" | "pending_invites">(
    preSelectedStudentId ? "existing" : initialTab
  );

  useEffect(() => {
    if (preSelectedStudentId) {
      setTab("existing");
      setSelectedStudentId(preSelectedStudentId);
    } else if (initialTab) {
      setTab(initialTab);
    }
  }, [preSelectedStudentId, initialTab, isOpen]);

  // Existing user state
  const [selectedStudentId, setSelectedStudentId] = useState<string>(preSelectedStudentId || "");
  const [studentSearch, setStudentSearch] = useState("");

  // Create new account state
  const [newStudentName, setNewStudentName] = useState("");
  const [newStudentEmail, setNewStudentEmail] = useState("");
  const [newStudentPassword, setNewStudentPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [sendCredentialsEmail, setSendCredentialsEmail] = useState(true);

  // Grant / Pre-enroll multiple emails state
  const [emailInput, setEmailInput] = useState("");

  // Access duration state (null = Lifetime / Unlimited)
  const [durationMode, setDurationMode] = useState<"preset" | "custom">("preset");
  const [selectedDurationDays, setSelectedDurationDays] = useState<number | null>(null);
  const [customDurationDays, setCustomDurationDays] = useState<string>("30");

  // Selected courses
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]);
  const [courseSearch, setCourseSearch] = useState("");

  // Admin note & payment logging
  const [utrNumber, setUtrNumber] = useState("");
  const [amountInrInput, setAmountInrInput] = useState("");
  const [note, setNote] = useState("");

  // Feedback states
  const [loading, setLoading] = useState(false);
  const [resultMessage, setResultMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [bulkResults, setBulkResults] = useState<BulkEmailGrantItemResult[] | null>(null);

  // Created credentials modal state (supports 1 or multiple created accounts)
  const [createdCredentialsList, setCreatedCredentialsList] = useState<
    NonNullable<CreatedStudentResult["credentials"]>[]
  >([]);
  const [emailSentStatus, setEmailSentStatus] = useState<{ sent: boolean; error?: string | null } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Revoke state
  const [revokingId, setRevokingId] = useState<string | null>(null);

  // Auto-generate password on modal open if blank
  useEffect(() => {
    if (isOpen && !newStudentPassword) {
      setNewStudentPassword(generateRandomStudentPassword());
    }
  }, [isOpen, newStudentPassword]);

  // Fast lookup map of all existing student accounts by lowercase email
  const studentEmailMap = useMemo(() => {
    const map = new Map<string, MinimalStudent>();
    students.forEach((s) => {
      if (s.email) {
        map.set(s.email.trim().toLowerCase(), s);
      }
    });
    return map;
  }, [students]);

  // Parsed email previews with Green (present in account) vs Red (not registered yet)
  const parsedBulkEmails = useMemo(
    () => parseEmailsWithStatus(emailInput, studentEmailMap),
    [emailInput, studentEmailMap]
  );

  const parsedCreateEmails = useMemo(
    () => parseEmailsWithStatus(newStudentEmail, studentEmailMap),
    [newStudentEmail, studentEmailMap]
  );

  // Effective duration in days (null = Lifetime)
  const effectiveDurationDays = useMemo(() => {
    if (durationMode === "custom") {
      const n = Number(customDurationDays);
      return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
    }
    return selectedDurationDays;
  }, [durationMode, selectedDurationDays, customDurationDays]);

  const previewExpiryText = useMemo(() => {
    if (!effectiveDurationDays) {
      return "Unlimited lifetime access (never expires).";
    }
    const expDate = new Date(Date.now() + effectiveDurationDays * 86_400_000);
    return `Access expires after ${effectiveDurationDays} day${effectiveDurationDays === 1 ? "" : "s"} (${formatISTDate(expDate, false)}). For unregistered emails (Red), the countdown starts on the day they create their account.`;
  }, [effectiveDurationDays]);

  // Filter students
  const filteredStudents = useMemo(() => {
    const q = studentSearch.toLowerCase().trim();
    if (!q) return students.slice(0, 50);
    return students
      .filter(
        (s) =>
          (s.full_name && s.full_name.toLowerCase().includes(q)) ||
          s.email.toLowerCase().includes(q)
      )
      .slice(0, 50);
  }, [students, studentSearch]);

  // Filter courses
  const filteredCourses = useMemo(() => {
    const q = courseSearch.toLowerCase().trim();
    if (!q) return courses;
    return courses.filter((c) => c.title.toLowerCase().includes(q));
  }, [courses, courseSearch]);

  function handleRegeneratePassword() {
    setNewStudentPassword(generateRandomStudentPassword());
  }

  function toggleCourse(courseId: string) {
    setSelectedCourseIds((prev) =>
      prev.includes(courseId) ? prev.filter((id) => id !== courseId) : [...prev, courseId]
    );
  }

  function toggleAllCourses() {
    if (selectedCourseIds.length === courses.length) {
      setSelectedCourseIds([]);
    } else {
      setSelectedCourseIds(courses.map((c) => c.id));
    }
  }

  // Handle Form Submission
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setResultMessage(null);
    setCreatedCredentialsList([]);
    setEmailSentStatus(null);
    setBulkResults(null);

    // ─────────────────────────────────────────────────────────────
    // TAB 1: CREATE STUDENT ACCOUNT(S) & SEND CREDENTIALS
    // ─────────────────────────────────────────────────────────────
    if (tab === "create_account") {
      const validEmails = parsedCreateEmails.filter((e) => e.isValid).map((e) => e.email);
      if (validEmails.length === 0) {
        setResultMessage({
          type: "error",
          text: "Please enter at least one valid student email address.",
        });
        return;
      }

      setLoading(true);
      const createdList: NonNullable<CreatedStudentResult["credentials"]>[] = [];
      const errors: string[] = [];
      let allSent = true;
      let lastEmailErr: string | null = null;

      for (let i = 0; i < validEmails.length; i++) {
        const email = validEmails[i];
        // If multiple emails are entered, generate unique random password per email;
        // if single email, use the editable password input.
        const pw =
          validEmails.length === 1
            ? newStudentPassword.trim() || undefined
            : generateRandomStudentPassword();

        const parsedAmt = Number(amountInrInput);
        const cleanAmt =
          amountInrInput.trim() && Number.isFinite(parsedAmt) && parsedAmt >= 0
            ? Math.round(parsedAmt)
            : 0;

        const res = await createStudentAccountWithCredentials({
          email,
          fullName: validEmails.length === 1 ? newStudentName.trim() || undefined : undefined,
          password: pw,
          courseIds: selectedCourseIds,
          durationDays: effectiveDurationDays,
          sendEmail: sendCredentialsEmail,
          utrNumber: utrNumber.trim() || undefined,
          amountInr: cleanAmt,
          note: note.trim() || undefined,
        });

        if (!res.success || !res.credentials) {
          errors.push(`${email}: ${res.error || "Failed"}`);
        } else {
          createdList.push(res.credentials);
          if (!res.emailSent) {
            allSent = false;
            if (res.emailError) lastEmailErr = res.emailError;
          }
        }
      }
      setLoading(false);

      if (createdList.length === 0) {
        setResultMessage({
          type: "error",
          text: errors.join(" | ") || "Failed to create student account(s).",
        });
        return;
      }

      setCreatedCredentialsList(createdList);
      setEmailSentStatus({ sent: allSent, error: lastEmailErr });
      setResultMessage({
        type: "success",
        text:
          createdList.length === 1
            ? `Student account ready for ${createdList[0].email}!`
            : `Processed ${createdList.length} student account(s)${errors.length ? ` (${errors.length} failed: ${errors.join(", ")})` : "!"}`,
      });

      if (onSuccess) onSuccess();
      return;
    }

    // ─────────────────────────────────────────────────────────────
    // TAB 3: GRANT / PRE-ENROLL MULTIPLE COMMA-SEPARATED EMAILS
    // ─────────────────────────────────────────────────────────────
    if (tab === "new_email") {
      const validEmails = parsedBulkEmails.filter((e) => e.isValid).map((e) => e.email);
      const invalidEmails = parsedBulkEmails.filter((e) => !e.isValid).map((e) => e.email);

      if (validEmails.length === 0) {
        setResultMessage({
          type: "error",
          text:
            invalidEmails.length > 0
              ? `Invalid email format: ${invalidEmails.join(", ")}`
              : "Please enter one or more email addresses separated by commas.",
        });
        return;
      }

      if (selectedCourseIds.length === 0) {
        setResultMessage({
          type: "error",
          text: "Please select at least one course to grant access to.",
        });
        return;
      }

      const parsedAmt = Number(amountInrInput);
      const cleanAmt =
        amountInrInput.trim() && Number.isFinite(parsedAmt) && parsedAmt >= 0
          ? Math.round(parsedAmt)
          : 0;

      setLoading(true);
      const res = await grantBulkCourseAccessByEmails({
        emails: parsedBulkEmails.map((p) => p.email),
        courseIds: selectedCourseIds,
        durationDays: effectiveDurationDays,
        utrNumber: utrNumber.trim() || undefined,
        amountInr: cleanAmt,
        note: note.trim() || undefined,
      });
      setLoading(false);

      setBulkResults(res.results);

      if (!res.success) {
        setResultMessage({
          type: "error",
          text: res.error || "Failed to grant course access.",
        });
        return;
      }

      setResultMessage({
        type: "success",
        text: res.message || "Course access updated successfully!",
      });

      if (onSuccess) onSuccess();
      setEmailInput("");
      setSelectedCourseIds([]);
      setNote("");
      return;
    }

    // ─────────────────────────────────────────────────────────────
    // TAB 2: EXISTING REGISTERED STUDENT
    // ─────────────────────────────────────────────────────────────
    if (!selectedStudentId) {
      setResultMessage({
        type: "error",
        text: "Please select a student from the list.",
      });
      return;
    }

    if (selectedCourseIds.length === 0) {
      setResultMessage({
        type: "error",
        text: "Please select at least one course to grant access to.",
      });
      return;
    }

    const parsedAmt = Number(amountInrInput);
    const cleanAmt =
      amountInrInput.trim() && Number.isFinite(parsedAmt) && parsedAmt >= 0
        ? Math.round(parsedAmt)
        : 0;

    setLoading(true);
    const res = await grantManualCourseAccess({
      emailOrUserId: selectedStudentId,
      courseIds: selectedCourseIds,
      durationDays: effectiveDurationDays,
      utrNumber: utrNumber.trim() || undefined,
      amountInr: cleanAmt,
      note: note.trim() || undefined,
    });
    setLoading(false);

    if (res.error) {
      setResultMessage({ type: "error", text: res.error });
      return;
    }

    setResultMessage({
      type: "success",
      text: res.message || "Course access successfully granted!",
    });

    if (onSuccess) onSuccess();
    setSelectedCourseIds([]);
    setNote("");
  }

  function copyCredentialsToClipboard(creds: NonNullable<CreatedStudentResult["credentials"]>) {
    const coursesList =
      creds.courses.map((c, i) => `${i + 1}. ${c.title}`).join("\n") || "No courses";

    const durationNote = creds.expiresAt
      ? `\n• Valid Until: ${formatISTDate(creds.expiresAt, false)}`
      : creds.courses.length > 0
      ? "\n• Validity: Lifetime Access"
      : "";

    const textToCopy = `🎓 *Charan Organics Academy Student Credentials*
=========================================
• Name: ${creds.fullName || "Student"}
• Email: ${creds.email}
• Temporary Password: ${creds.password}
• Login URL: ${creds.loginUrl}${durationNote}

📚 *Enrolled Courses:*
${coursesList}

Tip: You can change your password anytime after logging in via Account Settings.`;

    navigator.clipboard.writeText(textToCopy);
    setCopiedId(creds.id);
    setTimeout(() => setCopiedId(null), 3000);
  }

  function shareViaWhatsApp(creds: NonNullable<CreatedStudentResult["credentials"]>) {
    const coursesList =
      creds.courses.map((c, i) => `${i + 1}. ${c.title}`).join("\n") || "No courses";

    const msg = `🎓 *Charan Organics Academy Login Credentials*

Hello ${creds.fullName || "Learner"}! Your academy account is active.

• Email: ${creds.email}
• Password: ${creds.password}
• Login URL: ${creds.loginUrl}${
      creds.expiresAt ? `\n• Valid Until: ${formatISTDate(creds.expiresAt, false)}` : ""
    }

*Enrolled Courses:*
${coursesList}

Login now to watch video lessons and download formulation PDF notes!`;

    const waUrl = `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(waUrl, "_blank");
  }

  async function handleRevoke(inviteId: string) {
    setRevokingId(inviteId);
    await revokePreEnrollment(inviteId);
    setRevokingId(null);
    if (onSuccess) onSuccess();
  }

  function resetNewAccountForm() {
    setNewStudentName("");
    setNewStudentEmail("");
    setNewStudentPassword(generateRandomStudentPassword());
    setSelectedCourseIds([]);
    setNote("");
    setCreatedCredentialsList([]);
    setResultMessage(null);
    setBulkResults(null);
  }

  if (!isOpen) return null;

  function renderEmailStatusBadges(entries: ParsedEmailStatus[]) {
    if (entries.length === 0) return null;

    const existingCount = entries.filter((e) => e.account).length;
    const missingCount = entries.filter((e) => e.isValid && !e.account).length;
    const invalidCount = entries.filter((e) => !e.isValid).length;

    return (
      <div className="rounded-2xl border border-forest/10 dark:border-white/10 bg-forest/[0.02] dark:bg-white/[0.03] p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
          <span className="text-forest dark:text-cream">
            Account Check ({entries.length} email{entries.length === 1 ? "" : "s"})
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2 py-0.5">
              <span className="size-1.5 rounded-full bg-emerald-500" />
              {existingCount} Account Exists (Green)
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 px-2 py-0.5">
              <span className="size-1.5 rounded-full bg-rose-500" />
              {missingCount} No Account Yet (Red)
            </span>
            {invalidCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 px-2 py-0.5">
                {invalidCount} Invalid
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto">
          {entries.map((item) => {
            if (!item.isValid) {
              return (
                <span
                  key={item.email}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-800 dark:text-amber-300"
                  title="Invalid email format"
                >
                  <AlertCircle size={12} className="shrink-0" />
                  <span>{item.email} (Invalid)</span>
                </span>
              );
            }

            if (item.account) {
              return (
                <span
                  key={item.email}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/50 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-300"
                  title={`Registered account: ${item.account.full_name || item.email}`}
                >
                  <CheckCircle2 size={12} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{item.email}</span>
                  <span className="opacity-75 font-normal">
                    ({item.account.full_name || "Account Exists"})
                  </span>
                </span>
              );
            }

            return (
              <span
                key={item.email}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/50 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-800 dark:text-rose-300"
                title="No registered account found for this email"
              >
                <X size={12} className="text-rose-600 dark:text-rose-400 shrink-0" />
                <span>{item.email}</span>
                <span className="opacity-75 font-normal">(No Account)</span>
              </span>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="relative w-full max-w-2xl rounded-3xl bg-white dark:bg-[#0d1f17] border border-forest/15 dark:border-white/10 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">

        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-forest/10 dark:border-white/10 p-4 sm:p-5 bg-forest/[0.02] dark:bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-2xl bg-emerald-600 text-white shadow-sm">
              <Sparkles size={20} />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black text-forest dark:text-cream">
                Student Account &amp; Course Access
              </h2>
              <p className="text-xs text-ink/60 dark:text-cream/60">
                Create accounts, check comma-separated emails (Green/Red), and set course access duration.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="grid size-8 place-items-center rounded-full text-ink/40 hover:text-ink dark:text-cream/40 dark:hover:text-cream hover:bg-forest/5 dark:hover:bg-white/5 transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex border-b border-forest/10 dark:border-white/10 px-4 pt-3 gap-2 bg-forest/[0.01] overflow-x-auto scrollbar-none">
          {/* Tab 1: Create Student Account */}
          <button
            type="button"
            onClick={() => {
              setTab("create_account");
              setResultMessage(null);
              setCreatedCredentialsList([]);
              setBulkResults(null);
            }}
            className={`flex items-center gap-2 pb-3 px-3 text-xs font-bold border-b-2 transition whitespace-nowrap cursor-pointer ${
              tab === "create_account"
                ? "border-emerald-600 text-emerald-700 dark:text-emerald-400 font-black"
                : "border-transparent text-ink/50 dark:text-cream/50 hover:text-ink"
            }`}
          >
            <UserPlus size={14} />
            <span>➕ Create Student Account</span>
          </button>

          {/* Tab 2: Registered Student */}
          <button
            type="button"
            onClick={() => {
              setTab("existing");
              setResultMessage(null);
              setCreatedCredentialsList([]);
              setBulkResults(null);
            }}
            className={`flex items-center gap-2 pb-3 px-3 text-xs font-bold border-b-2 transition whitespace-nowrap cursor-pointer ${
              tab === "existing"
                ? "border-emerald-600 text-emerald-700 dark:text-emerald-400 font-black"
                : "border-transparent text-ink/50 dark:text-cream/50 hover:text-ink"
            }`}
          >
            <UserCheck size={14} />
            <span>Registered Student</span>
          </button>

          {/* Tab 3: Grant / Pre-enroll Multiple Emails */}
          <button
            type="button"
            onClick={() => {
              setTab("new_email");
              setResultMessage(null);
              setCreatedCredentialsList([]);
              setBulkResults(null);
            }}
            className={`flex items-center gap-2 pb-3 px-3 text-xs font-bold border-b-2 transition whitespace-nowrap cursor-pointer ${
              tab === "new_email"
                ? "border-emerald-600 text-emerald-700 dark:text-emerald-400 font-black"
                : "border-transparent text-ink/50 dark:text-cream/50 hover:text-ink"
            }`}
          >
            <Mail size={14} />
            <span>Grant by Email(s)</span>
          </button>

          {/* Tab 4: Pending Invites */}
          {pendingPreEnrollments.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setTab("pending_invites");
                setResultMessage(null);
                setCreatedCredentialsList([]);
                setBulkResults(null);
              }}
              className={`flex items-center gap-2 pb-3 px-3 text-xs font-bold border-b-2 transition ml-auto whitespace-nowrap cursor-pointer ${
                tab === "pending_invites"
                  ? "border-amber-500 text-amber-700 dark:text-amber-400 font-black"
                  : "border-transparent text-ink/50 dark:text-cream/50 hover:text-ink"
              }`}
            >
              <Clock size={14} />
              <span>Pending Invites ({pendingPreEnrollments.length})</span>
            </button>
          )}
        </div>

        {/* Modal Body */}
        <div className="overflow-y-auto p-4 sm:p-6 space-y-5 flex-1">
          {/* Result Alert */}
          {resultMessage && createdCredentialsList.length === 0 && (
            <div
              className={`p-3.5 rounded-2xl flex items-start gap-2.5 text-xs font-bold ${
                resultMessage.type === "success"
                  ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border border-emerald-500/20"
                  : "bg-red-500/10 text-red-700 dark:text-red-300 border border-red-500/20"
              }`}
            >
              {resultMessage.type === "success" ? (
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle size={16} className="text-red-600 shrink-0 mt-0.5" />
              )}
              <span className="flex-1 leading-relaxed">{resultMessage.text}</span>
            </div>
          )}

          {/* Per-Email Bulk Results */}
          {bulkResults && bulkResults.length > 0 && (
            <div className="rounded-2xl border border-forest/10 dark:border-white/10 p-3.5 space-y-2 bg-forest/[0.02] dark:bg-white/[0.02]">
              <p className="text-xs font-black text-forest dark:text-cream">
                Email Processing Summary
              </p>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {bulkResults.map((r) => (
                  <div
                    key={r.email}
                    className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[11px] font-semibold border ${
                      r.status === "granted"
                        ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-300"
                        : r.status === "pre_enrolled"
                        ? "bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300"
                        : "bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-300"
                    }`}
                  >
                    <span className="font-bold truncate">{r.email}</span>
                    <span className="shrink-0">{r.message}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ═════════════════════════════════════════════════════════════ */}
          {/* SUCCESS SCREEN: CREATED CREDENTIALS DISPLAY */}
          {/* ═════════════════════════════════════════════════════════════ */}
          {createdCredentialsList.length > 0 ? (
            <div className="space-y-4 animate-in fade-in zoom-in-95 duration-200">
              <div className="rounded-2xl bg-emerald-500/10 border-2 border-emerald-500/30 p-5 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="grid size-10 place-items-center rounded-xl bg-emerald-600 text-white shadow-md">
                    <CheckCircle2 size={22} />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-emerald-950 dark:text-emerald-300">
                      {createdCredentialsList.length === 1
                        ? "Account Created & Credentials Generated! 🎉"
                        : `${createdCredentialsList.length} Accounts Created & Credentials Generated! 🎉`}
                    </h3>
                    <p className="text-xs text-emerald-800/80 dark:text-emerald-400/80">
                      Accounts are active. Credentials are shown below for the admin.
                    </p>
                  </div>
                </div>

                <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
                  {createdCredentialsList.map((creds) => (
                    <div
                      key={creds.id}
                      className="rounded-xl border border-emerald-500/30 bg-white dark:bg-[#071710] p-4 space-y-2.5 shadow-inner"
                    >
                      <div className="flex items-center justify-between pb-2 border-b border-forest/10 dark:border-white/10">
                        <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                          <KeyRound size={13} /> {creds.email}
                        </span>
                        <span className="text-[10px] bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 rounded-full font-bold">
                          {creds.expiresAt
                            ? `Valid till ${formatISTDate(creds.expiresAt, false)}`
                            : "Ready"}
                        </span>
                      </div>

                      <div className="space-y-1.5 text-xs font-mono">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                          <span className="text-ink/60 dark:text-cream/60">Password:</span>
                          <span className="font-black text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-500/30 select-all">
                            {creds.password}
                          </span>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                          <span className="text-ink/60 dark:text-cream/60">Login URL:</span>
                          <a
                            href={creds.loginUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-leaf hover:underline flex items-center gap-1 truncate"
                          >
                            {creds.loginUrl} <ExternalLink size={10} />
                          </a>
                        </div>

                        {creds.courses.length > 0 && (
                          <div className="pt-2 border-t border-forest/5 dark:border-white/5">
                            <span className="text-[11px] text-ink/60 dark:text-cream/60 block mb-1">
                              Courses Granted ({creds.courses.length}):
                            </span>
                            <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-forest dark:text-cream font-sans">
                              {creds.courses.map((c) => (
                                <li key={c.id} className="font-semibold">{c.title}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => copyCredentialsToClipboard(creds)}
                          className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-forest hover:bg-leaf text-white px-3 py-2 text-xs font-bold shadow transition active:scale-95 cursor-pointer"
                        >
                          {copiedId === creds.id ? (
                            <Check size={13} className="text-emerald-300" />
                          ) : (
                            <Copy size={13} />
                          )}
                          <span>{copiedId === creds.id ? "Copied!" : "Copy Credentials"}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => shareViaWhatsApp(creds)}
                          className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-2 text-xs font-bold shadow transition active:scale-95 cursor-pointer"
                        >
                          <Share2 size={13} />
                          <span>Share on WhatsApp</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Email Delivery Status */}
                {emailSentStatus && (
                  <div
                    className={`rounded-xl p-3 text-xs flex items-center gap-2 ${
                      emailSentStatus.sent
                        ? "bg-emerald-600/10 text-emerald-800 dark:text-emerald-300 border border-emerald-500/20"
                        : "bg-amber-500/10 text-amber-900 dark:text-amber-200 border border-amber-500/20"
                    }`}
                  >
                    {emailSentStatus.sent ? (
                      <>
                        <Check size={14} className="text-emerald-600 shrink-0" />
                        <span>Official welcome email &amp; credentials successfully sent to student(s).</span>
                      </>
                    ) : (
                      <>
                        <Info size={14} className="text-amber-600 shrink-0" />
                        <span>
                          Email notice: {emailSentStatus.error || "Email delivery skipped. Please share credentials via WhatsApp or manually."}
                        </span>
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={resetNewAccountForm}
                  className="text-xs font-bold text-leaf hover:underline cursor-pointer"
                >
                  + Create Another Account
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-full bg-forest/10 hover:bg-forest/20 text-forest dark:text-cream px-5 py-2 text-xs font-bold transition cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : tab === "pending_invites" ? (
            /* ───────────────────────────────────────────────────────────── */
            /* VIEW: PENDING INVITES */
            /* ───────────────────────────────────────────────────────────── */
            <div className="space-y-3">
              <div className="rounded-2xl bg-amber-500/10 border border-amber-500/20 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <Info size={16} className="shrink-0 mt-0.5 text-amber-600" />
                <span>
                  These emails have pre-approved course access. As soon as the student signs up on the website with their email, full course access automatically activates starting from their registration date!
                </span>
              </div>

              <div className="space-y-2">
                {pendingPreEnrollments.map((inv) => {
                  const assignedCourses = courses.filter((c) => inv.course_ids.includes(c.id));
                  return (
                    <div
                      key={inv.id}
                      className="p-3.5 rounded-2xl border border-forest/10 dark:border-white/10 bg-white dark:bg-white/5 flex items-center justify-between gap-3 shadow-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-xs text-forest dark:text-cream truncate">
                            {inv.email}
                          </span>
                          <span className="rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-black px-2 py-0.5">
                            Pending Signup
                          </span>
                          <span className="rounded-full bg-forest/10 dark:bg-white/10 text-forest dark:text-cream text-[10px] font-bold px-2 py-0.5">
                            {inv.duration_days ? `${inv.duration_days} Days on signup` : "Lifetime"}
                          </span>
                        </div>
                        <p className="text-[11px] text-ink/60 dark:text-cream/60 truncate">
                          {assignedCourses.map((c) => c.title).join(", ") || `${inv.course_ids.length} Courses`}
                        </p>
                        {inv.note && (
                          <p className="text-[10px] text-ink/40 dark:text-cream/40 italic">
                            Note: {inv.note}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRevoke(inv.id)}
                        disabled={revokingId === inv.id}
                        className="p-2 text-ink/40 hover:text-red-600 transition rounded-lg hover:bg-red-500/10 cursor-pointer shrink-0"
                        title="Cancel Invite"
                      >
                        {revokingId === inv.id ? (
                          <Loader2 size={14} className="animate-spin text-red-500" />
                        ) : (
                          <Trash2 size={14} />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* ───────────────────────────────────────────────────────────── */
            /* MAIN FORM (CREATE ACCOUNT / EXISTING / GRANT BY EMAILS) */
            /* ───────────────────────────────────────────────────────────── */
            <form onSubmit={handleSubmit} className="space-y-5">

              {/* TAB 1: CREATE STUDENT ACCOUNT & SEND CREDENTIALS */}
              {tab === "create_account" && (
                <div className="space-y-4">
                  <div className="rounded-2xl bg-emerald-500/[0.07] border border-emerald-500/20 p-3.5 text-xs text-emerald-950 dark:text-emerald-200 flex items-start gap-2.5">
                    <ShieldCheck size={16} className="shrink-0 mt-0.5 text-emerald-600" />
                    <span>
                      <b>Instant Account Provisioning:</b> Enter one email or multiple comma-separated emails. Green = account exists, Red = new account to create with a generated password.
                    </span>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5 sm:col-span-2">
                      <label className="text-xs font-bold text-forest dark:text-cream flex items-center justify-between">
                        <span>
                          Student Email Address(es) <span className="text-rose-500">*</span>
                        </span>
                        <span className="text-[11px] font-normal text-ink/50 dark:text-cream/50">
                          Separate multiple emails with commas (,)
                        </span>
                      </label>
                      <textarea
                        rows={2}
                        required
                        value={newStudentEmail}
                        onChange={(e) => setNewStudentEmail(e.target.value)}
                        placeholder="e.g. priya@gmail.com, rahul@gmail.com"
                        className="w-full text-xs font-medium rounded-xl border border-forest/15 dark:border-white/10 bg-forest/[0.02] dark:bg-white/5 p-3 outline-none focus:border-leaf resize-none"
                      />
                    </div>
                  </div>

                  {/* Live Green/Red Account Check */}
                  {renderEmailStatusBadges(parsedCreateEmails)}

                  {parsedCreateEmails.length <= 1 && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-forest dark:text-cream">
                          Student Full Name
                        </label>
                        <input
                          type="text"
                          value={newStudentName}
                          onChange={(e) => setNewStudentName(e.target.value)}
                          placeholder="e.g. Priya Sharma"
                          className="w-full text-xs font-medium rounded-xl border border-forest/15 dark:border-white/10 bg-forest/[0.02] dark:bg-white/5 p-3 outline-none focus:border-leaf"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-forest dark:text-cream flex items-center gap-1.5">
                            <KeyRound size={13} className="text-emerald-600" />
                            <span>Temporary Password</span>
                          </label>
                          <button
                            type="button"
                            onClick={handleRegeneratePassword}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-leaf hover:underline cursor-pointer"
                            title="Generate a new random password"
                          >
                            <RefreshCw size={12} />
                            <span>Regenerate</span>
                          </button>
                        </div>

                        <div className="relative flex items-center">
                          <input
                            type={showPassword ? "text" : "password"}
                            value={newStudentPassword}
                            onChange={(e) => setNewStudentPassword(e.target.value)}
                            required
                            className="w-full text-xs font-mono font-bold rounded-xl border border-forest/15 dark:border-white/10 bg-forest/[0.02] dark:bg-white/5 p-3 pr-10 outline-none focus:border-leaf text-emerald-950 dark:text-emerald-300"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-3 text-ink/40 hover:text-ink dark:text-cream/40 dark:hover:text-cream"
                            title={showPassword ? "Hide password" : "Show password"}
                          >
                            {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Send Email Checkbox */}
                  <label className="flex items-center gap-2.5 p-3 rounded-xl border border-forest/10 dark:border-white/10 bg-forest/[0.02] dark:bg-white/5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sendCredentialsEmail}
                      onChange={(e) => setSendCredentialsEmail(e.target.checked)}
                      className="size-4 rounded border-forest/30 text-emerald-600 focus:ring-emerald-500"
                    />
                    <div className="text-xs">
                      <span className="font-bold text-forest dark:text-cream">
                        Send credentials via email (Resend)
                      </span>
                      <p className="text-[11px] text-ink/50 dark:text-cream/50 mt-0.5">
                        Delivers username, generated password, login link, and course list to each email.
                      </p>
                    </div>
                  </label>
                </div>
              )}

              {/* TAB 2: REGISTERED STUDENT SEARCH */}
              {tab === "existing" && (
                <div className="space-y-2">
                  <label className="text-xs font-bold text-forest dark:text-cream flex items-center justify-between">
                    <span>Select Registered Student</span>
                    <span className="text-[11px] text-ink/45 dark:text-cream/45">
                      {students.length} students registered
                    </span>
                  </label>
                  <input
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Search students by name or email…"
                    className="w-full text-xs font-medium rounded-xl border border-forest/15 dark:border-white/10 bg-forest/[0.02] dark:bg-white/5 p-2.5 outline-none focus:border-leaf"
                  />
                  <div className="max-h-40 overflow-y-auto space-y-1.5 rounded-xl border border-forest/10 dark:border-white/10 p-2 bg-linen/20 dark:bg-white/[0.02]">
                    {filteredStudents.length === 0 ? (
                      <p className="text-xs text-ink/40 dark:text-cream/40 text-center py-2">
                        No students found matching &quot;{studentSearch}&quot;
                      </p>
                    ) : (
                      filteredStudents.map((s) => (
                        <div
                          key={s.id}
                          onClick={() => setSelectedStudentId(s.id)}
                          className={`flex items-center justify-between p-2 rounded-lg cursor-pointer transition text-xs ${
                            selectedStudentId === s.id
                              ? "bg-emerald-600 text-white font-bold"
                              : "hover:bg-forest/5 dark:hover:bg-white/5 text-ink dark:text-cream"
                          }`}
                        >
                          <div className="truncate">
                            <span className="font-bold">{s.full_name || "Student"}</span>
                            <span className="ml-2 opacity-70 font-mono text-[11px] truncate">
                              ({s.email})
                            </span>
                          </div>
                          {selectedStudentId === s.id && <Check size={14} className="shrink-0 ml-2" />}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: GRANT / PRE-ENROLL MULTIPLE COMMA-SEPARATED EMAILS */}
              {tab === "new_email" && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-forest dark:text-cream flex items-center justify-between">
                      <span>Student Email Address(es)</span>
                      <span className="text-[11px] font-normal text-ink/50 dark:text-cream/50">
                        Enter multiple emails separated by comma (,)
                      </span>
                    </label>
                    <textarea
                      rows={3}
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="e.g. student1@gmail.com, student2@gmail.com, student3@gmail.com"
                      required
                      className="w-full text-xs font-medium rounded-xl border border-forest/15 dark:border-white/10 bg-forest/[0.02] dark:bg-white/5 p-3 outline-none focus:border-leaf"
                    />
                  </div>

                  {/* Live Green/Red Account Check */}
                  {renderEmailStatusBadges(parsedBulkEmails)}

                  <div className="rounded-xl bg-forest/[0.04] dark:bg-white/5 p-3 border border-forest/10 dark:border-white/10 text-[11px] text-ink/70 dark:text-cream/70 flex items-start gap-2">
                    <Info size={14} className="shrink-0 text-leaf mt-0.5" />
                    <span>
                      <b>Green (Account Exists):</b> Course access unlocks immediately.{" "}
                      <b>Red (No Account Yet):</b> Pre-enrolled automatically — access and duration start on the exact day the student creates their account!
                    </span>
                  </div>
                </div>
              )}

              {/* ACCESS DURATION SELECTOR (APPLIES TO ALL TABS) */}
              <div className="space-y-2 rounded-2xl border border-forest/10 dark:border-white/10 bg-forest/[0.02] dark:bg-white/[0.02] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-forest dark:text-cream flex items-center gap-1.5">
                    <CalendarClock size={14} className="text-amber-600 dark:text-amber-400" />
                    <span>Course Access Duration</span>
                  </label>
                  <span className="text-[11px] font-black text-emerald-700 dark:text-emerald-300">
                    {effectiveDurationDays ? `${effectiveDurationDays} Days` : "Lifetime Access"}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {DURATION_PRESETS.map((preset) => {
                    const isActive =
                      durationMode === "preset" && selectedDurationDays === preset.days;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setDurationMode("preset");
                          setSelectedDurationDays(preset.days);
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
                    onClick={() => setDurationMode("custom")}
                    className={`rounded-xl px-3 py-1.5 text-[11px] font-bold border transition cursor-pointer ${
                      durationMode === "custom"
                        ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                        : "bg-white dark:bg-white/5 border-forest/15 dark:border-white/10 text-ink/75 dark:text-cream/75 hover:border-leaf"
                    }`}
                  >
                    Custom Days
                  </button>
                </div>

                {durationMode === "custom" && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="number"
                      min={1}
                      max={3650}
                      value={customDurationDays}
                      onChange={(e) => setCustomDurationDays(e.target.value)}
                      className="w-28 text-xs font-bold rounded-xl border border-forest/15 dark:border-white/10 bg-white dark:bg-white/5 px-3 py-2 outline-none focus:border-leaf"
                      placeholder="Days"
                    />
                    <span className="text-xs text-ink/60 dark:text-cream/60 font-medium">
                      days of access
                    </span>
                  </div>
                )}

                <p className="text-[11px] text-ink/60 dark:text-cream/60 leading-relaxed">
                  {previewExpiryText}
                </p>
              </div>

              {/* COURSE SELECTION (APPLIES TO ALL TABS) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-forest dark:text-cream flex items-center gap-1.5">
                    <BookOpen size={13} className="text-leaf" />
                    <span>
                      Select Course(s) to Grant ({selectedCourseIds.length} Selected)
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={toggleAllCourses}
                    className="text-[11px] font-bold text-leaf hover:underline cursor-pointer"
                  >
                    {selectedCourseIds.length === courses.length ? "Deselect All" : "Select All Courses"}
                  </button>
                </div>

                <input
                  value={courseSearch}
                  onChange={(e) => setCourseSearch(e.target.value)}
                  placeholder="Filter courses…"
                  className="w-full text-xs font-medium rounded-xl border border-forest/15 dark:border-white/10 bg-forest/[0.02] dark:bg-white/5 p-2 outline-none focus:border-leaf"
                />

                <div className="max-h-48 overflow-y-auto space-y-1.5 rounded-xl border border-forest/10 dark:border-white/10 p-2 bg-linen/20 dark:bg-white/[0.02]">
                  {filteredCourses.map((c) => {
                    const isChecked = selectedCourseIds.includes(c.id);
                    return (
                      <div
                        key={c.id}
                        onClick={() => toggleCourse(c.id)}
                        className={`flex items-center justify-between p-2.5 rounded-lg cursor-pointer transition text-xs ${
                          isChecked
                            ? "bg-emerald-600/15 border border-emerald-500/40 text-emerald-950 dark:text-emerald-200 font-bold"
                            : "hover:bg-forest/5 dark:hover:bg-white/5 text-ink dark:text-cream border border-transparent"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 truncate">
                          <div
                            className={`size-4 rounded grid place-items-center border ${
                              isChecked
                                ? "bg-emerald-600 border-emerald-600 text-white"
                                : "border-forest/20 dark:border-white/20"
                            }`}
                          >
                            {isChecked && <Check size={11} />}
                          </div>
                          <span className="truncate">{c.title}</span>
                        </div>
                        <span className="text-[11px] opacity-70 shrink-0 ml-2">
                          {c.is_free ? "Free" : formatCurrency(c.price_inr)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Payment UTR / Reference & Amount + Admin Note */}
              <div className="grid sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="text-xs font-bold text-forest dark:text-cream">
                    UTR / Payment Reference Text (Logged in Payments)
                  </label>
                  <input
                    value={utrNumber}
                    onChange={(e) => setUtrNumber(e.target.value)}
                    placeholder="e.g. UTR 5123456789, Cash paid, WhatsApp ref, or Free promo"
                    className="w-full text-xs font-medium rounded-xl border border-forest/15 dark:border-white/10 bg-forest/[0.02] dark:bg-white/5 p-2.5 outline-none focus:border-leaf"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-forest dark:text-cream">
                    Amount Paid (₹, Optional)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={amountInrInput}
                    onChange={(e) => setAmountInrInput(e.target.value)}
                    placeholder="0"
                    className="w-full text-xs font-bold rounded-xl border border-forest/15 dark:border-white/10 bg-forest/[0.02] dark:bg-white/5 p-2.5 outline-none focus:border-leaf"
                  />
                </div>
              </div>

              {/* Admin Note */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-forest dark:text-cream">
                  Admin Internal Note (Optional)
                </label>
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. VIP offline student, 30-day trial, fee paid cash"
                  className="w-full text-xs font-medium rounded-xl border border-forest/15 dark:border-white/10 bg-forest/[0.02] dark:bg-white/5 p-2.5 outline-none focus:border-leaf"
                />
              </div>

              {/* Modal Actions */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-forest/10 dark:border-white/10">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-full text-xs font-bold text-ink/60 hover:text-ink dark:text-cream/60 dark:hover:text-cream transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white text-xs font-black shadow-lg transition disabled:opacity-50 cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Processing...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles size={14} />
                      <span>
                        {tab === "create_account"
                          ? parsedCreateEmails.length > 1
                            ? `Create ${parsedCreateEmails.length} Accounts & Grant`
                            : "Create Account & Grant Access"
                          : tab === "existing"
                          ? "Grant Course Access"
                          : parsedBulkEmails.length > 1
                          ? `Grant Access to ${parsedBulkEmails.length} Emails`
                          : "Grant / Pre-Enroll Email"}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
