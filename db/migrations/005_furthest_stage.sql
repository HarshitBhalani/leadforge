-- Furthest pipeline stage a lead ever reached (0 new .. 5 won), so the funnel still counts
-- leads that later went to "lost".
ALTER TABLE businesses ADD COLUMN IF NOT EXISTS furthest_stage smallint NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION stage_rank(s text) RETURNS smallint LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE s WHEN 'contacted' THEN 1 WHEN 'replied' THEN 2 WHEN 'meeting' THEN 3
                WHEN 'proposal' THEN 4 WHEN 'won' THEN 5 ELSE 0 END::smallint
$$;

-- Keep it up to date on every stage change, whichever code path makes it.
CREATE OR REPLACE FUNCTION track_furthest_stage() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.furthest_stage := greatest(NEW.furthest_stage, stage_rank(NEW.stage),
                                 CASE WHEN NEW.first_contacted_at IS NOT NULL THEN 1 ELSE 0 END);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS businesses_furthest_stage ON businesses;
CREATE TRIGGER businesses_furthest_stage BEFORE INSERT OR UPDATE OF stage, first_contacted_at ON businesses
  FOR EACH ROW EXECUTE FUNCTION track_furthest_stage();

UPDATE businesses SET furthest_stage = greatest(stage_rank(stage), CASE WHEN first_contacted_at IS NOT NULL THEN 1 ELSE 0 END);
