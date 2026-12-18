import SiteHeader from "@/components/layout/SiteHeader";
import { loadPublicBoard } from "@/lib/foursoh/db";
import { pickDefaultSeason } from "@/lib/foursoh/seasons";
import { Board } from "./Board";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata = {
  title: "Four Seasons of Horsetooth — Switchback Labs",
  description:
    "Opt-in leaderboard for the Four Seasons of Horsetooth. Riders publish a display name, division, and verified segment times.",
};

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function FourSohPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const embed = one(sp.embed) === "1";
  const requested = one(sp.season);
  const flowRaw = one(sp.flow);
  const flow = flowRaw === "submit" || flowRaw === "remove" ? flowRaw : null;
  const errorCode = one(sp.error) ?? null;
  const board = await loadPublicBoard();
  const season = requested && board.seasons.includes(requested) ? requested : pickDefaultSeason(board.stages);

  return (
    <div className="min-h-screen bg-white text-gray-900 soh-dark:bg-slate-950 soh-dark:text-slate-100">
      {embed ? null : <SiteHeader />}
      <Board
        embed={embed}
        status={board.status}
        stages={board.stages}
        results={board.results}
        season={season}
        seasons={board.seasons}
        flow={flow}
        errorCode={errorCode}
      />
      {embed ? null : (
        <footer className="border-t border-gray-200 soh-dark:border-slate-800">
          <div className="mx-auto flex max-w-5xl flex-col gap-3 px-6 py-8 text-sm text-gray-500 soh-dark:text-slate-400 sm:flex-row sm:items-center sm:justify-between">
            <div>© Switchback Labs — Fort Collins, CO</div>
            <div className="flex gap-6">
              <a href="/privacy">Privacy</a>
              <a href="/terms">Terms</a>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
