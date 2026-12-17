import { isDivision } from "@/lib/foursoh/divisions";
import { getSql, publishStravaResults, redactSecrets } from "@/lib/foursoh/db";
import { cleanDisplayName } from "@/lib/foursoh/format";
import { jsonError, jsonOk, readFourSohStravaSession } from "@/lib/foursoh/http";
import { selectedEfforts, verifyScanPayload } from "@/lib/foursoh/payload";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function stageIdsOf(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 32) return null;
  const ids: number[] = [];
  for (const item of value) {
    if (typeof item !== "number" || !Number.isSafeInteger(item) || item <= 0) return null;
    ids.push(item);
  }
  return [...new Set(ids)];
}

export async function POST(req: Request) {
  const session = await readFourSohStravaSession();
  if (!session || session.purpose !== "submit") {
    return jsonError(401, "strava_session_expired", "The Strava preview expired. Connect again.");
  }
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return jsonError(400, "bad_request", "The submission could not be read.");
  if (body.consent !== true) {
    return jsonError(400, "consent_required", "Check the box to publish on the public leaderboard.");
  }
  const displayName = cleanDisplayName(body.displayName);
  if (!displayName || !isDivision(body.division)) {
    return jsonError(400, "bad_request", "Add a display name and a division.");
  }
  const payload = verifyScanPayload(typeof body.token === "string" ? body.token : undefined, process.env.TRAINING_SESSION_SECRET);
  if (!payload || payload.athleteId !== session.athleteId) {
    return jsonError(400, "invalid_payload", "Those efforts could not be verified. Scan again.");
  }
  const stageIds = stageIdsOf(body.stageIds);
  const efforts = stageIds ? selectedEfforts(payload, stageIds) : [];
  if (!stageIds || efforts.length !== stageIds.length) {
    return jsonError(400, "bad_request", "Choose at least one verified effort.");
  }
  const sql = getSql();
  if (!sql) {
    return jsonError(503, "database_unconfigured", "The leaderboard database is not connected yet. Nothing was saved.");
  }
  try {
    const result = await publishStravaResults(sql, {
      athleteId: session.athleteId,
      displayName,
      division: body.division,
      efforts,
    });
    return jsonOk({ ok: true, published: result.published, keptFaster: result.keptFaster }, { clearStrava: true });
  } catch (err) {
    console.error("[4soh] submit", redactSecrets(err instanceof Error ? err.message : "submit_error"));
    return jsonError(500, "submit_failed", "The results could not be saved. You can try again before the preview expires.");
  }
}
