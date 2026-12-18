"use client";

import { useMemo, useState } from "react";
import { DIVISION_IDS, DIVISION_LABEL, divisionLabel } from "@/lib/foursoh/divisions";
import { formatClock } from "@/lib/foursoh/format";
import type { BoardResult, BoardStatus, StageRow } from "@/lib/foursoh/types";
import { ThemeToggle } from "../ThemeToggle";

const field = "h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-sm text-gray-900 soh-dark:border-slate-600 soh-dark:bg-slate-950 soh-dark:text-slate-100";

export function AdminApp({ status, stages, results, seasons }: { status: BoardStatus; stages: StageRow[]; results: BoardResult[]; seasons: string[] }) {
  const [season, setSeason] = useState(seasons[0] ?? "2026-2027");
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const seasonStages = useMemo(() => stages.filter((stage) => stage.seasonKey === season), [stages, season]);
  const seasonResults = results.filter((result) => result.seasonKey === season);

  async function send(url: string, method: string, body?: unknown) {
    setPending(true);
    setNotice(null);
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const payload = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) {
        setNotice(payload?.message || "That change was not saved.");
        setPending(false);
        return false;
      }
      setPending(false);
      window.location.reload();
      return true;
    } catch {
      setNotice("That change was not saved.");
      setPending(false);
      return false;
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-gray-500 soh-dark:text-slate-400">Admin</p>
          <h1 className="mt-2 font-serif text-4xl font-light text-gray-900 soh-dark:text-slate-50">Four Seasons of Horsetooth</h1>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <button
            type="button"
            className="h-11 rounded-md border border-gray-300 px-4 text-sm soh-dark:border-slate-600 soh-dark:text-slate-100"
            onClick={() => send("/api/4soh/admin/logout", "POST")}
          >
            Sign out
          </button>
        </div>
      </div>

      {status === "unconfigured" ? (
        <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 soh-dark:border-amber-400/40 soh-dark:bg-amber-400/10 soh-dark:text-amber-100">
          DATABASE_URL is not set. Stage edits and manual results stay unavailable until the database is connected.
        </p>
      ) : null}
      {status === "error" ? (
        <p className="mt-6 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-800 soh-dark:border-slate-700 soh-dark:bg-slate-900 soh-dark:text-slate-200">The database could not be read. Nothing was changed.</p>
      ) : null}
      {notice ? <p className="mt-4 text-sm text-gray-800 soh-dark:text-slate-200">{notice}</p> : null}

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="text-sm">
          <span className="mb-1 block text-gray-600 soh-dark:text-slate-400">Season</span>
          <select className={field} value={season} onChange={(event) => setSeason(event.target.value)}>
            {seasons.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <a className="inline-flex h-11 items-center rounded-md bg-gray-900 px-4 text-sm font-medium text-white soh-dark:bg-slate-100 soh-dark:text-slate-950" href={`/api/4soh/admin/export?season=${encodeURIComponent(season)}`}>
          Export CSV
        </a>
      </div>

      <section className="mt-8">
        <h2 className="font-serif text-2xl font-light text-gray-900 soh-dark:text-slate-50">Stages</h2>
        <div className="mt-4 space-y-4">
          {seasonStages.map((stage) => (
            <StageEditor key={stage.id} stage={stage} disabled={pending || status !== "ready"} onSave={(body) => send("/api/4soh/admin/stages", "PATCH", body)} />
          ))}
          {seasonStages.length === 0 ? <p className="text-sm text-gray-600 soh-dark:text-slate-400">No stages stored for this season.</p> : null}
        </div>
        <NewStageForm disabled={pending || status !== "ready"} onCreate={(body) => send("/api/4soh/admin/stages", "POST", body)} />
      </section>

      <section className="mt-10">
        <h2 className="font-serif text-2xl font-light text-gray-900 soh-dark:text-slate-50">Manual result</h2>
        <ManualForm stages={seasonStages} disabled={pending || status !== "ready"} onCreate={(body) => send("/api/4soh/admin/results", "POST", body)} />
        <ul className="mt-4 divide-y divide-gray-100 rounded-2xl border border-gray-200 soh-dark:divide-slate-800 soh-dark:border-slate-700">
          {seasonResults.map((result) => (
            <li key={result.resultId} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <div>
                <p className="font-medium text-gray-900 soh-dark:text-slate-50">{result.displayName}</p>
                <p className="text-xs text-gray-500 soh-dark:text-slate-400">
                  {divisionLabel(result.division)} · {result.stageKey} · {formatClock(result.elapsedSeconds)} · {result.source}
                </p>
              </div>
              {result.source === "manual" ? (
                <button
                  type="button"
                  disabled={pending || status !== "ready"}
                  className="h-10 rounded-md border border-gray-300 px-3 text-xs soh-dark:border-slate-600 soh-dark:text-slate-100"
                  onClick={() => send("/api/4soh/admin/results", "DELETE", { id: result.resultId })}
                >
                  Delete
                </button>
              ) : (
                <span className="text-xs text-gray-400 soh-dark:text-slate-500">Rider removes</span>
              )}
            </li>
          ))}
          {seasonResults.length === 0 ? <li className="px-4 py-6 text-sm text-gray-600 soh-dark:text-slate-400">No results for this season.</li> : null}
        </ul>
      </section>
    </main>
  );
}

function StageEditor({
  stage,
  disabled,
  onSave,
}: {
  stage: StageRow;
  disabled: boolean;
  onSave: (body: { id: number; startDate: string; endDate: string; segmentId: number; notes: string }) => void;
}) {
  const [startDate, setStartDate] = useState(stage.startDate);
  const [endDate, setEndDate] = useState(stage.endDate);
  const [segmentId, setSegmentId] = useState(String(stage.segmentId));
  const [notes, setNotes] = useState(stage.notes ?? "");
  return (
    <form
      className="grid gap-3 rounded-2xl border border-gray-200 p-4 soh-dark:border-slate-700 soh-dark:bg-slate-900 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ id: stage.id, startDate, endDate, segmentId: Number(segmentId), notes });
      }}
    >
      <p className="sm:col-span-2 text-sm font-medium text-gray-900 soh-dark:text-slate-50">
        {stage.label} <span className="font-normal text-gray-500 soh-dark:text-slate-400">{stage.stageKey}</span>
      </p>
      <label className="text-sm">
        Start
        <input type="date" className={field} value={startDate} onChange={(event) => setStartDate(event.target.value)} />
      </label>
      <label className="text-sm">
        End
        <input type="date" className={field} value={endDate} onChange={(event) => setEndDate(event.target.value)} />
      </label>
      <label className="text-sm">
        Segment id
        <input className={field} value={segmentId} onChange={(event) => setSegmentId(event.target.value)} inputMode="numeric" />
      </label>
      <label className="text-sm">
        Notes
        <input className={field} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Weather shift" />
      </label>
      <button type="submit" disabled={disabled || stage.id < 0} className="h-11 rounded-md bg-gray-900 px-4 text-sm font-medium text-white disabled:bg-gray-300 soh-dark:bg-slate-100 soh-dark:text-slate-950 soh-dark:disabled:bg-slate-700 soh-dark:disabled:text-slate-400 sm:col-span-2">
        Save stage
      </button>
    </form>
  );
}

function NewStageForm({
  disabled,
  onCreate,
}: {
  disabled: boolean;
  onCreate: (body: Record<string, string>) => void;
}) {
  const [form, setForm] = useState({ seasonKey: "2026-2027", stageKey: "", label: "", startDate: "", endDate: "", segmentId: "7977451", notes: "" });
  function set(key: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }
  return (
    <form
      className="mt-4 grid gap-3 rounded-2xl border border-dashed border-gray-300 p-4 soh-dark:border-slate-600 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        onCreate(form);
      }}
    >
      <p className="sm:col-span-2 text-sm font-medium text-gray-900 soh-dark:text-slate-50">Add a stage</p>
      <input className={field} placeholder="2026-2027" value={form.seasonKey} onChange={(event) => set("seasonKey", event.target.value)} />
      <input className={field} placeholder="stage key" value={form.stageKey} onChange={(event) => set("stageKey", event.target.value)} />
      <input className={field} placeholder="Label" value={form.label} onChange={(event) => set("label", event.target.value)} />
      <input className={field} placeholder="Segment id" value={form.segmentId} onChange={(event) => set("segmentId", event.target.value)} />
      <input type="date" className={field} value={form.startDate} onChange={(event) => set("startDate", event.target.value)} />
      <input type="date" className={field} value={form.endDate} onChange={(event) => set("endDate", event.target.value)} />
      <input className={`${field} sm:col-span-2`} placeholder="Notes" value={form.notes} onChange={(event) => set("notes", event.target.value)} />
      <button type="submit" disabled={disabled} className="h-11 rounded-md border border-gray-900 px-4 text-sm font-medium soh-dark:border-slate-300 soh-dark:text-slate-100 disabled:opacity-40 sm:col-span-2">
        Add stage
      </button>
    </form>
  );
}

function ManualForm({
  stages,
  disabled,
  onCreate,
}: {
  stages: StageRow[];
  disabled: boolean;
  onCreate: (body: Record<string, string | number>) => void;
}) {
  const [riderName, setRiderName] = useState("");
  const [division, setDivision] = useState("mens");
  const [stageId, setStageId] = useState(stages[0] ? String(stages[0].id) : "");
  const [elapsed, setElapsed] = useState("");
  const [riddenOn, setRiddenOn] = useState("");
  return (
    <form
      className="mt-4 grid gap-3 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        onCreate({ riderName, division, stageId: Number(stageId), elapsed, riddenOn });
      }}
    >
      <input className={field} placeholder="Rider name" value={riderName} onChange={(event) => setRiderName(event.target.value)} />
      <select className={field} value={division} onChange={(event) => setDivision(event.target.value)}>
        {DIVISION_IDS.map((id) => (
          <option key={id} value={id}>
            {DIVISION_LABEL[id]}
          </option>
        ))}
      </select>
      <select className={field} value={stageId} onChange={(event) => setStageId(event.target.value)}>
        {stages.map((stage) => (
          <option key={stage.id} value={stage.id}>
            {stage.label}
          </option>
        ))}
      </select>
      <input className={field} placeholder="Time, 20:15 or seconds" value={elapsed} onChange={(event) => setElapsed(event.target.value)} />
      <input type="date" className={field} value={riddenOn} onChange={(event) => setRiddenOn(event.target.value)} />
      <button type="submit" disabled={disabled || stages.length === 0} className="h-11 rounded-md bg-gray-900 px-4 text-sm font-medium text-white disabled:bg-gray-300 soh-dark:bg-slate-100 soh-dark:text-slate-950 soh-dark:disabled:bg-slate-700 soh-dark:disabled:text-slate-400">
        Add manual result
      </button>
    </form>
  );
}
