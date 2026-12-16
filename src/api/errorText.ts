// Turns a failed Backend response into a specific, user-safe message instead of a generic "something went wrong".
// The Backend's stable `code` (database_schema_outdated, ai_unreachable, ...) is
// used when present; otherwise the HTTP status decides. Server message text is never shown (it may carry traces).
// With EXPO_PUBLIC_DEBUG_ERRORS=true (local development launcher) the status, code and route are appended (never a token,
// a body or a health value) so a failing request can be traced in the Backend log.
import { translate } from "../localization/core";

const CODES = new Set(["database_schema_outdated", "database_unavailable", "timeout", "server_error", "ai_unreachable",
  "ai_timeout", "ai_unavailable", "ai_configuration", "ai_invalid_response", "ai_authentication", "ai_request_rejected",
  "generation_failed"]);

export function statusKey(status: number): string {
  if (status === 0) return "errors.network";
  if (status === 401) return "errors.session";
  if (status === 403) return "errors.forbidden";
  if (status === 404) return "errors.notFound";
  if (status === 400 || status === 413 || status === 415 || status === 422) return "errors.validation";
  if (status === 408 || status === 504) return "errors.timeout";
  if (status === 429) return "v3.food.tooMany";
  if (status === 503) return "errors.unavailable";
  if (status === 502 || status === 530) return "errors.gateway";
  return "errors.server";
}

export function describeFailure(status: number, data: unknown, method: string, path: string, dev: boolean,
  service: "recommendations" | "food" = "recommendations"): string {
  const body = (data && typeof data === "object" ? data : {}) as { code?: unknown };
  const code = typeof body.code === "string" ? body.code : null;
  let text: string;
  if (code && CODES.has(code)) text = translate(`errors.codes.${code}${service === "food" && code.startsWith("ai_") ? "_food" : ""}`,
    { defaultValue: translate(`errors.codes.${code}`) });
  else text = translate(statusKey(status));
  if (dev) text += ` [HTTP ${status}${code ? ` · ${code}` : ""} · ${method.toUpperCase()} ${path.split("?")[0]}]`;
  return text;
}

/** JSON.parse that never throws (a proxy or Kestrel error page is not JSON). */
export function parseBody(text: string): unknown {
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

/** Development diagnostics switch (set by the local launcher, never in a release build). */
export const debugErrors = process.env.EXPO_PUBLIC_DEBUG_ERRORS === "true";
