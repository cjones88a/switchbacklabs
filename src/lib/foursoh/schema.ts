import { DEFAULT_SEGMENT_ID, STAGE_SEEDS } from "./stages";

function sqlString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function stageSeedInsertStatement(): string {
  const rows = STAGE_SEEDS.map((stage) => {
    return `(${[
      sqlString(stage.seasonKey),
      sqlString(stage.stageKey),
      sqlString(stage.label),
      `${sqlString(stage.startDate)}::date`,
      `${sqlString(stage.endDate)}::date`,
      String(stage.segmentId),
      "NULL",
    ].join(", ")})`;
  });
  return `INSERT INTO foursoh_stages (season_key, stage_key, label, start_date, end_date, segment_id, notes) VALUES\n  ${rows.join(",\n  ")}\nON CONFLICT (season_key, stage_key) DO NOTHING`;
}

export function fourSohSchemaStatements(): string[] {
  return [
    `CREATE TABLE IF NOT EXISTS foursoh_stages (
  id SERIAL PRIMARY KEY,
  season_key TEXT NOT NULL,
  stage_key TEXT NOT NULL,
  label TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  segment_id BIGINT DEFAULT ${DEFAULT_SEGMENT_ID},
  notes TEXT,
  UNIQUE (season_key, stage_key)
)`,
    `CREATE TABLE IF NOT EXISTS foursoh_riders (
  strava_athlete_id BIGINT PRIMARY KEY,
  display_name TEXT NOT NULL,
  division TEXT NOT NULL CHECK (division IN ('mens', 'womens', 'junior', 'singlespeed')),
  opted_in_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
)`,
    `CREATE TABLE IF NOT EXISTS foursoh_results (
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
)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS foursoh_results_strava_stage_uidx
  ON foursoh_results (strava_athlete_id, stage_id)
  WHERE strava_athlete_id IS NOT NULL`,
    `CREATE INDEX IF NOT EXISTS foursoh_stages_season_idx ON foursoh_stages (season_key, start_date)`,
    `CREATE INDEX IF NOT EXISTS foursoh_results_stage_idx ON foursoh_results (stage_id)`,
    `ALTER TABLE foursoh_results ADD COLUMN IF NOT EXISTS climb_seconds INT`,
    `ALTER TABLE foursoh_results ADD COLUMN IF NOT EXISTS descent_seconds INT`,
    stageSeedInsertStatement(),
  ];
}

export function renderFourSohSchemaSql(): string {
  const header = [
    "-- Four Seasons of Horsetooth (4SOH) leaderboard schema.",
    "-- Idempotent: CREATE TABLE IF NOT EXISTS, ADD COLUMN IF NOT EXISTS, and ON CONFLICT DO NOTHING.",
    "-- Safe to run more than once. Existing stage dates and result rows are left as-is.",
    "-- Never store Strava OAuth access tokens or refresh tokens in this database.",
    "",
  ].join("\n");
  const body = fourSohSchemaStatements()
    .map((statement) => `${statement.trim()};`)
    .join("\n\n");
  return `${header}\n${body}\n`;
}
