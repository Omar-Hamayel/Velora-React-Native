// A synchronised record as the app keeps it for the source list. REC19: the night's total and its stages now both come from the
// server, which compares the sources of a night; the app no longer picks a source of its own.
export type HistoryRow = { provider: string; record: { type: string; start: string; end: string; value: number | null; source?: string;
  sleep?: { stage?: string | null } | null } };
