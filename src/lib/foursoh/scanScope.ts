import { effectiveScanWindow } from "./denver";
import { pickDefaultSeason } from "./seasons";

export type ScanScopeRequest = "auto" | "current" | "all";
export type ScanScope = "current" | "all";

type StageWindow = { seasonKey: string; startDate: string; endDate: string };

export function parseScanScope(body: unknown): ScanScopeRequest {
  if (!body || typeof body !== "object") return "auto";
  const scope = (body as { scope?: unknown }).scope;
  if (scope === "auto" || scope === "current" || scope === "all") return scope;
  return "auto";
}

/**
 * New riders (and an explicit "all") scan every stage that has already started.
 * Returning riders on "auto", and anyone on "current", scan only the current season.
 * Stages that have not started are left out either way.
 */
export function selectStagesForScan<T extends StageWindow>(
  stages: readonly T[],
  options: { scope: ScanScopeRequest; isReturningRider: boolean; now?: Date }
): { stages: T[]; scanScope: ScanScope } {
  const now = options.now ?? new Date();
  const started = stages.filter((stage) => effectiveScanWindow(stage.startDate, stage.endDate, now) !== null);
  const scanScope: ScanScope =
    options.scope === "all" || (options.scope === "auto" && !options.isReturningRider) ? "all" : "current";
  if (scanScope === "all") return { stages: started, scanScope };
  const current = pickDefaultSeason([...stages], now);
  return { stages: started.filter((stage) => stage.seasonKey === current), scanScope };
}
