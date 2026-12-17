import SiteHeader from "@/components/layout/SiteHeader";
import Link from "next/link";
import PillArrow from "@/components/ui/PillArrow";

export const metadata = { title: "Project: Horsetooth 4SOH — Switchback Labs" };

export default function P4SOH() {
  return (
    <>
      <SiteHeader />

      {/* HERO (white canvas) */}
      <section className="relative">
        <div className="section">
          <p className="text-[11px] tracking-widest uppercase text-muted mb-6">
            Project Details
          </p>
          <h1 className="h2">FOUR SEASONS OF HORSETOOTH</h1>
          <p className="lead mt-6 max-w-[62ch]">
            An opt-in leaderboard for the seasonal Horsetooth segment. A rider publishes a display name,
            a division, and verified segment times. The page still loads when the database is not configured.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/4soh" className="btn btn-primary">Open leaderboard</Link>
            <Link href="/projects" className="btn btn-pill">
              Back to projects <PillArrow />
            </Link>
          </div>
        </div>
      </section>

      {/* DETAILS (paper section) */}
      <section className="section-paper">
        <div className="container-std">
          <div className="max-w-3xl">
            <h2 className="h2 mb-6">Highlights</h2>
            <ul className="space-y-3 text-muted">
              <li>• Opt-in only. Nothing is public until the rider confirms a display name, division, and the efforts to publish.</li>
              <li>• Strava access is read and activity:read. Private activities are not requested. The access token stays in a 15-minute encrypted cookie and is not stored.</li>
              <li>• Stage windows are the Friday–Monday nearest each solstice and equinox. Overall scoring sums the fastest three stages, with a 20-minute bonus for completing all four.</li>
              <li>• Admin can shift stage dates, add a manual result, and export the season as CSV. Riders can remove their own row.</li>
            </ul>

            <h2 className="h2 mt-12 mb-6">Role</h2>
            <p className="text-muted">
              End-to-end: product framing, schema, API integration, UI, deployment.
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-line">
        <div className="container-std py-8 text-sm text-muted flex items-center justify-between">
          <div>© Switchback Labs — Fort Collins, CO</div>
          <div className="flex gap-6">
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
          </div>
        </div>
      </footer>
    </>
  );
}
