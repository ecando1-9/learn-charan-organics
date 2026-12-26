-- ══════════════════════════════════════════════════════════════════════
-- Migration 28: Cashfree Payment Gateway & Course WhatsApp Group Links
-- Run in Supabase Dashboard → SQL Editor
-- ══════════════════════════════════════════════════════════════════════

-- 1. Add WhatsApp group invite link column to lms_courses
--    (used primarily for upcoming / pre-booking courses, shown ONLY after payment)
ALTER TABLE IF EXISTS public.lms_courses
  ADD COLUMN IF NOT EXISTS whatsapp_group_link text NULL;

-- 2. Add optional Cashfree tracking columns to lms_enrollment_requests
ALTER TABLE IF EXISTS public.lms_enrollment_requests
  ADD COLUMN IF NOT EXISTS payment_gateway text NULL,
  ADD COLUMN IF NOT EXISTS gateway_order_id text NULL,
  ADD COLUMN IF NOT EXISTS gateway_payment_id text NULL,
  ADD COLUMN IF NOT EXISTS gateway_payment_method text NULL;

-- 3. Helpful indexes for fast, idempotent Cashfree order lookups
CREATE INDEX IF NOT EXISTS idx_lms_enrollment_requests_gateway_order_id
  ON public.lms_enrollment_requests(gateway_order_id)
  WHERE gateway_order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_lms_enrollment_requests_utr_number
  ON public.lms_enrollment_requests(utr_number)
  WHERE utr_number IS NOT NULL;
