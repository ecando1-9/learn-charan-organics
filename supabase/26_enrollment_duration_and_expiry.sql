-- ══════════════════════════════════════════════════════════════════════
-- Migration 26: Course Access Duration & Expiration Support
-- ══════════════════════════════════════════════════════════════════════

-- 1. Add optional expiration timestamp to lms_enrollments (NULL = Lifetime / Unlimited)
ALTER TABLE IF EXISTS public.lms_enrollments
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_lms_enrollments_expires_at
  ON public.lms_enrollments(expires_at)
  WHERE expires_at IS NOT NULL;

-- 2. Add optional duration_days to lms_pre_enrollments so duration starts on signup date
ALTER TABLE IF EXISTS public.lms_pre_enrollments
  ADD COLUMN IF NOT EXISTS duration_days INTEGER NULL;

-- 3. Add optional course_durations map to lms_enrollment_requests
ALTER TABLE IF EXISTS public.lms_enrollment_requests
  ADD COLUMN IF NOT EXISTS course_durations JSONB NULL;

-- 4. Backfill expires_at for existing enrollments that originated from timed checkout plans
UPDATE public.lms_enrollments e
SET expires_at = CASE
  WHEN r.course_title ~* 'lifetime|unlimited|forever' THEN NULL
  WHEN r.course_title ~* '(\d+)\s*year' THEN
    e.enrolled_at + ((substring(r.course_title from '(?i)(\d+)\s*year')::int * 365) * interval '1 day')
  WHEN r.course_title ~* '(\d+)\s*month' THEN
    e.enrolled_at + ((substring(r.course_title from '(?i)(\d+)\s*month')::int * 30) * interval '1 day')
  WHEN r.course_title ~* '(\d+)\s*week' THEN
    e.enrolled_at + ((substring(r.course_title from '(?i)(\d+)\s*week')::int * 7) * interval '1 day')
  WHEN r.course_title ~* '(\d+)\s*day' THEN
    e.enrolled_at + ((substring(r.course_title from '(?i)(\d+)\s*day')::int) * interval '1 day')
  ELSE e.expires_at
END
FROM (
  SELECT DISTINCT ON (user_id, cid)
    user_id,
    cid,
    course_title
  FROM (
    SELECT
      user_id,
      unnest(course_ids) AS cid,
      course_title,
      requested_at
    FROM public.lms_enrollment_requests
    WHERE status IN ('approved', 'active')
  ) sub
  ORDER BY user_id, cid, requested_at DESC
) r
WHERE e.user_id = r.user_id
  AND e.course_id = r.cid
  AND e.expires_at IS NULL
  AND r.course_title ~* '(\d+)\s*(year|month|week|day)';
