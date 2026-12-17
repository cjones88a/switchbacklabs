import { parseNewStage, parseStageEdit } from "@/lib/foursoh/adminInput";
import { adminRequestDecision } from "@/lib/foursoh/adminSession";
import { getSql, insertStage, redactSecrets, updateStage } from "@/lib/foursoh/db";
import { jsonError, jsonOk } from "@/lib/foursoh/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function guard() {
  const decision = await adminRequestDecision();
  if (decision.ok) return null;
  return jsonError(decision.status, decision.error, decision.message);
}

function unconfigured() {
  return jsonError(503, "database_unconfigured", "The leaderboard database is not connected yet.");
}

export async function PATCH(req: Request) {
  const denied = await guard();
  if (denied) return denied;
  const edit = parseStageEdit(await req.json().catch(() => null));
  if (!edit) return jsonError(400, "bad_request", "Check the stage dates and segment id.");
  const sql = getSql();
  if (!sql) return unconfigured();
  try {
    const updated = await updateStage(sql, edit);
    if (!updated) return jsonError(404, "not_found", "That stage was not found.");
    return jsonOk({ ok: true });
  } catch (err) {
    console.error("[4soh] admin stage", redactSecrets(err instanceof Error ? err.message : "stage_error"));
    return jsonError(500, "stage_failed", "The stage could not be saved.");
  }
}

export async function POST(req: Request) {
  const denied = await guard();
  if (denied) return denied;
  const stage = parseNewStage(await req.json().catch(() => null));
  if (!stage) return jsonError(400, "bad_request", "Check the new stage. Season keys look like 2026-2027.");
  const sql = getSql();
  if (!sql) return unconfigured();
  try {
    const result = await insertStage(sql, stage);
    if (result === "exists") return jsonError(409, "stage_exists", "That season already has this stage. Edit it instead.");
    return jsonOk({ ok: true });
  } catch (err) {
    console.error("[4soh] admin stage", redactSecrets(err instanceof Error ? err.message : "stage_error"));
    return jsonError(500, "stage_failed", "The stage could not be added.");
  }
}
