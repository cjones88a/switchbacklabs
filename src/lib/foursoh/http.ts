import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { FOUR_SOH_STRAVA_COOKIE, fourSohStravaCookieOptions, openFourSohStravaSession, type FourSohStravaSession } from "./stravaSession";

export async function readFourSohStravaSession(): Promise<FourSohStravaSession | null> {
  const jar = await cookies();
  return openFourSohStravaSession(jar.get(FOUR_SOH_STRAVA_COOKIE)?.value, process.env.TRAINING_SESSION_SECRET);
}

export function jsonError(status: number, error: string, message: string, options?: { clearStrava?: boolean }) {
  const response = NextResponse.json({ error, message }, { status, headers: { "cache-control": "no-store" } });
  if (options?.clearStrava) {
    response.cookies.set(FOUR_SOH_STRAVA_COOKIE, "", { ...fourSohStravaCookieOptions(), maxAge: 0 });
  }
  return response;
}

export function jsonOk(body: unknown, options?: { clearStrava?: boolean }) {
  const response = NextResponse.json(body, { headers: { "cache-control": "no-store" } });
  if (options?.clearStrava) {
    response.cookies.set(FOUR_SOH_STRAVA_COOKIE, "", { ...fourSohStravaCookieOptions(), maxAge: 0 });
  }
  return response;
}
