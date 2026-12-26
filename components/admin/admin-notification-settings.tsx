"use client";

import { useState, useEffect } from "react";
import {
  Bell,
  BellRing,
  Mail,
  Save,
  Send,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Sparkles,
  Info,
  MessageCircle,
} from "lucide-react";
import {
  fetchAdminNotificationSettings,
  updateAdminNotificationEmails,
  sendTestAdminNotificationAction,
  updateAdminNotificationWhatsapp,
  sendTestAdminWhatsappAction,
} from "@/app/actions/admin-settings";

export function AdminNotificationSettingsCard({
  initialEmails,
  compact = false,
}: {
  initialEmails?: string;
  compact?: boolean;
}) {
  const [emails, setEmails] = useState(initialEmails || "");
  const [emailOnRequest, setEmailOnRequest] = useState(true);
  const [loading, setLoading] = useState(!initialEmails);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    async function load() {
      try {
        const data = await fetchAdminNotificationSettings();
        if (isMounted) {
          setEmails(data.notificationEmails);
          setEmailOnRequest(data.emailOnCourseRequest !== false);
          if (data.updatedAt) {
            setLastUpdated(
              new Date(data.updatedAt).toLocaleDateString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })
            );
          }
        }
      } catch (err) {
        console.warn("[AdminNotificationSettingsCard] load error:", err);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    if (!initialEmails) {
      load();
    } else {
      setLoading(false);
    }

    return () => {
      isMounted = false;
    };
  }, [initialEmails]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    const clean = emails.trim();
    if (!clean) {
      setFeedback({
        type: "error",
        text: "Please enter at least one valid email address.",
      });
      return;
    }

    try {
      setSaving(true);
      const res = await updateAdminNotificationEmails({
        notificationEmails: clean,
        emailOnCourseRequest: emailOnRequest,
      });

      if (res.error) {
        setFeedback({ type: "error", text: res.error });
      } else {
        setFeedback({
          type: "success",
          text: res.message || "Admin notification email updated successfully!",
        });
        if (res.emails) setEmails(res.emails);
        setLastUpdated("Just now");
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Failed to update notification settings.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleSendTest() {
    setFeedback(null);
    try {
      setTesting(true);
      const res = await sendTestAdminNotificationAction();
      if (res.error) {
        setFeedback({ type: "error", text: res.error });
      } else {
        setFeedback({
          type: "success",
          text: res.message || "Test email sent successfully! Please check your inbox.",
        });
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Failed to send test email.",
      });
    } finally {
      setTesting(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-[2rem] bg-white p-5 shadow-soft dark:bg-white/5 border border-forest/10 dark:border-white/10 flex items-center justify-center py-8">
        <Loader2 size={20} className="animate-spin text-emerald-500" />
      </div>
    );
  }

  return (
    <div className="rounded-[2rem] bg-white p-5 sm:p-6 shadow-soft dark:bg-white/5 border border-forest/10 dark:border-white/10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-forest/10 dark:border-white/10">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <BellRing size={20} />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-forest dark:text-cream flex items-center gap-2">
              <span>Admin Course Request Alerts</span>
              <span className="text-[10px] bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 rounded-full font-bold">
                Live Resend Delivery
              </span>
            </h2>
            <p className="text-xs text-ink/60 dark:text-cream/60">
              When a student requests course access, an instant notification is sent to this address with 1-click approval links.
            </p>
          </div>
        </div>

        {lastUpdated && (
          <span className="text-[11px] text-ink/40 dark:text-cream/40 font-medium sm:text-right shrink-0">
            Updated: {lastUpdated}
          </span>
        )}
      </div>

      <form onSubmit={handleSave} className="mt-4 space-y-4">
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-forest dark:text-cream flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Mail size={13} className="text-leaf" />
              <span>Admin Notification Email(s)</span>
            </span>
            <span className="text-[11px] text-ink/45 dark:text-cream/45 font-normal">
              Comma-separated for multiple admins
            </span>
          </label>

          <input
            type="text"
            value={emails}
            onChange={(e) => setEmails(e.target.value)}
            placeholder="e.g. ecanconnect@gmail.com"
            required
            className="w-full text-xs font-medium rounded-xl border border-forest/15 dark:border-white/10 bg-forest/[0.02] dark:bg-white/5 p-3 outline-none focus:border-leaf text-forest dark:text-cream"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="flex items-center gap-2 text-xs font-medium text-ink/75 dark:text-cream/75 cursor-pointer">
            <input
              type="checkbox"
              checked={emailOnRequest}
              onChange={(e) => setEmailOnRequest(e.target.checked)}
              className="size-4 rounded border-forest/30 text-emerald-600 focus:ring-emerald-500"
            />
            <span>Send email alert instantly when a student submits an enrollment request</span>
          </label>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={handleSendTest}
              disabled={testing || saving || !emails.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-forest/20 dark:border-white/20 bg-forest/5 hover:bg-forest/10 dark:bg-white/5 dark:hover:bg-white/10 px-3.5 py-2 text-xs font-bold text-forest dark:text-cream transition active:scale-95 disabled:opacity-50 cursor-pointer"
              title="Send a sample email to verify delivery"
            >
              {testing ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  <span>Sending...</span>
                </>
              ) : (
                <>
                  <Send size={13} />
                  <span>Send Test Alert</span>
                </>
              )}
            </button>

            <button
              type="submit"
              disabled={saving || testing || !emails.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-forest hover:bg-leaf text-white px-5 py-2 text-xs font-black shadow-md transition active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              {saving ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save size={13} />
                  <span>Save Email</span>
                </>
              )}
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-xl flex items-start gap-2 text-xs font-bold ${
              feedback.type === "success"
                ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border border-emerald-500/20"
                : "bg-red-500/10 text-red-700 dark:text-red-300 border border-red-500/20"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle size={15} className="text-red-600 shrink-0 mt-0.5" />
            )}
            <span className="flex-1 leading-relaxed">{feedback.text}</span>
          </div>
        )}
      </form>
    </div>
  );
}

export function AdminWhatsappSettingsCard({
  initialNumbers,
  initialEnabled = true,
  whatsappConfigured = false,
  adminTemplateName = "charan_admin_course_enrolled_te",
}: {
  initialNumbers?: string;
  initialEnabled?: boolean;
  whatsappConfigured?: boolean;
  adminTemplateName?: string;
}) {
  const [numbers, setNumbers] = useState(initialNumbers || "");
  const [enabled, setEnabled] = useState(initialEnabled);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    try {
      setSaving(true);
      const res = await updateAdminNotificationWhatsapp({
        notificationWhatsappNumbers: numbers.trim(),
        whatsappOnCoursePurchase: enabled,
      });

      if (res.error) {
        setFeedback({ type: "error", text: res.error });
      } else {
        setFeedback({
          type: "success",
          text: res.message || "Admin WhatsApp settings updated successfully!",
        });
        if (typeof res.whatsappNumbers === "string") {
          setNumbers(res.whatsappNumbers);
        }
        setLastUpdated("Just now");
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Failed to update admin WhatsApp settings.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleSendTest() {
    setFeedback(null);
    try {
      setTesting(true);
      const res = await sendTestAdminWhatsappAction();
      if (res.error) {
        setFeedback({ type: "error", text: res.error });
      } else {
        setFeedback({
          type: "success",
          text: res.message || "Test WhatsApp alert sent successfully!",
        });
      }
    } catch (err: any) {
      setFeedback({
        type: "error",
        text: err?.message || "Failed to send test WhatsApp alert.",
      });
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="rounded-[2rem] bg-white p-5 sm:p-6 shadow-soft dark:bg-white/5 border border-forest/10 dark:border-white/10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-forest/10 dark:border-white/10">
        <div className="flex items-center gap-3">
          <div className="grid size-10 place-items-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <MessageCircle size={20} />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-black text-forest dark:text-cream flex flex-wrap items-center gap-2">
              <span>Admin WhatsApp Alerts</span>
              <span
                className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                  whatsappConfigured
                    ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
                    : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                }`}
              >
                {whatsappConfigured ? "Meta Cloud API Ready" : "Check WhatsApp Env Vars"}
              </span>
            </h2>
            <p className="text-xs text-ink/60 dark:text-cream/60">
              Receive an instant WhatsApp message on every Cashfree course purchase or enrollment approval.
            </p>
          </div>
        </div>

        {lastUpdated && (
          <span className="text-[11px] text-ink/40 dark:text-cream/40 font-medium sm:text-right shrink-0">
            Updated: {lastUpdated}
          </span>
        )}
      </div>

      <form onSubmit={handleSave} className="mt-4 space-y-4">
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-forest dark:text-cream flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <MessageCircle size={13} className="text-emerald-600" />
              <span>Admin WhatsApp Number(s)</span>
            </span>
            <span className="text-[11px] text-ink/45 dark:text-cream/45 font-normal">
              Comma-separated (e.g. 919603220663, 918247838125)
            </span>
          </label>

          <input
            type="text"
            value={numbers}
            onChange={(e) => setNumbers(e.target.value)}
            placeholder="e.g. 919603220663, 918247838125"
            className="w-full text-xs font-medium rounded-xl border border-forest/15 dark:border-white/10 bg-forest/[0.02] dark:bg-white/5 p-3 outline-none focus:border-emerald-500 text-forest dark:text-cream"
          />
          <p className="text-[11px] text-ink/50 dark:text-cream/50 flex items-start gap-1.5">
            <Info size={12} className="shrink-0 mt-0.5 text-emerald-600" />
            <span>
              Uses Meta template{" "}
              <code className="bg-linen dark:bg-white/10 px-1.5 py-0.5 rounded font-mono text-forest dark:text-cream">
                {adminTemplateName}
              </code>{" "}
              with 5 body variables (Student Name, Contact, Course, Amount &amp; Plan, Order Ref).
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="flex items-center gap-2 text-xs font-medium text-ink/75 dark:text-cream/75 cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
              className="size-4 rounded border-forest/30 text-emerald-600 focus:ring-emerald-500"
            />
            <span>Send WhatsApp alert to Admin on every course purchase</span>
          </label>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={handleSendTest}
              disabled={testing || saving || !numbers.trim() || !whatsappConfigured}
              className="inline-flex items-center gap-1.5 rounded-xl border border-forest/20 dark:border-white/20 bg-forest/5 hover:bg-forest/10 dark:bg-white/5 dark:hover:bg-white/10 px-3.5 py-2 text-xs font-bold text-forest dark:text-cream transition active:scale-95 disabled:opacity-50 cursor-pointer"
              title="Send a sample admin WhatsApp alert to verify template delivery"
            >
              {testing ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  <span>Sending...</span>
                </>
              ) : (
                <>
                  <Send size={13} />
                  <span>Send Test WhatsApp</span>
                </>
              )}
            </button>

            <button
              type="submit"
              disabled={saving || testing}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2 text-xs font-black shadow-md transition active:scale-95 disabled:opacity-50 cursor-pointer"
            >
              {saving ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Save size={13} />
                  <span>Save WhatsApp</span>
                </>
              )}
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-xl flex items-start gap-2 text-xs font-bold ${
              feedback.type === "success"
                ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border border-emerald-500/20"
                : "bg-red-500/10 text-red-700 dark:text-red-300 border border-red-500/20"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 size={15} className="text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle size={15} className="text-red-600 shrink-0 mt-0.5" />
            )}
            <span className="flex-1 leading-relaxed">{feedback.text}</span>
          </div>
        )}
      </form>
    </div>
  );
}
