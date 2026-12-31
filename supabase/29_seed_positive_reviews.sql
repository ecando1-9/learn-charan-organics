-- ============================================================
-- 29. IMPORT GENUINE POSITIVE STUDENT REVIEWS (PRIVACY-SAFE)
-- Run in Supabase Dashboard → SQL Editor
--
-- Privacy & Quality rules applied:
--  • NO emails or phone numbers are stored (public table).
--  • Skipped blank entries, "No", "Na", "Nothing", "Ok", and
--    support/access requests (those should be resolved in support).
--  • Idempotent: safe to run multiple times without duplicates.
--  • NOTE: Rows whose original sheet did not have a rating column
--    default to 5 (you can change any row's rating before running).
--  • V vijaya (rating = 3, positive text) is included commented
--    out at the bottom so you can decide whether to publish it.
-- ============================================================

-- Optional: helpful index for fast pagination at 1,000+ / 100,000+ reviews
CREATE INDEX IF NOT EXISTS idx_lms_student_reviews_published_created
  ON public.lms_student_reviews (published, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_lms_student_reviews_published_rating
  ON public.lms_student_reviews (published, rating DESC, created_at DESC);

INSERT INTO public.lms_student_reviews (name, role, rating, quote, avatar, published, images, created_at)
SELECT v.name, v.role, v.rating, v.quote, v.avatar, true, '[]'::jsonb, v.created_at::timestamptz
FROM (
  VALUES
    -- Dec 2026 Feedback Sheet
    ('Ragasree', 'Student Maker', 5, 'Madam classes very useful and we learned so much knowledge through madam classes.', 'RA', '2026-12-06T20:31:41+05:30'),
    ('Madhavi Voggu', 'Student Maker', 5, 'Chala baga cheptaru mam genuine ga ardam ayyelaga cheptaru mam chala hard working mam miru thank you mam', 'MV', '2026-12-06T20:48:05+05:30'),
    ('Sudha Karra', 'Student Maker', 5, 'Class chala bavundi madam', 'SK', '2026-12-06T20:51:28+05:30'),
    ('Subbalakshmi', 'Student Maker', 5, 'Chala baga cheparu ma''am me classes ante maa husband ventane join avamantaru meru antha baga cheptharu thank you ma''am', 'SU', '2026-12-06T21:01:25+05:30'),
    ('Viswa Sahithi Bompada', 'Student Maker', 5, 'Good', 'VS', '2026-12-06T21:48:24+05:30'),
    ('Sowjanya Kalapatapu', 'Student Maker', 5, 'Excellent teaching mam, no words of your dedication', 'SK', '2026-12-06T23:12:55+05:30'),
    ('Hima Varshini', 'Student Maker', 5, 'Excellent', 'HV', '2026-12-06T23:14:33+05:30'),
    ('Palacharla Seshumamba', 'Student • Syndent Bars', 5, 'Class is simple and clear to understand the process of syndent bars', 'PS', '2026-12-11T15:02:32+05:30'),
    ('Mahalakshmi Naga Kumari', 'Student Maker', 4, 'Very nice', 'MN', '2026-12-11T15:23:02+05:30'),
    ('M. Srujana', 'Student Maker', 5, 'Good', 'MS', '2026-12-15T20:29:41+05:30'),

    -- Nov 2026 Detergent Making Workshop Sheet (genuine compliments only)
    ('C. Anusha Reddy', 'Student • Detergent Making Workshop', 5, 'Super class', 'CA', '2026-11-04T06:34:47+05:30'),
    ('T. Madhuri', 'Student • Detergent Making Workshop', 5, 'Good', 'TM', '2026-11-04T16:36:39+05:30'),
    ('Varna', 'Student • Detergent Making Workshop', 5, 'Easy to understand class', 'VA', '2026-11-04T18:14:07+05:30')

    -- Uncomment below ONLY if you also want to publish V vijaya's exact 3-star submission:
    -- ,('V Vijaya', 'Student Maker', 3, 'Chaala Baaga chaypparu Madam', 'VV', '2026-12-06T22:47:25+05:30')
) AS v(name, role, rating, quote, avatar, created_at)
WHERE NOT EXISTS (
  SELECT 1
  FROM public.lms_student_reviews r
  WHERE lower(r.name) = lower(v.name)
    AND lower(r.quote) = lower(v.quote)
);

-- Verify total count after importing:
SELECT count(*) AS total_published_reviews
FROM public.lms_student_reviews
WHERE published = true;
