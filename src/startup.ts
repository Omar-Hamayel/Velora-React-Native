// REC18: what the app shows when it starts. Pure decisions, tested without React Native.
// - native splash: until the first real screen is ready, never longer (no artificial wait);
// - branded intro: once per installation, on the first launch only;
// - then directly the right place: Home, a required registration step, or Login.
export const INTRO_SEEN_KEY = "velora.intro-seen.v1";
export const ONBOARDING_KEY = "velora.onboarding-status.v1";
/** The intro: 1.0 s, plus the fade. With reduced motion the logo stands still for a shorter time. */
export const INTRO_MS = 1000, INTRO_REDUCED_MS = 800, INTRO_FADE_MS = 200;
/** A signed-in user without a remembered status waits this long for the server at most; Home then shows its own state. */
export const STATUS_WAIT_MS = 4000;

export type OnboardingState = { requiresProfileCompletion: boolean; nextStep?: string | null };
export type StartScreen = { screen: "onboarding" | "welcome" | "healthInfo" | "home"; nextStep?: string | null; intro: boolean; recheck: boolean };
type Store = { getItem(k: string): Promise<string | null>; setItem(k: string, v: string): Promise<unknown>; getAllKeys(): Promise<readonly string[]> };

/** The first launch of this installation. An installation that already holds VeLora data (a session, a language) from
 * before REC18 has been used, so it does not get the intro after an update. The flag belongs to the phone, not to an
 * account: signing out, signing in or changing accounts does not touch it. */
export async function isFirstLaunch(store: Store): Promise<boolean> {
  try { return !(await store.getItem(INTRO_SEEN_KEY)) && (await store.getAllKeys()).length === 0; }
  catch { return false; }                       // unreadable storage: never hold anybody up with an intro
}
export const markIntroSeen = (store: Store) => store.setItem(INTRO_SEEN_KEY, new Date().toISOString()).then(() => undefined, () => undefined);

export async function rememberedStatus(store: Store, user: string | null | undefined): Promise<OnboardingState | null> {
  try {
    const v = JSON.parse((await store.getItem(ONBOARDING_KEY)) ?? "null");
    return v && user && v.user === user ? { requiresProfileCompletion: v.requires === true, nextStep: v.next ?? null } : null;
  } catch { return null; }
}
export const rememberStatus = (store: Store, user: string | null | undefined, s: OnboardingState) => user
  ? store.setItem(ONBOARDING_KEY, JSON.stringify({ user, requires: s.requiresProfileCompletion, next: s.nextStep ?? null })).then(() => undefined, () => undefined)
  : Promise.resolve();

export const statusScreen = (s: OnboardingState): StartScreen => ({ screen: s.requiresProfileCompletion ? "healthInfo" : "home", nextStep: s.nextStep, intro: false, recheck: false });

/** ``fetchStatus`` rejects with ``{status}`` like ApiError. Only an expired session (401) sends a signed-in user to Login. */
export async function decideStart(o: { firstLaunch: boolean; signedIn: boolean; remembered: OnboardingState | null; fetchStatus: () => Promise<OnboardingState>; waitMs?: number }): Promise<StartScreen> {
  if (!o.signedIn) return { screen: o.firstLaunch ? "onboarding" : "welcome", intro: o.firstLaunch, recheck: false };
  // a finished registration stays finished: open Home at once and confirm in the background
  if (o.remembered && !o.remembered.requiresProfileCompletion) return { screen: "home", intro: false, recheck: true };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>(done => { timer = setTimeout(() => done(null), o.waitMs ?? STATUS_WAIT_MS); });
  try {
    const s = await Promise.race([o.fetchStatus(), late]);
    if (s) return statusScreen(s);
  } catch (e) {
    if ((e as { status?: number })?.status === 401) return { screen: "welcome", intro: false, recheck: false };
  } finally { clearTimeout(timer); }
  return o.remembered ? { ...statusScreen(o.remembered), recheck: true } : { screen: "home", intro: false, recheck: true };
}
