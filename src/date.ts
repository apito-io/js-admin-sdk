/**
 * Apito date values: one way to read, write and filter DATE fields in every app.
 *
 * DATE fields are stored as text. Over time clients wrote UTC ("2026-12-27T04:00:00Z"), an offset
 * ("2026-12-27T10:00:00+06:00"), date-only ("2026-12-27") and legacy Go text
 * ("2026-12-27 10:00:00 +0600 +0600"). The engine (open_driver sqlcommon.DateCompare) compares
 * all of these as instants on SQLite, so a filter only has to send the right instants:
 *
 *   - write with `formatApitoDate(value, { timeZone })` → "2026-12-27T10:30:00+06:00"
 *   - filter a calendar day / range with `apitoDayRange(from, to, { timeZone })`
 *   - filter an instant span [start, end) with `apitoInstantRange(start, end)`
 *   - read any stored shape with `parseApitoDate(value, { timeZone })`
 *
 * A date-only value is a calendar day: the engine reads it as that whole UTC day; this module
 * reads it as midnight of that day in `timeZone`, so it displays as the same day.
 *
 * No dependencies: time zones go through Intl.
 */

export type ApitoDateInput = Date | string | number;

export interface ApitoDateOptions {
  /** IANA time zone of the business, e.g. "Asia/Dhaka". Default: the runtime's own zone. */
  timeZone?: string;
}

/** Filter bounds for a DATE field: `{ field: { between: [from, to] } }`, both inclusive. */
export type ApitoDateBetween = [string, string];

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;
const LEGACY_GO = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}(?:\.\d+)?) ([+-])(\d{2})(\d{2})(?: [+-]\d{4}| [A-Z]{2,5})?$/;
const NO_ZONE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/;

function runtimeTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function zoneOf(options?: ApitoDateOptions): string {
  return options?.timeZone || runtimeTimeZone();
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function zonedParts(date: Date, timeZone: string) {
  let fmt = partsFormatters.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    partsFormatters.set(timeZone, fmt);
  }
  const out: Record<string, number> = {};
  for (const p of fmt.formatToParts(date)) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return {
    year: out.year,
    month: out.month,
    day: out.day,
    hour: out.hour === 24 ? 0 : out.hour,
    minute: out.minute,
    second: out.second,
  };
}

/** Minutes the zone is ahead of UTC at that instant (Asia/Dhaka → 360). */
export function apitoTimeZoneOffset(value: ApitoDateInput, options?: ApitoDateOptions): number {
  const date = toDate(value, options);
  if (!date) return 0;
  const p = zonedParts(date, zoneOf(options));
  const asUTC = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUTC - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

/** The instant of a wall-clock time in a zone (handles DST by re-checking the offset). */
function zonedTime(
  year: number,
  month: number,
  day: number,
  timeZone: string,
  hour = 0,
  minute = 0,
  second = 0,
  ms = 0,
): Date {
  const wall = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  let guess = wall - apitoTimeZoneOffset(new Date(wall), { timeZone }) * 60000;
  const again = wall - apitoTimeZoneOffset(new Date(guess), { timeZone }) * 60000;
  if (again !== guess) guess = again;
  return new Date(guess);
}

function toDate(value: ApitoDateInput, options?: ApitoDateOptions): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number') return Number.isFinite(value) ? new Date(value) : null;
  return parseApitoDate(value, options);
}

/**
 * Reads any stored DATE value (UTC, offset, date-only, legacy Go text) or a Date / epoch ms.
 * Date-only and zone-less values are wall-clock times in `timeZone`. Returns null when unreadable.
 */
export function parseApitoDate(value: unknown, options?: ApitoDateOptions): Date | null {
  if (value == null || value === '') return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number') return Number.isFinite(value) ? new Date(value) : null;
  if (typeof value !== 'string') return null;
  const s = value.trim();
  const timeZone = zoneOf(options);
  const dateOnly = DATE_ONLY.exec(s);
  if (dateOnly) {
    return zonedTime(Number(dateOnly[1]), Number(dateOnly[2]), Number(dateOnly[3]), timeZone);
  }
  const legacy = LEGACY_GO.exec(s);
  if (legacy) {
    const iso = `${legacy[1]}T${legacy[2]}${legacy[3]}${legacy[4]}:${legacy[5]}`;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (NO_ZONE.test(s)) {
    const [datePart, timePart] = s.split(/[T ]/);
    const [y, m, d] = datePart.split('-').map(Number);
    const [hh, mm, ssRaw = '0'] = timePart.split(':');
    const secs = Number(ssRaw);
    return zonedTime(y, m, d, timeZone, Number(hh), Number(mm), Math.floor(secs), Math.round((secs % 1) * 1000));
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function pad(n: number, width = 2): string {
  return String(Math.abs(Math.trunc(n))).padStart(width, '0');
}

function offsetText(minutes: number): string {
  const sign = minutes < 0 ? '-' : '+';
  return `${sign}${pad(Math.floor(Math.abs(minutes) / 60))}:${pad(Math.abs(minutes) % 60)}`;
}

/**
 * The text to store in a DATE field: ISO 8601 with the zone's offset, e.g.
 * "2026-12-27T10:30:00+06:00". Add `{ milliseconds: true }` for ".SSS".
 */
export function formatApitoDate(
  value: ApitoDateInput,
  options?: ApitoDateOptions & { milliseconds?: boolean },
): string {
  const date = toDate(value, options);
  if (!date) throw new RangeError(`formatApitoDate: not a date: ${String(value)}`);
  const timeZone = zoneOf(options);
  const p = zonedParts(date, timeZone);
  const offset = apitoTimeZoneOffset(date, { timeZone });
  const ms = options?.milliseconds ? `.${pad(date.getUTCMilliseconds(), 3)}` : '';
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}${ms}${offsetText(offset)}`;
}

/** The calendar day of a value in the zone: "YYYY-MM-DD". */
export function apitoDayKey(value: ApitoDateInput, options?: ApitoDateOptions): string {
  const date = toDate(value, options);
  if (!date) throw new RangeError(`apitoDayKey: not a date: ${String(value)}`);
  const p = zonedParts(date, zoneOf(options));
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Midnight of the value's calendar day in the zone. `addDays` moves by whole calendar days. */
export function startOfApitoDay(value: ApitoDateInput, options?: ApitoDateOptions & { addDays?: number }): Date {
  const [y, m, d] = apitoDayKey(value, options).split('-').map(Number);
  return zonedTime(y, m, d + (options?.addDays ?? 0), zoneOf(options));
}

/**
 * Inclusive filter bounds covering whole calendar days in the zone, from the start of `from`'s day
 * to the end (23:59:59) of `to`'s day: `{ date: { between: apitoDayRange(from, to, tz) } }`.
 */
export function apitoDayRange(
  from: ApitoDateInput,
  to: ApitoDateInput = from,
  options?: ApitoDateOptions,
): ApitoDateBetween {
  const start = startOfApitoDay(from, options);
  const endExclusive = startOfApitoDay(to, { ...options, addDays: 1 });
  return apitoInstantRange(start, endExclusive, options);
}

/** Inclusive filter bounds for the instant span [start, endExclusive), in whole seconds. */
export function apitoInstantRange(
  start: ApitoDateInput,
  endExclusive: ApitoDateInput,
  options?: ApitoDateOptions,
): ApitoDateBetween {
  const s = toDate(start, options);
  const e = toDate(endExclusive, options);
  if (!s || !e) throw new RangeError('apitoInstantRange: start and end must be dates');
  // Whole seconds, the shape apps already send: an engine without instant comparison
  // (older than open_driver DateCompare) still reads these bounds exactly as before.
  return [formatApitoDate(s, options), formatApitoDate(new Date(e.getTime() - 1000), options)];
}

/** `{ [field]: { between } }` for a where clause. */
export function apitoDateWhere(field: string, between: ApitoDateBetween): Record<string, { between: ApitoDateBetween }> {
  return { [field]: { between } };
}
