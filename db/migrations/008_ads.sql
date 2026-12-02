-- Ads & social intelligence: what a rendered visit of the website shows (ad pixels, socials, shop),
-- plus what a person confirmed by hand (ads seen in the public ad libraries, last social post).

CREATE TABLE IF NOT EXISTS ad_scans (
  business_id     uuid PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  status          text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'done', 'failed')),
  pixels          text[] NOT NULL DEFAULT '{}',   -- meta | google_ads | tiktok | snapchat | linkedin | pinterest | microsoft
  analytics       text[] NOT NULL DEFAULT '{}',   -- ga4 | gtm | ...
  socials         jsonb NOT NULL DEFAULT '{}'::jsonb, -- {instagram: url, facebook: url, ...}
  shop            text,                           -- shopify | woocommerce | ... | null
  error           text,
  scanned_at      timestamptz
);
CREATE INDEX IF NOT EXISTS ad_scans_status_idx ON ad_scans (status);

ALTER TABLE businesses ADD COLUMN IF NOT EXISTS ads_confirmed text[] NOT NULL DEFAULT '{}';  -- platforms seen in ad libraries
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS ads_checked_at timestamptz;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS social_last_post date;                       -- newest post seen by hand
