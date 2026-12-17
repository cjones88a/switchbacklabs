import { effectiveScanWindow, isInstantInStageWindow } from "./denver";
import { SEASON_KEYS } from "./stages";

export function seasonList(stages: { seasonKey: string }[]): string[] {
  const keys = new Set<string>(SEASON_KEYS);
  for (const stage of stages) {
    if (stage.seasonKey) keys.add(stage.seasonKey);
  }
  return [...keys].sort((a, b) => b.localeCompare(a));
}

export function pickDefaultSeason(
  stages: { seasonKey: string; startDate: string; endDate: string }[],
  now = new Date()
): string {
  const keys = seasonList(stages);
  for (const key of keys) {
    const rows = stages.filter((stage) => stage.seasonKey === key);
    if (rows.some((stage) => isInstantInStageWindow(now, stage.startDate, stage.endDate))) return key;
  }
  const started = stages.filter((stage) => effectiveScanWindow(stage.startDate, stage.endDate, now));
  if (started.length) {
    return started.map((stage) => stage.seasonKey).sort((a, b) => b.localeCompare(a))[0];
  }
  const upcoming = [...stages].sort((a, b) => a.startDate.localeCompare(b.startDate));
  return upcoming[0]?.seasonKey ?? keys[0] ?? "2026-2027";
}
