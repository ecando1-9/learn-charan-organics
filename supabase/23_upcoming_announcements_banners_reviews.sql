-- ============================================================
-- 23. UPCOMING COURSES, BANNERS, ANNOUNCEMENTS & REVIEW IMAGES
-- Run in Supabase Dashboard → SQL Editor
-- ============================================================

-- 1. ADD AVAILABILITY & LAUNCH DATE COLUMNS TO lms_courses
ALTER TABLE IF EXISTS public.lms_courses
  ADD COLUMN IF NOT EXISTS availability_status text NOT NULL DEFAULT 'available' CHECK (availability_status IN ('available', 'upcoming')),
  ADD COLUMN IF NOT EXISTS launch_date timestamptz NULL;

CREATE INDEX IF NOT EXISTS idx_lms_courses_availability ON public.lms_courses(availability_status);
CREATE INDEX IF NOT EXISTS idx_lms_courses_launch_date ON public.lms_courses(launch_date);

-- 2. CREATE HOMEPAGE & PROMOTIONAL BANNERS TABLE
CREATE TABLE IF NOT EXISTS public.lms_banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  image_url text NOT NULL,
  image_public_id text,
  cta_text text DEFAULT 'Explore Now',
  cta_link text DEFAULT '/courses',
  start_date timestamptz NOT NULL DEFAULT now(),
  end_date timestamptz NOT NULL DEFAULT (now() + interval '90 days'),
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lms_banners_active_dates ON public.lms_banners(is_active, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_lms_banners_sort_order ON public.lms_banners(sort_order);

ALTER TABLE public.lms_banners ENABLE ROW LEVEL SECURITY;

-- Banners policies
DROP POLICY IF EXISTS "banners_select_public" ON public.lms_banners;
CREATE POLICY "banners_select_public" ON public.lms_banners
  FOR SELECT USING (
    (is_active = true AND now() >= start_date AND now() <= end_date)
    OR (auth.uid() IS NOT NULL AND public.is_admin())
  );

DROP POLICY IF EXISTS "banners_admin_all" ON public.lms_banners;
CREATE POLICY "banners_admin_all" ON public.lms_banners
  FOR ALL USING (public.is_admin());

-- 3. CREATE ANNOUNCEMENTS & PROMOTIONS TABLE
CREATE TABLE IF NOT EXISTS public.lms_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  message text NOT NULL,
  image_url text,
  image_public_id text,
  type text NOT NULL DEFAULT 'General' CHECK (type IN ('General', 'Course Announcement', 'Offer', 'Important Notice')),
  course_id uuid REFERENCES public.lms_courses(id) ON DELETE SET NULL,
  cta_text text DEFAULT 'Learn More',
  cta_link text,
  start_date timestamptz NOT NULL DEFAULT now(),
  end_date timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  is_active boolean NOT NULL DEFAULT true,
  priority integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lms_announcements_active_dates ON public.lms_announcements(is_active, start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_lms_announcements_priority ON public.lms_announcements(priority DESC);

ALTER TABLE public.lms_announcements ENABLE ROW LEVEL SECURITY;

-- Announcements policies
DROP POLICY IF EXISTS "announcements_select_public" ON public.lms_announcements;
CREATE POLICY "announcements_select_public" ON public.lms_announcements
  FOR SELECT USING (
    (is_active = true AND now() >= start_date AND now() <= end_date)
    OR (auth.uid() IS NOT NULL AND public.is_admin())
  );

DROP POLICY IF EXISTS "announcements_admin_all" ON public.lms_announcements;
CREATE POLICY "announcements_admin_all" ON public.lms_announcements
  FOR ALL USING (public.is_admin());

-- 4. ADD IMAGES COLUMN TO lms_student_reviews
ALTER TABLE IF EXISTS public.lms_student_reviews
  ADD COLUMN IF NOT EXISTS images jsonb DEFAULT '[]'::jsonb;

-- Ensure reviews policies allow authenticated review submission and admin moderation
DROP POLICY IF EXISTS "student_reviews_select" ON public.lms_student_reviews;
CREATE POLICY "student_reviews_select" ON public.lms_student_reviews
  FOR SELECT USING (published = true OR public.is_admin());

DROP POLICY IF EXISTS "student_reviews_insert" ON public.lms_student_reviews;
CREATE POLICY "student_reviews_insert" ON public.lms_student_reviews
  FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "student_reviews_admin" ON public.lms_student_reviews;
CREATE POLICY "student_reviews_admin" ON public.lms_student_reviews
  FOR ALL USING (public.is_admin());
