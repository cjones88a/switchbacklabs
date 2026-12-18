import { activityStartsInWindow, effectiveScanWindow } from "./denver";
import { formatPublicRiderName } from "./format";
import { signScanPayload } from "./payload";
import { createLimiter } from "./pool";
import { fastestSegmentEffort, isIgnoredRide, pickFastest, type EffortCandidate } from "./rides";
import type { ScanBody, ScanEffortView, StageRow } from "./types";

const MAX_DETAILS_PER_STAGE = 25;
const MAX_PAGES = 5;
/** Shared cap for activity-window pages and per-activity segment fetches. */
const STRAVA_CONCURRENCY = 4;

type FetchLike = typeof fetch;

export type ScanFailure = { ok: false; status: number; error: string; message: string };
export type ScanSuccess = { ok: true; response: ScanBody };

type StravaResult = { ok: true; body: unknown } | { ok: false; status: number; halted?: boolean };

function positiveInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return value;
  if (typeof value === "string" && /^\d+$/.test(value)) {
    const parsed = Number(value);
    if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
  }
  return null;
}

async function stravaGet(fetchImpl: FetchLike, token: string, path: string): Promise<StravaResult> {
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

function suggestedNameFromAthlete(body: unknown): string {
  if (!body || typeof body !== "object") return "";
  const row = body as Record<string, unknown>;
  const first = typeof row.firstname === "string" ? row.firstname : "";
  const last = typeof row.lastname === "string" ? row.lastname : "";
  const full = `${first} ${last}`.replace(/\s+/g, " ").trim();
  return formatPublicRiderName(full).slice(0, 80);
}

type Listed = { ok: true; activities: Record<string, unknown>[] } | ScanFailure | { ok: false; halted: true };

type StageOutcome =
  | { kind: "view"; view: ScanEffortView; truncated: boolean }
  | { kind: "empty"; truncated: boolean }
  | { kind: "halted" };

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
  const limit = createLimiter(STRAVA_CONCURRENCY);
  const scanState: { halt: ScanFailure | null } = { halt: null };

  function note(failure: ScanFailure): ScanFailure {
    if (!scanState.halt) scanState.halt = failure;
    return scanState.halt;
  }

  async function get(path: string): Promise<StravaResult> {
    if (scanState.halt) return { ok: false, status: scanState.halt.status, halted: true };
    return limit(async () => {
      if (scanState.halt) return { ok: false, status: scanState.halt.status, halted: true };
      return stravaGet(fetchImpl, input.accessToken, path);
    });
  }

  async function listActivities(after: number, before: number): Promise<Listed> {
    const activities: Record<string, unknown>[] = [];
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      const result = await get(`/athlete/activities?after=${after}&before=${before}&page=${page}&per_page=100`);
      if (!result.ok) {
        if (result.halted) return { ok: false, halted: true };
        return note(failureForStatus(result.status));
      }
      if (!Array.isArray(result.body)) {
        return note({
          ok: false,
          status: 502,
          error: "strava_unavailable",
          message: "Strava returned an unexpected activity list. Nothing was saved.",
        });
      }
      for (const item of result.body) {
        if (item && typeof item === "object") activities.push(item as Record<string, unknown>);
      }
      if (result.body.length < 100) break;
    }
    return { ok: true, activities };
  }

  async function scanStage(stage: StageRow): Promise<StageOutcome> {
    const window = effectiveScanWindow(stage.startDate, stage.endDate, now);
    if (!window || stage.segmentId <= 0) return { kind: "empty", truncated: false };
    const after = Math.floor(window.start.getTime() / 1000) - 1;
    const before = Math.floor(window.endExclusive.getTime() / 1000) + 1;
    const listed = await listActivities(after, before);
    if (!listed.ok) return { kind: "halted" };
    const candidates = listed.activities
      .map((activity) => {
        const id = positiveInt(activity.id);
        const startDate = typeof activity.start_date === "string" ? activity.start_date : "";
        if (!id || !startDate || isIgnoredRide(activity) || !activityStartsInWindow(startDate, window)) return null;
        return { id, startDate };
      })
      .filter((activity): activity is { id: number; startDate: string } => activity !== null);
    const limited = candidates.slice(0, MAX_DETAILS_PER_STAGE);
    const truncated = candidates.length > limited.length;
    const efforts = await Promise.all(
      limited.map(async (activity) => {
        if (scanState.halt) return null;
        const detail = await get(`/activities/${activity.id}?include_all_efforts=true`);
        if (!detail.ok) {
          if (!detail.halted && (detail.status === 401 || detail.status === 429)) note(failureForStatus(detail.status));
          return null;
        }
        return fastestSegmentEffort(detail.body, stage.segmentId, activity.id);
      })
    );
    if (scanState.halt) return { kind: "halted" };
    const fastest: EffortCandidate | null = pickFastest(efforts.filter((effort): effort is EffortCandidate => effort !== null));
    if (!fastest) return { kind: "empty", truncated };
    return {
      kind: "view",
      truncated,
      view: {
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
      },
    };
  }

  const athletePromise = get("/athlete");
  const stagePromise = Promise.all(input.stages.map((stage) => scanStage(stage)));
  const [athlete, stageResults] = await Promise.all([athletePromise, stagePromise]);

  const halt = scanState.halt;
  const athleteHalted = !athlete.ok && athlete.halted === true;
  if (!athlete.ok && !athleteHalted && athlete.status === 401) return failureForStatus(401);
  if (halt && (halt.status === 401 || halt.status === 429)) return halt;
  if (!athlete.ok && !athleteHalted) return failureForStatus(athlete.status);
  if (halt) return halt;
  if (!athlete.ok) return failureForStatus(athlete.status);

  const views: ScanEffortView[] = [];
  let truncated = false;
  for (const outcome of stageResults) {
    if (outcome.kind === "halted") continue;
    if (outcome.truncated) truncated = true;
    if (outcome.kind === "view") views.push(outcome.view);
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

  return { ok: true, response: { suggestedName: suggestedNameFromAthlete(athlete.body), truncated, efforts: views, token } };
}
