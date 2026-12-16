import { units } from "./core";
import { memoryQueueStore } from "./queueStorage";

// REC-09C: the integrated Backend serves wearables under the main API with the VeLora session token. The REC-09B
// prototype root stays available for its isolated QA scripts.
export const WEARABLE_ROOT = "/api/v1/wearables";
export const PROTOTYPE_ROOT = "/api/prototype/v1/wearables";
export const CONSENT_VERSION = "rec09c-v1";
export const SOURCE_ATTESTATION_VERSION = "rec09c-source-v1";
const providerCodes = {
  "Apple Health": "healthkit",
  "Health Connect": "health_connect",
};
export const providerCode = (name) => providerCodes[name];
const semantic = (row) =>
  JSON.stringify({
    ...row,
    start: new Date(row.start).toISOString(),
    end: new Date(row.end).toISOString(),
    syncedAt: null,
    sourceModifiedAt: row.sourceModifiedAt
      ? new Date(row.sourceModifiedAt).toISOString()
      : null,
  });
const identity = (row) => JSON.stringify([row.source, row.type, row.id]);

// Explicit projection prevents UI-only, account and raw native fields from crossing the boundary.
export function uploadRecord(row) {
  if (
    !units[row.type] ||
    !row.externalId ||
    !row.source ||
    /^(demo|mock)/i.test(row.source)
  )
    throw Error("mock_or_invalid_record");
  const result = {};
  for (const name of [
    "id",
    "externalId",
    "source",
    "type",
    "value",
    "unit",
    "start",
    "end",
    "syncedAt",
    "sourceModifiedAt",
    "device",
    "pairId",
    "context",
    "recordingMethod",
    "mealRelation",
  ]) {
    result[name] = row[name] ?? null;
  }
  result.exercise = row.exercise
    ? {
        activityCode: row.exercise.activityCode ?? null,
        sessionId: row.exercise.sessionId ?? null,
      }
    : null;
  result.sleep = row.sleep
    ? { stage: row.sleep.stage ?? null, sessionId: row.sleep.sessionId ?? null }
    : null;
  return result;
}

export function syncClient(
  baseUrl,
  {
    fetcher = fetch,
    uuid = () => globalThis.crypto.randomUUID(),
    timeoutMs = 15000,
    storage = memoryQueueStore(),
    root = WEARABLE_ROOT,
    consentVersion = CONSENT_VERSION,
  } = {},
) {
  const parsed = new URL(baseUrl);
  if (
    !["http:", "https:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    parsed.search ||
    parsed.hash
  )
    throw Error("server_url");
  const base = baseUrl.replace(/\/$/, "");
  let current = null;
  let generation = 0;
  const check = (scope) => {
    if (scope !== current || scope.generation !== generation)
      throw Error("account_changed");
  };
  async function checkpoint(scope, changes) {
    check(scope);
    const state = {
      version: 1,
      pending: scope.pending,
      revocations: scope.revocations,
      known: scope.known,
      lastReceipt: scope.lastReceipt ?? null,
      blocked: scope.blocked ?? null,
      ...changes,
    };
    try {
      await storage.save(scope.bucket, state);
    } catch (error) {
      scope.storageError = error.message;
      throw error;
    }
    check(scope);
    Object.assign(scope, state, { storageError: null });
  }
  async function request(scope, path, method = "GET", body) {
    check(scope);
    const controller = new AbortController();
    const cancel = () => controller.abort();
    scope.abort.signal.addEventListener("abort", cancel);
    const timer = setTimeout(cancel, timeoutMs);
    try {
      const response = await fetcher(base + root + path, {
        method,
        signal: controller.signal,
        headers: {
          Authorization: "Bearer " + scope.token,
          "Content-Type": "application/json",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      check(scope);
      const data = response.status === 204 ? null : await response.json();
      check(scope);
      if (!response.ok) {
        const error = Error(data?.code ?? "server_error");
        error.status = response.status;
        throw error;
      }
      return data;
    } finally {
      clearTimeout(timer);
      scope.abort.signal.removeEventListener("abort", cancel);
    }
  }
  function clear() {
    generation++;
    current?.abort.abort();
    current = null;
  }
  async function drain(scope, withdrawalsOnly = false, tally = null) {
    check(scope);
    for (const provider of [...scope.revocations]) {
      try {
        await request(scope, "/connections/" + provider, "DELETE");
      } catch (error) {
        if (error.status !== 404) throw error;
      }
      await checkpoint(scope, {
        revocations: scope.revocations.filter((item) => item !== provider),
      });
    }
    if (withdrawalsOnly) return;
    let cursorRecoveries = 0;
    while (scope.pending.length) {
      const batch = scope.pending[0];
      let receipt;
      try {
        receipt = await request(scope, "/batches", "POST", batch);
      } catch (error) {
        if (error.message === "cursor_conflict" && cursorRecoveries++ === 0) {
          const connections = await request(scope, "/connections");
          const live = connections.find(
            (item) => item.provider === batch.provider,
          );
          if (!live?.active || live.consentId !== batch.consentId) {
            await checkpoint(scope, { blocked: "consent_changed" });
            throw Error("consent_changed");
          }
          let cursor = live.cursor;
          await checkpoint(scope, {
            blocked: null,
            pending: scope.pending.map((item) =>
              item.provider === batch.provider
                ? { ...item, batchId: uuid(), expectedCursor: cursor++ }
                : item,
            ),
          });
          continue;
        }
        if ([401, 409, 422, 403].includes(error.status))
          await checkpoint(scope, {
            blocked:
              error.status === 401 ? "authentication_required" : error.message,
          });
        throw error;
      }
      if (
        receipt.batchId !== batch.batchId ||
        receipt.provider !== batch.provider ||
        receipt.consentId !== batch.consentId ||
        !Number.isSafeInteger(receipt.cursor) ||
        receipt.cursor !== batch.expectedCursor + 1
      ) {
        await checkpoint(scope, { blocked: "invalid_acknowledgement" });
        throw Error("invalid_acknowledgement");
      }
      if (tally) {
        tally.batches++;
        tally.inserted += receipt.inserted ?? 0;
        tally.updated += receipt.updated ?? 0;
        tally.deleted += receipt.deleted ?? 0;
      }
      const known = new Set(scope.known[batch.provider] ?? []);
      for (const row of batch.records) known.add(identity(row));
      for (const row of batch.deletions) known.delete(identity(row));
      await checkpoint(scope, {
        pending: scope.pending.slice(1),
        lastReceipt: receipt,
        blocked: null,
        known: { ...scope.known, [batch.provider]: [...known] },
      });
    }
  }
  async function exclusive(action) {
    const scope = current;
    if (!scope) throw Error("authentication_required");
    if (scope.busy) throw Error("sync_busy");
    scope.busy = true;
    try {
      return await action(scope);
    } finally {
      scope.busy = false;
    }
  }
  return {
    // expectedOwner: the signed-in VeLora user id; the queue opens only when the server confirms the same account.
    async signIn(token, { expectedOwner } = {}) {
      clear();
      const scope = {
        generation,
        token: token.trim(),
        abort: new AbortController(),
        pending: [],
        revocations: [],
        known: {},
        busy: false,
        owner: null,
      };
      current = scope;
      try {
        const session = await request(scope, "/session");
        if (!session.userId || typeof session.userId !== "string")
          throw Error("invalid_identity");
        if (expectedOwner !== undefined && session.userId !== expectedOwner)
          throw Error("account_mismatch");
        scope.owner = session.userId;
        scope.bucket = JSON.stringify([base, scope.owner]);
        const restored = await storage.load(scope.bucket);
        check(scope);
        if (restored) {
          if (
            restored.version !== 1 ||
            !Array.isArray(restored.pending) ||
            !Array.isArray(restored.revocations)
          )
            throw Error("queue_invalid_data");
          Object.assign(scope, {
            pending: restored.pending,
            revocations: restored.revocations,
            known: restored.known ?? {},
            blocked: restored.blocked ?? null,
            lastReceipt: restored.lastReceipt ?? null,
          });
        }
        return session.userId;
      } catch (error) {
        if (scope === current) clear();
        throw error;
      }
    },
    signOut: clear,
    status() {
      return {
        owner: current?.owner ?? null,
        pending: current?.pending.length ?? 0,
        pendingRevocations: current?.revocations.length ?? 0,
        durable: storage.persistent,
        error: current?.storageError ?? current?.blocked ?? null,
        phase:
          current?.storageError || current?.blocked
            ? "blocked"
            : current?.revocations.length
              ? "withdrawal_pending"
              : current?.pending.length
                ? "upload_pending"
                : current?.lastReceipt
                  ? "acknowledged"
                  : "idle",
        lastReceipt: current?.lastReceipt ?? null,
      };
    },
    retry({ withdrawalsOnly = false } = {}) {
      return exclusive((scope) => drain(scope, withdrawalsOnly));
    },
    authorize(providerName, grants) {
      return exclusive(async (scope) => {
        const provider = providerCode(providerName);
        if (!provider || !scope.owner || !grants?.length)
          throw Error("consent_required");
        if (
          scope.pending.some(
            (batch) =>
              batch.provider === provider &&
              [...batch.records, ...batch.deletions].some(
                (row) => !grants.includes(row.type),
              ),
          )
        ) {
          await checkpoint(scope, { blocked: "consent_scope_changed" });
          throw Error("consent_scope_changed");
        }
        await drain(scope);
        return request(scope, "/connections/" + provider, "PUT", {
          consentVersion,
          grantedTypes: grants,
        });
      });
    },
    async refresh(zone) {
      const scope = current;
      if (!scope?.owner) throw Error("authentication_required");
      const overview = await request(
        scope,
        "/dashboard?zone=" + encodeURIComponent(zone),
      );
      const history = await request(
        scope,
        "/history?days=30&zone=" + encodeURIComponent(zone),
      );
      if (
        !Array.isArray(history) ||
        !Array.isArray(overview.connections) ||
        !Array.isArray(overview.steps)
      )
        throw Error("invalid_server_response");
      return { overview, history };
    },
    upload(snapshot, providerName, grants, zone) {
      return exclusive(async (scope) => {
        const provider = providerCode(providerName);
        if (!provider) throw Error("mock_or_invalid_provider");
        if (!scope.owner) throw Error("authentication_required");
        const records = snapshot.rows.map(uploadRecord);
        if (!snapshot.windowStart || !snapshot.syncedAt)
          throw Error("snapshot_window_required");
        // Retry the exact unacknowledged payload before building any new batch.
        // Narrowed native grants invalidate pending payloads containing revoked types.
        if (
          scope.pending.some(
            (batch) =>
              batch.provider === provider &&
              [...batch.records, ...batch.deletions].some(
                (row) => !grants.includes(row.type),
              ),
          )
        ) {
          await checkpoint(scope, { blocked: "consent_scope_changed" });
          throw Error("consent_scope_changed");
        }
        await drain(scope);
        const connections = await request(scope, "/connections");
        let connection = connections.find((item) => item.provider === provider);
        if (!connection?.active) throw Error("consent_required");
        if (grants.some((type) => !connection.grantedTypes.includes(type)))
          throw Error("consent_scope_changed");
        if (grants.length !== connection.grantedTypes.length)
          connection = await request(scope, "/connections/" + provider, "PUT", {
            consentVersion,
            grantedTypes: grants,
          });
        const previous = await request(
          scope,
          "/history?days=30&zone=" + encodeURIComponent(zone),
        );
        const old = new Map(
          previous
            .filter((x) => x.provider === provider)
            .map((x) => [identity(x.record), x.record]),
        );
        const live = new Set(records.map(identity));
        const known = new Set(scope.known[provider] ?? []);
        // Only reconcile absence for records observed by this installation/account.
        // Another phone's provider records cannot become inferred deletions here.
        for (const row of records)
          if (old.has(identity(row))) known.add(identity(row));
        let changes = records.filter(
          (row) =>
            !old.has(identity(row)) ||
            semantic(uploadRecord(old.get(identity(row)))) !== semantic(row),
        );
        const pairKey = (row) => JSON.stringify([row.source, row.pairId]);
        const changedPairs = new Set(
          changes.filter((row) => row.pairId).map(pairKey),
        );
        changes = records.filter(
          (row) =>
            changes.includes(row) ||
            (row.pairId && changedPairs.has(pairKey(row))),
        );
        const deletions = [...old.values()]
          .filter(
            (row) =>
              grants.includes(row.type) &&
              known.has(identity(row)) &&
              Date.parse(row.end) >= Date.parse(snapshot.windowStart) &&
              Date.parse(row.end) <= Date.parse(snapshot.syncedAt) &&
              !live.has(identity(row)),
          )
          .map((row) => ({
            source: row.source,
            type: row.type,
            id: row.id,
            deletedAt: snapshot.syncedAt,
          }));
        const grouped = new Map();
        for (const record of changes) {
          const key = record.pairId
            ? "pair" + pairKey(record)
            : identity(record);
          const group = grouped.get(key) ?? [];
          group.push({ record });
          grouped.set(key, group);
        }
        const groups = [
          ...grouped.values(),
          ...deletions.map((deletion) => [{ deletion }]),
        ];
        const chunks = [];
        let chunk = [];
        for (const group of groups) {
          if (chunk.length + group.length > 500) {
            chunks.push(chunk);
            chunk = [];
          }
          chunk.push(...group);
        }
        if (chunk.length) chunks.push(chunk);
        // REC13B-W: a completed read with nothing new still reports itself, as an empty checkpoint batch, so the
        // server records the successful synchronisation time (otherwise the phone looked "never synchronised").
        if (!chunks.length) chunks.push([]);
        let cursor = connection.cursor;
        const pending = [...scope.pending];
        for (const chunk of chunks) {
          pending.push({
            batchId: uuid(),
            provider,
            consentId: connection.consentId,
            expectedCursor: cursor++,
            zone,
            records: chunk.filter((x) => x.record).map((x) => x.record),
            deletions: chunk.filter((x) => x.deletion).map((x) => x.deletion),
          });
        }
        await checkpoint(scope, {
          pending,
          known: {
            ...scope.known,
            [provider]: [...known].filter(
              (key) =>
                live.has(key) ||
                (old.has(key) &&
                  Date.parse(old.get(key).end) >=
                    Date.parse(snapshot.windowStart)),
            ),
          },
        });
        const tally = { batches: 0, inserted: 0, updated: 0, deleted: 0, read: records.length };
        await drain(scope, false, tally);
        return { receipt: scope.lastReceipt ?? null, ...tally };
      });
    },
    // Delete every imported observation, connection and source confirmation of this account on the server, after
    // dropping this account's unsent queue, so nothing deleted can be uploaded again from this phone.
    purge() {
      return exclusive(async (scope) => {
        if (!scope.owner) throw Error("authentication_required");
        await checkpoint(scope, { pending: [], revocations: [], known: {}, blocked: null, lastReceipt: null });
        return request(scope, "/data", "DELETE");
      });
    },
    verifications() {
      const scope = current;
      if (!scope?.owner) throw Error("authentication_required");
      return request(scope, "/verifications");
    },
    // The user confirms that a source is an upper-arm cuff (bp_upper_arm_cuff) or a fingerstick meter (glucose_meter).
    verifySource(providerName, source, device, kind) {
      const scope = current;
      const provider = providerCode(providerName);
      if (!scope?.owner || !provider) throw Error("authentication_required");
      return request(scope, "/verifications", "POST", {
        provider, source, device: device ?? null, kind, attestationVersion: SOURCE_ATTESTATION_VERSION,
      });
    },
    unverify(id) {
      const scope = current;
      if (!scope?.owner) throw Error("authentication_required");
      return request(scope, "/verifications/" + encodeURIComponent(String(id)), "DELETE");
    },
    connections() {
      const scope = current;
      if (!scope?.owner) throw Error("authentication_required");
      return request(scope, "/connections");
    },
    disconnect(providerName) {
      return exclusive(async (scope) => {
        const provider = providerCode(providerName);
        if (!provider || !scope.owner) throw Error("authentication_required");
        // Retain the withdrawal intent in RAM even if the credential store is locked.
        // No health upload may run ahead of a requested provider withdrawal.
        scope.pending = scope.pending.filter(
          (batch) => batch.provider !== provider,
        );
        scope.revocations = [...new Set([...scope.revocations, provider])];
        scope.known = { ...scope.known, [provider]: [] };
        scope.blocked = null;
        await checkpoint(scope, {});
        await drain(scope);
      });
    },
  };
}
