-- Four Seasons of Horsetooth (4SOH) leaderboard schema.
-- Idempotent: CREATE TABLE IF NOT EXISTS, ADD COLUMN IF NOT EXISTS, and ON CONFLICT DO NOTHING.
-- Safe to run more than once. Existing stage dates and result rows are left as-is.
-- Never store Strava OAuth access tokens or refresh tokens in this database.

CREATE TABLE IF NOT EXISTS foursoh_stages (
  id SERIAL PRIMARY KEY,
  season_key TEXT NOT NULL,
  stage_key TEXT NOT NULL,
  label TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  segment_id BIGINT DEFAULT 7977451,
  notes TEXT,
  UNIQUE (season_key, stage_key)
);

CREATE TABLE IF NOT EXISTS foursoh_riders (
  strava_athlete_id BIGINT PRIMARY KEY,
  display_name TEXT NOT NULL,
  division TEXT NOT NULL CHECK (division IN ('mens', 'womens', 'junior', 'singlespeed')),
  opted_in_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS foursoh_results (
  id SERIAL PRIMARY KEY,
  strava_athlete_id BIGINT REFERENCES foursoh_riders (strava_athlete_id) ON DELETE CASCADE,
  manual_rider_name TEXT,
  manual_division TEXT,
  stage_id INT NOT NULL REFERENCES foursoh_stages (id) ON DELETE CASCADE,
  elapsed_seconds INT NOT NULL,
  moving_seconds INT,
  climb_seconds INT,
  descent_seconds INT,
  strava_activity_id BIGINT,
  ridden_at TIMESTAMPTZ NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('strava', 'manual')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS foursoh_results_strava_stage_uidx
  ON foursoh_results (strava_athlete_id, stage_id)
  WHERE strava_athlete_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS foursoh_stages_season_idx ON foursoh_stages (season_key, start_date);

CREATE INDEX IF NOT EXISTS foursoh_results_stage_idx ON foursoh_results (stage_id);

ALTER TABLE foursoh_results ADD COLUMN IF NOT EXISTS climb_seconds INT;

ALTER TABLE foursoh_results ADD COLUMN IF NOT EXISTS descent_seconds INT;

INSERT INTO foursoh_stages (season_key, stage_key, label, start_date, end_date, segment_id, notes) VALUES
  ('2026-2027', 'autumn', 'Autumn', '2026-09-18'::date, '2026-09-21'::date, 7977451, NULL),
  ('2026-2027', 'winter', 'Winter', '2026-12-18'::date, '2026-12-21'::date, 7977451, NULL),
  ('2026-2027', 'spring', 'Spring', '2027-03-19'::date, '2027-03-22'::date, 7977451, NULL),
  ('2026-2027', 'summer', 'Summer', '2027-06-25'::date, '2027-06-28'::date, 7977451, NULL),
  ('2025-2026', 'autumn', 'Autumn', '2025-09-19'::date, '2025-09-22'::date, 7977451, NULL),
  ('2025-2026', 'winter', 'Winter', '2025-12-19'::date, '2025-12-22'::date, 7977451, NULL),
  ('2025-2026', 'spring', 'Spring', '2026-03-20'::date, '2026-03-23'::date, 7977451, NULL),
  ('2025-2026', 'summer', 'Summer', '2026-06-19'::date, '2026-06-22'::date, 7977451, NULL),
  ('2024-2025', 'autumn', 'Autumn', '2024-09-20'::date, '2024-09-23'::date, 7977451, NULL),
  ('2024-2025', 'winter', 'Winter', '2024-12-20'::date, '2024-12-23'::date, 7977451, NULL),
  ('2024-2025', 'spring', 'Spring', '2025-03-21'::date, '2025-03-24'::date, 7977451, NULL),
  ('2024-2025', 'summer', 'Summer', '2025-06-20'::date, '2025-06-23'::date, 7977451, NULL)
ON CONFLICT (season_key, stage_key) DO NOTHING;
