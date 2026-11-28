-- Phase 2: website audit, tech stack, lead scores.

ALTER TABLE businesses ADD COLUMN IF NOT EXISTS is_chain boolean NOT NULL DEFAULT false;
-- Opportunity scores, 0-100 (higher = bigger opportunity for us). NULL = not known yet / not applicable.
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS website_score integer;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS marketing_score integer;
-- Set once the automatic Lighthouse speed tests for a search's top leads have been queued.
ALTER TABLE searches ADD COLUMN IF NOT EXISTS speedtests_queued boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS businesses_scores_idx ON businesses (search_id, website_score DESC NULLS LAST, marketing_score DESC NULLS LAST);

CREATE TABLE IF NOT EXISTS audits (
  business_id        uuid PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  status             text NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'running', 'done', 'failed')),
  checked_url        text,
  final_url          text,
  http_status        integer,
  -- ok | down | dns_error | timeout | ssl_error | blocked | parked | invalid_url
  reachability       text,
  https              boolean,
  ssl_ok             boolean,
  response_ms        integer,
  html_bytes         integer,
  title              text,
  meta_description   text,
  h1_count           integer,
  has_viewport       boolean,
  lang               text,
  copyright_year     integer,
  visible_text_chars integer,
  legacy_html        text[] NOT NULL DEFAULT '{}',
  has_booking        boolean,
  has_contact_form   boolean,
  has_tel_link       boolean,
  site_socials       text[] NOT NULL DEFAULT '{}',
  site_emails        text[] NOT NULL DEFAULT '{}',
  site_phones        text[] NOT NULL DEFAULT '{}',
  tech               jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{name, category, version}]
  lighthouse_status  text NOT NULL DEFAULT 'none'
                     CHECK (lighthouse_status IN ('none', 'queued', 'running', 'done', 'failed')),
  lighthouse         jsonb,                                -- {performance, accessibility, bestPractices, seo, lcpMs, cls, tbtMs}
  lighthouse_error   text,
  issues             jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{code, area, severity, label, points}]
  error              text,
  audited_at         timestamptz,
  lighthouse_at      timestamptz
);
CREATE INDEX IF NOT EXISTS audits_status_idx ON audits (status);
