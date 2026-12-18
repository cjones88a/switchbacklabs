import { CLIMB_SEGMENT_IDS, DESCENT_SEGMENT_IDS } from "./stages";

export type EffortCandidate = {
  activityId: number;
  elapsedSeconds: number;
  movingSeconds: number | null;
  riddenAt: string;
  /** Sum of both climb segments on this activity, or null if either is missing. */
  climbSeconds: number | null;
  /** Sum of all three descent segments on this activity, or null if any is missing. */
  descentSeconds: number | null;
};

const IGNORED_SPORTS = new Set([
  "ebikeride",
  "emountainbikeride",
  "virtualride",
  "e-bikeride",
  "e-mountainbikeride",
]);

export function isIgnoredRide(activity: {
  private?: unknown;
  visibility?: unknown;
  type?: unknown;
  sport_type?: unknown;
}): boolean {
  if (activity.private === true) return true;
  if (typeof activity.visibility === "string" && activity.visibility.toLowerCase() === "only_me") return true;
  const type = typeof activity.type === "string" ? activity.type.toLowerCase() : "";
  const sport = typeof activity.sport_type === "string" ? activity.sport_type.toLowerCase() : "";
  return IGNORED_SPORTS.has(type) || IGNORED_SPORTS.has(sport);
}

export function pickFastest(efforts: EffortCandidate[]): EffortCandidate | null {
  let best: EffortCandidate | null = null;
  for (const effort of efforts) {
    if (!Number.isInteger(effort.elapsedSeconds) || effort.elapsedSeconds <= 0) continue;
    if (!best || effort.elapsedSeconds < best.elapsedSeconds) best = effort;
  }
  return best;
}

function asPositiveInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return value;
  if (typeof value === "string" && /^\d+$/.test(value)) {
    const parsed = Number(value);
    if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
  }
  return null;
}

function asNullableInt(value: unknown): number | null {
  if (value == null) return null;
  return asPositiveInt(value);
}

function segmentIdOf(effort: Record<string, unknown>): number | null {
  const segment = effort.segment;
  const segmentRecord = segment && typeof segment === "object" ? (segment as Record<string, unknown>) : null;
  return asPositiveInt(segmentRecord?.id);
}

/**
 * Sum the fastest elapsed_time for each segment id on this activity.
 * Returns null when any requested segment is missing. Does not call Strava.
 */
export function sameActivitySeconds(body: unknown, segmentIds: readonly number[]): number | null {
  if (!body || typeof body !== "object" || segmentIds.length === 0) return null;
  const record = body as Record<string, unknown>;
  const efforts = Array.isArray(record.segment_efforts) ? record.segment_efforts : [];
  const best = new Map<number, number>();
  for (const effort of efforts) {
    if (!effort || typeof effort !== "object") continue;
    const row = effort as Record<string, unknown>;
    const id = segmentIdOf(row);
    if (id == null || !segmentIds.includes(id)) continue;
    const elapsed = asPositiveInt(row.elapsed_time);
    if (elapsed == null) continue;
    const previous = best.get(id);
    if (previous == null || elapsed < previous) best.set(id, elapsed);
  }
  let sum = 0;
  for (const id of segmentIds) {
    const elapsed = best.get(id);
    if (elapsed == null) return null;
    sum += elapsed;
  }
  return sum;
}

/** Fastest effort on one activity whose segment id matches. Ignores private, e-bike, and virtual rides. */
export function fastestSegmentEffort(body: unknown, segmentId: number, activityId: number): EffortCandidate | null {
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  if (isIgnoredRide(record)) return null;
  const efforts = Array.isArray(record.segment_efforts) ? record.segment_efforts : [];
  const climbSeconds = sameActivitySeconds(record, CLIMB_SEGMENT_IDS);
  const descentSeconds = sameActivitySeconds(record, DESCENT_SEGMENT_IDS);
  const candidates: EffortCandidate[] = [];
  for (const effort of efforts) {
    if (!effort || typeof effort !== "object") continue;
    const row = effort as Record<string, unknown>;
    if (segmentIdOf(row) !== segmentId) continue;
    const elapsed = asPositiveInt(row.elapsed_time);
    if (elapsed == null) continue;
    const riddenAt = typeof row.start_date === "string" ? row.start_date : "";
    if (!riddenAt || Number.isNaN(Date.parse(riddenAt))) continue;
    candidates.push({
      activityId,
      elapsedSeconds: elapsed,
      movingSeconds: asNullableInt(row.moving_time),
      riddenAt,
      climbSeconds,
      descentSeconds,
    });
  }
  return pickFastest(candidates);
}
