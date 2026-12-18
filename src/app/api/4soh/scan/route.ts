import { jsonError, jsonOk, readFourSohStravaSession } from "@/lib/foursoh/http";
import { ensureFourSohSchema, getSql, readBoard, readRiderByAthlete, redactSecrets } from "@/lib/foursoh/db";
import { scanStravaStages } from "@/lib/foursoh/scan";
import { parseScanScope, selectStagesForScan } from "@/lib/foursoh/scanScope";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function readOptionalJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (!text.trim()) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return {};
  }
}

export async function POST(request: Request) {
  const session = await readFourSohStravaSession();
  if (!session || session.purpose !== "submit") {
    return jsonError(401, "strava_session_expired", "The Strava preview expired. Connect again.");
  }
  const scope = parseScanScope(await readOptionalJson(request));
  const sql = getSql();
  if (!sql) {
    return jsonError(503, "database_unconfigured", "The leaderboard database is not connected yet. Nothing was saved.");
  }
  try {
    await ensureFourSohSchema(sql);
    const [board, rider] = await Promise.all([readBoard(sql), readRiderByAthlete(sql, session.athleteId)]);
    const isReturningRider = rider !== null;
    const selected = selectStagesForScan(board.stages, { scope, isReturningRider });
    const scanned = await scanStravaStages({
      accessToken: session.accessToken,
      athleteId: session.athleteId,
      stages: selected.stages,
      secret: process.env.TRAINING_SESSION_SECRET,
    });
    if (!scanned.ok) {
      return jsonError(scanned.status, scanned.error, scanned.message, {
        clearStrava: scanned.status === 401,
      });
    }
    return jsonOk({
      ...scanned.response,
      scanScope: selected.scanScope,
      isReturningRider,
      savedDisplayName: rider?.displayName ?? null,
      savedDivision: rider?.division ?? null,
    });
  } catch (err) {
    console.error("[4soh] scan", redactSecrets(err instanceof Error ? err.message : "scan_error"));
    return jsonError(500, "scan_failed", "The scan didn't finish. Nothing was saved.");
  }
}
