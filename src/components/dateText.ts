// The "DD/MM/YYYY" text used by the forms, without React (shared by the fields and the unit-tested form logic).
const DATE_REGEX = /^(\d{2})\/(\d{2})\/(\d{4})$/;

/** Empty is valid here; a form that requires a date checks for it separately. */
export function isValidOrEmptyDate(value: string): boolean {
  if (value.trim() === "") return true;
  const match = DATE_REGEX.exec(value);
  if (!match) return false;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

/** "DD/MM/YYYY" -> the "YYYY-MM-DD" the API expects. */
export function ddmmyyyyToIso(value: string): string | undefined {
  const match = DATE_REGEX.exec(value);
  return match ? `${match[3]}-${match[2]}-${match[1]}` : undefined;
}

/** An ISO date ("YYYY-MM-DDT...") -> "DD/MM/YYYY"; the placeholder 0001-01-01 is no date. */
export function isoToDdmmyyyy(iso: string | null | undefined): string {
  if (!iso || iso.startsWith("0001")) return "";
  const [year, month, day] = iso.slice(0, 10).split("-");
  return year && month && day ? `${day}/${month}/${year}` : "";
}
