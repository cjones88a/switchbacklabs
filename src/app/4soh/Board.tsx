"use client";

import { Search, X } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { DIVISION_FILTERS, divisionLabel, type DivisionFilter } from "@/lib/foursoh/divisions";
import { formatClock, formatDenverDate, formatPublicRiderName, formatStageDates } from "@/lib/foursoh/format";
import { formatGap, gapBehindSeriesLeader, gapBehindStageLeader } from "@/lib/foursoh/gaps";
import { assignLeaderJerseys, divisionLeaderLabel, seriesRankNumeral, type BoardView, type LeaderJersey } from "@/lib/foursoh/leaders";
import { scoreAwardSeries, scoreSeries, seriesStandings, type Standing } from "@/lib/foursoh/scoring";
import { AWARD_SEGMENTS, SEGMENT_URL, stageSortIndex, stravaSegmentUrl } from "@/lib/foursoh/stages";
import type { BoardResult, BoardStatus, StageRow } from "@/lib/foursoh/types";
import { SubmitPanel } from "./SubmitPanel";
import { ThemeToggle } from "./ThemeToggle";

type TimeField = "elapsedSeconds" | "climbSeconds" | "descentSeconds";

const VIEWS: { id: BoardView; label: string }[] = [
  { id: "overall", label: "Overall" },
  { id: "climb", label: "Climbing" },
  { id: "descent", label: "Descending" },
];

const STAGE_ABBREV: Record<string, string> = {
  autumn: "Aut",
  winter: "Win",
  spring: "Spr",
  summer: "Sum",
};

const PILL_SHORT: Record<DivisionFilter, string> = {
  all: "All",
  mens: "Men's",
  womens: "Women's",
  junior: "Jr",
  singlespeed: "SS",
};

const PILL_LONG: Record<DivisionFilter, string> = {
  all: "All",
  mens: "Men's",
  womens: "Women's",
  junior: "Junior",
  singlespeed: "Single Speed",
};

export function Board({
  embed,
  status,
  stages,
  results,
  season,
  seasons,
  flow,
  errorCode,
}: {
  embed: boolean;
  status: BoardStatus;
  stages: StageRow[];
  results: BoardResult[];
  season: string;
  seasons: string[];
  flow: "submit" | "remove" | null;
  errorCode: string | null;
}) {
  const [seasonKey, setSeasonKey] = useState(season);
  const [division, setDivision] = useState<DivisionFilter>("all");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [boardView, setBoardView] = useState<BoardView>("overall");
  const [stageTab, setStageTab] = useState("series");
  const [refreshing, setRefreshing] = useState(0);

  const seasonStages = useMemo(
    () => stages.filter((stage) => stage.seasonKey === seasonKey).sort((a, b) => stageSortIndex(a.stageKey) - stageSortIndex(b.stageKey) || a.startDate.localeCompare(b.startDate)),
    [stages, seasonKey]
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return results.filter((result) => {
      if (result.seasonKey !== seasonKey) return false;
      if (division !== "all" && result.division !== division) return false;
      if (needle) {
        const stored = result.displayName.toLowerCase();
        const publicName = formatPublicRiderName(result.displayName).toLowerCase();
        if (!stored.includes(needle) && !publicName.includes(needle)) return false;
      }
      return true;
    });
  }, [results, seasonKey, division, query]);

  const field: TimeField = boardView === "climb" ? "climbSeconds" : boardView === "descent" ? "descentSeconds" : "elapsedSeconds";

  const standings = useMemo(() => {
    if (boardView === "overall") {
      return seriesStandings(
        scoreSeries(
          filtered.map((result) => ({
            riderKey: result.riderKey,
            displayName: result.displayName,
            division: result.division,
            stageKey: result.stageKey,
            elapsedSeconds: result.elapsedSeconds,
          }))
        )
      );
    }
    return seriesStandings(
      scoreAwardSeries(
        filtered.map((result) => ({
          riderKey: result.riderKey,
          displayName: result.displayName,
          division: result.division,
          stageKey: result.stageKey,
          seconds: result[field],
        }))
      )
    );
  }, [boardView, filtered, field]);

  const activeStage = seasonStages.find((stage) => stage.stageKey === stageTab) ?? null;
  const stageRows = useMemo(() => (activeStage ? bestStageRows(filtered, activeStage.stageKey, field) : []), [filtered, activeStage, field]);

  const segmentHref = activeStage ? `https://www.strava.com/segments/${activeStage.segmentId}` : SEGMENT_URL;
  const seasonHasResults = results.some((result) => result.seasonKey === seasonKey);
  const emptySeason = !seasonHasResults;
  const filteredOut = filtered.length === 0 && !emptySeason;

  return (
    <main className="mx-auto max-w-5xl px-4 py-3 sm:px-6 sm:py-8">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-medium uppercase tracking-[0.18em] text-gray-500 soh-dark:text-slate-400">Horsetooth</p>
          <h1 className="mt-0.5 font-serif text-xl font-light leading-tight tracking-tight text-gray-900 soh-dark:text-slate-50 sm:text-4xl">Four Seasons of Horsetooth</h1>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 pt-1 sm:pt-4">
          <ThemeToggle />
          <label>
            <span className="sr-only">Season</span>
            <select
              value={seasonKey}
              onChange={(event) => {
                setSeasonKey(event.target.value);
                setStageTab("series");
              }}
              className="h-8 max-w-[7.5rem] rounded-md border border-gray-300 bg-white px-2 text-xs text-gray-900 soh-dark:border-slate-600 soh-dark:bg-slate-900 soh-dark:text-slate-100 sm:max-w-none sm:text-sm"
            >
              {seasons.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="mt-2" key={refreshing}>
        <SubmitPanel embed={embed} flow={flow} errorCode={errorCode} onPublished={() => setRefreshing((value) => value + 1)} />
      </div>

      {status === "unconfigured" ? (
        <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm leading-relaxed text-amber-950 soh-dark:border-amber-400/40 soh-dark:bg-amber-400/10 soh-dark:text-amber-100">
          The leaderboard is ready for a database. <span className="font-medium">DATABASE_URL</span> is not set, so nothing is stored and this page still loads.
        </p>
      ) : null}
      {status === "error" ? (
        <p className="mt-3 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm leading-relaxed text-gray-800 soh-dark:border-slate-700 soh-dark:bg-slate-900 soh-dark:text-slate-200">
          The leaderboard could not be read just now. The page is up, and nothing new was saved from this view.
        </p>
      ) : null}

      <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-gray-100 p-1 soh-dark:bg-slate-800" role="tablist" aria-label="Leaderboard">
        {VIEWS.map((view) => {
          const active = boardView === view.id;
          return (
            <button
              key={view.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setBoardView(view.id)}
              className={`h-8 rounded-lg text-sm font-medium ${active ? "bg-white text-gray-900 shadow-sm soh-dark:bg-slate-950 soh-dark:text-white soh-dark:shadow-none soh-dark:ring-1 soh-dark:ring-slate-600" : "text-gray-500 hover:text-gray-800 soh-dark:text-slate-400 soh-dark:hover:text-slate-100"}`}
            >
              {view.label}
            </button>
          );
        })}
      </div>

      <div className="mt-2 flex gap-1" role="tablist" aria-label="Stage">
        <StageTab active={stageTab === "series"} onClick={() => setStageTab("series")} short="Series" long="Series" />
        {seasonStages.map((stage) => (
          <StageTab
            key={stage.id}
            active={stageTab === stage.stageKey}
            onClick={() => setStageTab(stage.stageKey)}
            short={STAGE_ABBREV[stage.stageKey] ?? stage.label.slice(0, 3)}
            long={stage.label}
          />
        ))}
      </div>

      <div className="mt-2 flex items-center gap-1">
        {searchOpen ? (
          <>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Rider name"
              className="h-8 min-w-0 flex-1 rounded-md border border-gray-300 bg-white px-2 text-sm text-gray-900 placeholder:text-gray-400 soh-dark:border-slate-600 soh-dark:bg-slate-950 soh-dark:text-slate-100 soh-dark:placeholder:text-slate-500"
              type="search"
              aria-label="Search riders"
              autoFocus
            />
            <button
              type="button"
              aria-label="Close search"
              onClick={() => {
                setQuery("");
                setSearchOpen(false);
              }}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-gray-300 bg-white text-gray-700 soh-dark:border-slate-600 soh-dark:bg-slate-900 soh-dark:text-slate-200"
            >
              <X size={15} aria-hidden="true" />
            </button>
          </>
        ) : (
          <>
            <div className="flex min-w-0 flex-1 gap-1" role="group" aria-label="Division">
              {DIVISION_FILTERS.map((item) => {
                const active = division === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    aria-label={PILL_LONG[item.id]}
                    onClick={() => setDivision(item.id)}
                    className={`h-8 min-w-0 flex-1 truncate rounded-full px-0.5 text-[11px] font-medium sm:text-xs ${active ? "bg-gray-900 text-white soh-dark:bg-slate-100 soh-dark:text-slate-950" : "border border-gray-200 bg-white text-gray-700 soh-dark:border-slate-700 soh-dark:bg-slate-900 soh-dark:text-slate-300"}`}
                  >
                    <span className="sm:hidden">{PILL_SHORT[item.id]}</span>
                    <span className="hidden sm:inline">{PILL_LONG[item.id]}</span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              aria-label="Search riders"
              aria-expanded={false}
              onClick={() => setSearchOpen(true)}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-gray-300 bg-white text-gray-700 soh-dark:border-slate-600 soh-dark:bg-slate-900 soh-dark:text-slate-200"
            >
              <Search size={15} aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      <div className="mt-3">
        {stageTab === "series" ? (
          <SeriesList
            standings={standings}
            stages={seasonStages}
            view={boardView}
            showBonus={boardView === "overall"}
            emptySeason={emptySeason}
            filteredOut={filteredOut}
            emptyMessage={emptyMessage(status)}
            noTimesMessage={noTimesMessage(boardView, false)}
          />
        ) : (
          <StageList
            rows={stageRows}
            field={field}
            view={boardView}
            emptySeason={emptySeason}
            filteredOut={filteredOut}
            emptyMessage={emptyMessage(status)}
            noTimesMessage={noTimesMessage(boardView, true)}
          />
        )}
      </div>

      <details className="mt-8 rounded-2xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm leading-relaxed text-gray-700 soh-dark:border-slate-800 soh-dark:bg-slate-900 soh-dark:text-slate-300">
        <summary className="cursor-pointer font-medium text-gray-900 soh-dark:text-slate-100">Rules, scoring, and segments</summary>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>Each stage is the Friday–Monday closest to that solstice or equinox, America/Denver, from 00:00:00 through 23:59:59.</li>
          <li>Times are the fastest effort on that stage&apos;s segment. E-bike and virtual rides are ignored. Private activities are not read.</li>
          <li>Overall ranks riders with at least 3 stages by the sum of their fastest 3 times. Finishing all 4 stages subtracts 20 minutes.</li>
          <li>Climbing and descending use the same ride. They rank the fastest 3 stages once a rider has 3, with no 20-minute bonus.</li>
          <li>Riders with 1 or 2 stages stay in progress and are not given a series place.</li>
          <li>You can remove your name and times after verifying with Strava.</li>
        </ul>
        {seasonStages.length > 0 ? (
          <p className="mt-3 text-xs text-gray-500 soh-dark:text-slate-400">
            {seasonStages.map((stage, index) => (
              <span key={stage.id}>
                {index > 0 ? " · " : ""}
                {stage.label} {formatStageDates(stage.startDate, stage.endDate)}
              </span>
            ))}
          </p>
        ) : null}
        {seasonStages.some((stage) => stage.notes) ? (
          <ul className="mt-2 space-y-1 text-xs text-gray-500 soh-dark:text-slate-400">
            {seasonStages.filter((stage) => stage.notes).map((stage) => (
              <li key={stage.id}>
                <span className="font-medium text-gray-700 soh-dark:text-slate-200">{stage.label}:</span> {stage.notes}
              </li>
            ))}
          </ul>
        ) : null}
        <p className="mt-3 text-[11px] leading-relaxed text-gray-400 soh-dark:text-slate-500">
          <a className="underline decoration-gray-300 underline-offset-2 hover:text-gray-600 soh-dark:decoration-slate-600 soh-dark:hover:text-slate-300" href={segmentHref} target="_blank" rel="noreferrer">
            Official Strava segment
          </a>
          {" · "}
          <a className="underline decoration-gray-300 underline-offset-2 hover:text-gray-600 soh-dark:decoration-slate-600 soh-dark:hover:text-slate-300" href="/privacy">
            Privacy
          </a>
          <span className="mt-1 block">
            Same-activity rule: main + 2 climbs + 3 descents from the same ride.{" "}
            <a className="underline decoration-gray-300 underline-offset-2 hover:text-gray-600 soh-dark:decoration-slate-600 soh-dark:hover:text-slate-300" href={SEGMENT_URL} target="_blank" rel="noreferrer">
              Main
            </a>
            {AWARD_SEGMENTS.map((segment) => (
              <span key={segment.id}>
                {" · "}
                <a className="underline decoration-gray-300 underline-offset-2 hover:text-gray-600 soh-dark:decoration-slate-600 soh-dark:hover:text-slate-300" href={stravaSegmentUrl(segment.id)} target="_blank" rel="noreferrer">
                  {segment.label}
                </a>
              </span>
            ))}
          </span>
        </p>
      </details>
      <span className="sr-only">Board refresh {refreshing}</span>
    </main>
  );
}

function StageTab({ active, onClick, short, long }: { active: boolean; onClick: () => void; short: string; long: string }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      title={long}
      onClick={onClick}
      className={`h-8 min-w-0 flex-1 truncate rounded-full px-1 text-xs font-medium sm:text-sm ${active ? "bg-gray-900 text-white soh-dark:bg-slate-100 soh-dark:text-slate-950" : "border border-gray-200 bg-white text-gray-800 soh-dark:border-slate-700 soh-dark:bg-slate-900 soh-dark:text-slate-300"}`}
    >
      <span className="sm:hidden">{short}</span>
      <span className="hidden sm:inline">{long}</span>
    </button>
  );
}

function emptyMessage(status: BoardStatus): string {
  if (status === "unconfigured") return "Results will show here after the database is connected and a rider opts in.";
  if (status === "error") return "Results will show here when the leaderboard can be read.";
  return "No riders have opted in for this season yet.";
}

function noTimesMessage(view: BoardView, stage: boolean): string {
  if (view === "climb") return stage ? "No climbing times for this stage in the current filter." : "No climbing times in this view.";
  if (view === "descent") return stage ? "No descending times for this stage in the current filter." : "No descending times in this view.";
  return stage ? "No efforts for this stage in the current filter." : "No riders match that filter.";
}

function isWomens(division: string): boolean {
  return division === "womens";
}

/** Rose row with a warm gold wash on the left so a Women's leader reads as both. */
const WOMENS_YELLOW_LEADER_ROW = [
  "bg-[linear-gradient(90deg,rgba(251,191,36,0.38),rgb(255,241,242)_32%)]",
  "hover:bg-[linear-gradient(90deg,rgba(251,191,36,0.5),rgb(255,228,230)_32%)]",
  "soh-dark:bg-[linear-gradient(90deg,rgba(251,191,36,0.28),rgba(244,63,94,0.20)_36%,rgba(244,63,94,0.10))]",
  "soh-dark:hover:bg-[linear-gradient(90deg,rgba(251,191,36,0.36),rgba(244,63,94,0.26)_36%,rgba(244,63,94,0.14))]",
].join(" ");

/** Rose row with a white wash on the left so a Women's climbing leader reads as both. */
const WOMENS_POLKA_LEADER_ROW = [
  "bg-[linear-gradient(90deg,rgba(255,255,255,0.96),rgb(255,241,242)_34%)]",
  "hover:bg-[linear-gradient(90deg,#fff,rgb(255,228,230)_34%)]",
  "soh-dark:bg-[linear-gradient(90deg,rgba(255,255,255,0.16),rgba(244,63,94,0.20)_36%,rgba(244,63,94,0.10))]",
  "soh-dark:hover:bg-[linear-gradient(90deg,rgba(255,255,255,0.22),rgba(244,63,94,0.26)_36%,rgba(244,63,94,0.14))]",
].join(" ");

/** Rose row with a crimson wash on the left so a Women's descending leader reads as both. */
const WOMENS_RED_LEADER_ROW = [
  "bg-[linear-gradient(90deg,rgba(220,38,38,0.34),rgb(255,241,242)_34%)]",
  "hover:bg-[linear-gradient(90deg,rgba(220,38,38,0.46),rgb(255,228,230)_34%)]",
  "soh-dark:bg-[linear-gradient(90deg,rgba(248,113,113,0.42),rgba(244,63,94,0.20)_36%,rgba(244,63,94,0.10))]",
  "soh-dark:hover:bg-[linear-gradient(90deg,rgba(248,113,113,0.52),rgba(244,63,94,0.26)_36%,rgba(244,63,94,0.14))]",
].join(" ");

const YELLOW_LEADER_ROW = "bg-amber-50 hover:bg-amber-100/80 soh-dark:bg-amber-300/10 soh-dark:hover:bg-amber-300/15";
const POLKA_LEADER_ROW = "bg-white hover:bg-rose-50/80 soh-dark:bg-slate-800 soh-dark:hover:bg-slate-700";
const RED_LEADER_ROW = "bg-red-100 hover:bg-red-200/80 soh-dark:bg-red-500/20 soh-dark:hover:bg-red-500/30";

function rowTone(division: string, jersey: LeaderJersey | null): string {
  if (jersey === "yellow" && isWomens(division)) return WOMENS_YELLOW_LEADER_ROW;
  if (jersey === "yellow") return YELLOW_LEADER_ROW;
  if (jersey === "polka" && isWomens(division)) return WOMENS_POLKA_LEADER_ROW;
  if (jersey === "polka") return POLKA_LEADER_ROW;
  if (jersey === "red" && isWomens(division)) return WOMENS_RED_LEADER_ROW;
  if (jersey === "red") return RED_LEADER_ROW;
  if (isWomens(division)) return "bg-rose-50 hover:bg-rose-100 soh-dark:bg-rose-400/10 soh-dark:hover:bg-rose-400/15";
  return "bg-slate-50 hover:bg-slate-100 soh-dark:bg-slate-900 soh-dark:hover:bg-slate-800";
}

/** Same 4px slot as the gold and red bars. Dots come from .soh-polka-rail. */
const POLKA_ACCENT = "border-l-transparent soh-polka-rail";

function accentTone(division: string, jersey: LeaderJersey | null): string {
  if (jersey === "yellow") return "border-l-amber-500 soh-dark:border-l-amber-300";
  if (jersey === "polka") return POLKA_ACCENT;
  if (jersey === "red") return "border-l-[#C8102E] soh-dark:border-l-[#FB7185]";
  return isWomens(division) ? "border-l-rose-400 soh-dark:border-l-rose-300" : "border-l-slate-300 soh-dark:border-l-slate-600";
}

/** Mobile and stage rows paint the wash and the rail on the same element. */
function bandClass(division: string, jersey: LeaderJersey | null): string {
  if (jersey === "polka" && isWomens(division)) return "border-l-transparent soh-womens-polka";
  return `${rowTone(division, jersey)} ${accentTone(division, jersey)}`;
}

const YELLOW_BADGE =
  "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded bg-amber-100 px-1 text-xs font-semibold tabular-nums leading-none text-amber-950 ring-1 ring-inset ring-amber-500 soh-dark:bg-amber-300 soh-dark:text-amber-950 soh-dark:ring-amber-100";
const POLKA_BADGE =
  "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded bg-white px-1 text-xs font-semibold tabular-nums leading-none text-[#9F1239] ring-1 ring-inset ring-[#DC2626] soh-dark:bg-white soh-dark:text-[#9F1239] soh-dark:ring-[#FB7185]";
const RED_BADGE =
  "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded bg-[#C8102E] px-1 text-xs font-semibold tabular-nums leading-none text-white ring-1 ring-inset ring-[#7F1D1D] soh-dark:bg-[#FF3B3B] soh-dark:text-white soh-dark:ring-[#FECACA]";

function rankBadgeClass(jersey: LeaderJersey): string {
  if (jersey === "polka") return POLKA_BADGE;
  if (jersey === "red") return RED_BADGE;
  return YELLOW_BADGE;
}

function pillTone(division: string): string {
  return isWomens(division)
    ? "bg-rose-200 text-rose-950 soh-dark:bg-rose-400/20 soh-dark:text-rose-100 soh-dark:ring-1 soh-dark:ring-inset soh-dark:ring-rose-300/40"
    : "bg-slate-200 text-slate-800 soh-dark:bg-slate-700 soh-dark:text-slate-100";
}

function bestStageRows(results: BoardResult[], stageKey: string, field: TimeField): BoardResult[] {
  const best = new Map<string, BoardResult>();
  for (const result of results) {
    if (result.stageKey !== stageKey) continue;
    const seconds = result[field];
    if (seconds == null || seconds <= 0) continue;
    const previous = best.get(result.riderKey);
    const previousSeconds = previous ? previous[field] : null;
    if (!previous || previousSeconds == null || seconds < previousSeconds) best.set(result.riderKey, result);
  }
  return [...best.values()].sort((a, b) => {
    const left = a[field] ?? 0;
    const right = b[field] ?? 0;
    return left - right || a.displayName.localeCompare(b.displayName) || a.riderKey.localeCompare(b.riderKey);
  });
}

function SeriesList({
  standings,
  stages,
  view,
  showBonus,
  emptySeason,
  filteredOut,
  emptyMessage,
  noTimesMessage,
}: {
  standings: Standing[];
  stages: StageRow[];
  view: BoardView;
  showBonus: boolean;
  emptySeason: boolean;
  filteredOut: boolean;
  emptyMessage: string;
  noTimesMessage: string;
}) {
  if (emptySeason) return <Empty>{emptyMessage}</Empty>;
  if (filteredOut) return <Empty>No riders match that filter.</Empty>;
  if (standings.length === 0) return <Empty>{noTimesMessage}</Empty>;
  const leaders = assignLeaderJerseys(
    view,
    standings.map((standing) => ({ riderKey: standing.riderKey, division: standing.division }))
  );
  const leader = standings[0];
  let place = 0;
  const rows = standings.map((standing) => ({
    standing,
    place: standing.qualified ? ++place : null,
    jersey: leaders.get(standing.riderKey) ?? null,
    gap: gapBehindSeriesLeader(standing, leader),
  }));
  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 soh-dark:border-slate-800">
      <p className="border-b border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-600 soh-dark:border-slate-800 soh-dark:bg-slate-950 soh-dark:text-slate-400">🐴 3+ stages qualified</p>
      <div className="overflow-x-auto">
        <table className="hidden w-full min-w-[640px] border-collapse text-sm sm:table">
          <caption className="sr-only">Series standings</caption>
          <thead>
            <tr className="bg-white text-left text-[11px] font-medium uppercase tracking-[0.12em] text-gray-500 soh-dark:bg-slate-950 soh-dark:text-slate-400">
              <th className="w-10 px-3 py-1.5 font-medium">#</th>
              <th className="px-2 py-1.5 font-medium">Rider</th>
              <th className="px-2 py-1.5 font-medium">Division</th>
              <th className="px-2 py-1.5 font-medium">Stages</th>
              <th className="px-3 py-1.5 text-right font-medium">Time</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <SeriesTableRow key={row.standing.riderKey} place={row.place} standing={row.standing} stages={stages} jersey={row.jersey} gap={row.gap} showBonus={showBonus} />
            ))}
          </tbody>
        </table>
        <ol className="sm:hidden">
          {rows.map((row) => (
            <SeriesMobileRow key={row.standing.riderKey} place={row.place} standing={row.standing} stages={stages} jersey={row.jersey} gap={row.gap} showBonus={showBonus} />
          ))}
        </ol>
      </div>
    </div>
  );
}

function SeriesTableRow({
  place,
  standing,
  stages,
  jersey,
  gap,
  showBonus,
}: {
  place: number | null;
  standing: Standing;
  stages: StageRow[];
  jersey: LeaderJersey | null;
  gap: number | null;
  showBonus: boolean;
}) {
  return (
    <tr className={`border-t border-gray-200 soh-dark:border-slate-800 ${rowTone(standing.division, jersey)}`}>
      <td className={`border-l-4 px-3 py-1.5 ${accentTone(standing.division, jersey)}`}>
        <RankMark place={place} jersey={jersey} />
      </td>
      <td className="px-2 py-1.5">
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <span className="truncate font-medium text-gray-900 soh-dark:text-slate-50">{formatPublicRiderName(standing.displayName)}</span>
          {jersey ? <LeaderJerseyIcon division={standing.division} jersey={jersey} /> : null}
          <QualifiedMark standing={standing} />
        </span>
      </td>
      <td className="px-2 py-1.5">
        <DivisionPill division={standing.division} />
      </td>
      <td className="whitespace-nowrap px-2 py-1.5 text-xs tabular-nums text-gray-600 soh-dark:text-slate-400">
        <StageTimes standing={standing} stages={stages} />
      </td>
      <td className="whitespace-nowrap px-3 py-1.5 text-right">
        <TimeStack seconds={standing.totalSeconds} gap={gap} bonus={showBonus && standing.allFour} />
      </td>
    </tr>
  );
}

function SeriesMobileRow({
  place,
  standing,
  stages,
  jersey,
  gap,
  showBonus,
}: {
  place: number | null;
  standing: Standing;
  stages: StageRow[];
  jersey: LeaderJersey | null;
  gap: number | null;
  showBonus: boolean;
}) {
  return (
    <li className={`border-t border-l-4 border-t-gray-200 px-3 py-1.5 first:border-t-0 soh-dark:border-t-slate-800 ${bandClass(standing.division, jersey)}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <RankMark place={place} jersey={jersey} />
          <span className="truncate text-sm font-medium text-gray-900 soh-dark:text-slate-50">{formatPublicRiderName(standing.displayName)}</span>
          {jersey ? <LeaderJerseyIcon division={standing.division} jersey={jersey} /> : null}
          <QualifiedMark standing={standing} />
        </div>
        <TimeStack seconds={standing.totalSeconds} gap={gap} bonus={showBonus && standing.allFour} />
      </div>
      <div className="mt-1 space-y-1 pl-7">
        <DivisionPill division={standing.division} />
        <p className="text-xs leading-snug tabular-nums text-gray-600 soh-dark:text-slate-400">
          <StageTimes standing={standing} stages={stages} />
        </p>
      </div>
    </li>
  );
}

function StageList({
  rows,
  field,
  view,
  emptySeason,
  filteredOut,
  emptyMessage,
  noTimesMessage,
}: {
  rows: BoardResult[];
  field: TimeField;
  view: BoardView;
  emptySeason: boolean;
  filteredOut: boolean;
  emptyMessage: string;
  noTimesMessage: string;
}) {
  if (emptySeason) return <Empty>{emptyMessage}</Empty>;
  if (filteredOut) return <Empty>No riders match that filter.</Empty>;
  if (rows.length === 0) return <Empty>{noTimesMessage}</Empty>;
  const leaders = assignLeaderJerseys(
    view,
    rows.map((row) => ({ riderKey: row.riderKey, division: row.division }))
  );
  const leaderSeconds = rows[0][field] ?? 0;
  return (
    <ol className="overflow-hidden rounded-2xl border border-gray-200 soh-dark:border-slate-800">
      {rows.map((row, index) => {
        const jersey = leaders.get(row.riderKey) ?? null;
        const publicName = formatPublicRiderName(row.displayName);
        const seconds = row[field] ?? 0;
        return (
          <li key={row.riderKey} className={`flex items-center gap-2 border-t border-l-4 border-t-gray-200 px-3 py-1.5 first:border-t-0 soh-dark:border-t-slate-800 ${bandClass(row.division, jersey)}`}>
            <RankMark place={index + 1} jersey={jersey} />
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              {row.stravaActivityId ? (
                <a href={`https://www.strava.com/activities/${row.stravaActivityId}`} className="truncate text-sm font-medium text-gray-900 hover:underline soh-dark:text-slate-50" target="_blank" rel="noreferrer">
                  {publicName}
                </a>
              ) : (
                <span className="truncate text-sm font-medium text-gray-900 soh-dark:text-slate-50">{publicName}</span>
              )}
              {jersey ? <LeaderJerseyIcon division={row.division} jersey={jersey} /> : null}
              <DivisionPill division={row.division} />
              {row.source === "manual" ? <span className="shrink-0 text-[10px] uppercase tracking-wide text-gray-500 soh-dark:text-slate-400">manual</span> : null}
              <span className="hidden truncate text-xs text-gray-500 soh-dark:text-slate-400 sm:inline">{row.riddenAt ? formatDenverDate(row.riddenAt) : ""}</span>
            </div>
            <TimeStack seconds={seconds} gap={gapBehindStageLeader(seconds, leaderSeconds)} bonus={false} />
          </li>
        );
      })}
    </ol>
  );
}

function RankMark({ place, jersey }: { place: number | null; jersey: LeaderJersey | null }) {
  const label = seriesRankNumeral(place, jersey != null);
  if (!jersey) {
    return <span className="w-5 shrink-0 text-center text-xs tabular-nums text-gray-400 soh-dark:text-slate-500 sm:w-auto sm:text-sm">{label}</span>;
  }
  return <span className={rankBadgeClass(jersey)}>{label}</span>;
}

function LeaderJerseyIcon({ division, jersey }: { division: string; jersey: LeaderJersey }) {
  if (jersey === "polka") return <PolkaDotJersey division={division} />;
  if (jersey === "red") return <RedJersey division={division} />;
  return <YellowJersey division={division} />;
}

const JERSEY_PATH = "M8.2 3.4C9.2 5.4 10.5 6.2 12 6.2s2.8-.8 3.8-2.8l2.8 1.2 1.8 3.6-3.8-.6-.4 12.6H7.8l-.4-12.6-3.8.6 1.8-3.6 2.8-1.2z";
const JERSEY_COLLAR = "M9.2 4.1C10 5.5 11 6.1 12 6.1s2-.6 2.8-2";

function YellowJersey({ division }: { division: string }) {
  const label = divisionLeaderLabel(division);
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" role="img" aria-label={label} className="shrink-0 overflow-visible soh-dark:drop-shadow-[0_0_5px_rgba(246,196,69,0.55)]">
      <title>{label}</title>
      <path
        fill="#F6C445"
        stroke="#92400E"
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeLinecap="round"
        d={JERSEY_PATH}
      />
      <path d={JERSEY_COLLAR} fill="none" stroke="#78350F" strokeWidth="1.15" strokeLinecap="round" />
    </svg>
  );
}

const POLKA_DOTS: [number, number][] = [
  [10.1, 9.7],
  [13.5, 10.5],
  [9.7, 13.2],
  [13.2, 13.9],
  [11.4, 16.7],
];

function PolkaDotJersey({ division }: { division: string }) {
  const label = `${divisionLabel(division)} polka dot jersey`;
  const clipId = `polka-${useId().replace(/:/g, "")}`;
  return (
    <svg
      viewBox="2.8 2.4 18.2 18.6"
      width="17"
      height="17"
      role="img"
      aria-label={label}
      className="shrink-0 overflow-visible drop-shadow-[0_0_0.6px_rgba(15,23,42,0.9)] soh-dark:drop-shadow-[0_0_1px_rgba(248,250,252,0.95)]"
    >
      <title>{label}</title>
      <defs>
        <clipPath id={clipId}>
          <path d={JERSEY_PATH} />
        </clipPath>
      </defs>
      <path d={JERSEY_PATH} fill="#FFFFFF" />
      <g clipPath={`url(#${clipId})`} fill="#DC2626">
        {POLKA_DOTS.map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.55" />
        ))}
      </g>
      <path d={JERSEY_PATH} fill="none" stroke="#1F2937" strokeWidth="1.55" strokeLinejoin="round" strokeLinecap="round" />
      <path d={JERSEY_COLLAR} fill="none" stroke="#1F2937" strokeWidth="1.15" strokeLinecap="round" />
    </svg>
  );
}

function RedJersey({ division }: { division: string }) {
  const label = `${divisionLabel(division)} red jersey`;
  return (
    <svg
      viewBox="0 0 24 24"
      width="15"
      height="15"
      role="img"
      aria-label={label}
      className="shrink-0 overflow-visible soh-dark:drop-shadow-[0_0_5px_rgba(255,59,59,0.55)]"
    >
      <title>{label}</title>
      <path
        d={JERSEY_PATH}
        className="fill-[#C8102E] soh-dark:fill-[#FF3B3B]"
        stroke="#292524"
        strokeWidth="1.6"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <path d={JERSEY_COLLAR} fill="none" className="stroke-[#4C0519] soh-dark:stroke-[#1C1917]" strokeWidth="1.15" strokeLinecap="round" />
    </svg>
  );
}

function QualifiedMark({ standing }: { standing: Standing }) {
  if (!standing.qualified) return null;
  return (
    <span role="img" aria-label="3 or more stages qualified" title="3 or more stages qualified" className="shrink-0 text-sm leading-none">
      🐴
    </span>
  );
}

function DivisionPill({ division }: { division: string }) {
  return <span className={`inline-flex rounded-full px-1.5 py-0.5 text-[10px] font-medium leading-none ${pillTone(division)}`}>{divisionLabel(division)}</span>;
}

function StageTimes({ standing, stages }: { standing: Standing; stages: StageRow[] }) {
  const labels = new Map(stages.map((stage) => [stage.stageKey, stage.label]));
  return (
    <>
      {standing.times.map((stage, index) => {
        const full = labels.get(stage.stageKey) ?? stage.stageKey;
        const short = STAGE_ABBREV[stage.stageKey] ?? full.slice(0, 3);
        return (
          <span key={stage.stageKey} title={`${full} ${formatClock(stage.elapsedSeconds)}`}>
            {index > 0 ? " · " : ""}
            {short} {formatClock(stage.elapsedSeconds)}
          </span>
        );
      })}
    </>
  );
}

function TimeStack({ seconds, gap, bonus }: { seconds: number; gap: number | null; bonus: boolean }) {
  return (
    <div className="shrink-0 text-right leading-none">
      <span className="inline-flex items-center justify-end gap-1">
        {bonus ? (
          <span title="20 minutes subtracted for finishing all four stages" className="rounded bg-gray-900 px-1 py-px text-[10px] font-medium tracking-wide text-white soh-dark:bg-slate-100 soh-dark:text-slate-950">
            -20m
          </span>
        ) : null}
        <span className="text-sm font-medium tabular-nums leading-none text-gray-900 soh-dark:text-slate-50">{formatClock(seconds)}</span>
      </span>
      {gap != null ? (
        <p className="mt-0.5 font-mono text-[10px] tabular-nums leading-none text-gray-400 soh-dark:text-slate-400" title="Time back from the leader">
          {formatGap(gap)}
        </p>
      ) : null}
    </div>
  );
}

function Empty({ children }: { children: string }) {
  return <p className="rounded-2xl border border-dashed border-gray-300 px-4 py-8 text-center text-sm text-gray-600 soh-dark:border-slate-700 soh-dark:text-slate-400">{children}</p>;
}
