import { session as nativeSession } from "./core";
import { providerCode, syncClient } from "./sync";

// REC-09C: one wearable controller for the main app. It uses the signed-in VeLora session (no separate token), binds the
// encrypted offline queue to the server-confirmed account, reads the phone's health provider, uploads through the
// REC-09B batch protocol and reads the dashboard back from the server. Development fixtures are not offered here: only
// the platform provider (Health Connect or Apple Health) can be connected, and the sync client refuses Demo/mock rows.

export const PROVIDER_NAMES = { health_connect: "Health Connect", healthkit: "Apple Health" };
const AUTO_SYNC_INTERVAL_MS = 15 * 60 * 1000;
// REC13B-W: a failed automatic or manual synchronisation is retried while the app runs (1, 5, then 15 minutes);
// permission, sign-in and consent problems are not retried because they need the user.
export const RETRY_DELAYS_MS = [60 * 1000, 5 * 60 * 1000, 15 * 60 * 1000];
const RETRYABLE = new Set(["offline", "busy", "storage"]);

/** Maps an error to a short, user-safe status code shown by the screen. */
export function errorCode(error) {
  const m = error?.message ?? "";
  if (m === "permission" || m === "unavailable" || m === "expo_go" || m === "account_mismatch") return m;
  // a development build without the native module linked (the libraries' own linking errors)
  if (/doesn't seem to be linked|not linked|NitroModules|TurboModuleRegistry/i.test(m)) return "unavailable";
  if (m.startsWith("queue_")) return "storage";
  if (["unauthorized", "authentication_required", "invalid_identity"].includes(m) || error?.status === 401) return "auth";
  // The phone's permissions changed since the consent was saved: the user reviews them once (Connect again).
  if (["consent_changed", "consent_scope_changed", "consent_withdrawn", "type_not_consented", "consent_required"].includes(m))
    return "consent";
  if (["record_revision_conflict", "cursor_conflict", "batch_id_collision", "invalid_acknowledgement"].includes(m)) return "blocked";
  if (error?.status >= 500 || m === "server_error" || m === "invalid_server_response") return "server";
  if (m === "sync_busy") return "busy";
  return "offline";
}

function memoryMarks() {
  const m = new Map();
  return {
    get: async (k) => m.get(k) ?? null,
    set: async (k, v) => { m.set(k, v); },
    remove: async (k) => { m.delete(k); },
  };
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
    timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) },
    // REC13B-W: remembers, per account, that THIS phone was connected to its health platform (non-secret flag).
    deviceMarks = memoryMarks(),
  } = options;
  let client = null;
  let clientBase = null;
  let token = null;
  let owner = null;
  let provider = null;
  let local = null;
  let lastAuto = 0;
  let running = null;
  let runningPhase = null;
  let retryTimer = null;
  let retryCount = 0;
  const listeners = new Set();
  /** @type {any} */
  const state = { phase: "idle", error: null, overview: null, history: [], lastSync: null, lastResult: null, retryAt: null };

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

  const markKey = () => `velora.health.device.${providerCode(platformProvider)}.${owner}`;
  const markDevice = () => deviceMarks.set(markKey(), "1").catch(() => undefined);
  const unmarkDevice = () => deviceMarks.remove(markKey()).catch(() => undefined);
  const deviceWasConnected = async () => (await deviceMarks.get(markKey()).catch(() => null)) === "1";

  function nativeSessionFor() {
    if (!provider) provider = nativeProvider();
    if (!local) local = nativeSession(owner, provider);
    return { provider, local };
  }

  async function uploadAndRefresh(c, trigger) {
    const { provider: p, local: l } = nativeSessionFor();
    const snapshot = await l.sync(owner);
    const tally = await c.upload(snapshot, p.name, snapshot.grantedTypes, safeZone());
    // What this synchronisation did: records read from the phone, and what the server stored. "changed" tells the
    // screens to reload recommendations (the server rebuilds them because the measurement context changed).
    const result = {
      at: new Date(clock()).toISOString(),
      trigger,
      read: tally?.read ?? snapshot.rows.length,
      inserted: tally?.inserted ?? 0,
      updated: tally?.updated ?? 0,
      deleted: tally?.deleted ?? 0,
    };
    result.changed = result.inserted + result.updated + result.deleted > 0;
    await markDevice();
    clearRetry();
    emit({ lastResult: result });
    return refreshWith(c);
  }

  function clearRetry() {
    if (retryTimer !== null) timers.clear(retryTimer);
    retryTimer = null;
    retryCount = 0;
    if (state.retryAt) emit({ retryAt: null });
  }

  function scheduleRetry(code) {
    if (!RETRYABLE.has(code) || retryTimer !== null || retryCount >= RETRY_DELAYS_MS.length) return;
    const delay = RETRY_DELAYS_MS[retryCount++];
    emit({ retryAt: new Date(clock() + delay).toISOString() });
    retryTimer = timers.set(() => {
      retryTimer = null;
      emit({ retryAt: null });
      void automatic({ force: true, trigger: "retry" }).catch(() => undefined);
    }, delay);
  }

  async function refreshWith(c) {
    const { overview, history } = await c.refresh(safeZone());
    emit({ overview, history, lastSync: overview.lastSuccessfulSync ?? null, error: null, phase: "ready" });
    return overview;
  }

  // One action at a time; a second request while one runs is reported as busy instead of interleaving.
  function exclusive(phase, action, { retry = false } = {}) {
    if (running) return Promise.reject(Error("sync_busy"));
    emit({ phase, error: null });
    runningPhase = phase;
    running = (async () => {
      try {
        return await action();
      } catch (error) {
        const code = errorCode(error);
        emit({ phase: "error", error: code });
        if (retry) scheduleRetry(code);
        throw error;
      } finally {
        running = null;
        runningPhase = null;
        if (state.phase !== "error") emit({ phase: "ready" });
      }
    })();
    return running;
  }

  /**
   * Automatic synchronisation (app opened or brought back, background task, retry): only when the server already
   * holds an active consent for this phone's provider, at most every 15 minutes unless forced. A dashboard load that
   * is still running is awaited instead of making this run give up (REC13B-W: that race used to skip the foreground
   * synchronisation for 15 minutes). A provider permission removed in the phone's settings withdraws the consent
   * (its imported records are deleted on the server), as in REC-09B.
   */
  async function automatic({ force = false, trigger = "automatic" } = {}) {
    if (!getToken() || !getUser()?.userId) return false;
    if (!force && clock() - lastAuto < AUTO_SYNC_INTERVAL_MS) return false;
    if (running && runningPhase === "loading") await running.catch(() => undefined);
    if (running) return false;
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
          // REC13B-W: only a phone that was connected for this account and lost its permission withdraws the
          // consent (REC-09C). A phone that never connected (a second phone, a reinstall) must not delete the
          // records another phone imported: it shows them and asks for permission when the user taps Sync.
          if (!(await deviceWasConnected())) return refreshWith(c);
          await c.disconnect(platformProvider);
          await unmarkDevice();
          local = null;
          throw Error("permission");
        }
        return uploadAndRefresh(c, trigger);
      }, { retry: true });
      return true;
    } catch {
      return false;
    }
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
        // the first synchronisation runs at once after the permissions are granted
        lastAuto = clock();
        return uploadAndRefresh(c, "initial");
      }, { retry: true });
    },
    /** Manual sync of an already connected provider. */
    syncNow() {
      return exclusive("syncing", async () => {
        const c = await signedIn();
        const { provider: p } = nativeSessionFor();
        const grants = await (p.resume ? p.resume() : p.connect());
        if (!grants?.length) throw Error("permission");
        lastAuto = clock();
        return uploadAndRefresh(c, "manual");
      }, { retry: true });
    },
    /** Foreground automatic synchronisation (opening or returning to the app). */
    autoSync() {
      return automatic({ trigger: "foreground" });
    },
    /** Background task (Android WorkManager / iOS background task): same rules as the foreground run. */
    backgroundSync() {
      return automatic({ trigger: "background" });
    },
    /** Opens the phone's health platform settings (Health Connect data sources and permissions). */
    openProviderSettings() {
      try {
        const p = provider ?? nativeProvider();
        p.openSettings?.();
        return !!p.openSettings;
      } catch {
        return false;
      }
    },
    /** Whether the phone lets VeLora read in the background (Android Health Connect); null when unknown. */
    async backgroundAccess() {
      try {
        const p = provider ?? nativeProvider();
        return p.backgroundGranted ? await p.backgroundGranted() : null;
      } catch {
        return null;
      }
    },
    /** Withdraw consent for this phone's provider: its imported records are deleted on the server. */
    disconnect() {
      return exclusive("disconnecting", async () => {
        const c = await signedIn();
        await c.disconnect(platformProvider);
        await unmarkDevice();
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
        await unmarkDevice();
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
      clearRetry();
      client?.signOut();
      owner = null;
      token = null;
      provider = null;
      local = null;
      lastAuto = 0;
      emit({ phase: "idle", error: null, overview: null, history: [], lastSync: null, lastResult: null, retryAt: null });
    },
  };
}
