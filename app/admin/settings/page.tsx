import { AdminConfigNotice } from "@/components/admin/admin-config-notice";
import { getAdminClientConfigError } from "@/lib/supabase/admin";
import {
  AdminNotificationSettingsCard,
  AdminWhatsappSettingsCard,
} from "@/components/admin/admin-notification-settings";
import { getAdminNotificationSettings } from "@/lib/admin-settings";
import { getWhatsappCloudConfig } from "@/lib/whatsapp";
import { Mail, ShieldCheck, Bell, Sparkles, CheckCircle2, MessageCircle } from "lucide-react";
import { PAYMENT_CONFIG } from "@/lib/payment-config";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const adminConfigError = getAdminClientConfigError();
  if (adminConfigError) {
    return <AdminConfigNotice message={adminConfigError} />;
  }

  const resendConfigured = Boolean(process.env.RESEND_API_KEY);
  const waConfig = getWhatsappCloudConfig();
  const adminSettings = await getAdminNotificationSettings();

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-leaf">
          System Administration
        </p>
        <h1 className="text-3xl font-black text-forest dark:text-cream">
          Admin Settings &amp; Alerts
        </h1>
        <p className="mt-1 text-sm text-ink/60 dark:text-cream/60">
          Configure admin email addresses and WhatsApp numbers to receive instant alerts on every course purchase or enrollment.
        </p>
      </div>

      {/* Main Email Settings Card */}
      <AdminNotificationSettingsCard initialEmails={adminSettings.notificationEmails} />

      {/* Admin WhatsApp Settings Card */}
      <AdminWhatsappSettingsCard
        initialNumbers={adminSettings.notificationWhatsappNumbers || ""}
        initialEnabled={adminSettings.whatsappOnCoursePurchase !== false}
        whatsappConfigured={waConfig.configured}
        adminTemplateName={waConfig.adminTemplateName}
      />

      {/* Information Cards Grid */}
      <div className="grid gap-4 sm:grid-cols-2">
        {/* Email Workflow Info */}
        <div className="rounded-[2rem] bg-white p-5 sm:p-6 shadow-soft dark:bg-white/5 border border-forest/10 dark:border-white/10 space-y-3">
          <div className="flex items-center gap-2.5 text-forest dark:text-cream font-black text-sm">
            <Sparkles size={16} className="text-emerald-500" />
            <span>How Course Request Alerts Work</span>
          </div>
          <ul className="space-y-2 text-xs text-ink/70 dark:text-cream/70 leading-relaxed list-disc pl-4">
            <li>
              When a student clicks <b>Enroll Now</b> and submits their UTR number or attaches a payment screenshot, an email is dispatched instantly.
            </li>
            <li>
              The email contains the student&apos;s name, email, requested course title, amount, and payment screenshot link.
            </li>
            <li>
              It includes a 1-click button: <b>&quot;Review &amp; Approve in Admin Panel&quot;</b> that opens the Enrollments tab directly with that student pre-selected.
            </li>
            <li>
              Once you click <b>Approve</b>, the student immediately receives their official invoice and access unlocks automatically!
            </li>
          </ul>
        </div>

        {/* Email Delivery Engine Status */}
        <div className="rounded-[2rem] bg-white p-5 sm:p-6 shadow-soft dark:bg-white/5 border border-forest/10 dark:border-white/10 space-y-3">
          <div className="flex items-center gap-2.5 text-forest dark:text-cream font-black text-sm">
            <Mail size={16} className="text-leaf" />
            <span>Email Delivery Engine (Resend)</span>
          </div>
          <div className="space-y-2 text-xs text-ink/70 dark:text-cream/70">
            <div className="flex items-center justify-between p-3 rounded-xl bg-forest/[0.03] dark:bg-white/5 border border-forest/10 dark:border-white/10">
              <span className="font-bold">Resend Service:</span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  resendConfigured
                    ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30"
                    : "bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30"
                }`}
              >
                {resendConfigured ? <CheckCircle2 size={12} /> : null}
                {resendConfigured ? "Active & Ready" : "Missing API Key"}
              </span>
            </div>

            <p className="text-[11px] text-ink/50 dark:text-cream/50 pt-1">
              Sender Address: <code className="bg-linen dark:bg-white/10 px-1.5 py-0.5 rounded font-mono text-forest dark:text-cream">learn@charanorganics.com</code>
            </p>
            <p className="text-[11px] text-ink/50 dark:text-cream/50">
              Merchant UPI: <code className="bg-linen dark:bg-white/10 px-1.5 py-0.5 rounded font-mono text-forest dark:text-cream">{PAYMENT_CONFIG.upiId}</code>
            </p>
            <div className="flex items-center justify-between p-3 rounded-xl bg-forest/[0.03] dark:bg-white/5 border border-forest/10 dark:border-white/10 mt-2">
              <span className="font-bold flex items-center gap-1.5">
                <MessageCircle size={13} className="text-emerald-600" />
                <span>WhatsApp Cloud API:</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  waConfig.configured
                    ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30"
                    : "bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30"
                }`}
              >
                {waConfig.configured ? <CheckCircle2 size={12} /> : null}
                {waConfig.configured ? "Active & Ready" : "Not Configured"}
              </span>
            </div>
            <p className="text-[11px] text-ink/50 dark:text-cream/50">
              Student Template: <code className="bg-linen dark:bg-white/10 px-1.5 py-0.5 rounded font-mono text-forest dark:text-cream">{waConfig.templateName}</code>
              {" · "}
              Admin Template: <code className="bg-linen dark:bg-white/10 px-1.5 py-0.5 rounded font-mono text-forest dark:text-cream">{waConfig.adminTemplateName}</code>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
