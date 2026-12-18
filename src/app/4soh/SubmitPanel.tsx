"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DIVISION_IDS, DIVISION_LABEL, type Division } from "@/lib/foursoh/divisions";
import { formatClock, formatStageDates } from "@/lib/foursoh/format";
import type { ScanEffortView, ScanResponse } from "@/lib/foursoh/types";

const OAUTH_ERRORS: Record<string, string> = {
  access_denied: "Strava access was declined. Private activities are not requested.",
  missing_code: "Strava did not finish connecting. Start again.",
  token_exchange_failed: "Strava rejected the connection. Try again.",
  invalid_token_response: "Strava returned an incomplete login. Nothing was saved.",
  server_misconfigured: "Strava submit is not configured on the server yet. The leaderboard still loads.",
};

function oauthMessage(code: string | null): string | null {
  if (!code) return null;
  return OAUTH_ERRORS[code] ?? "Strava did not finish connecting. Start again.";
}

function isScanResponse(value: unknown): value is ScanResponse {
  if (!value || typeof value !== "object") return false;
  const row = value as Partial<ScanResponse>;
  return typeof row.token === "string" && Array.isArray(row.efforts) && typeof row.suggestedName === "string";
}

export function SubmitPanel({
  embed,
  flow,
  errorCode,
  onPublished,
}: {
  embed: boolean;
  flow: "submit" | "remove" | null;
  errorCode: string | null;
  onPublished: () => void;
}) {
  const router = useRouter();
  const next = embed ? "/4soh?embed=1" : "/4soh";
  const submitHref = `/api/strava/authorize?intent=4soh_submit&next=${encodeURIComponent(next)}`;
  const removeHref = `/api/strava/authorize?intent=4soh_remove&next=${encodeURIComponent(next)}`;
  const [notice, setNotice] = useState<string | null>(oauthMessage(errorCode));
  const [scanning, setScanning] = useState(flow === "submit");
  const [scan, setScan] = useState<ScanResponse | null>(null);
  const [checked, setChecked] = useState<number[]>([]);
  const [name, setName] = useState("");
  const [division, setDivision] = useState<Division | "">("");
  const [consent, setConsent] = useState(false);
  const [pending, setPending] = useState(false);
  const [removeReady, setRemoveReady] = useState(flow === "remove");

  useEffect(() => {
    if (!flow && !errorCode) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("flow");
    url.searchParams.delete("connected");
    url.searchParams.delete("error");
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }, [flow, errorCode]);

  useEffect(() => {
    if (flow !== "submit") return;
    let cancelled = false;
    setScanning(true);
    fetch("/api/4soh/scan", { method: "POST" })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        if (cancelled) return;
        if (!res.ok || !isScanResponse(body)) {
          setNotice(body?.message || "The scan didn't finish. Nothing was saved.");
          setScanning(false);
          return;
        }
        setScan(body);
        setName(body.suggestedName);
        setChecked(body.efforts.map((effort) => effort.stageId));
        setScanning(false);
      })
      .catch(() => {
        if (!cancelled) {
          setNotice("The scan didn't finish. Nothing was saved.");
          setScanning(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [flow]);

  async function publish() {
    if (!scan || pending) return;
    setPending(true);
    setNotice(null);
    try {
      const res = await fetch("/api/4soh/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: scan.token,
          displayName: name,
          division,
          stageIds: checked,
          consent,
        }),
      });
      const body = (await res.json().catch(() => null)) as { message?: string; published?: number; keptFaster?: number } | null;
      if (!res.ok) {
        setNotice(body?.message || "The results could not be saved.");
        setPending(false);
        return;
      }
      const published = typeof body?.published === "number" ? body.published : 0;
      const keptFaster = typeof body?.keptFaster === "number" ? body.keptFaster : 0;
      const parts: string[] = [];
      if (published > 0) parts.push(`Published ${published} ${published === 1 ? "effort" : "efforts"}.`);
      if (keptFaster > 0) {
        parts.push(`Kept the faster time already on the board for ${keptFaster} ${keptFaster === 1 ? "stage" : "stages"}.`);
      }
      setNotice(parts.join(" ") || "Nothing new was published.");
      setScan(null);
      setConsent(false);
      setPending(false);
      onPublished();
      router.refresh();
    } catch {
      setNotice("The results could not be saved.");
      setPending(false);
    }
  }

  async function removeResults() {
    if (pending) return;
    setPending(true);
    setNotice(null);
    try {
      const res = await fetch("/api/4soh/remove", { method: "POST" });
      const body = (await res.json().catch(() => null)) as { message?: string; removed?: boolean } | null;
      if (!res.ok) {
        setNotice(body?.message || "The results could not be removed.");
        setPending(false);
        return;
      }
      setNotice(body?.removed ? "Your display name, division, and times were removed." : "No leaderboard row was stored for this Strava account.");
      setRemoveReady(false);
      setPending(false);
      onPublished();
      router.refresh();
    } catch {
      setNotice("The results could not be removed.");
      setPending(false);
    }
  }

  function toggle(stageId: number) {
    setChecked((current) => (current.includes(stageId) ? current.filter((id) => id !== stageId) : [...current, stageId]));
  }

  const canPublish = Boolean(scan && scan.token && name.trim() && division && consent && checked.length > 0 && !pending);

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-[0_10px_30px_-18px_rgba(17,24,39,0.35)] sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="font-serif text-2xl font-light text-gray-900">Submit a ride</h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-gray-600">
            Strava is read with <span className="font-medium text-gray-800">read,activity:read</span>. Private activities are not requested. The access token stays in an encrypted cookie for 15 minutes and is not saved in the database.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:items-stretch">
          <a
            href={submitHref}
            target={embed ? "_top" : undefined}
            className="inline-flex h-11 items-center justify-center rounded-md bg-gray-900 px-4 text-sm font-medium text-white hover:bg-gray-800"
          >
            Submit with Strava
          </a>
          <a
            href={removeHref}
            target={embed ? "_top" : undefined}
            className="inline-flex h-11 items-center justify-center rounded-md border border-gray-300 px-4 text-sm font-medium text-gray-900 hover:bg-gray-50"
          >
            Remove my results
          </a>
        </div>
      </div>

      {notice ? <p className="mt-4 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-800">{notice}</p> : null}
      {scanning ? <p className="mt-4 text-sm text-gray-600">Looking for segment efforts inside the stage windows…</p> : null}

      {scan && scan.efforts.length === 0 ? (
        <p className="mt-4 text-sm text-gray-700">No matching efforts were found in the stage windows through today. Nothing was saved.</p>
      ) : null}
      {scan?.truncated ? (
        <p className="mt-4 text-sm text-gray-700">
          A stage window had more rides than this scan reads. The time shown is the fastest effort among the rides that were read.
        </p>
      ) : null}

      {scan && scan.efforts.length > 0 ? (
        <div className="mt-5 border-t border-gray-100 pt-5">
          <h3 className="text-sm font-medium text-gray-900">Preview and confirm</h3>
          <p className="mt-1 text-sm text-gray-600">Uncheck any effort you do not want on the public board. Times come from the verified scan and cannot be edited here.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-1 block text-gray-700">Display name</span>
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={80}
                className="h-11 w-full rounded-md border border-gray-300 px-3 text-gray-900"
                autoComplete="nickname"
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block text-gray-700">Division</span>
              <select
                value={division}
                onChange={(event) => setDivision(event.target.value as Division | "")}
                className="h-11 w-full rounded-md border border-gray-300 bg-white px-3 text-gray-900"
              >
                <option value="">Choose a division</option>
                {DIVISION_IDS.map((id) => (
                  <option key={id} value={id}>
                    {DIVISION_LABEL[id]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <ul className="mt-4 divide-y divide-gray-100 rounded-xl border border-gray-200">
            {scan.efforts.map((effort) => (
              <EffortRow key={effort.stageId} effort={effort} checked={checked.includes(effort.stageId)} onToggle={() => toggle(effort.stageId)} />
            ))}
          </ul>
          <label className="mt-4 flex items-start gap-3 text-sm text-gray-800">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              className="mt-1 h-4 w-4"
            />
            <span>
              Publish my display name, division, and the selected times on the public leaderboard. I can remove them later.{" "}
              <a href="/privacy" className="underline underline-offset-2">
                Privacy policy
              </a>
              .
            </span>
          </label>
          <button
            type="button"
            disabled={!canPublish}
            onClick={publish}
            className="mt-4 inline-flex h-11 items-center justify-center rounded-md bg-gray-900 px-4 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-gray-300"
          >
            {pending ? "Publishing…" : "Confirm and publish"}
          </button>
        </div>
      ) : null}

      {removeReady ? (
        <div className="mt-5 border-t border-gray-100 pt-5">
          <h3 className="text-sm font-medium text-gray-900">Remove my results</h3>
          <p className="mt-1 text-sm leading-relaxed text-gray-600">
            This deletes your leaderboard row and every time tied to it. Strava itself is not changed. The temporary access cookie is cleared after this click.
          </p>
          <button
            type="button"
            onClick={removeResults}
            disabled={pending}
            className="mt-4 inline-flex h-11 items-center justify-center rounded-md border border-gray-900 px-4 text-sm font-medium text-gray-900 disabled:opacity-50"
          >
            {pending ? "Removing…" : "Delete my results"}
          </button>
        </div>
      ) : null}
    </section>
  );
}

function awardCaption(effort: ScanEffortView): string | null {
  const parts: string[] = [];
  if (effort.climbSeconds != null) parts.push(`Climb ${formatClock(effort.climbSeconds)}`);
  if (effort.descentSeconds != null) parts.push(`Descent ${formatClock(effort.descentSeconds)}`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

function AwardCaption({ effort }: { effort: ScanEffortView }) {
  const caption = awardCaption(effort);
  if (!caption) return null;
  return <p className="mt-0.5 text-[11px] leading-tight text-gray-400">{caption}</p>;
}

function EffortRow({ effort, checked, onToggle }: { effort: ScanEffortView; checked: boolean; onToggle: () => void }) {
  return (
    <li className="flex items-start gap-3 px-3 py-3">
      <input type="checkbox" checked={checked} onChange={onToggle} className="mt-1 h-4 w-4" aria-label={`Include ${effort.label} ${effort.seasonKey}`} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-gray-900">
          {effort.label} {effort.seasonKey}
        </p>
        <p className="text-xs text-gray-500">{formatStageDates(effort.startDate, effort.endDate)}</p>
        <AwardCaption effort={effort} />
      </div>
      <p className="font-medium tabular-nums text-gray-900">{formatClock(effort.elapsedSeconds)}</p>
    </li>
  );
}
