"use client";

import { useMemo, useState } from "react";
import { divisionLabel } from "@/lib/foursoh/divisions";
import { formatClock } from "@/lib/foursoh/format";
import { scoreAwardSeries, type SeriesScore, type Standing } from "@/lib/foursoh/scoring";
import { stageSortIndex } from "@/lib/foursoh/stages";
import type { BoardResult, StageRow } from "@/lib/foursoh/types";

/** Same rose wash the main standings use for Women's rows. */
const WOMENS_TINT = "bg-rose-50";
const WOMENS_ACCENT = "border-l-4 border-l-rose-400";

type AwardField = "climbSeconds" | "descentSeconds";
type AwardTab = "climb" | "descent";

export function AwardStrip({
  results,
  stages,
  stageKey,
}: {
  results: BoardResult[];
  stages: StageRow[];
  stageKey: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [award, setAward] = useState<AwardTab>("climb");
  const view = useMemo(
    () => (stageKey ? results.filter((result) => result.stageKey === stageKey) : results),
    [results, stageKey]
  );
  const hasData = view.some((result) => positive(result.climbSeconds) || positive(result.descentSeconds));
  const climbSeries = useMemo(() => scoreAwardSeries(toAwardInputs(results, "climbSeconds")), [results]);
  const descentSeries = useMemo(() => scoreAwardSeries(toAwardInputs(results, "descentSeconds")), [results]);
  const stageClimb = useMemo(
    () => (stageKey ? bestStageEfforts(results, stageKey, "climbSeconds") : []),
    [results, stageKey]
  );
  const stageDescent = useMemo(
    () => (stageKey ? bestStageEfforts(results, stageKey, "descentSeconds") : []),
    [results, stageKey]
  );

  if (!hasData) return null;

  const climbLeaders = stageKey ? stageLeaders(stageClimb, "climbSeconds") : seriesLeaders(climbSeries);
  const descentLeaders = stageKey ? stageLeaders(stageDescent, "descentSeconds") : seriesLeaders(descentSeries);
  const labels = new Map(stages.map((stage) => [stage.stageKey, stage.label]));

  return (
    <section className="mt-8 rounded-2xl border border-gray-200/80 bg-gray-50/60 px-3 py-3 sm:px-4" aria-label="Climbing and descending">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[11px] font-medium uppercase tracking-[0.16em] text-gray-400">Climbing & Descending</h2>
          <p className="mt-1 max-w-xl text-[11px] leading-relaxed text-gray-400">
            Secondary awards from the same ride. Fastest 3 stages once a rider has 3. No 20-minute bonus.
          </p>
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="climb-descent-rankings"
          onClick={() => setOpen((value) => !value)}
          className="shrink-0 text-[11px] text-gray-400 underline decoration-gray-300 underline-offset-2 hover:text-gray-600"
        >
          {open ? "Hide rankings" : "Rankings"}
        </button>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <LeaderGroup title="Climbing" leaders={climbLeaders} />
        <LeaderGroup title="Descending" leaders={descentLeaders} />
      </div>

      <div className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
        <div id="climb-descent-rankings" className="overflow-hidden" inert={open ? undefined : true} aria-hidden={open ? undefined : true}>
          <div className="pt-3">
            <div className="flex gap-1" role="tablist" aria-label="Award rankings">
              <AwardTabButton active={award === "climb"} onClick={() => setAward("climb")}>
                Climber
              </AwardTabButton>
              <AwardTabButton active={award === "descent"} onClick={() => setAward("descent")}>
                Descender
              </AwardTabButton>
            </div>
            <div className="mt-2" role="tabpanel">
              {stageKey ? (
                <StageAwardList rows={award === "climb" ? stageClimb : stageDescent} field={award === "climb" ? "climbSeconds" : "descentSeconds"} />
              ) : (
                <SeriesAwardList score={award === "climb" ? climbSeries : descentSeries} labels={labels} />
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function positive(value: number | null): boolean {
  return value != null && value > 0;
}

function toAwardInputs(results: BoardResult[], field: AwardField) {
  return results.map((result) => ({
    riderKey: result.riderKey,
    displayName: result.displayName,
    division: result.division,
    stageKey: result.stageKey,
    seconds: result[field],
  }));
}

function bestStageEfforts(results: BoardResult[], stageKey: string, field: AwardField): BoardResult[] {
  const best = new Map<string, BoardResult>();
  for (const result of results) {
    if (result.stageKey !== stageKey || !positive(result[field])) continue;
    const previous = best.get(result.riderKey);
    if (!previous || (result[field] ?? 0) < (previous[field] ?? 0)) best.set(result.riderKey, result);
  }
  return [...best.values()].sort(
    (a, b) => (a[field] ?? 0) - (b[field] ?? 0) || a.displayName.localeCompare(b.displayName) || a.riderKey.localeCompare(b.riderKey)
  );
}

type ChipLeader = { division: "mens" | "womens"; name: string; seconds: number; stages?: number };

function seriesLeaders(score: SeriesScore): ChipLeader[] {
  return (["mens", "womens"] as const).flatMap((division) => {
    const standing =
      score.qualified.find((row) => row.division === division) ?? score.inProgress.find((row) => row.division === division);
    if (!standing) return [];
    return [{ division, name: standing.displayName, seconds: standing.totalSeconds, stages: standing.stageCount }];
  });
}

function stageLeaders(rows: BoardResult[], field: AwardField): ChipLeader[] {
  return (["mens", "womens"] as const).flatMap((division) => {
    const row = rows.find((item) => item.division === division);
    const seconds = row?.[field];
    if (!row || !positive(seconds ?? null)) return [];
    return [{ division, name: row.displayName, seconds: seconds as number }];
  });
}

function LeaderGroup({ title, leaders }: { title: string; leaders: ChipLeader[] }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-gray-400">{title}</p>
      {leaders.length === 0 ? (
        <p className="mt-1.5 text-[11px] text-gray-400">No men&apos;s or women&apos;s time yet</p>
      ) : (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {leaders.map((leader) => (
            <LeaderChip key={leader.division} leader={leader} />
          ))}
        </div>
      )}
    </div>
  );
}

function LeaderChip({ leader }: { leader: ChipLeader }) {
  const womens = leader.division === "womens";
  return (
    <span
      className={`inline-flex max-w-full items-baseline gap-1.5 rounded-full border px-2 py-0.5 text-[11px] leading-5 text-gray-600 ${
        womens ? `border-rose-200 ${WOMENS_TINT}` : "border-slate-200 bg-white"
      }`}
    >
      <span className="text-gray-400">{womens ? "Women's" : "Men's"}</span>
      <span className="truncate font-medium text-gray-700">{leader.name}</span>
      <span className="tabular-nums text-gray-500">{formatClock(leader.seconds)}</span>
      {leader.stages != null && leader.stages < 3 ? <span className="text-[10px] text-gray-400">{leader.stages}/3</span> : null}
    </span>
  );
}

function AwardTabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`h-7 rounded-full px-3 text-[11px] font-medium ${active ? "bg-gray-200/90 text-gray-700" : "text-gray-400 hover:text-gray-600"}`}
    >
      {children}
    </button>
  );
}

function SeriesAwardList({ score, labels }: { score: SeriesScore; labels: Map<string, string> }) {
  if (score.qualified.length === 0 && score.inProgress.length === 0) {
    return <p className="px-1 py-3 text-xs text-gray-400">No times in this view.</p>;
  }
  return (
    <div className="space-y-3">
      {score.qualified.length === 0 ? (
        <p className="px-1 text-xs text-gray-400">Nobody in this view has three timed stages yet.</p>
      ) : (
        <ol className="divide-y divide-gray-100 rounded-xl border border-gray-200/80 bg-white/80">
          {score.qualified.map((standing, index) => (
            <SeriesAwardRow key={standing.riderKey} place={index + 1} standing={standing} labels={labels} />
          ))}
        </ol>
      )}
      {score.inProgress.length > 0 ? (
        <div>
          <p className="px-1 text-[10px] font-medium uppercase tracking-[0.14em] text-gray-400">1–2 stages</p>
          <ol className="mt-1.5 divide-y divide-gray-100 rounded-xl border border-gray-200/80 bg-white/80">
            {score.inProgress.map((standing) => (
              <SeriesAwardRow key={standing.riderKey} place={null} standing={standing} labels={labels} />
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}

function SeriesAwardRow({ place, standing, labels }: { place: number | null; standing: Standing; labels: Map<string, string> }) {
  const ordered = [...standing.times].sort(
    (a, b) => stageSortIndex(a.stageKey) - stageSortIndex(b.stageKey) || a.stageKey.localeCompare(b.stageKey)
  );
  return (
    <li className={`grid grid-cols-[auto_1fr_auto] gap-3 px-3 py-2 ${standing.division === "womens" ? `${WOMENS_TINT} ${WOMENS_ACCENT}` : ""}`}>
      <span className="w-4 pt-0.5 text-[11px] tabular-nums text-gray-400">{place ?? "–"}</span>
      <div className="min-w-0">
        <p className="truncate text-xs font-medium text-gray-700">{standing.displayName}</p>
        <p className="text-[10px] text-gray-400">
          {divisionLabel(standing.division)} · {standing.stageCount} of 4
        </p>
        <p className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[10px] tabular-nums text-gray-400">
          {ordered.map((stage) => (
            <span key={stage.stageKey}>
              {labels.get(stage.stageKey) ?? stage.stageKey} {formatClock(stage.elapsedSeconds)}
            </span>
          ))}
        </p>
      </div>
      <p className="text-xs tabular-nums text-gray-600">{formatClock(standing.totalSeconds)}</p>
    </li>
  );
}

function StageAwardList({ rows, field }: { rows: BoardResult[]; field: AwardField }) {
  if (rows.length === 0) return <p className="px-1 py-3 text-xs text-gray-400">No times for this stage in the current filter.</p>;
  return (
    <ol className="divide-y divide-gray-100 rounded-xl border border-gray-200/80 bg-white/80">
      {rows.map((row, index) => (
        <li key={row.riderKey} className={`grid grid-cols-[auto_1fr_auto] gap-3 px-3 py-2 ${row.division === "womens" ? `${WOMENS_TINT} ${WOMENS_ACCENT}` : ""}`}>
          <span className="w-4 text-[11px] tabular-nums text-gray-400">{index + 1}</span>
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-gray-700">{row.displayName}</p>
            <p className="text-[10px] text-gray-400">{divisionLabel(row.division)}</p>
          </div>
          <p className="text-xs tabular-nums text-gray-600">{formatClock(row[field] ?? 0)}</p>
        </li>
      ))}
    </ol>
  );
}
