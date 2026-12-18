"use client";

import { useMemo, useState } from "react";
import { DIVISION_FILTERS, divisionLabel, type DivisionFilter } from "@/lib/foursoh/divisions";
import { formatClock, formatDenverDate, formatStageDates } from "@/lib/foursoh/format";
import { scoreSeries, seriesStandings, type Standing } from "@/lib/foursoh/scoring";
import { AWARD_SEGMENTS, SEGMENT_URL, stageSortIndex, stravaSegmentUrl } from "@/lib/foursoh/stages";
import type { BoardResult, BoardStatus, StageRow } from "@/lib/foursoh/types";
import { AwardStrip } from "./AwardStrip";
import { SubmitPanel } from "./SubmitPanel";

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
  const [tab, setTab] = useState("overall");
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
      if (needle && !result.displayName.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [results, seasonKey, division, query]);

  const series = useMemo(
    () =>
      scoreSeries(
        filtered.map((result) => ({
          riderKey: result.riderKey,
          displayName: result.displayName,
          division: result.division,
          stageKey: result.stageKey,
          elapsedSeconds: result.elapsedSeconds,
        }))
      ),
    [filtered]
  );

  const activeStage = seasonStages.find((stage) => stage.stageKey === tab) ?? null;
  const stageRows = useMemo(() => {
    if (!activeStage) return [];
    const best = new Map<string, BoardResult>();
    for (const result of filtered) {
      if (result.stageKey !== activeStage.stageKey) continue;
      const previous = best.get(result.riderKey);
      if (!previous || result.elapsedSeconds < previous.elapsedSeconds) best.set(result.riderKey, result);
    }
    return [...best.values()].sort((a, b) => a.elapsedSeconds - b.elapsedSeconds || a.displayName.localeCompare(b.displayName));
  }, [filtered, activeStage]);

  const segmentHref = activeStage ? `https://www.strava.com/segments/${activeStage.segmentId}` : SEGMENT_URL;
  const seasonHasResults = results.some((result) => result.seasonKey === seasonKey);
  const emptySeason = !seasonHasResults;

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-gray-500">Horsetooth</p>
      <h1 className="mt-2 font-serif text-4xl font-light tracking-tight text-gray-900 sm:text-5xl">Four Seasons of Horsetooth</h1>
      <p className="mt-4 max-w-2xl text-base leading-relaxed text-gray-600">
        An opt-in leaderboard for the seasonal segment. A rider appears only after they confirm a display name, a division, and the efforts they want public.
      </p>

      <div className="mt-6 flex flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
        <a href={segmentHref} className="font-medium text-gray-900 underline underline-offset-4" target="_blank" rel="noreferrer">
          Official Strava segment
        </a>
        <a href="/privacy" className="text-gray-500 underline-offset-4 hover:text-gray-900 hover:underline">
          Privacy
        </a>
      </div>

      <details className="mt-6 rounded-2xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm leading-relaxed text-gray-700" open={!flow}>
        <summary className="cursor-pointer font-medium text-gray-900">Rules</summary>
        <ul className="mt-3 list-disc space-y-2 pl-5">
          <li>Each stage is the Friday–Monday closest to that solstice or equinox, America/Denver, from 00:00:00 through 23:59:59.</li>
          <li>Times are the fastest effort on that stage&apos;s segment. E-bike and virtual rides are ignored. Private activities are not read.</li>
          <li>Overall ranks riders with at least 3 stages by the sum of their fastest 3 times. Finishing all 4 stages subtracts 20 minutes.</li>
          <li>Riders with 1 or 2 stages stay in progress and are not given a series place.</li>
          <li>You can remove your name and times after verifying with Strava.</li>
        </ul>
        <p className="mt-3 text-[11px] leading-relaxed text-gray-400">
          Same-activity rule: main + 2 climbs + 3 descents from the same ride.{" "}
          <a className="underline decoration-gray-300 underline-offset-2 hover:text-gray-600" href={SEGMENT_URL} target="_blank" rel="noreferrer">
            Main
          </a>
          {AWARD_SEGMENTS.map((segment) => (
            <span key={segment.id}>
              {" · "}
              <a
                className="underline decoration-gray-300 underline-offset-2 hover:text-gray-600"
                href={stravaSegmentUrl(segment.id)}
                target="_blank"
                rel="noreferrer"
              >
                {segment.label}
              </a>
            </span>
          ))}
        </p>
      </details>

      {status === "unconfigured" ? (
        <p className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4 text-sm leading-relaxed text-amber-950">
          The leaderboard is ready for a database. <span className="font-medium">DATABASE_URL</span> is not set, so nothing is stored and this page still loads. Opted-in results will show here once the database is connected.
        </p>
      ) : null}
      {status === "error" ? (
        <p className="mt-6 rounded-2xl border border-gray-200 bg-gray-50 px-4 py-4 text-sm leading-relaxed text-gray-800">
          The leaderboard could not be read just now. The page is up, and nothing new was saved from this view.
        </p>
      ) : null}

      <div className="mt-6">
        <SubmitPanel embed={embed} flow={flow} errorCode={errorCode} onPublished={() => setRefreshing((value) => value + 1)} />
      </div>

      <div className="mt-8 grid gap-3 sm:grid-cols-3" key={refreshing}>
        <label className="text-sm">
          <span className="mb-1 block text-gray-600">Season</span>
          <select
            value={seasonKey}
            onChange={(event) => {
              setSeasonKey(event.target.value);
              setTab("overall");
            }}
            className="h-11 w-full rounded-md border border-gray-300 bg-white px-3"
          >
            {seasons.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-gray-600">Division</span>
          <select value={division} onChange={(event) => setDivision(event.target.value as DivisionFilter)} className="h-11 w-full rounded-md border border-gray-300 bg-white px-3">
            {DIVISION_FILTERS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block text-gray-600">Rider</span>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search"
            className="h-11 w-full rounded-md border border-gray-300 px-3"
            type="search"
          />
        </label>
      </div>

      <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
        <TabButton active={tab === "overall"} onClick={() => setTab("overall")}>
          Overall Series
        </TabButton>
        {seasonStages.map((stage) => (
          <TabButton key={stage.id} active={tab === stage.stageKey} onClick={() => setTab(stage.stageKey)}>
            {stage.label}
          </TabButton>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-2 text-xs text-gray-500">
        {seasonStages.map((stage) => (
          <span key={stage.id} className="rounded-full border border-gray-200 px-2 py-1">
            {stage.label} {formatStageDates(stage.startDate, stage.endDate)}
          </span>
        ))}
      </div>
      {seasonStages.some((stage) => stage.notes) ? (
        <ul className="mt-3 space-y-1 text-sm text-gray-600">
          {seasonStages.filter((stage) => stage.notes).map((stage) => (
            <li key={stage.id}>
              <span className="font-medium text-gray-800">{stage.label}:</span> {stage.notes}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-6">
        {tab === "overall" ? (
          <Overall
            standings={seriesStandings(series)}
            stages={seasonStages}
            emptySeason={emptySeason}
            filteredOut={filtered.length === 0 && !emptySeason}
            emptyMessage={emptyMessage(status)}
          />
        ) : (
          <StageList rows={stageRows} emptySeason={emptySeason} emptyMessage={emptyMessage(status)} />
        )}
      </div>
      <AwardStrip results={filtered} stages={seasonStages} stageKey={activeStage?.stageKey ?? null} />
      <span className="sr-only">Board refresh {refreshing}</span>
    </main>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`h-10 shrink-0 rounded-full px-4 text-sm font-medium ${active ? "bg-gray-900 text-white" : "border border-gray-300 bg-white text-gray-800"}`}
    >
      {children}
    </button>
  );
}

function emptyMessage(status: BoardStatus): string {
  if (status === "unconfigured") return "Results will show here after the database is connected and a rider opts in.";
  if (status === "error") return "Results will show here when the leaderboard can be read.";
  return "No riders have opted in for this season yet.";
}

const STAGE_ABBREV: Record<string, string> = {
  autumn: "Aut",
  winter: "Win",
  spring: "Spr",
  summer: "Sum",
};

function isWomens(division: string): boolean {
  return division === "womens";
}

function rowTone(division: string): string {
  return isWomens(division) ? "bg-rose-50 hover:bg-rose-100" : "bg-slate-50 hover:bg-slate-100";
}

function accentTone(division: string): string {
  return isWomens(division) ? "border-l-rose-400" : "border-l-slate-300";
}

function pillTone(division: string): string {
  return isWomens(division) ? "bg-rose-200 text-rose-950" : "bg-slate-200 text-slate-800";
}

function Overall({
  standings,
  stages,
  emptySeason,
  filteredOut,
  emptyMessage,
}: {
  standings: Standing[];
  stages: StageRow[];
  emptySeason: boolean;
  filteredOut: boolean;
  emptyMessage: string;
}) {
  if (emptySeason) return <Empty>{emptyMessage}</Empty>;
  if (filteredOut || standings.length === 0) return <Empty>{filteredOut ? "No riders match that filter." : emptyMessage}</Empty>;
  let place = 0;
  const rows = standings.map((standing) => ({
    standing,
    place: standing.qualified ? ++place : null,
  }));
  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200">
      <p className="border-b border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-600">🐴 3+ stages qualified</p>
      <div className="overflow-x-auto">
        <table className="hidden w-full min-w-[640px] border-collapse text-sm sm:table">
          <caption className="sr-only">Overall series</caption>
          <thead>
            <tr className="bg-white text-left text-[11px] font-medium uppercase tracking-[0.12em] text-gray-500">
              <th className="w-10 px-3 py-1.5 font-medium">#</th>
              <th className="px-2 py-1.5 font-medium">Rider</th>
              <th className="px-2 py-1.5 font-medium">Division</th>
              <th className="px-2 py-1.5 font-medium">Stages</th>
              <th className="px-3 py-1.5 text-right font-medium">Time</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <OverallTableRow key={row.standing.riderKey} place={row.place} standing={row.standing} stages={stages} />
            ))}
          </tbody>
        </table>
        <ol className="sm:hidden">
          {rows.map((row) => (
            <OverallMobileRow key={row.standing.riderKey} place={row.place} standing={row.standing} stages={stages} />
          ))}
        </ol>
      </div>
    </div>
  );
}

function OverallTableRow({ place, standing, stages }: { place: number | null; standing: Standing; stages: StageRow[] }) {
  return (
    <tr className={`border-t border-gray-200 ${rowTone(standing.division)}`}>
      <td className={`border-l-4 px-3 py-1.5 tabular-nums text-gray-400 ${accentTone(standing.division)}`}>{place ?? "–"}</td>
      <td className="px-2 py-1.5">
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <span className="truncate font-medium text-gray-900">{standing.displayName}</span>
          <QualifiedMark standing={standing} />
        </span>
      </td>
      <td className="px-2 py-1.5">
        <DivisionPill division={standing.division} />
      </td>
      <td className="whitespace-nowrap px-2 py-1.5 text-xs tabular-nums text-gray-600">
        <StageTimes standing={standing} stages={stages} />
      </td>
      <td className="whitespace-nowrap px-3 py-1.5 text-right">
        <TimeCell standing={standing} />
      </td>
    </tr>
  );
}

function OverallMobileRow({ place, standing, stages }: { place: number | null; standing: Standing; stages: StageRow[] }) {
  return (
    <li className={`border-t border-l-4 border-t-gray-200 px-3 py-2 first:border-t-0 ${rowTone(standing.division)} ${accentTone(standing.division)}`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="w-5 shrink-0 text-xs tabular-nums text-gray-400">{place ?? "–"}</span>
          <span className="truncate text-sm font-medium text-gray-900">{standing.displayName}</span>
          <QualifiedMark standing={standing} />
        </div>
        <TimeCell standing={standing} />
      </div>
      <div className="mt-1 space-y-1 pl-7">
        <DivisionPill division={standing.division} />
        <p className="text-xs leading-snug tabular-nums text-gray-600">
          <StageTimes standing={standing} stages={stages} />
        </p>
      </div>
    </li>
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

function TimeCell({ standing }: { standing: Standing }) {
  return (
    <span className="inline-flex items-center justify-end gap-1.5">
      {standing.allFour ? (
        <span title="20 minutes subtracted for finishing all four stages" className="rounded bg-gray-900 px-1 py-px text-[10px] font-medium tracking-wide text-white">
          -20m
        </span>
      ) : null}
      <span className="text-sm font-medium tabular-nums text-gray-900">{formatClock(standing.totalSeconds)}</span>
    </span>
  );
}

function StageList({ rows, emptySeason, emptyMessage }: { rows: BoardResult[]; emptySeason: boolean; emptyMessage: string }) {
  if (emptySeason) return <Empty>{emptyMessage}</Empty>;
  if (rows.length === 0) return <Empty>No efforts for this stage in the current filter.</Empty>;
  return (
    <ol className="overflow-hidden rounded-2xl border border-gray-200">
      {rows.map((row, index) => (
        <li key={row.riderKey} className={`flex items-center gap-2 border-t border-l-4 border-t-gray-200 px-3 py-1.5 first:border-t-0 ${rowTone(row.division)} ${accentTone(row.division)}`}>
          <span className="w-5 shrink-0 text-xs tabular-nums text-gray-400">{index + 1}</span>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {row.stravaActivityId ? (
              <a
                href={`https://www.strava.com/activities/${row.stravaActivityId}`}
                className="truncate text-sm font-medium text-gray-900 hover:underline"
                target="_blank"
                rel="noreferrer"
              >
                {row.displayName}
              </a>
            ) : (
              <span className="truncate text-sm font-medium text-gray-900">{row.displayName}</span>
            )}
            <DivisionPill division={row.division} />
            {row.source === "manual" ? <span className="shrink-0 text-[10px] uppercase tracking-wide text-gray-500">manual</span> : null}
            <span className="hidden truncate text-xs text-gray-500 sm:inline">{row.riddenAt ? formatDenverDate(row.riddenAt) : ""}</span>
          </div>
          <span className="shrink-0 text-sm font-medium tabular-nums text-gray-900">{formatClock(row.elapsedSeconds)}</span>
        </li>
      ))}
    </ol>
  );
}

function Empty({ children }: { children: string }) {
  return <p className="rounded-2xl border border-dashed border-gray-300 px-4 py-8 text-center text-sm text-gray-600">{children}</p>;
}
