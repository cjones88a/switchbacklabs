import { jsonError, jsonOk, readFourSohStravaSession } from "@/lib/foursoh/http";
import { ensureFourSohSchema, getSql, readBoard, redactSecrets } from "@/lib/foursoh/db";
import { scanStravaStages } from "@/lib/foursoh/scan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const session = await readFourSohStravaSession();
  if (!session || session.purpose !== "submit") {
    return jsonError(401, "strava_session_expired", "The Strava preview expired. Connect again.");
  }
  const sql = getSql();
  if (!sql) {
    return jsonError(503, "database_unconfigured", "The leaderboard database is not connected yet. Nothing was saved.");
  }
  try {
    await ensureFourSohSchema(sql);
    const board = await readBoard(sql);
    const scanned = await scanStravaStages({
      accessToken: session.accessToken,
      athleteId: session.athleteId,
      stages: board.stages,
      secret: process.env.TRAINING_SESSION_SECRET,
    });
    if (!scanned.ok) {
      return jsonError(scanned.status, scanned.error, scanned.message, {
        clearStrava: scanned.status === 401,
      });
    }
    return jsonOk(scanned.response);
  } catch (err) {
    console.error("[4soh] scan", redactSecrets(err instanceof Error ? err.message : "scan_error"));
    return jsonError(500, "scan_failed", "The scan didn't finish. Nothing was saved.");
  }
}
