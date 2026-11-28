-- LeadForge Phase 1 schema: searches and the businesses they find.

CREATE TABLE IF NOT EXISTS searches (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by      text NOT NULL,
  niche           text NOT NULL,
  custom_keyword  text,
  location_query  text NOT NULL,
  location_label  text,
  country_code    text,
  bbox            jsonb,            -- {south, north, west, east}
  status          text NOT NULL DEFAULT 'queued'
                  CHECK (status IN ('queued', 'running', 'done', 'failed')),
  progress        text,
  error           text,
  result_count    integer NOT NULL DEFAULT 0,
  no_site_count   integer NOT NULL DEFAULT 0,
  source_counts   jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at      timestamptz NOT NULL DEFAULT now(),
  started_at      timestamptz,
  finished_at     timestamptz
);
CREATE INDEX IF NOT EXISTS searches_created_at_idx ON searches (created_at DESC);

CREATE TABLE IF NOT EXISTS businesses (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  search_id        uuid NOT NULL REFERENCES searches(id) ON DELETE CASCADE,
  name             text NOT NULL,
  category         text,
  address          text,
  city             text,
  region           text,
  postcode         text,
  country_code     text,
  lat              double precision,
  lng              double precision,
  phone            text,
  email            text,
  website          text,
  -- none: no website anywhere; social_only: only a Facebook/Instagram/etc page; has_site: real website
  website_status   text NOT NULL CHECK (website_status IN ('none', 'social_only', 'has_site')),
  socials          text[] NOT NULL DEFAULT '{}',
  sources          text[] NOT NULL,          -- e.g. {overture, osm}
  source_ids       jsonb NOT NULL DEFAULT '{}'::jsonb,
  confidence       real,
  operating_status text,
  created_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS businesses_search_idx ON businesses (search_id, website_status);

-- Small cache of which Overture file covers which area, so a city search reads only the files it needs.
-- Holds metadata only (a few rows per release), never the place data itself.
CREATE TABLE IF NOT EXISTS overture_file_index (
  release   text NOT NULL,
  file      text NOT NULL,
  min_x     double precision NOT NULL,
  max_x     double precision NOT NULL,
  min_y     double precision NOT NULL,
  max_y     double precision NOT NULL,
  PRIMARY KEY (release, file)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id          bigserial PRIMARY KEY,
  user_id     text,
  action      text NOT NULL,
  details     jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);
