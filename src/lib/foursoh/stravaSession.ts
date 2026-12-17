import { openJson, sealJson } from "./seal";

/** httpOnly cookie. Holds the Strava access token only for the scan and confirm step. */
export const FOUR_SOH_STRAVA_COOKIE = "foursoh_strava";

export const FOUR_SOH_STRAVA_TTL_MS = 15 * 60 * 1000;

export type FourSohPurpose = "submit" | "remove";

export type FourSohStravaSession = {
  purpose: FourSohPurpose;
  accessToken: string;
  athleteId: number;
  /** Strava access-token expiry, unix milliseconds. */
  expiresAt: number;
  /** Cookie expiry, unix milliseconds. Never longer than 15 minutes. */
  sealedUntil: number;
};

const SECRET_MIN = 32;

export function fourSohStravaCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: Math.floor(FOUR_SOH_STRAVA_TTL_MS / 1000),
  };
}

export function createFourSohStravaSession(
  input: {
    purpose: FourSohPurpose;
    accessToken: string;
    athleteId: number;
    expiresAt: number;
  },
  now = Date.now()
): FourSohStravaSession {
  return {
    purpose: input.purpose,
    accessToken: input.accessToken,
    athleteId: input.athleteId,
    expiresAt: input.expiresAt,
    sealedUntil: now + FOUR_SOH_STRAVA_TTL_MS,
  };
}

export function sealFourSohStravaSession(session: FourSohStravaSession, secret: string | undefined): string {
  return sealJson(session, secret, SECRET_MIN);
}

export function openFourSohStravaSession(
  token: string | undefined,
  secret: string | undefined,
  now = Date.now()
): FourSohStravaSession | null {
  const parsed = openJson(token, secret, SECRET_MIN);
  if (!parsed || typeof parsed !== "object") return null;
  const row = parsed as Partial<FourSohStravaSession>;
  if (row.purpose !== "submit" && row.purpose !== "remove") return null;
  if (typeof row.accessToken !== "string" || row.accessToken.length === 0) return null;
  if (typeof row.athleteId !== "number" || !Number.isSafeInteger(row.athleteId) || row.athleteId <= 0) return null;
  if (typeof row.expiresAt !== "number" || typeof row.sealedUntil !== "number") return null;
  if (row.sealedUntil <= now || row.expiresAt <= now) return null;
  if ("refreshToken" in row) return null;
  return {
    purpose: row.purpose,
    accessToken: row.accessToken,
    athleteId: row.athleteId,
    expiresAt: row.expiresAt,
    sealedUntil: row.sealedUntil,
  };
}
