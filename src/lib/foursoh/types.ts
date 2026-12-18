import type { Division } from "./divisions";
import type { ScanScope } from "./scanScope";

export type StageRow = {
  id: number;
  seasonKey: string;
  stageKey: string;
  label: string;
  startDate: string;
  endDate: string;
  segmentId: number;
  notes: string | null;
};

export type BoardResult = {
  resultId: number;
  riderKey: string;
  displayName: string;
  division: Division;
  seasonKey: string;
  stageKey: string;
  stageId: number;
  elapsedSeconds: number;
  climbSeconds: number | null;
  descentSeconds: number | null;
  riddenAt: string;
  stravaActivityId: number | null;
  source: "strava" | "manual";
};

export type BoardStatus = "ready" | "unconfigured" | "error";

export type PublicBoard = {
  status: BoardStatus;
  stages: StageRow[];
  results: BoardResult[];
  seasons: string[];
};

export type ScanEffortView = {
  stageId: number;
  seasonKey: string;
  stageKey: string;
  label: string;
  startDate: string;
  endDate: string;
  elapsedSeconds: number;
  movingSeconds: number | null;
  climbSeconds: number | null;
  descentSeconds: number | null;
  stravaActivityId: number;
  riddenAt: string;
};

export type ScanBody = {
  suggestedName: string;
  truncated: boolean;
  efforts: ScanEffortView[];
  token: string;
};

export type ScanResponse = ScanBody & {
  scanScope: ScanScope;
  isReturningRider: boolean;
  savedDisplayName: string | null;
  savedDivision: Division | null;
};
