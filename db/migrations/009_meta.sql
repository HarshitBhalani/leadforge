-- Meta Ads Clients mode: brands with an online store that could use (better) Facebook/Instagram ads.
-- Website facts come from the browser scan; Meta Ad Library facts are entered by a person (no scraping).

ALTER TABLE ad_scans ADD COLUMN IF NOT EXISTS products integer;          -- product items/links seen on the homepage
ALTER TABLE ad_scans ADD COLUMN IF NOT EXISTS trust jsonb NOT NULL DEFAULT '{}'::jsonb;
  -- {reviews, returns, shipping, about, contactUrl, offer, checkout}: booleans / url found on the site
ALTER TABLE ad_scans ADD COLUMN IF NOT EXISTS description text;          -- the site's own meta/OG description
ALTER TABLE ad_scans ADD COLUMN IF NOT EXISTS founder text;              -- only from schema.org "founder" on the site

-- Category: meta_status NULL = C (research incomplete), 'active' = A, 'none' = B.
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS meta_status text CHECK (meta_status IN ('active', 'none'));
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS meta_ad_count integer CHECK (meta_ad_count >= 0);
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS meta_creative_notes text;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS meta_fb_page text;        -- Facebook Page confirmed by hand
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS meta_founder text;        -- decision maker confirmed by hand
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS meta_notes text;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS meta_checked_at timestamptz;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS meta_score integer;      -- 0..100, NULL = not a fit (no working site, agency...)
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS meta_priority text CHECK (meta_priority IN ('high', 'medium', 'low'));
CREATE INDEX IF NOT EXISTS businesses_meta_idx ON businesses (search_id, meta_score DESC NULLS LAST);

-- Job title under the sender's name in emails (e.g. "Meta Ads Specialist"). Empty = no title line.
ALTER TABLE sender_settings ADD COLUMN IF NOT EXISTS sender_title text NOT NULL DEFAULT '';
-- Proof points the sender can truthfully claim, one per line. Empty = no claims in emails.
ALTER TABLE sender_settings ADD COLUMN IF NOT EXISTS meta_proof text NOT NULL DEFAULT '';
