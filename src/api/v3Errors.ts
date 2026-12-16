import { translate as coreTranslate } from "../localization/core";

export const translate = coreTranslate;

/** Maps an HTTP status to the shared localized error message key (same mapping as the JSON client). */
export function errorKeyFallback(status: number): string {
  if (status === 0) return "errors.network";
  if (status === 401) return "errors.session";
  if (status === 404) return "errors.notFound";
  if (status === 400 || status === 413 || status === 415 || status === 422) return "errors.validation";
  if (status === 408 || status === 504) return "errors.timeout";
  if (status === 429) return "v3.food.tooMany";
  if (status === 503) return "errors.unavailable";
  return "errors.server";
}
