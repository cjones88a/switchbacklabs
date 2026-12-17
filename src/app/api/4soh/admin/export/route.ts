import { NextResponse } from "next/server";
import { safeSeasonKey } from "@/lib/foursoh/adminInput";
import { adminRequestDecision } from "@/lib/foursoh/adminSession";
import { leaderboardCsv } from "@/lib/foursoh/csv";
import { getSql, readBoard, redactSecrets, ensureFourSohSchema } from "@/lib/foursoh/db";
import { jsonError } from "@/lib/foursoh/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const decision = await adminRequestDecision();
  if (!decision.ok) return jsonError(decision.status, decision.error, decision.message);
  const season = safeSeasonKey(new URL(req.url).searchParams.get("season"));
  if (!season) return jsonError(400, "bad_request", "Choose a season like 2026-2027.");
  const sql = getSql();
  if (!sql) return jsonError(503, "database_unconfigured", "The leaderboard database is not connected yet.");
  try {
    await ensureFourSohSchema(sql);
    const board = await readBoard(sql);
    const csv = leaderboardCsv(
      board.results
        .filter((result) => result.seasonKey === season)
        .map((result) => ({
          riderKey: result.riderKey,
          displayName: result.displayName,
          division: result.division,
          stageKey: result.stageKey,
          elapsedSeconds: result.elapsedSeconds,
        }))
    );
    return new NextResponse(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="4soh-${season}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (err) {
    console.error("[4soh] export", redactSecrets(err instanceof Error ? err.message : "export_error"));
    return jsonError(500, "export_failed", "The CSV could not be built.");
  }
}
