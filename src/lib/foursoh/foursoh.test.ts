import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { getAuthorizeURL } from "../strava";
import { adminAccessDecision, adminLoginDecision } from "./adminAuth";
import { effectiveScanWindow, isInstantInStageWindow, stageWindowFromDates } from "./denver";
import { fastestSegmentEffort, isIgnoredRide, pickFastest, sameActivitySeconds } from "./rides";
import { UPSERT_STRAVA_RESULT_SQL } from "./sql";
import { renderFourSohSchemaSql } from "./schema";
import { scoreAwardSeries, scoreSeries, resultWritePlan, ALL_FOUR_BONUS_SECONDS } from "./scoring";
import { pickDefaultSeason } from "./seasons";
import { CLIMB_SEGMENT_IDS, DESCENT_SEGMENT_IDS, STAGE_SEEDS } from "./stages";
import { signScanPayload, verifyScanPayload } from "./payload";
import {
  FOUR_SOH_STRAVA_SCOPE,
  fourSohReturnPath,
  parseOAuthState,
  scopeForIntent,
  signOAuthState,
  TRAINING_STRAVA_SCOPE,
} from "./oauthState";
import {
  createFourSohStravaSession,
  FOUR_SOH_STRAVA_TTL_MS,
  openFourSohStravaSession,
  sealFourSohStravaSession,
} from "./stravaSession";

const SECRET = "test-session-secret-at-least-32-chars";

describe("series scoring", () => {
  it("ranks the fastest three stages and subtracts 20 minutes for all four", () => {
    const scored = scoreSeries([
      { riderKey: "ada", displayName: "Ada", division: "womens", stageKey: "autumn", elapsedSeconds: 100 },
      { riderKey: "ada", displayName: "Ada", division: "womens", stageKey: "winter", elapsedSeconds: 200 },
      { riderKey: "ada", displayName: "Ada", division: "womens", stageKey: "spring", elapsedSeconds: 300 },
      { riderKey: "ada", displayName: "Ada", division: "womens", stageKey: "summer", elapsedSeconds: 1000 },
      { riderKey: "bea", displayName: "Bea", division: "mens", stageKey: "autumn", elapsedSeconds: 100 },
      { riderKey: "bea", displayName: "Bea", division: "mens", stageKey: "winter", elapsedSeconds: 100 },
      { riderKey: "bea", displayName: "Bea", division: "mens", stageKey: "spring", elapsedSeconds: 100 },
      { riderKey: "cam", displayName: "Cam", division: "junior", stageKey: "autumn", elapsedSeconds: 50 },
      { riderKey: "cam", displayName: "Cam", division: "junior", stageKey: "winter", elapsedSeconds: 60 },
    ]);

    expect(ALL_FOUR_BONUS_SECONDS).toBe(1200);
    expect(scored.qualified.map((row) => row.riderKey)).toEqual(["ada", "bea"]);
    expect(scored.qualified[0]).toMatchObject({
      stageCount: 4,
      countedSeconds: 600,
      bonusSeconds: 1200,
      totalSeconds: -600,
      allFour: true,
      qualified: true,
    });
    expect(scored.qualified[1]).toMatchObject({
      stageCount: 3,
      countedSeconds: 300,
      bonusSeconds: 0,
      totalSeconds: 300,
      allFour: false,
    });
    expect(scored.inProgress.map((row) => row.riderKey)).toEqual(["cam"]);
    expect(scored.inProgress[0]).toMatchObject({ qualified: false, stageCount: 2, bonusSeconds: 0, totalSeconds: 110 });
  });

  it("keeps the faster effort when the same stage is submitted twice", () => {
    expect(resultWritePlan(null, 400)).toBe("insert");
    expect(resultWritePlan(500, 400)).toBe("replace");
    expect(resultWritePlan(400, 400)).toBe("keep");
    expect(resultWritePlan(400, 450)).toBe("keep");
    const scored = scoreSeries([
      { riderKey: "ada", displayName: "Ada", division: "womens", stageKey: "autumn", elapsedSeconds: 500 },
      { riderKey: "ada", displayName: "Ada", division: "womens", stageKey: "autumn", elapsedSeconds: 400 },
      { riderKey: "ada", displayName: "Ada", division: "womens", stageKey: "winter", elapsedSeconds: 400 },
      { riderKey: "ada", displayName: "Ada", division: "womens", stageKey: "spring", elapsedSeconds: 400 },
    ]);
    expect(scored.qualified[0].times.find((stage) => stage.stageKey === "autumn")?.elapsedSeconds).toBe(400);
    expect(scored.qualified[0].countedSeconds).toBe(1200);
  });
});

describe("America/Denver stage windows", () => {
  it("uses mountain daylight time in September and standard time in December", () => {
    const autumn = stageWindowFromDates("2026-09-18", "2026-09-21");
    const winter = stageWindowFromDates("2026-12-18", "2026-12-21");
    expect(autumn?.start.toISOString()).toBe("2026-09-18T06:00:00.000Z");
    expect(autumn?.endExclusive.toISOString()).toBe("2026-09-22T06:00:00.000Z");
    expect(winter?.start.toISOString()).toBe("2026-12-18T07:00:00.000Z");
    expect(winter?.endExclusive.toISOString()).toBe("2026-12-22T07:00:00.000Z");

    expect(isInstantInStageWindow(new Date("2026-12-18T06:59:59.000Z"), "2026-12-18", "2026-12-21")).toBe(false);
    expect(isInstantInStageWindow(new Date("2026-12-18T07:00:00.000Z"), "2026-12-18", "2026-12-21")).toBe(true);
    expect(isInstantInStageWindow(new Date("2026-12-22T06:59:59.000Z"), "2026-12-18", "2026-12-21")).toBe(true);
    expect(isInstantInStageWindow(new Date("2026-12-22T07:00:00.000Z"), "2026-12-18", "2026-12-21")).toBe(false);
  });

  it("clips an open window through the end of today in Denver", () => {
    const clipped = effectiveScanWindow("2026-12-18", "2026-12-21", new Date("2026-12-19T18:00:00.000Z"));
    expect(clipped?.start.toISOString()).toBe("2026-12-18T07:00:00.000Z");
    expect(clipped?.endExclusive.toISOString()).toBe("2026-12-20T07:00:00.000Z");
    expect(effectiveScanWindow("2026-12-18", "2026-12-21", new Date("2026-12-17T18:00:00.000Z"))).toBeNull();
  });

  it("picks the season that has already started when today is between stages", () => {
    expect(pickDefaultSeason(STAGE_SEEDS, new Date("2026-12-17T20:00:00.000Z"))).toBe("2026-2027");
    expect(pickDefaultSeason(STAGE_SEEDS, new Date("2025-12-20T18:00:00.000Z"))).toBe("2025-2026");
  });
});

describe("scan payload", () => {
  const now = 1_700_000_000_000;
  const payload = {
    athleteId: 42,
    exp: now + 60_000,
    efforts: [
      {
        stageId: 7,
        elapsedSeconds: 1234,
        movingSeconds: 1200,
        stravaActivityId: 99,
        riddenAt: "2026-09-18T15:00:00.000Z",
        climbSeconds: null,
        descentSeconds: null,
      },
    ],
  };

  function tamper(token: string, edit: (body: { efforts: Array<Record<string, unknown>> }) => void): string {
    const dot = token.indexOf(".");
    const body = JSON.parse(Buffer.from(token.slice(0, dot), "base64url").toString("utf8")) as {
      efforts: Array<Record<string, unknown>>;
    };
    edit(body);
    return `${Buffer.from(JSON.stringify(body)).toString("base64url")}${token.slice(dot)}`;
  }

  it("rejects a payload whose climb or descent seconds were changed", () => {
    const token = signScanPayload(
      {
        ...payload,
        efforts: [{ ...payload.efforts[0], climbSeconds: 900, descentSeconds: 330 }],
      },
      SECRET,
      now
    );
    expect(verifyScanPayload(token, SECRET, now)?.efforts[0]).toMatchObject({ climbSeconds: 900, descentSeconds: 330 });
    expect(tamper(token, (body) => { body.efforts[0].climbSeconds = 1; })).not.toBe(token);
    expect(verifyScanPayload(tamper(token, (body) => { body.efforts[0].climbSeconds = 1; }), SECRET, now)).toBeNull();
    expect(verifyScanPayload(tamper(token, (body) => { body.efforts[0].descentSeconds = 1; }), SECRET, now)).toBeNull();
    expect(verifyScanPayload(tamper(token, (body) => { body.efforts[0].climbSeconds = null; }), SECRET, now)).toBeNull();
    expect(verifyScanPayload(tamper(token, (body) => { body.efforts[0].descentSeconds = null; }), SECRET, now)).toBeNull();
    expect(verifyScanPayload(tamper(token, (body) => { delete body.efforts[0].climbSeconds; }), SECRET, now)).toBeNull();

    const missing = signScanPayload(payload, SECRET, now);
    expect(verifyScanPayload(missing, SECRET, now)?.efforts[0]).toMatchObject({ climbSeconds: null, descentSeconds: null });
  });

  it("rejects a payload whose elapsed time was changed", () => {
    const token = signScanPayload(payload, SECRET, now);
    const opened = verifyScanPayload(token, SECRET, now);
    expect(opened?.efforts[0].elapsedSeconds).toBe(1234);
    expect(opened?.athleteId).toBe(42);

    const dot = token.indexOf(".");
    const body = JSON.parse(Buffer.from(token.slice(0, dot), "base64url").toString("utf8")) as typeof payload;
    body.efforts[0].elapsedSeconds = 1;
    const tampered = `${Buffer.from(JSON.stringify(body)).toString("base64url")}${token.slice(dot)}`;
    expect(verifyScanPayload(tampered, SECRET, now)).toBeNull();
    expect(verifyScanPayload(token, `${SECRET}-other`, now)).toBeNull();
    expect(verifyScanPayload(token, SECRET, payload.exp)).toBeNull();
  });
});

describe("admin auth", () => {
  it("refuses login when the secret is unset and accepts only an exact match", () => {
    expect(adminLoginDecision(undefined, "anything")).toEqual({ ok: false, status: 503, error: "admin_unconfigured" });
    expect(adminLoginDecision("   ", "anything")).toEqual({ ok: false, status: 503, error: "admin_unconfigured" });
    expect(adminLoginDecision("correct horse battery", "")).toEqual({ ok: false, status: 401, error: "unauthorized" });
    expect(adminLoginDecision("correct horse battery", "wrong")).toEqual({ ok: false, status: 401, error: "unauthorized" });
    expect(adminLoginDecision("correct horse battery", "correct horse")).toEqual({ ok: false, status: 401, error: "unauthorized" });
    expect(adminLoginDecision(`"correct horse battery"`, "correct horse battery")).toEqual({ ok: true });
    expect(adminAccessDecision({ configuredSecret: "", sessionOk: true })).toMatchObject({ ok: false, status: 503 });
    expect(adminAccessDecision({ configuredSecret: "set", sessionOk: false })).toMatchObject({ ok: false, status: 401 });
    expect(adminAccessDecision({ configuredSecret: "set", sessionOk: true })).toEqual({ ok: true });
  });
});

describe("shared Strava OAuth", () => {
  it("keeps Training Coach on activity:read_all and limits 4SOH to activity:read", () => {
    expect(scopeForIntent("training")).toBe(TRAINING_STRAVA_SCOPE);
    expect(scopeForIntent("4soh_submit")).toBe(FOUR_SOH_STRAVA_SCOPE);
    expect(scopeForIntent("4soh_remove")).toBe("read,activity:read");
    expect(FOUR_SOH_STRAVA_SCOPE.includes("read_all")).toBe(false);

    const previous = {
      id: process.env.STRAVA_CLIENT_ID,
      secret: process.env.STRAVA_CLIENT_SECRET,
      redirect: process.env.STRAVA_REDIRECT_URI,
    };
    process.env.STRAVA_CLIENT_ID = "12345";
    process.env.STRAVA_CLIENT_SECRET = "super-secret-value";
    process.env.STRAVA_REDIRECT_URI = "https://switchbacklabsco.com/api/strava/callback";
    try {
      const url = new URL(getAuthorizeURL("signed-state", scopeForIntent("4soh_submit")));
      expect(url.searchParams.get("scope")).toBe("read,activity:read");
      expect(url.searchParams.get("state")).toBe("signed-state");
      expect(url.toString()).not.toContain("super-secret-value");
      expect(url.searchParams.get("client_secret")).toBeNull();
    } finally {
      process.env.STRAVA_CLIENT_ID = previous.id;
      process.env.STRAVA_CLIENT_SECRET = previous.secret;
      process.env.STRAVA_REDIRECT_URI = previous.redirect;
    }
  });

  it("accepts a signed intent and treats an unsigned state as training only", () => {
    const now = 1_700_000_000_000;
    const state = signOAuthState({ intent: "4soh_remove", next: "/4soh?embed=1", ts: now }, SECRET);
    expect(parseOAuthState(state, SECRET, now)).toMatchObject({ kind: "signed", intent: "4soh_remove" });
    expect(fourSohReturnPath("4soh_submit", "/4soh?embed=1")).toBe("/4soh?embed=1&flow=submit&connected=1");

    const flipped = `${state.slice(0, -1)}${state.endsWith("a") ? "b" : "a"}`;
    expect(parseOAuthState(flipped, SECRET, now)).toBeNull();

    const legacy = Buffer.from(JSON.stringify({ next: "/training", intent: "4soh_submit" })).toString("base64url");
    expect(parseOAuthState(legacy, SECRET, now)).toEqual({ kind: "legacy", next: "/training" });
  });
});

describe("temporary Strava cookie", () => {
  it("encrypts the access token and expires it after 15 minutes", () => {
    const now = 1_700_000_000_000;
    const session = createFourSohStravaSession(
      { purpose: "submit", accessToken: "access-token-value", athleteId: 7, expiresAt: now + 60 * 60 * 1000 },
      now
    );
    const sealed = sealFourSohStravaSession(session, SECRET);
    expect(sealed).not.toContain("access-token-value");
    expect(openFourSohStravaSession(sealed, SECRET, now + FOUR_SOH_STRAVA_TTL_MS - 1000)?.athleteId).toBe(7);
    expect(openFourSohStravaSession(sealed, SECRET, now + FOUR_SOH_STRAVA_TTL_MS + 1)).toBeNull();
    expect(openFourSohStravaSession(sealed, SECRET, now)?.purpose).toBe("submit");
  });
});

describe("ride filter", () => {
  it("ignores private, e-bike, and virtual rides and keeps the fastest matching effort", () => {
    expect(isIgnoredRide({ private: true, type: "Ride" })).toBe(true);
    expect(isIgnoredRide({ type: "EBikeRide" })).toBe(true);
    expect(isIgnoredRide({ sport_type: "EMountainBikeRide" })).toBe(true);
    expect(isIgnoredRide({ type: "VirtualRide" })).toBe(true);
    expect(isIgnoredRide({ type: "Ride", sport_type: "MountainBikeRide" })).toBe(false);
    const effort = fastestSegmentEffort(
      {
        type: "Ride",
        segment_efforts: [
          { elapsed_time: 900, moving_time: 880, start_date: "2026-09-18T16:00:00Z", segment: { id: 7977451 } },
          { elapsed_time: 800, moving_time: 790, start_date: "2026-09-18T18:00:00Z", segment: { id: 7977451 } },
          { elapsed_time: 100, start_date: "2026-09-18T18:00:00Z", segment: { id: 1 } },
        ],
      },
      7977451,
      55
    );
    expect(effort).toMatchObject({ activityId: 55, elapsedSeconds: 800, climbSeconds: null, descentSeconds: null });
    expect(fastestSegmentEffort({ type: "VirtualRide", segment_efforts: [] }, 7977451, 1)).toBeNull();
  });

  it("sums climb and descent times from the same activity and returns null when a segment is missing", () => {
    expect(CLIMB_SEGMENT_IDS).toEqual([9589287, 18229887]);
    expect(DESCENT_SEGMENT_IDS).toEqual([21056071, 19057702, 13590275]);
    const segment = (id: number, elapsed: number) => ({
      elapsed_time: elapsed,
      moving_time: elapsed,
      start_date: "2026-09-18T18:00:00Z",
      segment: { id },
    });
    const full = {
      type: "Ride",
      segment_efforts: [
        segment(7977451, 800),
        segment(CLIMB_SEGMENT_IDS[0], 400),
        segment(CLIMB_SEGMENT_IDS[0], 350),
        segment(CLIMB_SEGMENT_IDS[1], 500),
        segment(DESCENT_SEGMENT_IDS[0], 100),
        segment(DESCENT_SEGMENT_IDS[1], 110),
        segment(DESCENT_SEGMENT_IDS[2], 120),
      ],
    };
    expect(sameActivitySeconds(full, CLIMB_SEGMENT_IDS)).toBe(850);
    expect(sameActivitySeconds(full, DESCENT_SEGMENT_IDS)).toBe(330);
    expect(fastestSegmentEffort(full, 7977451, 55)).toMatchObject({
      activityId: 55,
      elapsedSeconds: 800,
      climbSeconds: 850,
      descentSeconds: 330,
    });

    const missingClimb = {
      type: "Ride",
      segment_efforts: full.segment_efforts.filter((item) => item.segment.id !== CLIMB_SEGMENT_IDS[1]),
    };
    expect(fastestSegmentEffort(missingClimb, 7977451, 55)).toMatchObject({ climbSeconds: null, descentSeconds: 330 });

    const missingDescent = {
      type: "Ride",
      segment_efforts: full.segment_efforts.filter((item) => item.segment.id !== DESCENT_SEGMENT_IDS[2]),
    };
    expect(fastestSegmentEffort(missingDescent, 7977451, 55)).toMatchObject({ climbSeconds: 850, descentSeconds: null });

    const slower = fastestSegmentEffort(
      {
        type: "Ride",
        segment_efforts: [
          segment(7977451, 900),
          segment(CLIMB_SEGMENT_IDS[0], 1000),
          segment(CLIMB_SEGMENT_IDS[1], 1000),
          segment(DESCENT_SEGMENT_IDS[0], 10),
          segment(DESCENT_SEGMENT_IDS[1], 10),
          segment(DESCENT_SEGMENT_IDS[2], 10),
        ],
      },
      7977451,
      1
    );
    const faster = fastestSegmentEffort(full, 7977451, 2);
    expect(pickFastest([slower, faster].filter((item) => item !== null))).toMatchObject({
      activityId: 2,
      climbSeconds: 850,
      descentSeconds: 330,
    });
  });
});

describe("schema", () => {
  it("matches the reference SQL and seeds every stage window without storing tokens", () => {
    expect(STAGE_SEEDS.map((stage) => [stage.seasonKey, stage.stageKey, stage.startDate, stage.endDate])).toEqual([
      ["2026-2027", "autumn", "2026-09-18", "2026-09-21"],
      ["2026-2027", "winter", "2026-12-18", "2026-12-21"],
      ["2026-2027", "spring", "2027-03-19", "2027-03-22"],
      ["2026-2027", "summer", "2027-06-25", "2027-06-28"],
      ["2025-2026", "autumn", "2025-09-19", "2025-09-22"],
      ["2025-2026", "winter", "2025-12-19", "2025-12-22"],
      ["2025-2026", "spring", "2026-03-20", "2026-03-23"],
      ["2025-2026", "summer", "2026-06-19", "2026-06-22"],
      ["2024-2025", "autumn", "2024-09-20", "2024-09-23"],
      ["2024-2025", "winter", "2024-12-20", "2024-12-23"],
      ["2024-2025", "spring", "2025-03-21", "2025-03-24"],
      ["2024-2025", "summer", "2025-06-20", "2025-06-23"],
    ]);
    const sql = renderFourSohSchemaSql();
    const file = readFileSync(new URL("../../../db/4soh-schema.sql", import.meta.url), "utf8");
    expect(file).toBe(sql);
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS");
    expect(sql).toContain("ON CONFLICT (season_key, stage_key) DO NOTHING");
    expect(sql).toContain("WHERE strava_athlete_id IS NOT NULL");
    expect(sql).toContain("ALTER TABLE foursoh_results ADD COLUMN IF NOT EXISTS climb_seconds INT");
    expect(sql).toContain("ALTER TABLE foursoh_results ADD COLUMN IF NOT EXISTS descent_seconds INT");
    expect(sql.toLowerCase()).not.toContain("access_token");
    expect(sql.toLowerCase()).not.toContain("refresh_token");
    expect(UPSERT_STRAVA_RESULT_SQL).toContain("ON CONFLICT (strava_athlete_id, stage_id) WHERE strava_athlete_id IS NOT NULL");
    expect(UPSERT_STRAVA_RESULT_SQL).toContain("foursoh_results.elapsed_seconds > EXCLUDED.elapsed_seconds");
    expect(UPSERT_STRAVA_RESULT_SQL).toContain("COALESCE(foursoh_results.climb_seconds, EXCLUDED.climb_seconds)");
    expect(UPSERT_STRAVA_RESULT_SQL).toContain("COALESCE(foursoh_results.descent_seconds, EXCLUDED.descent_seconds)");
    expect(UPSERT_STRAVA_RESULT_SQL).toContain("(foursoh_results.climb_seconds IS NULL AND EXCLUDED.climb_seconds IS NOT NULL)");
    expect(UPSERT_STRAVA_RESULT_SQL).toContain("(foursoh_results.descent_seconds IS NULL AND EXCLUDED.descent_seconds IS NOT NULL)");
  });
});

describe("climb and descent season ranking", () => {
  function row(riderKey: string, division: string, stageKey: string, seconds: number | null, displayName = riderKey) {
    return { riderKey, displayName, division, stageKey, seconds };
  }

  it("ranks by the fastest three stages and does not apply the 20-minute bonus", () => {
    const scored = scoreAwardSeries([
      row("ada", "womens", "autumn", 100, "Ada"),
      row("ada", "womens", "winter", 200, "Ada"),
      row("ada", "womens", "spring", 300, "Ada"),
      row("ada", "womens", "summer", 1000, "Ada"),
      row("bea", "mens", "autumn", 250, "Bea"),
      row("bea", "mens", "winter", 250, "Bea"),
      row("bea", "mens", "spring", 250, "Bea"),
      row("gus", "mens", "autumn", 500, "Gus"),
      row("gus", "mens", "autumn", 400, "Gus"),
      row("gus", "mens", "winter", 400, "Gus"),
      row("gus", "mens", "spring", 400, "Gus"),
      row("cam", "junior", "autumn", 50, "Cam"),
      row("cam", "junior", "winter", 50, "Cam"),
      row("eve", "womens", "autumn", 40, "Eve"),
      row("eve", "womens", "winter", 80, "Eve"),
      row("dee", "mens", "summer", 10, "Dee"),
    ]);

    expect(scored.qualified.map((item) => item.riderKey)).toEqual(["ada", "bea", "gus"]);
    expect(scored.qualified[0]).toMatchObject({
      stageCount: 4,
      countedSeconds: 600,
      bonusSeconds: 0,
      totalSeconds: 600,
      allFour: true,
    });
    expect(scored.qualified.find((item) => item.riderKey === "gus")).toMatchObject({ countedSeconds: 1200, bonusSeconds: 0 });
    expect(scored.inProgress.map((item) => item.riderKey)).toEqual(["cam", "eve", "dee"]);
    expect(scored.inProgress[0]).toMatchObject({ stageCount: 2, totalSeconds: 100, bonusSeconds: 0 });
    expect(scored.inProgress[1]).toMatchObject({ stageCount: 2, totalSeconds: 120, bonusSeconds: 0 });
    expect(scored.inProgress[2]).toMatchObject({ stageCount: 1, totalSeconds: 10, bonusSeconds: 0 });
  });

  it("does not count a stage whose climb or descent time is missing", () => {
    const scored = scoreAwardSeries([
      row("ada", "womens", "autumn", 100, "Ada"),
      row("ada", "womens", "winter", null, "Ada"),
      row("ada", "womens", "spring", 100, "Ada"),
      row("ada", "womens", "summer", 100, "Ada"),
      row("bea", "mens", "autumn", 40, "Bea"),
      row("bea", "mens", "winter", null, "Bea"),
    ]);
    expect(scored.qualified.map((item) => item.riderKey)).toEqual(["ada"]);
    expect(scored.qualified[0]).toMatchObject({ stageCount: 3, countedSeconds: 300, bonusSeconds: 0, totalSeconds: 300 });
    expect(scored.inProgress.map((item) => item.riderKey)).toEqual(["bea"]);
    expect(scored.inProgress[0].stageCount).toBe(1);
  });
});
