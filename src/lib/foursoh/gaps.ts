import { formatClock } from "./format";

export type GapStanding = {
  totalSeconds: number;
  stageCount: number;
  qualified: boolean;
};

/** `+M:SS` under an hour, `+H:MM:SS` otherwise. Matches the clock used for results. */
export function formatGap(seconds: number): string {
  return `+${formatClock(seconds)}`;
}

/**
 * Seconds behind the fastest rider on a single stage (overall, climb, or descent).
 * Omitted when the rider is not slower than that leader.
 */
export function gapBehindStageLeader(riderSeconds: number, leaderSeconds: number): number | null {
  const gap = riderSeconds - leaderSeconds;
  return gap > 0 ? gap : null;
}

/**
 * Seconds behind the #1 rider in an Overall / Climbing / Descending series view.
 * Qualified leaders are only compared with other 3+ stage riders, because a
 * partial total can be smaller without being faster. An unqualified leader is
 * only compared with riders who have the same stage count.
 */
export function gapBehindSeriesLeader(rider: GapStanding, leader: GapStanding): number | null {
  const comparable = leader.qualified ? rider.qualified : rider.stageCount === leader.stageCount;
  if (!comparable) return null;
  const gap = rider.totalSeconds - leader.totalSeconds;
  return gap > 0 ? gap : null;
}
