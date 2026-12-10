-- ══════════════════════════════════════════════════════════════════════
-- Migration 27: User Saved / Bookmarked Course PDFs
-- ══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.lms_saved_pdfs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.lms_profiles(id) ON DELETE CASCADE,
  course_id uuid REFERENCES public.lms_courses(id) ON DELETE CASCADE,
  course_slug text NOT NULL,
  course_title text NOT NULL,
  pdf_id text NOT NULL,
  pdf_title text NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, course_slug, pdf_id)
);

ALTER TABLE public.lms_saved_pdfs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "users_manage_own_saved_pdfs" ON public.lms_saved_pdfs;
CREATE POLICY "users_manage_own_saved_pdfs" ON public.lms_saved_pdfs
  FOR ALL
  USING (auth.uid() = user_id);
