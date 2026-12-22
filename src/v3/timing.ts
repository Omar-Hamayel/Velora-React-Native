// REC-08 (signed Q15/Q16): the time a reading was taken. A reading with a local time of day is sent as a UTC instant so
// the Agent can apply windows in minutes (pre-exercise blood pressure 60 min, glucose 30 min); a reading without a time
// stays a date and never satisfies such a window. Lab results are dated by their test date only.
const DATE = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

const pad2 = (n: number) => String(n).padStart(2, "0");

function parseDate(text: string): [number, number, number] | null {
  const m = DATE.exec(text.trim());
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d ? [y, mo, d] : null;
}

export const isValidTime = (t: string) => t.trim() === "" || TIME.test(t.trim());

/** "DD/MM/YYYY" + optional "HH:MM" (local) -> UTC instant, or the date alone when no valid time is given. */
export function measuredAtPayload(date: string, time: string): string | undefined {
  const p = parseDate(date);
  if (!p) return undefined;
  const [y, mo, d] = p;
  const m = TIME.exec(time.trim());
  if (!m) return `${y}-${pad2(mo)}-${pad2(d)}`;
  const at = new Date(y, mo - 1, d, Number(m[1]), Number(m[2]));
  // REC18: the server and this app read exactly 00:00:00 UTC as "a date without a time". A local time that falls on that
  // instant (02:00 in Hebron in winter, 19:00 in New York) is sent one second later so that it stays a time.
  if (at.getUTCHours() === 0 && at.getUTCMinutes() === 0) at.setUTCSeconds(1);
  return at.toISOString();
}

/** The stored instant (UTC, with or without "Z") back to the local date and time; a date-only reading keeps no time. */
export function localDateAndTime(raw: string | null | undefined): { measuredAt: string; time: string } {
  if (!raw || raw.startsWith("0001")) return { measuredAt: "", time: "" };
  const dateOnly = () => { const [y, mo, d] = raw.slice(0, 10).split("-"); return { measuredAt: y && mo && d ? `${d}/${mo}/${y}` : "", time: "" }; };
  if (raw.length <= 10 || /T00:00(:00(\.0+)?)?Z?$/.test(raw)) return dateOnly();
  const dt = new Date(/Z$|[+-]\d\d:\d\d$/.test(raw) ? raw : raw + "Z");
  if (isNaN(dt.getTime())) return dateOnly();
  return { measuredAt: `${pad2(dt.getDate())}/${pad2(dt.getMonth() + 1)}/${dt.getFullYear()}`,
           time: `${pad2(dt.getHours())}:${pad2(dt.getMinutes())}` };
}

/** "Measured just now": today's local date and time for the form. */
export function nowFields(now = new Date()): { measuredAt: string; time: string } {
  return { measuredAt: `${pad2(now.getDate())}/${pad2(now.getMonth() + 1)}/${now.getFullYear()}`,
           time: `${pad2(now.getHours())}:${pad2(now.getMinutes())}` };
}

/** A lab test date (DD/MM/YYYY, not in the future) -> "YYYY-MM-DD", or null. */
export function labDateIso(text: string, now = Date.now()): string | null {
  const p = parseDate(text);
  if (!p) return null;
  const [y, mo, d] = p;
  if (new Date(y, mo - 1, d).getTime() > now) return null;
  return `${y}-${pad2(mo)}-${pad2(d)}`;
}

// ---- REC18: dates and times of every form -----------------------------------------------------------------------------
const TIME_OF = (h: number, m: number) => `${pad2(h)}:${pad2(m)}`;
export const dateText = (d: Date) => `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
export const timeText = (d: Date) => TIME_OF(d.getHours(), d.getMinutes());
/** "DD/MM/YYYY" -> the local day at noon (never moved by a DST change), or null. */
export function dateValue(text: string): Date | null {
  const p = parseDate(text);
  return p ? new Date(p[0], p[1] - 1, p[2], 12) : null;
}
export function timeValue(text: string, base = new Date()): Date | null {
  const m = TIME.exec(text.trim());
  return m ? new Date(base.getFullYear(), base.getMonth(), base.getDate(), Number(m[1]), Number(m[2])) : null;
}

/** The date and time shown to the user, in the app's language and the phone's 12 or 24 hour format. */
export function dateLabel(text: string, lang: string): string {
  const d = dateValue(text);
  return d ? new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", year: "numeric" }).format(d) : "";
}
export function timeLabel(text: string, lang: string, hour12: boolean): string {
  const d = timeValue(text, new Date(2026, 0, 15));
  return d ? new Intl.DateTimeFormat(lang, { hour: hour12 ? "numeric" : "2-digit", minute: "2-digit", hourCycle: hour12 ? "h12" : "h23" }).format(d) : "";
}

export type When = { measuredAt: string; time: string };
/**
 * A new record starts at the current local date and time. Choosing an earlier day while the time is still that automatic
 * one clears the time: the current time of day is not when the older reading was taken, and it is never assumed.
 */
export function changeDate(current: When, date: string, timeChosen: boolean, now = new Date()): When {
  if (timeChosen || date === dateText(now)) return { measuredAt: date, time: !timeChosen && !current.time && date === dateText(now) ? timeText(now) : current.time };
  return { measuredAt: date, time: "" };
}

/** Why a record's date and time cannot be saved: missing, not a real date, or in the future (null when it can). */
export function whenProblem(date: string, time: string, now = Date.now()): "missing" | "invalid" | "future" | null {
  if (!date.trim()) return "missing";
  const p = parseDate(date);
  if (!p || !isValidTime(time) || p[0] < 1900) return "invalid";
  const t = TIME.exec(time.trim());
  const at = new Date(p[0], p[1] - 1, p[2], t ? Number(t[1]) : 0, t ? Number(t[2]) : 0).getTime();
  return at > now + 60_000 ? "future" : null;
}

/** Whether a stored date is a placeholder (0001-01-01) or otherwise not a real measurement date. */
export const isPlaceholderDate = (raw: string | null | undefined) => !raw || Number(raw.slice(0, 4)) < 1900 || !/^\d{4}-\d{2}-\d{2}/.test(raw);

/** Sort key of a stored timestamp (a date without a time sorts at the start of its local day); placeholders last. */
export function timeKey(raw: string | null | undefined): number {
  if (isPlaceholderDate(raw)) return -Infinity;
  const f = localDateAndTime(raw), d = dateValue(f.measuredAt);
  if (!d) return -Infinity;
  const [h, m] = f.time ? f.time.split(":").map(Number) : [0, 0];
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime();
}
