import { isDivision, type Division } from "./divisions";
import { parseYmd } from "./denver";
import { cleanDisplayName, parseElapsed } from "./format";
import { DEFAULT_SEGMENT_ID } from "./stages";

function record(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function ymd(value: unknown): string | null {
  return typeof value === "string" && parseYmd(value) ? value : null;
}

function positiveId(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return value;
  if (typeof value === "string" && /^\d+$/.test(value)) {
    const parsed = Number(value);
    if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
  }
  return null;
}

function notesOf(value: unknown): string | null | undefined {
  if (value == null) return null;
  if (typeof value !== "string") return undefined;
  const notes = value.replace(/[\u0000-\u001F\u007F]/g, "").trim();
  if (notes.length > 500) return undefined;
  return notes || null;
}

export type StageEdit = {
  id: number;
  startDate: string;
  endDate: string;
  segmentId: number;
  notes: string | null;
};

export function parseStageEdit(value: unknown): StageEdit | null {
  const body = record(value);
  if (!body) return null;
  const id = positiveId(body.id);
  const startDate = ymd(body.startDate);
  const endDate = ymd(body.endDate);
  const segmentId = body.segmentId == null || body.segmentId === "" ? DEFAULT_SEGMENT_ID : positiveId(body.segmentId);
  const notes = notesOf(body.notes);
  if (!id || !startDate || !endDate || !segmentId || notes === undefined) return null;
  if (endDate < startDate) return null;
  return { id, startDate, endDate, segmentId, notes };
}

export type NewStage = {
  seasonKey: string;
  stageKey: string;
  label: string;
  startDate: string;
  endDate: string;
  segmentId: number;
  notes: string | null;
};

export function parseNewStage(value: unknown): NewStage | null {
  const body = record(value);
  if (!body) return null;
  const seasonKey = typeof body.seasonKey === "string" ? body.seasonKey.trim() : "";
  const stageKey = typeof body.stageKey === "string" ? body.stageKey.trim().toLowerCase() : "";
  const label = typeof body.label === "string" ? body.label.replace(/[\u0000-\u001F\u007F]/g, "").trim() : "";
  const startDate = ymd(body.startDate);
  const endDate = ymd(body.endDate);
  const segmentId = body.segmentId == null || body.segmentId === "" ? DEFAULT_SEGMENT_ID : positiveId(body.segmentId);
  const notes = notesOf(body.notes);
  if (!/^\d{4}-\d{4}$/.test(seasonKey)) return null;
  const [startYear, endYear] = seasonKey.split("-").map(Number);
  if (endYear !== startYear + 1) return null;
  if (!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(stageKey)) return null;
  if (label.length < 1 || label.length > 40) return null;
  if (!startDate || !endDate || !segmentId || notes === undefined) return null;
  if (endDate < startDate) return null;
  return { seasonKey, stageKey, label, startDate, endDate, segmentId, notes };
}

export type ManualResultInput = {
  riderName: string;
  division: Division;
  stageId: number;
  elapsedSeconds: number;
  movingSeconds: number | null;
  riddenOn: string;
  stravaActivityId: number | null;
};

export function parseManualResult(value: unknown): ManualResultInput | null {
  const body = record(value);
  if (!body) return null;
  const riderName = cleanDisplayName(body.riderName);
  if (!riderName || !isDivision(body.division)) return null;
  const stageId = positiveId(body.stageId);
  const elapsedSeconds = typeof body.elapsed === "string" ? parseElapsed(body.elapsed) : positiveId(body.elapsed);
  if (!stageId || !elapsedSeconds || elapsedSeconds > 86400) return null;
  const riddenOn = ymd(body.riddenOn);
  if (!riddenOn) return null;
  let movingSeconds: number | null = null;
  if (typeof body.moving === "string" && body.moving.trim()) {
    movingSeconds = parseElapsed(body.moving);
    if (!movingSeconds) return null;
  }
  let stravaActivityId: number | null = null;
  if (body.stravaActivityId != null && body.stravaActivityId !== "") {
    stravaActivityId = positiveId(body.stravaActivityId);
    if (!stravaActivityId) return null;
  }
  return {
    riderName,
    division: body.division,
    stageId,
    elapsedSeconds,
    movingSeconds,
    riddenOn,
    stravaActivityId,
  };
}

export function safeSeasonKey(value: string | null | undefined): string | null {
  if (!value || !/^\d{4}-\d{4}$/.test(value)) return null;
  return value;
}
