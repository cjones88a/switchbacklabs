import SiteHeader from "@/components/layout/SiteHeader";
import { adminRequestDecision } from "@/lib/foursoh/adminSession";
import { loadPublicBoard } from "@/lib/foursoh/db";
import { AdminApp } from "./AdminApp";
import { AdminLogin } from "./AdminLogin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const metadata = {
  title: "4SOH admin — Switchback Labs",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const decision = await adminRequestDecision();
  return (
    <div className="min-h-screen bg-white text-gray-900 soh-dark:bg-slate-950 soh-dark:text-slate-100">
      <SiteHeader />
      {decision.ok ? <AdminConsole /> : <AdminLogin configured={decision.status !== 503} />}
      <footer className="border-t border-gray-200 soh-dark:border-slate-800">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-6 py-8 text-sm text-gray-500 soh-dark:text-slate-400 sm:flex-row sm:items-center sm:justify-between">
          <div>© Switchback Labs — Fort Collins, CO</div>
          <a href="/4soh">Leaderboard</a>
        </div>
      </footer>
    </div>
  );
}

async function AdminConsole() {
  const board = await loadPublicBoard();
  return <AdminApp status={board.status} stages={board.stages} results={board.results} seasons={board.seasons} />;
}
