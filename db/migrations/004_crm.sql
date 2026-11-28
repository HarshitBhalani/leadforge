-- Phase 4: CRM pipeline, activity log, do-not-contact list, packages, proposals, deals.

ALTER TABLE businesses ADD COLUMN IF NOT EXISTS stage text NOT NULL DEFAULT 'new'
  CHECK (stage IN ('new', 'contacted', 'replied', 'meeting', 'proposal', 'won', 'lost'));
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS stage_changed_at timestamptz;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS owner_id text;               -- which of us handles it
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS next_followup date;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS first_contacted_at timestamptz;
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS lost_reason text;
CREATE INDEX IF NOT EXISTS businesses_stage_idx ON businesses (stage, next_followup);

-- Everything that happened with a lead, newest first in the UI.
CREATE TABLE IF NOT EXISTS activities (
  id           bigserial PRIMARY KEY,
  business_id  uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id      text,
  kind         text NOT NULL,     -- stage | note | contacted | followup | proposal | deal | dnc
  channel      text,              -- email | whatsapp | instagram | call | ...
  body         text,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activities_business_idx ON activities (business_id, created_at DESC);

-- Never contact these again (opt-outs, complaints, "not interested").
CREATE TABLE IF NOT EXISTS dnc (
  id          bigserial PRIMARY KEY,
  kind        text NOT NULL CHECK (kind IN ('email', 'phone', 'domain')),
  value       text NOT NULL,
  reason      text,
  created_by  text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, value)
);

-- Fixed service packages: proposals take prices from here, never from AI.
CREATE TABLE IF NOT EXISTS packages (
  id             bigserial PRIMARY KEY,
  name           text NOT NULL,
  service        text NOT NULL CHECK (service IN ('website', 'marketing')),
  price_cents    integer NOT NULL CHECK (price_cents >= 0),
  currency       text NOT NULL DEFAULT 'USD',
  description    text NOT NULL DEFAULT '',
  deliverables   text[] NOT NULL DEFAULT '{}',
  timeline_days  integer NOT NULL DEFAULT 14,
  active         boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS proposals (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id   uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  package_id    bigint REFERENCES packages(id) ON DELETE SET NULL,
  title         text NOT NULL,
  lang          text NOT NULL DEFAULT 'en',
  currency      text NOT NULL,
  price_cents   integer NOT NULL,
  discount_cents integer NOT NULL DEFAULT 0,
  deliverables  text[] NOT NULL DEFAULT '{}',
  timeline_days integer NOT NULL,
  findings      text[] NOT NULL DEFAULT '{}',   -- audit issues shown as "what we found"
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'accepted', 'declined')),
  pdf_status    text NOT NULL DEFAULT 'queued' CHECK (pdf_status IN ('queued', 'running', 'done', 'failed')),
  pdf_error     text,
  valid_until   date NOT NULL,
  created_by    text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  sent_at       timestamptz,
  decided_at    timestamptz
);
CREATE INDEX IF NOT EXISTS proposals_business_idx ON proposals (business_id, created_at DESC);

CREATE TABLE IF NOT EXISTS deals (
  id            bigserial PRIMARY KEY,
  business_id   uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  proposal_id   uuid REFERENCES proposals(id) ON DELETE SET NULL,
  service       text NOT NULL,
  amount_cents  integer NOT NULL CHECK (amount_cents >= 0),
  currency      text NOT NULL,
  won_at        timestamptz NOT NULL DEFAULT now(),
  created_by    text NOT NULL
);
CREATE INDEX IF NOT EXISTS deals_won_idx ON deals (won_at DESC);
