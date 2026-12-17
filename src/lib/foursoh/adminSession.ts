import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { adminAccessDecision, type AdminAccessDecision } from "./adminAuth";
import { openJson, sealJson } from "./seal";

export const FOUR_SOH_ADMIN_COOKIE = "foursoh_admin";

export const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;

type AdminSession = { role: "admin"; sealedUntil: number };

export function adminCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: Math.floor(ADMIN_SESSION_TTL_MS / 1000),
  };
}

export function sealAdminSession(secret: string | undefined, now = Date.now()): string {
  const session: AdminSession = { role: "admin", sealedUntil: now + ADMIN_SESSION_TTL_MS };
  return sealJson(session, secret, 1);
}

export function openAdminSession(token: string | undefined, secret: string | undefined, now = Date.now()): boolean {
  const parsed = openJson(token, secret, 1);
  if (!parsed || typeof parsed !== "object") return false;
  const row = parsed as Partial<AdminSession>;
  return row.role === "admin" && typeof row.sealedUntil === "number" && row.sealedUntil > now;
}

export async function adminRequestDecision(now = Date.now()): Promise<AdminAccessDecision> {
  const secret = process.env.FOUR_SOH_ADMIN_SECRET;
  const jar = await cookies();
  const sessionOk = openAdminSession(jar.get(FOUR_SOH_ADMIN_COOKIE)?.value, secret, now);
  return adminAccessDecision({ configuredSecret: secret, sessionOk });
}

export function clearAdminCookie(response: NextResponse) {
  response.cookies.set(FOUR_SOH_ADMIN_COOKIE, "", { ...adminCookieOptions(), maxAge: 0 });
}
