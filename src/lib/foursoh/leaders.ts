import { divisionLabel, isDivision } from "./divisions";

export type LeaderCandidate = {
  riderKey: string;
  division: string;
};

export type BoardView = "overall" | "climb" | "descent";

/** Yellow is Overall. Polka dot is Climbing. Red is Descending. */
export type LeaderJersey = "yellow" | "polka" | "red";

export function jerseyForBoard(view: BoardView): LeaderJersey {
  if (view === "climb") return "polka";
  if (view === "descent") return "red";
  return "yellow";
}

/**
 * Rider keys of the #1 rider in each division present in `rows`.
 * `rows` must already be in the order the board displays them.
 * The first rider of a division is its leader, including a rider with
 * only 1 or 2 stages when nobody in that division is listed ahead of them.
 * A time tie keeps a single leader: the rider the existing sort placed first.
 * Unknown divisions are omitted.
 */
export function divisionLeaderKeys(rows: LeaderCandidate[]): Set<string> {
  const claimed = new Set<string>();
  const leaders = new Set<string>();
  for (const row of rows) {
    if (!row.riderKey || !isDivision(row.division)) continue;
    if (claimed.has(row.division)) continue;
    claimed.add(row.division);
    leaders.add(row.riderKey);
  }
  return leaders;
}

/**
 * Jersey for each division leader on a board view.
 * `rows` must already be in the order that view displays.
 * The same leader rule as Overall applies to Climbing and Descending:
 * the first rider in each division, including a 1- or 2-stage leader.
 */
export function assignLeaderJerseys(view: BoardView, rows: LeaderCandidate[]): Map<string, LeaderJersey> {
  const jersey = jerseyForBoard(view);
  const assigned = new Map<string, LeaderJersey>();
  for (const riderKey of divisionLeaderKeys(rows)) assigned.set(riderKey, jersey);
  return assigned;
}

export function divisionLeaderLabel(division: string): string {
  return `${divisionLabel(division)} leader`;
}

/**
 * Overall series place. Qualified riders keep their series place.
 * A division leader who still has 1–2 stages shows 1 instead of a dash.
 * Other in-progress riders stay unplaced.
 */
export function seriesRankNumeral(place: number | null, leader: boolean): string {
  if (place != null) return String(place);
  if (leader) return "1";
  return "–";
}
