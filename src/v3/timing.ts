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
  return new Date(y, mo - 1, d, Number(m[1]), Number(m[2])).toISOString();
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
