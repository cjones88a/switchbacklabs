import { createHmac, timingSafeEqual } from "crypto";
import { isSafeNextPath, normalizeEnvValue, normalizeOAuthError, trainingErrorPath } from "../trainingGate";

export const TRAINING_STRAVA_SCOPE = "read,activity:read_all";
export const FOUR_SOH_STRAVA_SCOPE = "read,activity:read";

export type OAuthIntent = "training" | "4soh_submit" | "4soh_remove";

const STATE_TTL_MS = 60 * 60 * 1000;

export type ParsedOAuthState =
  | { kind: "legacy"; next?: string }
  | { kind: "signed"; intent: OAuthIntent; next?: string; ts: number };

function hmac(body: string, secret: string): string {
  return createHmac("sha256", secret).update(body).digest("base64url");
}

function signaturesMatch(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function isOAuthIntent(value: unknown): value is OAuthIntent {
  return value === "training" || value === "4soh_submit" || value === "4soh_remove";
}

export function scopeForIntent(intent: OAuthIntent): string {
  return intent === "training" ? TRAINING_STRAVA_SCOPE : FOUR_SOH_STRAVA_SCOPE;
}

export function signOAuthState(
  input: { intent: OAuthIntent; next?: string; ts?: number },
  secret: string | undefined
): string {
  const raw = normalizeEnvValue(secret);
  if (raw.length < 32) throw new Error("missing_session_secret");
  const payload = {
    v: 1 as const,
    intent: input.intent,
    next: input.next,
    ts: input.ts ?? Date.now(),
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${hmac(encoded, raw)}`;
}

function decodeJson(encoded: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Intent is only used to choose an error page. Authorization still requires a valid signature. */
export function peekOAuthIntent(state: string | null | undefined): OAuthIntent | null {
  if (!state) return null;
  const dot = state.indexOf(".");
  if (dot <= 0) return null;
  const parsed = decodeJson(state.slice(0, dot));
  return parsed && isOAuthIntent(parsed.intent) ? parsed.intent : null;
}

export function parseOAuthState(state: string | null | undefined, secret: string | undefined, now = Date.now()): ParsedOAuthState | null {
  if (!state) return null;
  const dot = state.indexOf(".");
  if (dot <= 0 || dot !== state.lastIndexOf(".")) {
    const legacy = decodeJson(state);
    if (!legacy) return null;
    const next = typeof legacy.next === "string" ? legacy.next : undefined;
    return { kind: "legacy", next };
  }
  const raw = normalizeEnvValue(secret);
  if (raw.length < 32) return null;
  const encoded = state.slice(0, dot);
  const signature = state.slice(dot + 1);
  if (!signaturesMatch(signature, hmac(encoded, raw))) return null;
  const parsed = decodeJson(encoded);
  if (!parsed || parsed.v !== 1 || !isOAuthIntent(parsed.intent) || typeof parsed.ts !== "number") return null;
  if (parsed.ts > now + 5 * 60 * 1000) return null;
  if (now - parsed.ts > STATE_TTL_MS) return null;
  const next = typeof parsed.next === "string" ? parsed.next : undefined;
  return { kind: "signed", intent: parsed.intent, next, ts: parsed.ts };
}

export function oauthErrorPath(state: string | null | undefined, code: string, missing?: string[]): string {
  const intent = peekOAuthIntent(state);
  if (intent === "4soh_submit" || intent === "4soh_remove") {
    return `/4soh?error=${normalizeOAuthError(code) ?? "missing_code"}`;
  }
  return trainingErrorPath(code, missing);
}

export function fourSohReturnPath(intent: "4soh_submit" | "4soh_remove", next: string | undefined): string {
  const params = new URLSearchParams();
  let path = "/4soh";
  if (next && isSafeNextPath(next)) {
    try {
      const url = new URL(next, "https://switchbacklabsco.com");
      if (url.pathname === "/4soh") {
        path = url.pathname;
        url.searchParams.forEach((value, key) => {
          if (key !== "flow" && key !== "connected" && key !== "error") params.set(key, value);
        });
      }
    } catch {
      path = "/4soh";
    }
  }
  params.set("flow", intent === "4soh_remove" ? "remove" : "submit");
  params.set("connected", "1");
  return `${path}?${params.toString()}`;
}
