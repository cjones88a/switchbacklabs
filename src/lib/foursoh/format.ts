import { addDaysYmd, parseYmd, type Ymd } from "./denver";

export function formatClock(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds)) return "—";
  const sign = totalSeconds < 0 ? "−" : "";
  const abs = Math.abs(Math.round(totalSeconds));
  const hours = Math.floor(abs / 3600);
  const minutes = Math.floor((abs % 3600) / 60);
  const seconds = abs % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  if (hours > 0) return `${sign}${hours}:${mm}:${ss}`;
  return `${sign}${minutes}:${ss}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function formatPretty(ymd: Ymd): string {
  return `${MONTHS[ymd.m - 1]} ${ymd.d}, ${ymd.y}`;
}

export function formatStageDates(startDate: string, endDate: string): string {
  const start = parseYmd(startDate);
  const end = parseYmd(endDate);
  if (!start || !end) return `${startDate} – ${endDate}`;
  if (start.y === end.y && start.m === end.m) {
    return `${MONTHS[start.m - 1]} ${start.d}–${end.d}, ${start.y}`;
  }
  if (start.y === end.y) {
    return `${MONTHS[start.m - 1]} ${start.d} – ${MONTHS[end.m - 1]} ${end.d}, ${start.y}`;
  }
  return `${formatPretty(start)} – ${formatPretty(end)}`;
}

export function formatDenverDate(iso: string): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Denver",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(time));
}

/** Accept seconds, m:ss, or h:mm:ss. Returns null when the value is empty or out of range. */
export function parseElapsed(raw: string): number | null {
  const value = raw.trim();
  if (!value) return null;
  if (/^\d+$/.test(value)) {
    const seconds = Number(value);
    return seconds > 0 && seconds <= 86400 ? seconds : null;
  }
  const clock = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(value);
  if (!clock) return null;
  const hours = clock[1] ? Number(clock[1]) : 0;
  const minutes = Number(clock[2]);
  const seconds = Number(clock[3]);
  if (minutes > 59 || seconds > 59) return null;
  const total = hours * 3600 + minutes * 60 + seconds;
  return total > 0 && total <= 86400 ? total : null;
}

export function shiftYmd(ymd: string, days: number): string | null {
  const parsed = parseYmd(ymd);
  if (!parsed) return null;
  const next = addDaysYmd(parsed, days);
  return `${next.y}-${String(next.m).padStart(2, "0")}-${String(next.d).padStart(2, "0")}`;
}

/**
 * Public leaderboard form: first initial, a period, then the remaining name.
 * "Colt Jones" → "C. Jones". A single word is left as-is. Does not rewrite stored names.
 */
export function formatPublicRiderName(name: string): string {
  const cleaned = name.replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  const parts = cleaned.split(" ");
  if (parts.length < 2) return cleaned;
  const [first, ...rest] = parts;
  const remainder = rest.join(" ");
  if (/^[A-Za-z]\.?$/.test(first)) return `${first[0].toUpperCase()}. ${remainder}`;
  const initial = first[0];
  if (!initial || !/[A-Za-z\u00C0-\u024F]/.test(initial)) return cleaned;
  return `${initial.toUpperCase()}. ${remainder}`;
}

export function cleanDisplayName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.replace(/[\u0000-\u001F\u007F]/g, "").replace(/\s+/g, " ").trim();
  if (name.length < 1 || name.length > 80) return null;
  return name;
}

export function csvCell(value: string | number | null | undefined): string {
  if (value == null) return "";
  const text = String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}
