export const DEFAULT_SEGMENT_ID = 7977451;

export const SEGMENT_URL = "https://www.strava.com/segments/7977451";

export const SEASON_KEYS = ["2026-2027", "2025-2026", "2024-2025"] as const;

export type SeasonKey = (typeof SEASON_KEYS)[number];

export const STAGE_ORDER = ["autumn", "winter", "spring", "summer"] as const;

export type StageKey = (typeof STAGE_ORDER)[number];

export type StageSeed = {
  seasonKey: SeasonKey;
  stageKey: StageKey;
  label: string;
  startDate: string;
  endDate: string;
  segmentId: number;
};

/**
 * Friday–Monday closest to each solstice or equinox, America/Denver calendar dates.
 * The database seed uses this list. Re-running it does not overwrite admin edits.
 */
export const STAGE_SEEDS: readonly StageSeed[] = [
  { seasonKey: "2026-2027", stageKey: "autumn", label: "Autumn", startDate: "2026-09-18", endDate: "2026-09-21", segmentId: DEFAULT_SEGMENT_ID },
  { seasonKey: "2026-2027", stageKey: "winter", label: "Winter", startDate: "2026-12-18", endDate: "2026-12-21", segmentId: DEFAULT_SEGMENT_ID },
  { seasonKey: "2026-2027", stageKey: "spring", label: "Spring", startDate: "2027-03-19", endDate: "2027-03-22", segmentId: DEFAULT_SEGMENT_ID },
  { seasonKey: "2026-2027", stageKey: "summer", label: "Summer", startDate: "2027-06-25", endDate: "2027-06-28", segmentId: DEFAULT_SEGMENT_ID },
  { seasonKey: "2025-2026", stageKey: "autumn", label: "Autumn", startDate: "2025-09-19", endDate: "2025-09-22", segmentId: DEFAULT_SEGMENT_ID },
  { seasonKey: "2025-2026", stageKey: "winter", label: "Winter", startDate: "2025-12-19", endDate: "2025-12-22", segmentId: DEFAULT_SEGMENT_ID },
  { seasonKey: "2025-2026", stageKey: "spring", label: "Spring", startDate: "2026-03-20", endDate: "2026-03-23", segmentId: DEFAULT_SEGMENT_ID },
  { seasonKey: "2025-2026", stageKey: "summer", label: "Summer", startDate: "2026-06-19", endDate: "2026-06-22", segmentId: DEFAULT_SEGMENT_ID },
  { seasonKey: "2024-2025", stageKey: "autumn", label: "Autumn", startDate: "2024-09-20", endDate: "2024-09-23", segmentId: DEFAULT_SEGMENT_ID },
  { seasonKey: "2024-2025", stageKey: "winter", label: "Winter", startDate: "2024-12-20", endDate: "2024-12-23", segmentId: DEFAULT_SEGMENT_ID },
  { seasonKey: "2024-2025", stageKey: "spring", label: "Spring", startDate: "2025-03-21", endDate: "2025-03-24", segmentId: DEFAULT_SEGMENT_ID },
  { seasonKey: "2024-2025", stageKey: "summer", label: "Summer", startDate: "2025-06-20", endDate: "2025-06-23", segmentId: DEFAULT_SEGMENT_ID },
];

export function isSeasonKey(value: unknown): value is SeasonKey {
  return typeof value === "string" && (SEASON_KEYS as readonly string[]).includes(value);
}

export function stageSortIndex(stageKey: string): number {
  const index = (STAGE_ORDER as readonly string[]).indexOf(stageKey);
  return index === -1 ? STAGE_ORDER.length : index;
}
