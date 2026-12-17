import { parseManualResult } from "@/lib/foursoh/adminInput";
import { adminRequestDecision } from "@/lib/foursoh/adminSession";
import { deleteManualResult, getSql, insertManualResult, redactSecrets } from "@/lib/foursoh/db";
import { jsonError, jsonOk } from "@/lib/foursoh/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function guard() {
  const decision = await adminRequestDecision();
  if (decision.ok) return null;
  return jsonError(decision.status, decision.error, decision.message);
}

export async function POST(req: Request) {
  const denied = await guard();
  if (denied) return denied;
  const manual = parseManualResult(await req.json().catch(() => null));
  if (!manual) return jsonError(400, "bad_request", "Check the name, division, stage, date, and time.");
  const sql = getSql();
  if (!sql) return jsonError(503, "database_unconfigured", "The leaderboard database is not connected yet.");
  try {
    const id = await insertManualResult(sql, manual);
    if (!id) return jsonError(400, "bad_request", "That manual result could not be saved.");
    return jsonOk({ ok: true, id });
  } catch (err) {
    console.error("[4soh] admin result", redactSecrets(err instanceof Error ? err.message : "result_error"));
    return jsonError(500, "result_failed", "The manual result could not be saved.");
  }
}

export async function DELETE(req: Request) {
  const denied = await guard();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof body?.id === "number" && Number.isSafeInteger(body.id) && body.id > 0 ? body.id : null;
  if (!id) return jsonError(400, "bad_request", "Choose a manual result to delete.");
  const sql = getSql();
  if (!sql) return jsonError(503, "database_unconfigured", "The leaderboard database is not connected yet.");
  try {
    const deleted = await deleteManualResult(sql, id);
    if (!deleted) return jsonError(404, "not_found", "That manual result was not found.");
    return jsonOk({ ok: true });
  } catch (err) {
    console.error("[4soh] admin result", redactSecrets(err instanceof Error ? err.message : "result_error"));
    return jsonError(500, "result_failed", "The manual result could not be deleted.");
  }
}
