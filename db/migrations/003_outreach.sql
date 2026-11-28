-- Phase 3: contact enrichment, outreach messages, mockups, sender settings.

-- Name in the local script (e.g. Arabic) when the main name is the English one.
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS name_local text;

-- Every contact point we know, with where it came from and how much we trust it.
CREATE TABLE IF NOT EXISTS contacts (
  id            bigserial PRIMARY KEY,
  business_id   uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  kind          text NOT NULL CHECK (kind IN ('email', 'phone', 'whatsapp', 'social')),
  value         text NOT NULL,
  source        text NOT NULL,          -- listing:overture | listing:osm | website:/contact | ...
  confidence    real NOT NULL,          -- 0..1
  mx_ok         boolean,                -- email domain accepts mail (MX/A record)
  is_role       boolean,                -- info@, contact@ ... (fine for small businesses)
  verified_at   timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, kind, value)
);
CREATE INDEX IF NOT EXISTS contacts_business_idx ON contacts (business_id, kind, confidence DESC);

-- AI-polished drafts. Template drafts are generated on the fly and not stored.
CREATE TABLE IF NOT EXISTS messages (
  id            bigserial PRIMARY KEY,
  business_id   uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  channel       text NOT NULL,          -- email | whatsapp | call | followup1 | followup2
  lang          text NOT NULL,          -- en | ar | de
  subject       text,
  body          text NOT NULL,
  model         text,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS messages_business_idx ON messages (business_id, created_at DESC);

ALTER TABLE audits ADD COLUMN IF NOT EXISTS pages_crawled text[] NOT NULL DEFAULT '{}';
ALTER TABLE audits ADD COLUMN IF NOT EXISTS site_whatsapp text[] NOT NULL DEFAULT '{}';
-- Contacts found on the website with the page they came from: [{kind, value, path}]
ALTER TABLE audits ADD COLUMN IF NOT EXISTS site_contacts jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Generated homepage mockups (PNG stored on local disk under data/mockups).
CREATE TABLE IF NOT EXISTS mockups (
  business_id   uuid PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  status        text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done', 'failed')),
  lang          text NOT NULL DEFAULT 'en',
  file          text,
  error         text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- AI message jobs for a lead.
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS ai_status text NOT NULL DEFAULT 'none'
  CHECK (ai_status IN ('none', 'queued', 'running', 'done', 'failed'));
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS ai_error text;

-- The sender profile used in messages (one row per user).
CREATE TABLE IF NOT EXISTS sender_settings (
  user_id        text PRIMARY KEY,
  sender_name    text NOT NULL DEFAULT '',
  agency_name    text NOT NULL DEFAULT '',
  email          text NOT NULL DEFAULT '',
  phone          text NOT NULL DEFAULT '',
  website        text NOT NULL DEFAULT '',
  postal_address text NOT NULL DEFAULT '',   -- required in US cold email (CAN-SPAM)
  portfolio_url  text NOT NULL DEFAULT '',
  updated_at     timestamptz NOT NULL DEFAULT now()
);
