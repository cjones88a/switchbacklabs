import { activityStartsInWindow, effectiveScanWindow } from "./denver";
import { signScanPayload } from "./payload";
import { fastestSegmentEffort, isIgnoredRide, pickFastest, type EffortCandidate } from "./rides";
import type { ScanEffortView, ScanResponse, StageRow } from "./types";

const MAX_DETAILS_PER_STAGE = 25;
const MAX_PAGES = 5;

type FetchLike = typeof fetch;

export type ScanFailure = { ok: false; status: number; error: string; message: string };
export type ScanSuccess = { ok: true; response: ScanResponse };

function positiveInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return value;
  if (typeof value === "string" && /^\d+$/.test(value)) {
    const parsed = Number(value);
    if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
  }
  return null;
}

async function stravaGet(fetchImpl: FetchLike, token: string, path: string): Promise<{ ok: true; body: unknown } | { ok: false; status: number }> {
  try {
    const res = await fetchImpl(`https://www.strava.com/api/v3${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(20000),
      cache: "no-store",
    });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, body: await res.json() };
  } catch {
    return { ok: false, status: 504 };
  }
}

function failureForStatus(status: number): ScanFailure {
  if (status === 401) {
    return { ok: false, status: 401, error: "strava_unauthorized", message: "The Strava preview expired. Connect again." };
  }
  if (status === 429) {
    return { ok: false, status: 429, error: "strava_rate_limited", message: "Strava rate-limited this scan. Wait a few minutes and try again." };
  }
  return { ok: false, status: 502, error: "strava_unavailable", message: "Strava could not be read just now. Nothing was saved." };
}

async function listActivities(
  fetchImpl: FetchLike,
  token: string,
  after: number,
  before: number
): Promise<{ ok: true; activities: Record<string, unknown>[] } | ScanFailure> {
  const activities: Record<string, unknown>[] = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await stravaGet(
      fetchImpl,
      token,
      `/athlete/activities?after=${after}&before=${before}&page=${page}&per_page=100`
    );
    if (!result.ok) return failureForStatus(result.status);
    if (!Array.isArray(result.body)) {
      return { ok: false, status: 502, error: "strava_unavailable", message: "Strava returned an unexpected activity list. Nothing was saved." };
    }
    for (const item of result.body) {
      if (item && typeof item === "object") activities.push(item as Record<string, unknown>);
    }
    if (result.body.length < 100) break;
  }
  return { ok: true, activities };
}

function suggestedNameFromAthlete(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const row = body as Record<string, unknown>;
  const first = typeof row.firstname === "string" ? row.firstname : "";
  const last = typeof row.lastname === "string" ? row.lastname : "";
  return `${first} ${last}`.replace(/\s+/g, " ").trim().slice(0, 80);
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await fn(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

export async function scanStravaStages(input: {
  accessToken: string;
  athleteId: number;
  stages: StageRow[];
  secret: string | undefined;
  now?: Date;
  fetchImpl?: FetchLike;
}): Promise<ScanSuccess | ScanFailure> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const now = input.now ?? new Date();
  const athlete = await stravaGet(fetchImpl, input.accessToken, "/athlete");
  if (!athlete.ok) return failureForStatus(athlete.status);
  const suggestedName = suggestedNameFromAthlete(athlete.body);
  const views: ScanEffortView[] = [];
  let truncated = false;

  for (const stage of input.stages) {
    const window = effectiveScanWindow(stage.startDate, stage.endDate, now);
    if (!window || stage.segmentId <= 0) continue;
    const after = Math.floor(window.start.getTime() / 1000) - 1;
    const before = Math.floor(window.endExclusive.getTime() / 1000) + 1;
    const listed = await listActivities(fetchImpl, input.accessToken, after, before);
    if (!listed.ok) return listed;
    const candidates = listed.activities
      .map((activity) => {
        const id = positiveInt(activity.id);
        const startDate = typeof activity.start_date === "string" ? activity.start_date : "";
        if (!id || !startDate || isIgnoredRide(activity) || !activityStartsInWindow(startDate, window)) return null;
        return { id, startDate };
      })
      .filter((activity): activity is { id: number; startDate: string } => activity !== null);
    const limited = candidates.slice(0, MAX_DETAILS_PER_STAGE);
    if (candidates.length > limited.length) truncated = true;
    let unauthorized = false;
    const efforts = await mapLimit(limited, 4, async (activity) => {
      if (unauthorized) return null;
      const detail = await stravaGet(fetchImpl, input.accessToken, `/activities/${activity.id}?include_all_efforts=true`);
      if (!detail.ok) {
        if (detail.status === 401) unauthorized = true;
        return null;
      }
      return fastestSegmentEffort(detail.body, stage.segmentId, activity.id);
    });
    if (unauthorized) return failureForStatus(401);
    const fastest: EffortCandidate | null = pickFastest(efforts.filter((effort): effort is EffortCandidate => effort !== null));
    if (!fastest) continue;
    views.push({
      stageId: stage.id,
      seasonKey: stage.seasonKey,
      stageKey: stage.stageKey,
      label: stage.label,
      startDate: stage.startDate,
      endDate: stage.endDate,
      elapsedSeconds: fastest.elapsedSeconds,
      movingSeconds: fastest.movingSeconds,
      climbSeconds: fastest.climbSeconds,
      descentSeconds: fastest.descentSeconds,
      stravaActivityId: fastest.activityId,
      riddenAt: fastest.riddenAt,
    });
  }

  let token = "";
  if (views.length > 0) {
    try {
      token = signScanPayload(
        {
          athleteId: input.athleteId,
          exp: now.getTime() + 15 * 60 * 1000,
          efforts: views.map((effort) => ({
            stageId: effort.stageId,
            elapsedSeconds: effort.elapsedSeconds,
            movingSeconds: effort.movingSeconds,
            stravaActivityId: effort.stravaActivityId,
            riddenAt: effort.riddenAt,
            climbSeconds: effort.climbSeconds,
            descentSeconds: effort.descentSeconds,
          })),
        },
        input.secret,
        now.getTime()
      );
    } catch {
      return {
        ok: false,
        status: 503,
        error: "server_misconfigured",
        message: "Strava submit is not configured on the server yet.",
      };
    }
  }

  return { ok: true, response: { suggestedName, truncated, efforts: views, token } };
}
