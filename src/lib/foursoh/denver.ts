/** America/Denver stage windows. Start is local midnight inclusive. End is the next local midnight exclusive, which covers through 23:59:59. */

const DENVER = "America/Denver";

export type Ymd = { y: number; m: number; d: number };

export type InstantWindow = { start: Date; endExclusive: Date };

export function parseYmd(value: string): Ymd | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const probe = new Date(Date.UTC(y, m - 1, d));
  if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== m - 1 || probe.getUTCDate() !== d) return null;
  return { y, m, d };
}

export function addDaysYmd(ymd: Ymd, days: number): Ymd {
  const probe = new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d + days));
  return { y: probe.getUTCFullYear(), m: probe.getUTCMonth() + 1, d: probe.getUTCDate() };
}

function zoneParts(instant: Date, timeZone: string) {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const map: Record<string, string> = {};
  for (const part of dtf.formatToParts(instant)) {
    if (part.type !== "literal") map[part.type] = part.value;
  }
  let hour = Number(map.hour);
  if (hour === 24) hour = 0;
  return {
    y: Number(map.year),
    m: Number(map.month),
    d: Number(map.day),
    hh: hour,
    mm: Number(map.minute),
    ss: Number(map.second),
  };
}

function zoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = zoneParts(instant, timeZone);
  const asUtc = Date.UTC(parts.y, parts.m - 1, parts.d, parts.hh, parts.mm, parts.ss);
  return asUtc - instant.getTime();
}

/** Convert a wall-clock time in America/Denver to a UTC instant. */
export function denverLocalToUtc(y: number, m: number, d: number, hh: number, mm: number, ss: number): Date {
  const utcGuess = Date.UTC(y, m - 1, d, hh, mm, ss);
  const offset1 = zoneOffsetMs(new Date(utcGuess), DENVER);
  let result = utcGuess - offset1;
  const offset2 = zoneOffsetMs(new Date(result), DENVER);
  if (offset2 !== offset1) result = utcGuess - offset2;
  return new Date(result);
}

export function denverYmd(instant: Date): Ymd {
  const parts = zoneParts(instant, DENVER);
  return { y: parts.y, m: parts.m, d: parts.d };
}

export function stageWindowFromDates(startDate: string, endDate: string): InstantWindow | null {
  const start = parseYmd(startDate);
  const end = parseYmd(endDate);
  if (!start || !end) return null;
  const startInstant = denverLocalToUtc(start.y, start.m, start.d, 0, 0, 0);
  const nextDay = addDaysYmd(end, 1);
  const endExclusive = denverLocalToUtc(nextDay.y, nextDay.m, nextDay.d, 0, 0, 0);
  if (endExclusive.getTime() <= startInstant.getTime()) return null;
  return { start: startInstant, endExclusive };
}

export function isInstantInStageWindow(instant: Date, startDate: string, endDate: string): boolean {
  const window = stageWindowFromDates(startDate, endDate);
  if (!window) return false;
  const time = instant.getTime();
  return time >= window.start.getTime() && time < window.endExclusive.getTime();
}

/**
 * Intersection of the stage window with "through the end of today" in Denver.
 * Future days inside an open window are not queried. A stage that has not started returns null.
 */
export function effectiveScanWindow(startDate: string, endDate: string, now: Date): InstantWindow | null {
  const window = stageWindowFromDates(startDate, endDate);
  if (!window) return null;
  const tomorrow = addDaysYmd(denverYmd(now), 1);
  const endOfToday = denverLocalToUtc(tomorrow.y, tomorrow.m, tomorrow.d, 0, 0, 0);
  if (endOfToday.getTime() <= window.start.getTime()) return null;
  const endExclusive = new Date(Math.min(window.endExclusive.getTime(), endOfToday.getTime()));
  if (endExclusive.getTime() <= window.start.getTime()) return null;
  return { start: window.start, endExclusive };
}

export function activityStartsInWindow(startDateIso: string, window: InstantWindow): boolean {
  const time = Date.parse(startDateIso);
  if (Number.isNaN(time)) return false;
  return time >= window.start.getTime() && time < window.endExclusive.getTime();
}

/** Noon Denver on a calendar date, so a date-only manual entry keeps that Denver day. */
export function denverNoonUtc(ymd: string): Date | null {
  const parsed = parseYmd(ymd);
  if (!parsed) return null;
  return denverLocalToUtc(parsed.y, parsed.m, parsed.d, 12, 0, 0);
}
