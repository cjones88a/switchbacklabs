import SiteHeader from "@/components/layout/SiteHeader";
import Link from "next/link";
import PillArrow from "@/components/ui/PillArrow";

export const metadata = { title: "Project: Racefinder — Switchback Labs" };

const FEATURES = [
  {
    n: "01",
    title: "Plan in the browser",
    detail: "Set home town, travel limit, disciplines, formats, target race count, months, and spacing. No account, no database, no model call.",
  },
  {
    n: "02",
    title: "Conflict-free schedule",
    detail: "Returns a plan that keeps races off the same weekend, prefers confirmed dates and closer venues, shows distance and drive time.",
  },
  {
    n: "03",
    title: "Weeknight series",
    detail: "Tuesday and Thursday series stay beside the plan. If a series night falls inside a target race, the plan flags the clash.",
  },
  {
    n: "04",
    title: "Explore on a map",
    detail: "MapLibre on OpenStreetMap tiles. Pins every race by discipline, draws series as rings, clusters when zoomed out, shows travel radius.",
  },
  {
    n: "05",
    title: "Export and share",
    detail: "Export writes an .ics calendar file. Copy link puts the plan in the URL so a reload or shared link opens the same season.",
  },
];

export default function RacefinderProject() {
  return (
    <>
      <SiteHeader />

      <section className="relative">
        <div className="section">
          <p className="text-[11px] tracking-widest uppercase text-muted mb-6">
            Project Details
          </p>
          <div className="flex flex-wrap items-center gap-3 mb-6">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-900 px-2.5 py-1 text-[11px] font-medium uppercase tracking-widest text-white">
              <span className="h-1.5 w-1.5 rounded-full bg-[#FC4C02]" aria-hidden />
              Live
            </span>
            <span className="text-[11px] tracking-widest uppercase text-muted">
              2027 Mountain West
            </span>
          </div>
          <h1 className="h2">RACEFINDER</h1>
          <p className="lead mt-6 max-w-[68ch]">
            A season planner that turns a Mountain West race calendar into a spaced set of target races you can pin, share, and drop on a calendar.
            Racefinder is deployed as a standalone app. There is no account and no database. Planning runs in the browser with no AI model.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a 
              href="https://lineup-race-calendar.vercel.app" 
              target="_blank" 
              rel="noopener noreferrer"
              className="btn btn-primary"
            >
              Launch app
            </a>
            <Link href="/projects" className="btn btn-pill">
              Back to projects <PillArrow />
            </Link>
          </div>
        </div>
      </section>

      <section className="section-paper">
        <div className="container-std">
          <div className="max-w-3xl">
            <h2 className="h2 mb-6">The problem</h2>
            <p className="text-muted leading-relaxed">
              A 2027 season of mountain bike, gravel, running, and cyclocross is a pile of organizer pages, estimated dates, and weeknight series that collide with the weekends you actually care about. Spreadsheets do not tell you what fits a travel limit, what is confirmed, or which Tuesday night lands inside a race you already entered.
            </p>

            <h2 className="h2 mt-14 mb-6">How it works</h2>
            <p className="text-muted leading-relaxed">
              Racefinder builds the season in the browser. You set a home town, a travel limit, disciplines, formats, how many target races you want, the months you will race, and the gap between them. It returns a plan that keeps those races off the same weekend, prefers confirmed dates and closer venues, and shows distance plus a drive estimate.
            </p>
          </div>

          <ol className="mt-10 grid gap-3 md:grid-cols-5" aria-label="From setup to a shareable season plan">
            {FEATURES.map((step) => (
              <li
                key={step.n}
                className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm"
              >
                <div className="text-[11px] tracking-widest text-muted">{step.n}</div>
                <div className="mt-2 font-medium text-gray-900">{step.title}</div>
                <p className="mt-2 text-sm text-muted leading-relaxed">{step.detail}</p>
              </li>
            ))}
          </ol>

          <div className="max-w-3xl">
            <p className="text-muted leading-relaxed mt-8">
              Weeknight series stay beside the plan instead of being booked as A-races. That includes the Laramie Mountain Bike Series (Tuesday nights) and Sendtown DirtPile, the Fort Collins Tuesday short track. If a series night falls inside a target race, the plan flags the clash.
            </p>
            <p className="text-muted leading-relaxed mt-4">
              The same catalog is on a map. Explore pins every race by discipline, draws series as rings, clusters them when zoomed out, and can show the travel radius from home. Adding a pin from the map keeps it in the plan.
            </p>
            <p className="text-muted leading-relaxed mt-4">
              Export writes an <code className="text-gray-800">.ics</code> file of the chosen races. Copy link puts the same plan in the URL, so a reload or a shared link opens the same season. Suggest a race collects a name, date, location, discipline, website, and notes, and hands back an email or an issue body. Nothing is added to the catalog until a person reviews it.
            </p>
          </div>
        </div>
      </section>

      <section className="relative">
        <div className="section">
          <div className="max-w-3xl">
            <h2 className="h2 mb-6">How it&apos;s built</h2>
            <p className="text-muted leading-relaxed">
              Next.js, TypeScript, and Tailwind. Planning is a pure function in the browser: no account, no database, and no model call when someone generates, pins, swaps, or reshuffles a season.
            </p>
            <p className="text-muted leading-relaxed mt-4">
              Explore is MapLibre on free OpenStreetMap tiles through OpenFreeMap. There is no map API key. The map code loads only after that view is opened.
            </p>
            <p className="text-muted leading-relaxed mt-4">
              The catalog stays a typed file so a database can replace it later. Freshness is a separate pipeline. A scheduled job hashes each organizer page and, only when the text changes, reads a short snippet for a date. Parsing is deterministic. A small model is optional, runs only on that snippet, and stays off unless an API key is set. A second job looks for new mountain and gravel events on sources whose robots files allow it, and fuzzy-matches them against the catalog. Both jobs write proposals. They never edit the race list. A person approves or rejects each row, then updates the catalog by hand.
            </p>
            <p className="text-muted leading-relaxed mt-4">
              The schedule is a GitHub Actions workflow: monthly in the off-season, weekly from January through March, when organizers post the next season. It opens a pull request only when a hash or a new candidate changed.
            </p>

            <h2 className="h2 mt-14 mb-6">Cost</h2>
            <p className="text-muted leading-relaxed">
              A generated plan costs nothing to run. There is no per-visit model spend, no map tile bill, and no hosted database. The freshness job stores hashes, not HTML, and calls a model only for a changed snippet that deterministic parsing could not date. Discovery skips sites that hide their listings behind a challenge or disallow the feed. Suggestions are a mailto link or copied issue text, so the public site does not need a paid form backend.
            </p>

            <h2 className="h2 mt-14 mb-6">Built with AI</h2>
            <p className="text-muted leading-relaxed">
              The app was built in Cursor with AI coding agents. The constraint that shaped it was a planner that works without a database, without a model call per plan, and without a map API key. Planning logic, map integration, calendar export, and URL-based sharing were all built with agent assistance while learning to ship software with AI.
            </p>

            <h2 className="h2 mt-14 mb-6">Role</h2>
            <p className="text-muted">
              Product framing, the decision to keep planning client-side, catalog structure, freshness pipeline design, and implementation.
            </p>
          </div>
        </div>
      </section>

      <section className="section-paper">
        <div className="container-std">
          <div className="max-w-3xl">
            <h2 className="h2 mb-6">Stack</h2>
            <ul className="space-y-3 text-muted">
              <li>• Next.js App Router. Planning is client-side.</li>
              <li>• Vercel. No required environment variables for the public site. Optional model key for the freshness job.</li>
              <li>• MapLibre with OpenStreetMap tiles through OpenFreeMap. No API key.</li>
              <li>• TypeScript catalog file as the race source of truth, with a seam ready for database replacement.</li>
              <li>• GitHub Actions for scheduled catalog freshness checks.</li>
              <li>• No database. No authentication.</li>
            </ul>

            <h2 className="h2 mt-14 mb-6">Deployment</h2>
            <p className="text-muted leading-relaxed">
              Racefinder is deployed as a standalone Next.js application at{" "}
              <a 
                href="https://lineup-race-calendar.vercel.app" 
                target="_blank" 
                rel="noopener noreferrer"
                className="text-gray-900 underline underline-offset-4"
              >
                lineup-race-calendar.vercel.app
              </a>
              . It runs independently from this portfolio site, with its own component library, map integration, and race catalog. This separation keeps the planning app self-contained and maintains clean deployment boundaries between projects.
            </p>

            <h2 className="h2 mt-14 mb-6">What&apos;s next</h2>
            <p className="text-muted leading-relaxed">
              Work the review queue into the catalog as 2027 dates get confirmed. The catalog interface is already the seam for a database, when the static file stops being the right source of truth. Consider adding more Mountain West regions and disciplines as the catalog grows.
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
