import { createHash } from "crypto";
import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { isDivision, type Division } from "./divisions";
import { denverNoonUtc } from "./denver";
import { fourSohSchemaStatements } from "./schema";
import { seasonList } from "./seasons";
import { BOARD_SQL, UPSERT_RIDER_SQL, UPSERT_STRAVA_RESULT_SQL } from "./sql";
import { DEFAULT_SEGMENT_ID, STAGE_SEEDS } from "./stages";
import type { SignedEffort } from "./payload";
import type { BoardResult, PublicBoard, StageRow } from "./types";
import { normalizeEnvValue } from "../trainingGate";

export type Sql = NeonQueryFunction<false, false>;

let cachedUrl: string | null = null;
let cachedSql: Sql | null = null;
let schemaReady: Promise<void> | null = null;

export function redactSecrets(message: string): string {
  return message
    .replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted]")
    .replace(/Bearer\s+\S+/gi, "Bearer [redacted]");
}

export function databaseUrl(): string | null {
  const url = normalizeEnvValue(process.env.DATABASE_URL);
  return url || null;
}

export function getSql(): Sql | null {
  const url = databaseUrl();
  if (!url) return null;
  if (cachedSql && cachedUrl === url) return cachedSql;
  cachedUrl = url;
  cachedSql = neon(url);
  return cachedSql;
}

export async function ensureFourSohSchema(sql: Sql): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      for (const statement of fourSohSchemaStatements()) {
        await sql.query(statement);
      }
    })().catch((err: unknown) => {
      schemaReady = null;
      throw err;
    });
  }
  return schemaReady;
}

function seedStages(): StageRow[] {
  return STAGE_SEEDS.map((stage, index) => ({
    id: -(index + 1),
    seasonKey: stage.seasonKey,
    stageKey: stage.stageKey,
    label: stage.label,
    startDate: stage.startDate,
    endDate: stage.endDate,
    segmentId: stage.segmentId,
    notes: null,
  }));
}

function emptyBoard(status: PublicBoard["status"]): PublicBoard {
  const stages = seedStages();
  return { status, stages, results: [], seasons: seasonList(stages) };
}

function asInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value)) return value;
  if (typeof value === "string" && /^-?\d+$/.test(value)) {
    const parsed = Number(value);
    if (Number.isSafeInteger(parsed)) return parsed;
  }
  return null;
}

function asAwardSeconds(value: unknown): number | null {
  const parsed = asInt(value);
  if (parsed == null || parsed <= 0) return null;
  return parsed;
}

function asText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text ? text : null;
}

function asDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  return match ? match[1] : null;
}

function asIso(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  if (typeof value === "string") {
    const time = Date.parse(value);
    if (!Number.isNaN(time)) return new Date(time).toISOString();
  }
  return null;
}

function rowsOf(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.filter((row): row is Record<string, unknown> => !!row && typeof row === "object" && !Array.isArray(row));
}

function stravaRiderKey(athleteId: number): string {
  return `s_${createHash("sha256").update(`4soh-rider:${athleteId}`).digest("hex").slice(0, 20)}`;
}

function manualRiderKey(name: string, division: string): string {
  return `m_${division}:${name.trim().toLowerCase().replace(/\s+/g, " ")}`;
}

export async function readBoard(sql: Sql): Promise<{ stages: StageRow[]; results: BoardResult[] }> {
  const rows = rowsOf(await sql.query(BOARD_SQL));
  const stageMap = new Map<number, StageRow>();
  const results: BoardResult[] = [];
  for (const row of rows) {
    const id = asInt(row.stage_id);
    if (id == null) continue;
    if (!stageMap.has(id)) {
      stageMap.set(id, {
        id,
        seasonKey: asText(row.season_key) ?? "",
        stageKey: asText(row.stage_key) ?? "",
        label: asText(row.label) ?? "Stage",
        startDate: asDate(row.start_date) ?? "",
        endDate: asDate(row.end_date) ?? "",
        segmentId: asInt(row.segment_id) ?? DEFAULT_SEGMENT_ID,
        notes: asText(row.notes),
      });
    }
    const resultId = asInt(row.result_id);
    if (resultId == null) continue;
    const source = row.source === "strava" || row.source === "manual" ? row.source : null;
    const elapsed = asInt(row.elapsed_seconds);
    const riddenAt = asIso(row.ridden_at);
    if (!source || elapsed == null || elapsed <= 0 || !riddenAt) continue;
    const stage = stageMap.get(id);
    if (!stage) continue;
    const climbSeconds = asAwardSeconds(row.climb_seconds);
    const descentSeconds = asAwardSeconds(row.descent_seconds);
    if (source === "strava") {
      const athleteId = asInt(row.strava_athlete_id);
      const name = asText(row.display_name);
      if (athleteId == null || athleteId <= 0 || !name || !isDivision(row.rider_division)) continue;
      results.push({
        resultId,
        riderKey: stravaRiderKey(athleteId),
        displayName: name,
        division: row.rider_division,
        seasonKey: stage.seasonKey,
        stageKey: stage.stageKey,
        stageId: id,
        elapsedSeconds: elapsed,
        climbSeconds,
        descentSeconds,
        riddenAt,
        stravaActivityId: asInt(row.strava_activity_id),
        source,
      });
      continue;
    }
    const name = asText(row.manual_rider_name);
    if (!name || !isDivision(row.manual_division)) continue;
    results.push({
      resultId,
      riderKey: manualRiderKey(name, row.manual_division),
      displayName: name,
      division: row.manual_division,
      seasonKey: stage.seasonKey,
      stageKey: stage.stageKey,
      stageId: id,
      elapsedSeconds: elapsed,
      climbSeconds,
      descentSeconds,
      riddenAt,
      stravaActivityId: asInt(row.strava_activity_id),
      source,
    });
  }
  const stages = [...stageMap.values()].sort((a, b) => a.startDate.localeCompare(b.startDate) || a.id - b.id);
  return { stages, results };
}

export async function loadPublicBoard(): Promise<PublicBoard> {
  const fallback = emptyBoard("unconfigured");
  let sql: Sql | null;
  try {
    sql = getSql();
  } catch (err) {
    console.error("[4soh]", redactSecrets(err instanceof Error ? err.message : "db_error"));
    return emptyBoard("error");
  }
  if (!sql) return fallback;
  try {
    await ensureFourSohSchema(sql);
    const loaded = await readBoard(sql);
    return {
      status: "ready",
      stages: loaded.stages,
      results: loaded.results,
      seasons: seasonList(loaded.stages),
    };
  } catch (err) {
    console.error("[4soh]", redactSecrets(err instanceof Error ? err.message : "db_error"));
    return emptyBoard("error");
  }
}

export async function publishStravaResults(
  sql: Sql,
  input: { athleteId: number; displayName: string; division: Division; efforts: SignedEffort[] }
): Promise<{ published: number; keptFaster: number }> {
  await ensureFourSohSchema(sql);
  await sql.query(UPSERT_RIDER_SQL, [input.athleteId, input.displayName, input.division]);
  let published = 0;
  let keptFaster = 0;
  for (const effort of input.efforts) {
    const returned = rowsOf(
      await sql.query(UPSERT_STRAVA_RESULT_SQL, [
        input.athleteId,
        effort.stageId,
        effort.elapsedSeconds,
        effort.movingSeconds,
        effort.stravaActivityId,
        effort.riddenAt,
        effort.climbSeconds,
        effort.descentSeconds,
      ])
    );
    if (returned.length === 0) keptFaster += 1;
    else published += 1;
  }
  return { published, keptFaster };
}

export type StoredRider = {
  displayName: string | null;
  division: Division | null;
};

export async function readRiderByAthlete(sql: Sql, athleteId: number): Promise<StoredRider | null> {
  if (!Number.isSafeInteger(athleteId) || athleteId <= 0) return null;
  const rows = rowsOf(
    await sql.query(`SELECT display_name, division FROM foursoh_riders WHERE strava_athlete_id = $1`, [athleteId])
  );
  if (rows.length === 0) return null;
  return {
    displayName: asText(rows[0].display_name),
    division: isDivision(rows[0].division) ? rows[0].division : null,
  };
}

export async function deleteRider(sql: Sql, athleteId: number): Promise<boolean> {
  await ensureFourSohSchema(sql);
  const rows = rowsOf(
    await sql.query(`DELETE FROM foursoh_riders WHERE strava_athlete_id = $1 RETURNING strava_athlete_id`, [athleteId])
  );
  return rows.length > 0;
}

export async function updateStage(
  sql: Sql,
  input: { id: number; startDate: string; endDate: string; segmentId: number; notes: string | null }
): Promise<boolean> {
  await ensureFourSohSchema(sql);
  const rows = rowsOf(
    await sql.query(
      `UPDATE foursoh_stages
       SET start_date = $1::date, end_date = $2::date, segment_id = $3, notes = $4
       WHERE id = $5
       RETURNING id`,
      [input.startDate, input.endDate, input.segmentId, input.notes, input.id]
    )
  );
  return rows.length > 0;
}

export async function insertStage(
  sql: Sql,
  input: {
    seasonKey: string;
    stageKey: string;
    label: string;
    startDate: string;
    endDate: string;
    segmentId: number;
    notes: string | null;
  }
): Promise<"created" | "exists"> {
  await ensureFourSohSchema(sql);
  const rows = rowsOf(
    await sql.query(
      `INSERT INTO foursoh_stages (season_key, stage_key, label, start_date, end_date, segment_id, notes)
       VALUES ($1, $2, $3, $4::date, $5::date, $6, $7)
       ON CONFLICT (season_key, stage_key) DO NOTHING
       RETURNING id`,
      [input.seasonKey, input.stageKey, input.label, input.startDate, input.endDate, input.segmentId, input.notes]
    )
  );
  return rows.length > 0 ? "created" : "exists";
}

export async function insertManualResult(
  sql: Sql,
  input: {
    riderName: string;
    division: Division;
    stageId: number;
    elapsedSeconds: number;
    movingSeconds: number | null;
    riddenOn: string;
    stravaActivityId: number | null;
  }
): Promise<number | null> {
  await ensureFourSohSchema(sql);
  const riddenAt = denverNoonUtc(input.riddenOn);
  if (!riddenAt) return null;
  const rows = rowsOf(
    await sql.query(
      `INSERT INTO foursoh_results (
         strava_athlete_id, manual_rider_name, manual_division, stage_id,
         elapsed_seconds, moving_seconds, strava_activity_id, ridden_at, source
       ) VALUES (
         NULL, $1, $2, $3, $4, $5, $6, $7::timestamptz, 'manual'
       )
       RETURNING id`,
      [
        input.riderName,
        input.division,
        input.stageId,
        input.elapsedSeconds,
        input.movingSeconds,
        input.stravaActivityId,
        riddenAt.toISOString(),
      ]
    )
  );
  return asInt(rows[0]?.id);
}

export async function deleteManualResult(sql: Sql, id: number): Promise<boolean> {
  await ensureFourSohSchema(sql);
  const rows = rowsOf(
    await sql.query(`DELETE FROM foursoh_results WHERE id = $1 AND source = 'manual' RETURNING id`, [id])
  );
  return rows.length > 0;
}
