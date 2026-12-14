import { session as nativeSession } from "./core";
import { providerCode, syncClient } from "./sync";

// REC-09C: one wearable controller for the main app. It uses the signed-in VeLora session (no separate token), binds the
// encrypted offline queue to the server-confirmed account, reads the phone's health provider, uploads through the
// REC-09B batch protocol and reads the dashboard back from the server. Development fixtures are not offered here: only
// the platform provider (Health Connect or Apple Health) can be connected, and the sync client refuses Demo/mock rows.

export const PROVIDER_NAMES = { health_connect: "Health Connect", healthkit: "Apple Health" };
const AUTO_SYNC_INTERVAL_MS = 15 * 60 * 1000;

/** Maps an error to a short, user-safe status code shown by the screen. */
export function errorCode(error) {
  const m = error?.message ?? "";
  if (m === "permission" || m === "unavailable" || m === "expo_go" || m === "account_mismatch") return m;
  // a development build without the native module linked (the libraries' own linking errors)
  if (/doesn't seem to be linked|not linked|NitroModules|TurboModuleRegistry/i.test(m)) return "unavailable";
  if (m.startsWith("queue_")) return "storage";
  if (["unauthorized", "authentication_required", "invalid_identity"].includes(m) || error?.status === 401) return "auth";
  if (["consent_changed", "consent_scope_changed", "consent_withdrawn", "type_not_consented", "record_revision_conflict",
    "cursor_conflict", "batch_id_collision", "invalid_acknowledgement"].includes(m)) return "blocked";
  if (m === "sync_busy") return "busy";
  return "offline";
}

/** @param {any} options */
export function createHealthSync(options) {
  const {
    getToken,
    getUser,
    baseUrl,
    storage,
    uuid,
    nativeProvider,
    platformProvider,
    fetcher = undefined,
    zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    clock = () => Date.now(),
  } = options;
  let client = null;
  let clientBase = null;
  let token = null;
  let owner = null;
  let provider = null;
  let local = null;
  let lastAuto = 0;
  let running = null;
  const listeners = new Set();
  /** @type {any} */
  const state = { phase: "idle", error: null, overview: null, history: [], lastSync: null };

  const emit = (patch) => {
    Object.assign(state, patch);
    for (const listener of listeners) listener({ ...state, queue: client?.status() ?? null, provider: platformProvider });
  };
  const safeZone = () => {
    const z = zone();
    return z === "UTC" || (typeof z === "string" && z.includes("/")) ? z : "UTC";
  };

  async function signedIn() {
    const currentToken = getToken();
    const user = getUser();
    if (!currentToken || !user?.userId) throw Error("authentication_required");
    const base = baseUrl();
    if (!client || clientBase !== base) {
      client?.signOut();
      client = syncClient(base, { uuid, storage, ...(fetcher ? { fetcher } : {}) });
      clientBase = base;
      owner = null;
    }
    if (owner !== user.userId || token !== currentToken) {
      // a different account on the same phone never sees the previous account's provider session or queue
      if (owner !== user.userId) { provider = null; local = null; }
      owner = await client.signIn(currentToken, { expectedOwner: user.userId });
      token = currentToken;
    }
    return client;
  }

  function nativeSessionFor() {
    if (!provider) provider = nativeProvider();
    if (!local) local = nativeSession(owner, provider);
    return { provider, local };
  }

  async function uploadAndRefresh(c) {
    const { provider: p, local: l } = nativeSessionFor();
    const snapshot = await l.sync(owner);
    await c.upload(snapshot, p.name, snapshot.grantedTypes, safeZone());
    return refreshWith(c);
  }

  async function refreshWith(c) {
    const { overview, history } = await c.refresh(safeZone());
    emit({ overview, history, lastSync: overview.lastSuccessfulSync ?? null, error: null, phase: "ready" });
    return overview;
  }

  // One action at a time; a second request while one runs is reported as busy instead of interleaving.
  function exclusive(phase, action) {
    if (running) return Promise.reject(Error("sync_busy"));
    emit({ phase, error: null });
    running = (async () => {
      try {
        return await action();
      } catch (error) {
        emit({ phase: "error", error: errorCode(error) });
        throw error;
      } finally {
        running = null;
        if (state.phase !== "error") emit({ phase: "ready" });
      }
    })();
    return running;
  }

  function activeConnection(overview) {
    const code = providerCode(platformProvider);
    return overview?.connections?.find((c) => c.provider === code && c.active) ?? null;
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener({ ...state, queue: client?.status() ?? null, provider: platformProvider });
      return () => listeners.delete(listener);
    },
    /** @returns {any} */
    state: () => ({ ...state, queue: client?.status() ?? null, provider: platformProvider }),
    /** Server dashboard only (no native read). */
    load() {
      return exclusive("loading", async () => refreshWith(await signedIn()));
    },
    /** Explicit connection: the provider's own permission sheet, then consent on the server, then a first sync. */
    connect() {
      return exclusive("connecting", async () => {
        const c = await signedIn();
        provider = nativeProvider();
        local = null;
        const grants = await provider.connect();
        if (!grants?.length) throw Error("permission");
        await c.authorize(provider.name, grants);
        return uploadAndRefresh(c);
      });
    },
    /** Manual sync of an already connected provider. */
    syncNow() {
      return exclusive("syncing", async () => {
        const c = await signedIn();
        const { provider: p } = nativeSessionFor();
        const grants = await (p.resume ? p.resume() : p.connect());
        if (!grants?.length) throw Error("permission");
        return uploadAndRefresh(c);
      });
    },
    /**
     * Foreground automatic sync: only when the server already holds an active consent for this phone's provider, at
     * most every 15 minutes, silently. A provider permission removed in the phone's settings withdraws the consent
     * (its imported records are deleted on the server), as in REC-09B.
     */
    async autoSync() {
      if (running || clock() - lastAuto < AUTO_SYNC_INTERVAL_MS || !getToken() || !getUser()?.userId) return false;
      lastAuto = clock();
      try {
        await exclusive("syncing", async () => {
          const c = await signedIn();
          const connections = await c.connections();
          if (!activeConnection({ connections })) {
            await c.retry({ withdrawalsOnly: true }).catch(() => undefined);
            return refreshWith(c);
          }
          const { provider: p } = nativeSessionFor();
          const grants = await (p.resume ? p.resume() : p.connect());
          if (!grants?.length) {
            await c.disconnect(platformProvider);
            local = null;
            throw Error("permission");
          }
          return uploadAndRefresh(c);
        });
        return true;
      } catch {
        return false;
      }
    },
    /** Withdraw consent for this phone's provider: its imported records are deleted on the server. */
    disconnect() {
      return exclusive("disconnecting", async () => {
        const c = await signedIn();
        await c.disconnect(platformProvider);
        provider = null;
        local = null;
        return refreshWith(c);
      });
    },
    /** Delete every imported record, connection and source confirmation of this account. */
    purge() {
      return exclusive("deleting", async () => {
        const c = await signedIn();
        await c.purge();
        provider = null;
        local = null;
        return refreshWith(c);
      });
    },
    verifySource(row, kind) {
      return exclusive("verifying", async () => {
        const c = await signedIn();
        await c.verifySource(PROVIDER_NAMES[row.provider], row.source, row.device ?? null, kind);
        return refreshWith(c);
      });
    },
    unverify(id) {
      return exclusive("verifying", async () => {
        const c = await signedIn();
        await c.unverify(id);
        return refreshWith(c);
      });
    },
    /** Session ended (logout or account switch): forget the provider session and close the queue scope. */
    signOut() {
      client?.signOut();
      owner = null;
      token = null;
      provider = null;
      local = null;
      lastAuto = 0;
      emit({ phase: "idle", error: null, overview: null, history: [], lastSync: null });
    },
  };
}
