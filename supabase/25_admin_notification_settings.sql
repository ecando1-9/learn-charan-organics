-- ══════════════════════════════════════════════════════════════════════
-- Migration 25: Admin Notification Settings & System Configuration Table
-- ══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.lms_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

ALTER TABLE public.lms_settings ENABLE ROW LEVEL SECURITY;

-- Allow admins full access to read and update system settings
DROP POLICY IF EXISTS "admin_manage_settings" ON public.lms_settings;
CREATE POLICY "admin_manage_settings" ON public.lms_settings
  FOR ALL
  USING (auth.uid() IS NOT NULL AND public.is_admin());

-- Allow service role and server-side operations
DROP POLICY IF EXISTS "service_role_settings" ON public.lms_settings;
CREATE POLICY "service_role_settings" ON public.lms_settings
  FOR ALL
  USING (true);

-- Insert default admin notification emails
INSERT INTO public.lms_settings (key, value, updated_at, updated_by)
VALUES (
  'admin_notification_settings',
  jsonb_build_object(
    'notificationEmails', 'ecanconnect@gmail.com',
    'emailOnCourseRequest', true,
    'emailOnReviewSubmit', false,
    'updatedAt', now()
  ),
  now(),
  'System Init'
)
ON CONFLICT (key) DO NOTHING;
