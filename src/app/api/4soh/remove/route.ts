import { deleteRider, getSql, redactSecrets } from "@/lib/foursoh/db";
import { jsonError, jsonOk, readFourSohStravaSession } from "@/lib/foursoh/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const session = await readFourSohStravaSession();
  if (!session || session.purpose !== "remove") {
    return jsonError(401, "strava_session_expired", "Verify with Strava again before removing results.");
  }
  const sql = getSql();
  if (!sql) {
    return jsonError(503, "database_unconfigured", "The leaderboard database is not connected yet. Nothing was removed.");
  }
  try {
    const removed = await deleteRider(sql, session.athleteId);
    return jsonOk({ ok: true, removed }, { clearStrava: true });
  } catch (err) {
    console.error("[4soh] remove", redactSecrets(err instanceof Error ? err.message : "remove_error"));
    return jsonError(500, "remove_failed", "The results could not be removed. Try again.");
  }
}
