import { stageSortIndex } from "./stages";

export const SERIES_STAGES_REQUIRED = 3;
export const ALL_FOUR_BONUS_SECONDS = 1200;

export type ScoreInput = {
  riderKey: string;
  displayName: string;
  division: string;
  stageKey: string;
  elapsedSeconds: number;
};

export type StageTime = {
  stageKey: string;
  elapsedSeconds: number;
};

export type Standing = {
  riderKey: string;
  displayName: string;
  division: string;
  times: StageTime[];
  stageCount: number;
  qualified: boolean;
  /** Sum of the fastest three when qualified. Sum of completed stages when still in progress. */
  countedSeconds: number;
  bonusSeconds: number;
  totalSeconds: number;
  allFour: boolean;
};

export type SeriesScore = {
  qualified: Standing[];
  inProgress: Standing[];
};

function positiveInt(value: number): boolean {
  return Number.isInteger(value) && value > 0;
}

/**
 * Overall series: 3 or more stages rank by the sum of the fastest 3.
 * Completing 4 or more subtracts 20 minutes (1200s) from that sum.
 * Riders with 1–2 stages stay in progress and are not given a series place.
 */
export function scoreSeries(rows: ScoreInput[]): SeriesScore {
  const riders = new Map<
    string,
    { displayName: string; division: string; times: Map<string, number> }
  >();

  for (const row of rows) {
    if (!row.riderKey || !positiveInt(row.elapsedSeconds)) continue;
    let rider = riders.get(row.riderKey);
    if (!rider) {
      rider = { displayName: row.displayName, division: row.division, times: new Map() };
      riders.set(row.riderKey, rider);
    }
    rider.displayName = row.displayName;
    rider.division = row.division;
    const previous = rider.times.get(row.stageKey);
    if (previous == null || row.elapsedSeconds < previous) {
      rider.times.set(row.stageKey, row.elapsedSeconds);
    }
  }

  const qualified: Standing[] = [];
  const inProgress: Standing[] = [];

  for (const [riderKey, rider] of riders) {
    const times = [...rider.times.entries()]
      .map(([stageKey, elapsedSeconds]) => ({ stageKey, elapsedSeconds }))
      .sort((a, b) => stageSortIndex(a.stageKey) - stageSortIndex(b.stageKey) || a.stageKey.localeCompare(b.stageKey));
    const fastest = [...times].sort((a, b) => a.elapsedSeconds - b.elapsedSeconds);
    const stageCount = fastest.length;
    if (stageCount === 0) continue;
    const qualifiedRider = stageCount >= SERIES_STAGES_REQUIRED;
    const allFour = stageCount >= 4;
    const countedSeconds = qualifiedRider
      ? fastest.slice(0, SERIES_STAGES_REQUIRED).reduce((sum, stage) => sum + stage.elapsedSeconds, 0)
      : fastest.reduce((sum, stage) => sum + stage.elapsedSeconds, 0);
    const bonusSeconds = qualifiedRider && allFour ? ALL_FOUR_BONUS_SECONDS : 0;
    const standing: Standing = {
      riderKey,
      displayName: rider.displayName,
      division: rider.division,
      times,
      stageCount,
      qualified: qualifiedRider,
      countedSeconds,
      bonusSeconds,
      totalSeconds: countedSeconds - bonusSeconds,
      allFour,
    };
    if (qualifiedRider) qualified.push(standing);
    else inProgress.push(standing);
  }

  qualified.sort(
    (a, b) => a.totalSeconds - b.totalSeconds || a.displayName.localeCompare(b.displayName) || a.riderKey.localeCompare(b.riderKey)
  );
  inProgress.sort(
    (a, b) =>
      b.stageCount - a.stageCount ||
      a.totalSeconds - b.totalSeconds ||
      a.displayName.localeCompare(b.displayName) ||
      a.riderKey.localeCompare(b.riderKey)
  );

  return { qualified, inProgress };
}

/** Qualified riders first (fastest series time), then 2-stage riders, then 1-stage riders. */
export function seriesStandings(scored: SeriesScore): Standing[] {
  return [...scored.qualified, ...scored.inProgress];
}

/** Re-submitting a stage keeps the faster elapsed time. */
export function resultWritePlan(existingSeconds: number | null, incomingSeconds: number): "insert" | "replace" | "keep" {
  if (existingSeconds == null) return "insert";
  if (incomingSeconds < existingSeconds) return "replace";
  return "keep";
}
