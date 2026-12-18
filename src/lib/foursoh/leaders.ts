import { divisionLabel, isDivision } from "./divisions";

export type LeaderCandidate = {
  riderKey: string;
  division: string;
  /**
   * False for overall-series riders who have not finished 3 stages.
   * Stage rows are ranked whenever they have a time in the current view.
   */
  ranked: boolean;
};

/**
 * Rider keys of the #1 ranked rider in each division present in `rows`.
 * `rows` must already be in the order the board displays them.
 * Unranked riders are skipped. A time tie keeps a single leader: the rider
 * the existing sort already placed first (display name, then rider key).
 * Divisions with no ranked rider are omitted.
 */
export function divisionLeaderKeys(rows: LeaderCandidate[]): Set<string> {
  const claimed = new Set<string>();
  const leaders = new Set<string>();
  for (const row of rows) {
    if (!row.ranked || !row.riderKey || !isDivision(row.division)) continue;
    if (claimed.has(row.division)) continue;
    claimed.add(row.division);
    leaders.add(row.riderKey);
  }
  return leaders;
}

export function divisionLeaderLabel(division: string): string {
  return `${divisionLabel(division)} leader`;
}
