/** Parameterized writes. Strava tokens are never part of these statements. */

export const UPSERT_RIDER_SQL = `
INSERT INTO foursoh_riders (strava_athlete_id, display_name, division)
VALUES ($1, $2, $3)
ON CONFLICT (strava_athlete_id) DO UPDATE
SET display_name = EXCLUDED.display_name,
    division = EXCLUDED.division,
    updated_at = NOW()
`;

export const UPSERT_STRAVA_RESULT_SQL = `
INSERT INTO foursoh_results (
  strava_athlete_id, manual_rider_name, manual_division, stage_id,
  elapsed_seconds, moving_seconds, strava_activity_id, ridden_at, source
) VALUES (
  $1, NULL, NULL, $2,
  $3, $4, $5, $6::timestamptz, 'strava'
)
ON CONFLICT (strava_athlete_id, stage_id) WHERE strava_athlete_id IS NOT NULL
DO UPDATE SET
  elapsed_seconds = EXCLUDED.elapsed_seconds,
  moving_seconds = EXCLUDED.moving_seconds,
  strava_activity_id = EXCLUDED.strava_activity_id,
  ridden_at = EXCLUDED.ridden_at,
  source = 'strava',
  manual_rider_name = NULL,
  manual_division = NULL,
  updated_at = NOW()
WHERE foursoh_results.elapsed_seconds > EXCLUDED.elapsed_seconds
RETURNING stage_id, elapsed_seconds, strava_activity_id
`;

export const BOARD_SQL = `
SELECT
  s.id AS stage_id,
  s.season_key,
  s.stage_key,
  s.label,
  s.start_date::text AS start_date,
  s.end_date::text AS end_date,
  s.segment_id::text AS segment_id,
  s.notes,
  res.id AS result_id,
  res.strava_athlete_id::text AS strava_athlete_id,
  res.manual_rider_name,
  res.manual_division,
  res.elapsed_seconds,
  res.strava_activity_id::text AS strava_activity_id,
  res.ridden_at AS ridden_at,
  res.source,
  r.display_name,
  r.division AS rider_division
FROM foursoh_stages s
LEFT JOIN foursoh_results res ON res.stage_id = s.id
LEFT JOIN foursoh_riders r ON r.strava_athlete_id = res.strava_athlete_id
ORDER BY s.start_date, s.id, res.elapsed_seconds
`;
