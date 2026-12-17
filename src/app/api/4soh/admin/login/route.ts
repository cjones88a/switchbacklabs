import { adminLoginDecision } from "@/lib/foursoh/adminAuth";
import { adminCookieOptions, FOUR_SOH_ADMIN_COOKIE, sealAdminSession } from "@/lib/foursoh/adminSession";
import { jsonError, jsonOk } from "@/lib/foursoh/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { secret?: unknown } | null;
  const presented = typeof body?.secret === "string" ? body.secret : "";
  const decision = adminLoginDecision(process.env.FOUR_SOH_ADMIN_SECRET, presented);
  if (!decision.ok) {
    const message = decision.status === 503 ? "Admin login is not configured." : "That password did not match.";
    return jsonError(decision.status, decision.error, message);
  }
  let sealed: string;
  try {
    sealed = sealAdminSession(process.env.FOUR_SOH_ADMIN_SECRET);
  } catch {
    return jsonError(503, "admin_unconfigured", "Admin login is not configured.");
  }
  const response = jsonOk({ ok: true });
  response.cookies.set(FOUR_SOH_ADMIN_COOKIE, sealed, adminCookieOptions());
  return response;
}
