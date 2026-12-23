// REC-09C: an in-memory stand-in for the integrated Backend's /api/v1/wearables contract (revision 2), used by the
// mobile sync-client tests. It follows the Backend's WearableIngestionService rules (consent epochs, acknowledged cursor,
// idempotent batch replay by id and content hash, ordered source revisions, tombstones, withdrawal purge, account purge,
// source confirmations, strict JSON and the 1 MiB limit). The Backend itself is tested against the same rules in
// Velora.IntegrationTests/WearableIntegrationTests.cs. Tokens are "fake:<userId>"; nothing here is a real credential.
import { createHash, randomUUID } from "node:crypto";

type Row = Record<string, any>;
type Stored = { provider: string; source: string; type: string; id: string; deleted: boolean; revision: number; end: number;
  payload: Row | null; zone: string };
type Connection = { provider: string; active: boolean; consentId: string; cursor: number; consentVersion: string; grantedTypes: string[];
  lastSuccessfulSync: string | null };

export const ROOT = "/api/v1/wearables";
const TYPES = ["steps", "walking", "distance", "energy", "activity", "workout", "pulse", "resting", "sleep", "sleepSession", "weight",
  "systolic", "diastolic", "glucose", "oxygen"];
const UNITS: Record<string, string> = { steps: "count", walking: "km", distance: "km", energy: "kcal", activity: "min", workout: "min",
  pulse: "bpm", resting: "bpm", sleep: "min", sleepSession: "min", weight: "kg", systolic: "mmHg", diastolic: "mmHg", glucose: "mg/dL", oxygen: "%" };
const BATCH_KEYS = ["batchId", "provider", "consentId", "expectedCursor", "zone", "records", "deletions"];
const MAX = 1024 * 1024;

class Fault extends Error { constructor(public status: number, public code: string) { super(code); } }
const canonical = (value: unknown): string => JSON.stringify(value, (_k, v) =>
  v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
const key = (provider: string, source: string, type: string, id: string) => JSON.stringify([provider, source, type, id]);

export function fakeWearableApi(base = "http://wearables.test") {
  const users = new Map<string, { connections: Map<string, Connection>; observations: Map<string, Stored>;
    receipts: Map<string, { hash: string; receipt: Row }>; verifications: Row[] }>();
  let nextVerification = 1;
  const account = (owner: string) => {
    if (!users.has(owner)) users.set(owner, { connections: new Map(), observations: new Map(), receipts: new Map(), verifications: [] });
    return users.get(owner)!;
  };
  const view = (c: Connection) => ({ ...c, grantedTypes: [...c.grantedTypes] });

  function consent(owner: string, provider: string, body: Row) {
    if (!["healthkit", "health_connect"].includes(provider)) throw new Fault(422, "invalid_request");
    const grants = [...new Set<string>(body.grantedTypes ?? [])].sort();
    if (!grants.length || grants.some(t => !TYPES.includes(t)) || !body.consentVersion) throw new Fault(422, "invalid_request");
    const u = account(owner);
    let c = u.connections.get(provider);
    if (!c) { c = { provider, active: false, consentId: randomUUID(), cursor: 0, consentVersion: "", grantedTypes: [], lastSuccessfulSync: null };
      u.connections.set(provider, c); }
    if (!c.active || canonical(c.grantedTypes) !== canonical(grants) || c.consentVersion !== body.consentVersion) {
      for (const [k, o] of u.observations) if (o.provider === provider && !grants.includes(o.type)) u.observations.delete(k);
      Object.assign(c, { consentId: randomUUID(), cursor: 0, lastSuccessfulSync: null });
    }
    Object.assign(c, { active: true, consentVersion: body.consentVersion, grantedTypes: grants });
    return view(c);
  }

  function revoke(owner: string, provider: string) {
    const u = account(owner);
    const c = u.connections.get(provider);
    if (!c) throw new Fault(404, "connection_missing");
    for (const [k, o] of u.observations) if (o.provider === provider) u.observations.delete(k);
    for (const v of u.verifications) if (v.provider === provider) v.revoked = true;
    Object.assign(c, { active: false, consentId: randomUUID(), cursor: 0, grantedTypes: [], lastSuccessfulSync: null });
    return view(c);
  }

  function upload(owner: string, body: Row) {
    if (Object.keys(body).some(k => !BATCH_KEYS.includes(k))) throw new Fault(400, "malformed_request");
    if (!Array.isArray(body.records) || !Array.isArray(body.deletions) || !body.batchId || !body.consentId) throw new Fault(422, "invalid_request");
    for (const r of body.records) {
      if (!TYPES.includes(r.type) || r.unit !== UNITS[r.type] || typeof r.value !== "number" || r.value < 0 || /^(demo|mock)/i.test(r.source))
        throw new Fault(422, "invalid_request");
    }
    const u = account(owner);
    const c = u.connections.get(body.provider);
    if (!c) throw new Fault(409, "connection_missing");
    if (!c.active) throw new Fault(403, "consent_withdrawn");
    if (c.consentId !== body.consentId) throw new Fault(409, "consent_changed");
    if ([...body.records, ...body.deletions].some((x: Row) => !c.grantedTypes.includes(x.type))) throw new Fault(403, "type_not_consented");
    const hash = createHash("sha256").update(canonical(body)).digest("hex");
    const previous = u.receipts.get(body.batchId);
    if (previous) { if (previous.hash !== hash) throw new Fault(409, "batch_id_collision"); return previous.receipt; }
    if (c.cursor !== body.expectedCursor) throw new Fault(409, "cursor_conflict");
    const staged = new Map(u.observations);
    let inserted = 0, updated = 0, duplicates = 0, deleted = 0;
    for (const row of body.records) {
      const k = key(body.provider, row.source, row.type, row.id);
      const revision = row.sourceModifiedAt ? Date.parse(row.sourceModifiedAt) : 0;
      let record = staged.get(k);
      if (!record) { inserted++; }
      else {
        const old = record.payload;
        if (!record.deleted && old && canonical({ ...old, syncedAt: row.syncedAt, sourceModifiedAt: row.sourceModifiedAt }) === canonical(row)) {
          duplicates++;
          if (revision > record.revision) staged.set(k, { ...record, revision, payload: row });
          continue;
        }
        if (revision === 0 || revision <= record.revision) throw new Fault(409, "record_revision_conflict");
        updated++;
      }
      staged.set(k, { provider: body.provider, source: row.source, type: row.type, id: row.id, deleted: false, revision,
        end: Date.parse(row.end), payload: row, zone: body.zone });
    }
    for (const d of body.deletions) {
      const k = key(body.provider, d.source, d.type, d.id);
      const revision = Date.parse(d.deletedAt);
      const record = staged.get(k);
      if (record && revision < record.end) throw new Fault(422, "invalid_request");
      if (record && (revision < record.revision || (!record.deleted && revision === record.revision))) throw new Fault(409, "record_revision_conflict");
      if (record?.deleted) duplicates++; else deleted++;
      staged.set(k, { provider: body.provider, source: d.source, type: d.type, id: d.id, deleted: true, revision, end: record?.end ?? 0,
        payload: null, zone: body.zone });
    }
    u.observations = staged;
    c.cursor++;
    c.lastSuccessfulSync = new Date().toISOString();
    const receipt = { batchId: body.batchId, provider: body.provider, consentId: c.consentId, cursor: c.cursor, inserted, updated,
      duplicates, deleted, acceptedAt: c.lastSuccessfulSync };
    u.receipts.set(body.batchId, { hash, receipt });
    return receipt;
  }

  function history(owner: string) {
    const floor = Date.now() - 31 * 86400000;
    return [...account(owner).observations.values()].filter(o => !o.deleted && o.payload && o.end >= floor)
      .sort((a, b) => b.end - a.end).map(o => ({ provider: o.provider, record: o.payload, syncZone: o.zone }));
  }

  function dashboard(owner: string, zone: string) {
    const rows = history(owner);
    const today = new Date().toISOString().slice(0, 10);
    const days = Array.from({ length: 7 }, (_, i) => new Date(Date.now() - (6 - i) * 86400000).toISOString().slice(0, 10));
    const steps = days.map(day => {
      const matching = rows.filter(r => r.record!.type === "steps" && String(r.record!.end).slice(0, 10) === day);
      return { day, value: matching.length ? matching.reduce((s, r) => s + r.record!.value, 0) : null, unit: "count", partial: true,
        skipped: 0, coverage: "observed_intervals_only" };
    });
    const u = account(owner);
    const connections = [...u.connections.values()].sort((a, b) => a.provider.localeCompare(b.provider)).map(view);
    const syncs = connections.map(c => c.lastSuccessfulSync).filter(Boolean).sort();
    return { zone, today, measurements: rows.filter(r => String(r.record!.end).slice(0, 10) === today), dailyTotals: [], steps,
      latest: [], sources: [], connections, lastSuccessfulSync: syncs.at(-1) ?? null, mappingVersion: "rec09c-mapping-v1",
      verifications: u.verifications.filter(v => !v.revoked) };
  }

  function route(owner: string, method: string, path: string, query: URLSearchParams, body: Row | null) {
    const u = account(owner);
    if (method === "GET" && path === "/session") return { userId: owner };
    if (method === "GET" && path === "/connections") return [...u.connections.values()].map(view);
    let m = path.match(/^\/connections\/([a-z_]+)$/);
    if (m && method === "PUT") return consent(owner, m[1], body ?? {});
    if (m && method === "DELETE") return revoke(owner, m[1]);
    if (method === "POST" && path === "/batches") return upload(owner, body ?? {});
    if (method === "GET" && path === "/history") return history(owner);
    if (method === "GET" && path === "/dashboard") return dashboard(owner, query.get("zone") ?? "UTC");
    if (method === "DELETE" && path === "/data") {
      const count = [...u.observations.values()].filter(o => !o.deleted).length;
      users.delete(owner);
      return { deletedObservations: count };
    }
    if (method === "GET" && path === "/verifications") return u.verifications.filter(v => !v.revoked).map(({ revoked, ...v }) => v);
    if (method === "POST" && path === "/verifications") {
      const b = body ?? {};
      if (!["bp_upper_arm_cuff", "glucose_meter"].includes(b.kind) || b.attestationVersion !== "rec09c-source-v1") throw new Fault(422, "invalid_request");
      if (!u.connections.get(b.provider)?.active) throw new Fault(403, "consent_required");
      const v = { id: nextVerification++, provider: b.provider, source: b.source, device: b.device ?? null, kind: b.kind,
        attestationVersion: b.attestationVersion, verifiedAt: new Date().toISOString() };
      u.verifications.push(v);
      return v;
    }
    m = path.match(/^\/verifications\/(\d+)$/);
    if (m && method === "DELETE") {
      const v = u.verifications.find(x => x.id === Number(m![1]) && !x.revoked);
      if (!v) throw new Fault(404, "verification_missing");
      v.revoked = true;
      return null;
    }
    throw new Fault(404, "not_found");
  }

  const calls: { method: string; path: string }[] = [];
  async function fetcher(url: string, init: RequestInit = {}): Promise<Response> {
    const parsed = new URL(url);
    const method = (init.method ?? "GET").toUpperCase();
    const json = (status: number, value: unknown) => value === null && status === 204 ? new Response(null, { status })
      : new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
    if (parsed.origin !== new URL(base).origin || !parsed.pathname.startsWith(ROOT)) return json(404, { code: "not_found" });
    const path = parsed.pathname.slice(ROOT.length);
    calls.push({ method, path });
    const auth = new Headers(init.headers).get("Authorization") ?? "";
    const owner = /^Bearer fake:(.+)$/.exec(auth)?.[1];
    if (!owner) return json(401, { code: "unauthorized" });
    const text = typeof init.body === "string" ? init.body : "";
    if (text.length > MAX) return json(413, { code: "payload_too_large" });
    let body: Row | null = null;
    if (["POST", "PUT"].includes(method)) {
      try { body = JSON.parse(text); } catch { return json(400, { code: "malformed_request" }); }
    }
    try {
      const result = route(owner, method, path, parsed.searchParams, body);
      return result === null ? json(204, null) : json(200, result);
    } catch (error) {
      if (error instanceof Fault) return json(error.status, { code: error.code });
      throw error;
    }
  }
  return { base, fetch: fetcher, route, calls, token: (owner: string) => "fake:" + owner };
}
