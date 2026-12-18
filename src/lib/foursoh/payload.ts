import { createHmac, timingSafeEqual } from "crypto";
import { normalizeEnvValue } from "../trainingGate";

export const SCAN_PAYLOAD_TTL_MS = 15 * 60 * 1000;

/** Combined climb or descent time stays inside three days of segment time. */
export const AWARD_SECONDS_MAX = 86400 * 3;

export type SignedEffort = {
  stageId: number;
  elapsedSeconds: number;
  movingSeconds: number | null;
  stravaActivityId: number;
  riddenAt: string;
  climbSeconds: number | null;
  descentSeconds: number | null;
};

export type SignedScan = {
  athleteId: number;
  efforts: SignedEffort[];
  exp: number;
};

function hmac(body: string, secret: string): string {
  return createHmac("sha256", secret).update(body).digest("base64url");
}

function signaturesMatch(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function isAwardSeconds(value: unknown): value is number | null {
  if (value === null) return true;
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= AWARD_SECONDS_MAX;
}

function isEffort(value: unknown): value is SignedEffort {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<SignedEffort>;
  if (!isPositiveInt(row.stageId) || !isPositiveInt(row.elapsedSeconds) || !isPositiveInt(row.stravaActivityId)) {
    return false;
  }
  if (row.elapsedSeconds > 86400) return false;
  if (row.movingSeconds != null && (!isPositiveInt(row.movingSeconds) || row.movingSeconds > 86400)) return false;
  if (!isAwardSeconds(row.climbSeconds) || !isAwardSeconds(row.descentSeconds)) return false;
  if (typeof row.riddenAt !== "string" || Number.isNaN(Date.parse(row.riddenAt))) return false;
  return true;
}

export function signScanPayload(payload: SignedScan, secret: string | undefined, now = Date.now()): string {
  const raw = normalizeEnvValue(secret);
  if (raw.length < 32) throw new Error("missing_session_secret");
  const body: SignedScan = {
    athleteId: payload.athleteId,
    exp: payload.exp ?? now + SCAN_PAYLOAD_TTL_MS,
    efforts: payload.efforts.map((effort) => ({
      stageId: effort.stageId,
      elapsedSeconds: effort.elapsedSeconds,
      movingSeconds: effort.movingSeconds,
      stravaActivityId: effort.stravaActivityId,
      riddenAt: effort.riddenAt,
      climbSeconds: effort.climbSeconds ?? null,
      descentSeconds: effort.descentSeconds ?? null,
    })),
  };
  const encoded = Buffer.from(JSON.stringify(body)).toString("base64url");
  return `${encoded}.${hmac(encoded, raw)}`;
}

export function verifyScanPayload(token: string | undefined, secret: string | undefined, now = Date.now()): SignedScan | null {
  const raw = normalizeEnvValue(secret);
  if (!token || raw.length < 32) return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot !== token.lastIndexOf(".")) return null;
  const encoded = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  if (!signaturesMatch(signature, hmac(encoded, raw))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as Partial<SignedScan>;
    if (!isPositiveInt(parsed.athleteId) || typeof parsed.exp !== "number" || !Number.isFinite(parsed.exp)) return null;
    if (parsed.exp <= now) return null;
    if (!Array.isArray(parsed.efforts) || parsed.efforts.length === 0 || parsed.efforts.length > 32) return null;
    if (!parsed.efforts.every(isEffort)) return null;
    const stageIds = new Set<number>();
    for (const effort of parsed.efforts) {
      if (stageIds.has(effort.stageId)) return null;
      stageIds.add(effort.stageId);
    }
    return {
      athleteId: parsed.athleteId,
      exp: parsed.exp,
      efforts: parsed.efforts.map((effort) => ({
        stageId: effort.stageId,
        elapsedSeconds: effort.elapsedSeconds,
        movingSeconds: effort.movingSeconds ?? null,
        stravaActivityId: effort.stravaActivityId,
        riddenAt: effort.riddenAt,
        climbSeconds: effort.climbSeconds,
        descentSeconds: effort.descentSeconds,
      })),
    };
  } catch {
    return null;
  }
}

export function selectedEfforts(payload: SignedScan, stageIds: number[]): SignedEffort[] {
  const wanted = new Set(stageIds);
  return payload.efforts.filter((effort) => wanted.has(effort.stageId));
}
