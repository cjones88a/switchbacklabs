import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";
import { getAuthorizeURL } from "../strava";
import { adminAccessDecision, adminLoginDecision } from "./adminAuth";
import { effectiveScanWindow, isInstantInStageWindow, stageWindowFromDates } from "./denver";
import { fastestSegmentEffort, isIgnoredRide, pickFastest, sameActivitySeconds } from "./rides";
import { UPSERT_STRAVA_RESULT_SQL } from "./sql";
import { renderFourSohSchemaSql } from "./schema";
import { formatPublicRiderName } from "./format";
import { formatGap, gapBehindSeriesLeader, gapBehindStageLeader } from "./gaps";
import { assignLeaderJerseys, divisionLeaderKeys, jerseyForBoard, seriesRankNumeral } from "./leaders";
import { scoreAwardSeries, scoreSeries, seriesStandings, resultWritePlan, ALL_FOUR_BONUS_SECONDS } from "./scoring";
import { pickDefaultSeason } from "./seasons";
import { CLIMB_SEGMENT_IDS, DESCENT_SEGMENT_IDS, STAGE_SEEDS } from "./stages";
import { signScanPayload, verifyScanPayload } from "./payload";
import { createLimiter, mapLimit } from "./pool";
import { scanStravaStages } from "./scan";
import { parseScanScope, selectStagesForScan } from "./scanScope";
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
    expect(seriesStandings(scored).map((row) => row.riderKey)).toEqual(["ada", "bea", "cam"]);
  });

  it("lists qualified riders ahead of in-progress riders, with 2 stages before 1", () => {
    const scored = scoreSeries([
      { riderKey: "fast-three", displayName: "Fast Three", division: "mens", stageKey: "autumn", elapsedSeconds: 100 },
      { riderKey: "fast-three", displayName: "Fast Three", division: "mens", stageKey: "winter", elapsedSeconds: 100 },
      { riderKey: "fast-three", displayName: "Fast Three", division: "mens", stageKey: "spring", elapsedSeconds: 100 },
      { riderKey: "slow-three", displayName: "Slow Three", division: "womens", stageKey: "autumn", elapsedSeconds: 400 },
      { riderKey: "slow-three", displayName: "Slow Three", division: "womens", stageKey: "winter", elapsedSeconds: 400 },
      { riderKey: "slow-three", displayName: "Slow Three", division: "womens", stageKey: "spring", elapsedSeconds: 400 },
      { riderKey: "two-slow", displayName: "Two Slow", division: "mens", stageKey: "autumn", elapsedSeconds: 500 },
      { riderKey: "two-slow", displayName: "Two Slow", division: "mens", stageKey: "winter", elapsedSeconds: 500 },
      { riderKey: "two-fast", displayName: "Two Fast", division: "womens", stageKey: "autumn", elapsedSeconds: 50 },
      { riderKey: "two-fast", displayName: "Two Fast", division: "womens", stageKey: "winter", elapsedSeconds: 50 },
      { riderKey: "one-fast", displayName: "One Fast", division: "mens", stageKey: "autumn", elapsedSeconds: 10 },
    ]);

    expect(seriesStandings(scored).map((row) => [row.riderKey, row.qualified, row.stageCount])).toEqual([
      ["fast-three", true, 3],
      ["slow-three", true, 3],
      ["two-fast", false, 2],
      ["two-slow", false, 2],
      ["one-fast", false, 1],
    ]);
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

describe("division leaders", () => {
  function row(riderKey: string, division: string) {
    return { riderKey, division };
  }

  function effort(riderKey: string, displayName: string, division: string, stageKey: string, elapsedSeconds: number) {
    return { riderKey, displayName, division, stageKey, elapsedSeconds };
  }

  function leaderKeysFor(rows: { riderKey: string; displayName: string; division: string; stageKey: string; elapsedSeconds: number }[]) {
    return divisionLeaderKeys(
      seriesStandings(scoreSeries(rows)).map((standing) => ({ riderKey: standing.riderKey, division: standing.division }))
    );
  }

  it("marks the first rider in each division in an all-divisions view", () => {
    const leaders = divisionLeaderKeys([
      row("colt", "mens"),
      row("bea", "womens"),
      row("john", "mens"),
      row("mary", "womens"),
      row("jamie", "junior"),
      row("sam", "singlespeed"),
      row("kit", "junior"),
    ]);
    expect([...leaders]).toEqual(["colt", "bea", "jamie", "sam"]);
  });

  it("marks only the filtered division when the view is a single division", () => {
    const leaders = divisionLeaderKeys([
      row("bea", "womens"),
      row("mary", "womens"),
      row("cara", "womens"),
    ]);
    expect([...leaders]).toEqual(["bea"]);
  });

  it("gives a stage view one leader per division that has a result", () => {
    const leaders = divisionLeaderKeys([
      row("traildog", "mens"),
      row("sam", "singlespeed"),
      row("colt", "mens"),
      row("bea", "womens"),
      row("jamie", "junior"),
    ]);
    expect([...leaders]).toEqual(["traildog", "sam", "bea", "jamie"]);
  });

  it("breaks a time tie by the board sort so only the first rider wears the jersey", () => {
    const standings = seriesStandings(
      scoreSeries([
        effort("zoe", "Zoe Miles", "mens", "autumn", 400),
        effort("zoe", "Zoe Miles", "mens", "winter", 400),
        effort("zoe", "Zoe Miles", "mens", "spring", 400),
        effort("amy", "Amy Miles", "mens", "autumn", 400),
        effort("amy", "Amy Miles", "mens", "winter", 400),
        effort("amy", "Amy Miles", "mens", "spring", 400),
        effort("bea", "Bea Alvarez", "womens", "autumn", 500),
        effort("bea", "Bea Alvarez", "womens", "winter", 500),
        effort("bea", "Bea Alvarez", "womens", "spring", 500),
      ])
    );
    expect(standings.map((standing) => standing.riderKey)).toEqual(["amy", "zoe", "bea"]);
    const leaders = divisionLeaderKeys(standings.map((standing) => ({ riderKey: standing.riderKey, division: standing.division })));
    expect([...leaders]).toEqual(["amy", "bea"]);
  });

  it("gives the jersey to 1-stage and 2-stage division leaders when nobody has 3 stages", () => {
    const standings = seriesStandings(
      scoreSeries([
        effort("bea", "Bea Alvarez", "womens", "autumn", 100),
        effort("sam", "Sam Blake", "singlespeed", "autumn", 200),
        effort("sam", "Sam Blake", "singlespeed", "winter", 210),
        effort("pat", "Pat Reed", "singlespeed", "autumn", 400),
        effort("jamie", "Jamie Ortiz", "junior", "autumn", 150),
      ])
    );
    expect(standings.every((standing) => standing.qualified === false)).toBe(true);
    expect(standings.map((standing) => [standing.riderKey, standing.stageCount])).toEqual([
      ["sam", 2],
      ["bea", 1],
      ["jamie", 1],
      ["pat", 1],
    ]);
    const leaders = leaderKeysFor([
      effort("bea", "Bea Alvarez", "womens", "autumn", 100),
      effort("sam", "Sam Blake", "singlespeed", "autumn", 200),
      effort("sam", "Sam Blake", "singlespeed", "winter", 210),
      effort("pat", "Pat Reed", "singlespeed", "autumn", 400),
      effort("jamie", "Jamie Ortiz", "junior", "autumn", 150),
    ]);
    expect([...leaders]).toEqual(["sam", "bea", "jamie"]);
    expect(leaders.has("pat")).toBe(false);
  });

  it("gives the jersey to a 1-stage or 2-stage leader when another division has a 3-stage rider", () => {
    const rows = [
      effort("colt", "Colt Jones", "mens", "autumn", 300),
      effort("colt", "Colt Jones", "mens", "winter", 300),
      effort("colt", "Colt Jones", "mens", "spring", 300),
      effort("bea", "Bea Alvarez", "womens", "autumn", 200),
      effort("mary", "Mary Chen", "womens", "autumn", 400),
      effort("jamie", "Jamie Ortiz", "junior", "autumn", 250),
      effort("jamie", "Jamie Ortiz", "junior", "winter", 260),
      effort("sam", "Sam Blake", "singlespeed", "autumn", 280),
    ];
    const standings = seriesStandings(scoreSeries(rows));
    expect(standings.filter((standing) => standing.qualified).map((standing) => standing.riderKey)).toEqual(["colt"]);
    expect(standings.find((standing) => standing.riderKey === "bea")).toMatchObject({ stageCount: 1, qualified: false });
    expect(standings.find((standing) => standing.riderKey === "jamie")).toMatchObject({ stageCount: 2, qualified: false });
    expect(standings.find((standing) => standing.riderKey === "sam")).toMatchObject({ stageCount: 1, qualified: false });
    const leaders = leaderKeysFor(rows);
    expect([...leaders]).toEqual(["colt", "jamie", "bea", "sam"]);
    expect(leaders.has("mary")).toBe(false);
  });

  it("keeps the jersey on the 3-stage rider when a 1-stage rider is in the same division", () => {
    const leaders = leaderKeysFor([
      effort("colt", "Colt Jones", "mens", "autumn", 300),
      effort("colt", "Colt Jones", "mens", "winter", 310),
      effort("colt", "Colt Jones", "mens", "spring", 320),
      effort("pat", "Pat Reed", "mens", "autumn", 100),
    ]);
    expect([...leaders]).toEqual(["colt"]);
  });

  it("shows 1 for an in-progress division leader and a dash for other in-progress riders", () => {
    expect(seriesRankNumeral(null, true)).toBe("1");
    expect(seriesRankNumeral(null, false)).toBe("–");
    expect(seriesRankNumeral(2, true)).toBe("2");
    expect(seriesRankNumeral(1, false)).toBe("1");
  });

  it("omits an unknown division and an empty board", () => {
    expect(divisionLeaderKeys([row("sam", "singlespeed"), row("mystery", "elite")])).toEqual(new Set(["sam"]));
    expect(divisionLeaderKeys([])).toEqual(new Set());
  });
});

describe("climbing and descending jerseys", () => {
  function award(riderKey: string, displayName: string, division: string, stageKey: string, seconds: number | null) {
    return { riderKey, displayName, division, stageKey, seconds };
  }

  function ordered(rows: ReturnType<typeof award>[]) {
    return seriesStandings(scoreAwardSeries(rows)).map((standing) => ({
      riderKey: standing.riderKey,
      division: standing.division,
      stageCount: standing.stageCount,
      qualified: standing.qualified,
    }));
  }

  it("assigns a polka jersey to every climbing division leader, including 1-stage and 2-stage leaders", () => {
    const rows = [
      award("colt", "Colt Jones", "mens", "autumn", 300),
      award("colt", "Colt Jones", "mens", "winter", 310),
      award("colt", "Colt Jones", "mens", "spring", 320),
      award("pat", "Pat Reed", "mens", "autumn", 100),
      award("bea", "Bea Alvarez", "womens", "autumn", 200),
      award("mary", "Mary Chen", "womens", "winter", 400),
      award("jamie", "Jamie Ortiz", "junior", "autumn", 250),
      award("jamie", "Jamie Ortiz", "junior", "winter", 260),
      award("kit", "Kit Nguyen", "junior", "autumn", 180),
      award("sam", "Sam Blake", "singlespeed", "autumn", 280),
    ];
    const standings = ordered(rows);
    expect(standings.map((standing) => [standing.riderKey, standing.stageCount, standing.qualified])).toEqual([
      ["colt", 3, true],
      ["jamie", 2, false],
      ["pat", 1, false],
      ["kit", 1, false],
      ["bea", 1, false],
      ["sam", 1, false],
      ["mary", 1, false],
    ]);
    const assigned = assignLeaderJerseys("climb", standings);
    expect([...assigned.entries()]).toEqual([
      ["colt", "polka"],
      ["jamie", "polka"],
      ["bea", "polka"],
      ["sam", "polka"],
    ]);
    expect(assigned.has("pat")).toBe(false);
    expect(assigned.has("kit")).toBe(false);
    expect(assigned.has("mary")).toBe(false);
    expect(seriesRankNumeral(null, true)).toBe("1");
    expect(seriesRankNumeral(null, assigned.has("kit"))).toBe("–");
  });

  it("assigns a red jersey to every descending division leader when nobody has 3 stages", () => {
    const rows = [
      award("bea", "Bea Alvarez", "womens", "autumn", 90),
      award("sam", "Sam Blake", "singlespeed", "autumn", 200),
      award("sam", "Sam Blake", "singlespeed", "winter", 210),
      award("pat", "Pat Reed", "singlespeed", "autumn", 400),
      award("jamie", "Jamie Ortiz", "junior", "autumn", 150),
      award("colt", "Colt Jones", "mens", "spring", 180),
    ];
    const standings = ordered(rows);
    expect(standings.every((standing) => standing.qualified === false)).toBe(true);
    expect(standings.map((standing) => [standing.riderKey, standing.stageCount])).toEqual([
      ["sam", 2],
      ["bea", 1],
      ["jamie", 1],
      ["colt", 1],
      ["pat", 1],
    ]);
    expect([...assignLeaderJerseys("descent", standings).entries()]).toEqual([
      ["sam", "red"],
      ["bea", "red"],
      ["jamie", "red"],
      ["colt", "red"],
    ]);
  });

  it("keeps a descending jersey on the 4-stage leader when a 1-stage rider is quicker on one stage", () => {
    const rows = [
      award("ada", "Ada Wells", "womens", "autumn", 100),
      award("ada", "Ada Wells", "womens", "winter", 110),
      award("ada", "Ada Wells", "womens", "spring", 120),
      award("ada", "Ada Wells", "womens", "summer", 400),
      award("eve", "Eve Park", "womens", "autumn", 40),
      award("gus", "Gus Hale", "mens", "autumn", 50),
      award("gus", "Gus Hale", "mens", "winter", 60),
    ];
    const standings = ordered(rows);
    const scored = seriesStandings(scoreAwardSeries(rows));
    expect(scored.find((standing) => standing.riderKey === "ada")).toMatchObject({
      stageCount: 4,
      qualified: true,
      bonusSeconds: 0,
      totalSeconds: 330,
    });
    expect([...assignLeaderJerseys("descent", standings).entries()]).toEqual([
      ["ada", "red"],
      ["gus", "red"],
    ]);
    expect(seriesRankNumeral(1, true)).toBe("1");
    expect(seriesRankNumeral(null, true)).toBe("1");
  });

  it("assigns one jersey per division on a single stage, for both climbing and descending", () => {
    const stageOrder = [
      { riderKey: "traildog", division: "mens" },
      { riderKey: "sam", division: "singlespeed" },
      { riderKey: "colt", division: "mens" },
      { riderKey: "bea", division: "womens" },
      { riderKey: "jamie", division: "junior" },
    ];
    expect([...assignLeaderJerseys("climb", stageOrder).entries()]).toEqual([
      ["traildog", "polka"],
      ["sam", "polka"],
      ["bea", "polka"],
      ["jamie", "polka"],
    ]);
    expect([...assignLeaderJerseys("descent", stageOrder).entries()]).toEqual([
      ["traildog", "red"],
      ["sam", "red"],
      ["bea", "red"],
      ["jamie", "red"],
    ]);
  });

  it("assigns one jersey when the board is filtered to a single division", () => {
    const rows = [
      { riderKey: "bea", division: "womens" },
      { riderKey: "mary", division: "womens" },
    ];
    expect([...assignLeaderJerseys("climb", rows).entries()]).toEqual([["bea", "polka"]]);
    expect([...assignLeaderJerseys("descent", rows).entries()]).toEqual([["bea", "red"]]);
  });

  it("keeps the overall board on the yellow jersey", () => {
    const rows = [
      { riderKey: "colt", division: "mens" },
      { riderKey: "bea", division: "womens" },
      { riderKey: "jamie", division: "junior" },
      { riderKey: "sam", division: "singlespeed" },
    ];
    expect(jerseyForBoard("overall")).toBe("yellow");
    expect(jerseyForBoard("climb")).toBe("polka");
    expect(jerseyForBoard("descent")).toBe("red");
    expect([...assignLeaderJerseys("overall", rows).entries()]).toEqual([
      ["colt", "yellow"],
      ["bea", "yellow"],
      ["jamie", "yellow"],
      ["sam", "yellow"],
    ]);
  });
});

describe("public rider names", () => {
  it("formats a full name as first initial and last name", () => {
    expect(formatPublicRiderName("Colt Jones")).toBe("C. Jones");
    expect(formatPublicRiderName("  Colt   Jones  ")).toBe("C. Jones");
    expect(formatPublicRiderName("colt jones")).toBe("C. jones");
  });

  it("normalizes names that are already an initial", () => {
    expect(formatPublicRiderName("C. Jones")).toBe("C. Jones");
    expect(formatPublicRiderName("C Jones")).toBe("C. Jones");
    expect(formatPublicRiderName("c. jones")).toBe("C. jones");
    expect(formatPublicRiderName("J. Smith Jr.")).toBe("J. Smith Jr.");
  });

  it("keeps the remaining tokens of a multi-part name", () => {
    expect(formatPublicRiderName("John Smith Jr.")).toBe("J. Smith Jr.");
    expect(formatPublicRiderName("Mary Van Der Berg")).toBe("M. Van Der Berg");
    expect(formatPublicRiderName("Ann Marie Smith")).toBe("A. Marie Smith");
  });

  it("leaves a single word unchanged and ignores a blank name", () => {
    expect(formatPublicRiderName("TrailDog")).toBe("TrailDog");
    expect(formatPublicRiderName("  TrailDog  ")).toBe("TrailDog");
    expect(formatPublicRiderName("")).toBe("");
    expect(formatPublicRiderName("   ")).toBe("");
  });
});

describe("time back from the leader", () => {
  it("formats gaps as +M:SS or +H:MM:SS", () => {
    expect(formatGap(8 * 60 + 39)).toBe("+8:39");
    expect(formatGap(37 * 60 + 34)).toBe("+37:34");
    expect(formatGap(1 * 3600 + 2 * 60 + 14)).toBe("+1:02:14");
    expect(formatGap(65)).toBe("+1:05");
  });

  it("measures a stage gap against the fastest time in the view and drops ties", () => {
    expect(gapBehindStageLeader(900, 800)).toBe(100);
    expect(gapBehindStageLeader(800, 800)).toBeNull();
    expect(gapBehindStageLeader(700, 800)).toBeNull();
  });

  it("compares qualified series riders with the qualified leader, including the all-four bonus", () => {
    const leader = { totalSeconds: -600, stageCount: 4, qualified: true };
    expect(gapBehindSeriesLeader({ totalSeconds: 300, stageCount: 3, qualified: true }, leader)).toBe(900);
    expect(gapBehindSeriesLeader(leader, leader)).toBeNull();
    expect(gapBehindSeriesLeader({ totalSeconds: -700, stageCount: 4, qualified: true }, leader)).toBeNull();
  });

  it("omits a series gap when a rider has fewer stages than a qualified leader", () => {
    const leader = { totalSeconds: 1800, stageCount: 3, qualified: true };
    expect(gapBehindSeriesLeader({ totalSeconds: 400, stageCount: 1, qualified: false }, leader)).toBeNull();
    expect(gapBehindSeriesLeader({ totalSeconds: 4000, stageCount: 2, qualified: false }, leader)).toBeNull();
  });

  it("compares an unqualified series leader only with the same stage count", () => {
    const leader = { totalSeconds: 1000, stageCount: 2, qualified: false };
    expect(gapBehindSeriesLeader({ totalSeconds: 1500, stageCount: 2, qualified: false }, leader)).toBe(500);
    expect(gapBehindSeriesLeader({ totalSeconds: 400, stageCount: 1, qualified: false }, leader)).toBeNull();
    expect(gapBehindSeriesLeader({ totalSeconds: 2000, stageCount: 1, qualified: false }, leader)).toBeNull();
    expect(gapBehindSeriesLeader({ totalSeconds: 1000, stageCount: 2, qualified: false }, leader)).toBeNull();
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

describe("bounded concurrency", () => {
  it("never runs more than the limit at once and keeps input order", async () => {
    let active = 0;
    let max = 0;
    const results = await mapLimit([0, 1, 2, 3, 4, 5], 2, async (item) => {
      active += 1;
      max = Math.max(max, active);
      await new Promise((resolve) => setTimeout(resolve, 15));
      active -= 1;
      return item * 10;
    });
    expect(max).toBe(2);
    expect(results).toEqual([0, 10, 20, 30, 40, 50]);
  });

  it("preserves order when a later item finishes first", async () => {
    const results = await mapLimit([30, 5, 15], 3, async (delay) => {
      await new Promise((resolve) => setTimeout(resolve, delay));
      return delay;
    });
    expect(results).toEqual([30, 5, 15]);
  });

  it("frees a slot after a task fails", async () => {
    const run = createLimiter(1);
    await expect(
      run(async () => {
        throw new Error("nope");
      })
    ).rejects.toThrow("nope");
    await expect(run(async () => "ok")).resolves.toBe("ok");
  });
});

describe("scan stage selection", () => {
  const betweenStages = new Date("2026-12-17T20:00:00.000Z");

  function keys(stages: { seasonKey: string; stageKey: string }[]) {
    return stages.map((stage) => `${stage.seasonKey}:${stage.stageKey}`);
  }

  it("scans every started stage for a new rider", () => {
    const selected = selectStagesForScan(STAGE_SEEDS, { scope: "auto", isReturningRider: false, now: betweenStages });
    expect(selected.scanScope).toBe("all");
    expect(keys(selected.stages)).toEqual([
      "2026-2027:autumn",
      "2025-2026:autumn",
      "2025-2026:winter",
      "2025-2026:spring",
      "2025-2026:summer",
      "2024-2025:autumn",
      "2024-2025:winter",
      "2024-2025:spring",
      "2024-2025:summer",
    ]);
  });

  it("scans only the current season for a returning rider", () => {
    const selected = selectStagesForScan(STAGE_SEEDS, { scope: "auto", isReturningRider: true, now: betweenStages });
    expect(selected.scanScope).toBe("current");
    expect(keys(selected.stages)).toEqual(["2026-2027:autumn"]);
  });

  it("scans every started stage when scope is all", () => {
    const selected = selectStagesForScan(STAGE_SEEDS, { scope: "all", isReturningRider: true, now: betweenStages });
    expect(selected.scanScope).toBe("all");
    expect(selected.stages).toHaveLength(9);
    expect(keys(selected.stages)).toEqual(
      keys(selectStagesForScan(STAGE_SEEDS, { scope: "auto", isReturningRider: false, now: betweenStages }).stages)
    );
  });

  it("limits an explicit current scope to the current season", () => {
    const selected = selectStagesForScan(STAGE_SEEDS, { scope: "current", isReturningRider: false, now: betweenStages });
    expect(selected.scanScope).toBe("current");
    expect(keys(selected.stages)).toEqual(["2026-2027:autumn"]);
    const duringWinter = selectStagesForScan(STAGE_SEEDS, {
      scope: "auto",
      isReturningRider: true,
      now: new Date("2026-12-19T18:00:00.000Z"),
    });
    expect(keys(duringWinter.stages)).toEqual(["2026-2027:autumn", "2026-2027:winter"]);
  });

  it("treats a missing or unknown scope as auto", () => {
    expect(parseScanScope(undefined)).toBe("auto");
    expect(parseScanScope({})).toBe("auto");
    expect(parseScanScope({ scope: "all" })).toBe("all");
    expect(parseScanScope({ scope: "current" })).toBe("current");
    expect(parseScanScope({ scope: "later" })).toBe("auto");
  });
});

describe("parallel Strava scan", () => {
  const now = new Date("2026-12-17T20:00:00.000Z");
  const stages = STAGE_SEEDS.map((stage, index) => ({ id: index + 1, ...stage, notes: null }));

  it("caps in-flight Strava requests while stage windows run together", async () => {
    let active = 0;
    let maxActive = 0;
    let entered = 0;
    let overflow = false;
    let releaseGate: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });
    const fetchImpl: typeof fetch = async (input) => {
      active += 1;
      entered += 1;
      maxActive = Math.max(maxActive, active);
      if (entered === 4) {
        await Promise.resolve();
        overflow = active > 4;
        releaseGate();
      }
      await gate;
      active -= 1;
      const url = String(input);
      const body = url.includes("/athlete/activities") ? [] : { firstname: "Ada", lastname: "Lovelace", type: "Ride", segment_efforts: [] };
      return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    };

    const result = await Promise.race([
      scanStravaStages({
        accessToken: "access-token-value",
        athleteId: 42,
        stages,
        secret: SECRET,
        now,
        fetchImpl,
      }),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error("stage windows did not run concurrently")), 1000);
      }),
    ]);

    expect(overflow).toBe(false);
    expect(maxActive).toBe(4);
    expect(result).toMatchObject({ ok: true, response: { suggestedName: "A. Lovelace", efforts: [] } });
    expect(JSON.stringify(result)).not.toContain("access-token-value");
  });

  it("keeps the ride filter and signs only the fastest in-window effort", async () => {
    const detailIds: number[] = [];
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/athlete/activities")) {
        return new Response(
          JSON.stringify([
            { id: 1, type: "Ride", private: true, start_date: "2026-09-18T16:00:00Z" },
            { id: 2, type: "EBikeRide", start_date: "2026-09-18T16:00:00Z" },
            { id: 3, type: "VirtualRide", start_date: "2026-09-18T16:00:00Z" },
            { id: 6, type: "Ride", start_date: "2026-09-18T05:00:00Z" },
            { id: 4, type: "Ride", sport_type: "MountainBikeRide", start_date: "2026-09-18T16:00:00Z" },
            { id: 5, type: "Ride", start_date: "2026-09-18T17:00:00Z" },
            { id: 7, type: "Ride", start_date: "2025-09-19T16:00:00Z" },
          ]),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      const detail = /\/activities\/(\d+)/.exec(url);
      if (detail) {
        const id = Number(detail[1]);
        detailIds.push(id);
        const elapsed = id === 4 ? 800 : id === 5 ? 1000 : 700;
        return new Response(
          JSON.stringify({
            type: "Ride",
            segment_efforts: [
              { elapsed_time: elapsed + 100, moving_time: elapsed, start_date: "2026-09-18T16:00:00Z", segment: { id: 7977451 } },
              { elapsed_time: elapsed, moving_time: elapsed, start_date: "2026-09-18T18:00:00Z", segment: { id: 7977451 } },
              { elapsed_time: 100, start_date: "2026-09-18T18:00:00Z", segment: { id: 1 } },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ firstname: "Colt", lastname: "Jones" }), { status: 200 });
    };

    const autumn = stages.filter((stage) => stage.stageKey === "autumn" && (stage.seasonKey === "2026-2027" || stage.seasonKey === "2025-2026"));
    const result = await scanStravaStages({
      accessToken: "access-token-value",
      athleteId: 42,
      stages: autumn,
      secret: SECRET,
      now,
      fetchImpl,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(detailIds.sort((a, b) => a - b)).toEqual([4, 5, 7]);
    expect(result.response.efforts.map((effort) => [effort.seasonKey, effort.elapsedSeconds, effort.stravaActivityId])).toEqual([
      ["2026-2027", 800, 4],
      ["2025-2026", 700, 7],
    ]);
    const signed = verifyScanPayload(result.response.token, SECRET, now.getTime());
    expect(signed?.efforts.map((effort) => effort.elapsedSeconds)).toEqual([800, 700]);
    expect(result.response.suggestedName).toBe("C. Jones");
    expect(JSON.stringify(result)).not.toContain("access-token-value");
  });

  it("stops the scan when Strava rate-limits an activity window", async () => {
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("/athlete/activities")) return new Response("{}", { status: 429 });
      return new Response(JSON.stringify({ firstname: "Ada", lastname: "Lovelace" }), { status: 200 });
    };
    const result = await scanStravaStages({
      accessToken: "access-token-value",
      athleteId: 42,
      stages: stages.filter((stage) => stage.seasonKey === "2026-2027" && stage.stageKey === "autumn"),
      secret: SECRET,
      now,
      fetchImpl,
    });
    expect(result).toMatchObject({ ok: false, status: 429, error: "strava_rate_limited" });
  });
});
