-- 24_manual_enrollments_and_invites.sql
-- Supports admin manual course access granting for existing registered users
-- and pre-enrollments for unregistered emails (activating strictly on account creation date).

CREATE TABLE IF NOT EXISTS lms_pre_enrollments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  course_ids UUID[] NOT NULL DEFAULT '{}',
  granted_by TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'claimed', 'revoked'
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  claimed_at TIMESTAMPTZ,
  claimed_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_pre_enrollments_email ON lms_pre_enrollments(lower(email));
CREATE INDEX IF NOT EXISTS idx_pre_enrollments_status ON lms_pre_enrollments(status);

ALTER TABLE lms_pre_enrollments ENABLE ROW LEVEL SECURITY;

-- Admins can do everything
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'lms_pre_enrollments' AND policyname = 'Admins full access on lms_pre_enrollments'
  ) THEN
    CREATE POLICY "Admins full access on lms_pre_enrollments"
      ON lms_pre_enrollments
      FOR ALL
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM lms_profiles
          WHERE lms_profiles.id = auth.uid() AND lms_profiles.role = 'admin'
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM lms_profiles
          WHERE lms_profiles.id = auth.uid() AND lms_profiles.role = 'admin'
        )
      );
  END IF;
END $$;
