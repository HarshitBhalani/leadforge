-- Phase 6: change alerts, A/B tests for email subjects, data refresh bookkeeping.

CREATE TABLE IF NOT EXISTS alerts (
  id           bigserial PRIMARY KEY,
  business_id  uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('site_down', 'site_back', 'new_website', 'website_changed', 'platform_changed')),
  detail       text NOT NULL,
  seen         boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS alerts_unseen_idx ON alerts (seen, created_at DESC);
CREATE INDEX IF NOT EXISTS alerts_business_idx ON alerts (business_id, created_at DESC);

-- Last Overture release a search's businesses were compared against (monthly "new website" check).
ALTER TABLE searches ADD COLUMN IF NOT EXISTS refreshed_release text;
ALTER TABLE searches ADD COLUMN IF NOT EXISTS refreshed_at timestamptz;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS last_change_check timestamptz;

-- Subject-line A/B tests for the first email of a sequence.
CREATE TABLE IF NOT EXISTS ab_tests (
  id          bigserial PRIMARY KEY,
  name        text NOT NULL,
  subject_a   text NOT NULL,
  subject_b   text NOT NULL,
  active      boolean NOT NULL DEFAULT true,
  created_by  text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE sequences ADD COLUMN IF NOT EXISTS ab_test_id bigint REFERENCES ab_tests(id) ON DELETE SET NULL;
ALTER TABLE sequences ADD COLUMN IF NOT EXISTS ab_variant text CHECK (ab_variant IN ('A', 'B'));
