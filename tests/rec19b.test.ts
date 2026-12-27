// REC19-B: the states of a plan that is being prepared, and the requests that follow it.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("react-native", () => ({ Platform: { OS: "web" }, View: "View", TouchableOpacity: "T", StyleSheet: { create: (x: unknown) => x, hairlineWidth: 1 }, StatusBar: {}, ActivityIndicator: "A" }));
import { setAuthToken } from "../src/api/authApi";
import { getPlanV3, retryPlanV3, type PlanResponse } from "../src/api/v3Api";
import type { DailyView } from "../src/api/dailyApi";
import { exerciseView, isUpdating, nextLoadDelay, updateFailed, UPDATING_RETRY_MS } from "../src/daily/view";
import { i18n } from "../src/localization/core";
import { generationFailed, planWait, planWaitText, type Generation, type PlanWait } from "../src/v3/generation";

const g = (plan: Generation["plan"], lists: Generation["lists"] = "idle", superseded = false): Generation => ({ plan, lists, superseded });
const fetchMock = vi.fn();
const ok = (body: unknown, status = 200) => ({ ok: status < 300, status, headers: { get: () => "application/json" }, text: async () => JSON.stringify(body), json: async () => body }) as unknown as Response;
beforeEach(async () => { vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset(); setAuthToken("synthetic-token"); vi.useFakeTimers(); await i18n.changeLanguage("en"); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("the state of a plan in preparation", () => {
  it("names each state only from the server's answer", () => {
    expect(planWait("generated", g("idle"))).toBeNull();
    expect(planWait("generated", null)).toBeNull();
    expect(planWait("information_required", null)).toBeNull();                          // PlanView asks for what is missing
    expect(planWait("generating", g("waiting"))).toBe("waiting");
    expect(planWait("generating", g("running"))).toBe("running");
    expect(planWait("generating", g("retrying"))).toBe("retrying");
    expect(planWait("generating", g("running", "idle", true))).toBe("superseded");
    expect(planWait("generation_failed", g("failed"))).toBe("failed");
  });
  it("has a text for each state in both languages", async () => {
    const states: PlanWait[] = ["waiting", "running", "retrying", "superseded", "failed"];
    const en = states.map(planWaitText);
    await i18n.changeLanguage("ar");
    const ar = states.map(planWaitText);
    expect(new Set([...en, ...ar]).size).toBe(10);
    expect(ar.every(x => /[\u0600-\u06FF]/.test(x))).toBe(true);
    expect([...en, ...ar].some(x => x.includes("rec19."))).toBe(false);
  });
});

describe("today's view while the server works", () => {
  const view = (generation?: Generation) => ({ plan_state: "updating", lists_state: "current", next_change_at: new Date(Date.now() + 3600000).toISOString(), generation,
    exercise: { state: "no_plan", reasons: [], sessions: [], slot: null } }) as unknown as DailyView;
  it("stops saying updating after the last failed try", () => {
    expect(isUpdating(view(g("running")))).toBe(true);
    expect(isUpdating(view())).toBe(true);                                              // a server from before REC19-B
    expect([isUpdating(view(g("failed"))), updateFailed(view(g("failed")))]).toEqual([false, true]);
    expect(generationFailed(g("retrying", "failed"))).toBe(false);
    expect(updateFailed({ ...view(g("failed")), plan_state: "current" } as DailyView)).toBe(false);
    expect(nextLoadDelay(view(g("running")), 0)).toBe(UPDATING_RETRY_MS[0]);
    expect(nextLoadDelay(view(g("failed")), 0)).toBeGreaterThan(UPDATING_RETRY_MS[2]);
    expect(exerciseView(view(g("failed")), "en", true).title).toBe("Your new plan could not be prepared");
    expect(exerciseView(view(g("running")), "en", true).title).toBe("Your new plan is being prepared");
  });
});

describe("asking for the plan", () => {
  it("asks again until the plan is there, reports the states and forces only the first request", async () => {
    fetchMock.mockResolvedValueOnce(ok({ status: "generating", plan: null, generation: g("waiting") })).mockResolvedValueOnce(ok({ status: "generating", plan: null, generation: g("running") }))
      .mockResolvedValueOnce(ok({ status: "generated", plan: {} }));
    const seen: (PlanWait | null)[] = [];
    const wanted = getPlanV3(true, p => { seen.push(planWait(p.status, p.generation)); });
    await vi.runAllTimersAsync();
    expect((await wanted).status).toBe("generated");
    expect(seen).toEqual(["waiting", "running"]);
    expect(fetchMock.mock.calls.map(c => String(c[0]).split("/api")[1])).toEqual(["/v3/plans?wait=false&refresh=true", "/v3/plans?wait=false", "/v3/plans?wait=false"]);
  });
  it("ends with the failure, with a closed screen, with another account, and at the latest after five minutes", async () => {
    fetchMock.mockResolvedValue(ok({ status: "generation_failed", plan: null, generation: g("failed") }));
    expect((await getPlanV3()).status).toBe("generation_failed");
    fetchMock.mockReset(); fetchMock.mockImplementation(async () => ok({ status: "generating", plan: null, generation: g("running") }));
    expect((await retryPlanV3()).status).toBe("generating");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const other = getPlanV3(false, () => { setAuthToken("another-account"); });
    await vi.runAllTimersAsync(); await other;
    expect(fetchMock).toHaveBeenCalledTimes(2);
    let last: PlanResponse | null = null; const start = Date.now();
    const long = getPlanV3().then(p => { last = p; });
    await vi.runAllTimersAsync(); await long;
    expect(last!.status).toBe("generating");
    expect(Date.now() - start).toBeLessThan(5.1 * 60 * 1000);
  });
});
