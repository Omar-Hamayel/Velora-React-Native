// REC-12B: the rows of the Home reminders card (pure, unit tested): measurements due today and not yet recorded first,
// then the scheduled reminders of the next 24 hours, at most four.
import { translate } from "../localization/core";
import type { MedicationRecord, ReminderKind, ReminderRecord } from "../api/authApi";
import { dueToday, plannedNotifications } from "../reminders/planner";

export type Row = { key: string; kind: ReminderKind; title: string; when: string; due: boolean };

export function upcomingRows(rows: ReminderRecord[], history: Parameters<typeof dueToday>[2], medications: MedicationRecord[],
  now: Date, lang: "en" | "ar"): Row[] {
  const name = (r: ReminderRecord) => r.kind === "medication"
    ? (medications.find(m => m.id === r.medicationId)?.name ?? translate("reminders.kinds.medication"))
    : translate(`reminders.kinds.${r.kind}`);
  const due: Row[] = rows.filter(r => dueToday(r, now, history)).map(r => ({ key: `due-${r.id}`, kind: r.kind, title: name(r),
    when: translate("experience.home.dueToday"), due: true }));
  const horizon = now.getTime() + 24 * 3600 * 1000;
  const next: Row[] = plannedNotifications(rows, now, history, medications).filter(p => p.at.getTime() <= horizon)
    .map(p => ({ key: `${p.reminder.id}-${p.at.getTime()}`, kind: p.reminder.kind, title: name(p.reminder),
      when: p.at.toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" }), due: false }));
  return [...due, ...next].slice(0, 4);
}

