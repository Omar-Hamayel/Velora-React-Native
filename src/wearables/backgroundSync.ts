// REC13B-W: background synchronisation of the phone's health platform. A connected account is synchronised by the
// operating system's scheduler (Android WorkManager, iOS background tasks) at most about once an hour, with the same
// rules as the foreground run: the signed-in session saved on this phone, an active consent on the server, the
// granted Health Connect / Apple Health permissions and the account-bound encrypted queue. Android reads in the
// background only when Health Connect granted "access data in the background"; iOS only while the phone is unlocked.
// Nothing runs on web, in Expo Go or in tests.
import { Platform } from "react-native";

export const HEALTH_SYNC_TASK = "velora-health-sync";
const INTERVAL_MINUTES = 60;

type Modules = { TaskManager: typeof import("expo-task-manager"); BackgroundTask: typeof import("expo-background-task") };
let modules: Modules | null | undefined;

function load(): Modules | null {
  if (modules !== undefined) return modules;
  modules = null;
  if (Platform.OS !== "android" && Platform.OS !== "ios") return modules;
  try {
    const { healthCapability } = require("./appHealthSync");
    if (healthCapability() !== "native") return modules;
    modules = { TaskManager: require("expo-task-manager"), BackgroundTask: require("expo-background-task") };
  } catch {
    modules = null;
  }
  return modules;
}

/** Defines the task at start-up (it must exist before the scheduler wakes the app). */
export function defineHealthSyncTask(): void {
  const m = load();
  if (!m || m.TaskManager.isTaskDefined(HEALTH_SYNC_TASK)) return;
  m.TaskManager.defineTask(HEALTH_SYNC_TASK, async () => {
    const { BackgroundTaskResult } = m.BackgroundTask;
    try {
      const auth = require("../api/authApi");
      if (!auth.getAuthToken()) await auth.loadPersistedSession();
      if (!auth.getAuthToken()) return BackgroundTaskResult.Success;   // signed out: nothing to do
      // REC18: a medicine or schedule removed on another phone also stops here without opening the app
      await require("../reminders/sync").requestReminderSync(99);
      await require("./appHealthSync").healthSync().backgroundSync();
      return BackgroundTaskResult.Success;
    } catch {
      return BackgroundTaskResult.Failed;
    }
  });
}

/** Registers or removes the scheduled task to match whether this phone's provider is connected. */
export async function setBackgroundHealthSync(enabled: boolean): Promise<boolean> {
  const m = load();
  if (!m) return false;
  try {
    const registered = await m.TaskManager.isTaskRegisteredAsync(HEALTH_SYNC_TASK);
    if (enabled && !registered) await m.BackgroundTask.registerTaskAsync(HEALTH_SYNC_TASK, { minimumInterval: INTERVAL_MINUTES });
    if (!enabled && registered) await m.BackgroundTask.unregisterTaskAsync(HEALTH_SYNC_TASK);
    return true;
  } catch {
    return false;
  }
}
