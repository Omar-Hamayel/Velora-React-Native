export const units = {
  steps: "count",
  distance: "km",
  energy: "kcal",
  activity: "min",
  workout: "min",
  pulse: "bpm",
  resting: "bpm",
  sleep: "min",
  weight: "kg",
  systolic: "mmHg",
  diastolic: "mmHg",
  glucose: "mg/dL",
  oxygen: "%",
};
Object.assign(units, { walking: "km", sleepSession: "min" });
const factors = {
  "walking:m": 0.001,
  "distance:m": 0.001,
  "weight:lb": 0.45359237,
  "energy:kJ": 1 / 4.184,
  "glucose:mmol/L": 18.01559,
  "sleep:s": 1 / 60,
  "activity:s": 1 / 60,
  "oxygen:fraction": 100,
};
function instant(value) {
  if (
    !(value instanceof Date) &&
    (typeof value !== "string" || !/(Z|[+-]\d\d:\d\d)$/i.test(value))
  )
    throw Error("timestamp");
  return new Date(value).toISOString();
}
export function normalize(row, provider, syncTime) {
  const unit = units[row.type];
  const factor = unit === row.unit ? 1 : factors[row.type + ":" + row.unit];
  if (
    !unit ||
    !factor ||
    !Number.isFinite(row.value) ||
    row.value < 0 ||
    !row.id ||
    !row.source
  )
    throw Error("record");
  const start = instant(row.start),
    end = instant(row.end ?? row.start);
  if (end < start) throw Error("interval");
  return {
    ...row,
    start,
    end,
    timestamp: end,
    unit,
    value: row.value * factor,
    provider,
    syncedAt: instant(syncTime),
  };
}
export function session(owner, provider) {
  if (!owner) throw Error("owner");
  let rows = [],
    syncedAt = null,
    busy = false,
    cursor = null,
    previousScope = "";
  return {
    snapshot: () => ({ rows: [...rows], syncedAt }),
    async sync(actor, now = new Date()) {
      if (actor !== owner || busy) throw Error("session");
      busy = true;
      try {
        const end = instant(now),
          floor = new Date(+now - 8 * 86400000).toISOString();
        let from =
          !provider.fullRefresh && syncedAt && syncedAt > floor
            ? new Date(
                Math.max(Date.parse(floor), Date.parse(syncedAt) - 86400000),
              ).toISOString()
            : floor;
        const grants = await provider.grants();
        if (!grants.length) {
          rows = [];
          syncedAt = null;
          cursor = null;
          previousScope = "";
          throw Error("permission");
        }
        // Replace the reread window, so removals and revoked types disappear.
        // Failed reads never advance the successful checkpoint.
        rows = rows.filter((r) => grants.includes(r.type));
        const scope = JSON.stringify([...grants].sort());
        if (scope !== previousScope) from = floor;
        const change = await provider.changes?.(
          scope === previousScope ? cursor : null,
          grants,
          from,
        );
        if (change?.rescan) from = floor;
        const batch = await provider.read(from, end, grants);
        const map = new Map();
        for (const r of [
          ...rows.filter((r) => r.end < from && r.end >= floor),
          ...batch.map((x) => normalize(x, provider.name, end)),
        ]) {
          if (grants.includes(r.type) && r.end <= end && r.end >= floor)
            map.set(JSON.stringify([r.source, r.id, r.type]), r);
        }
        rows = [...map.values()];
        syncedAt = end;
        cursor = change?.token ?? null;
        previousScope = scope;
        return {
          rows: [...rows],
          syncedAt,
          windowStart: floor,
          grantedTypes: grants,
        };
      } finally {
        busy = false;
      }
    },
  };
}
export function localDay(date, zone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(date));
  return ["year", "month", "day"]
    .map((k) => parts.find((p) => p.type === k).value)
    .join("-");
}
export function daysEnding(day, n = 7) {
  const epoch = Date.parse(day + "T12:00:00Z");
  return Array.from({ length: n }, (_, i) =>
    new Date(epoch - (n - i - 1) * 86400000).toISOString().slice(0, 10),
  );
}
// Conservative totals: skip cross-midnight quantities and overlapping samples.
// Prefer longest interval, then source and ID for stable tie-breaking. Never prorate counts.
export function total(rows, type, day, zone) {
  const records = rows.filter(
    (r) => r.type === type && localDay(r.end, zone) === day,
  );
  let sum = 0,
    used = 0,
    skipped = 0;
  const intervals = [];
  records.sort(
    (a, b) =>
      Date.parse(b.end) -
        Date.parse(b.start) -
        (Date.parse(a.end) - Date.parse(a.start)) ||
      a.source.localeCompare(b.source) ||
      a.id.localeCompare(b.id),
  );
  for (const r of records) {
    if (
      localDay(r.start, zone) !== day ||
      intervals.some(
        (x) =>
          (r.start < x.end && r.end > x.start) ||
          (r.start === x.start && r.end === x.end),
      )
    ) {
      skipped++;
      continue;
    }
    intervals.push(r);
    used++;
    sum += r.value;
  }
  return { value: used ? sum : null, skipped };
}
// Asleep-only intervals ending in the local night window (18:00 to next noon).
// Union prevents counting overlapping watch/phone samples twice.
export function sleepIntervals(rows, day, zone) {
  const previous = daysEnding(day, 2)[0];
  const clock = (t) =>
    localDay(t, zone) +
    "T" +
    new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: zone,
    }).format(new Date(t));
  return rows
    .filter(
      (r) =>
        r.type === "sleep" &&
        clock(r.start) >= previous + "T18:00" &&
        clock(r.end) <= day + "T12:00",
    )
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}
export function nightSleep(rows, day, zone) {
  const pieces = sleepIntervals(rows, day, zone);
  if (!pieces.length) return null;
  let end = 0,
    ms = 0;
  for (const r of pieces) {
    const b = Date.parse(r.end);
    ms += Math.max(0, b - Math.max(end, Date.parse(r.start)));
    end = Math.max(end, b);
  }
  return ms / 60_000;
}
