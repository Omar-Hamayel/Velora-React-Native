/** Display-only removal of a standalone internal question citation; retain every clinical word and number. */
export function userFacingText(text: string): string {
  return text.replace(/\s*\(Q\d{2}(?:\s*,\s*Q\d{2})*\)/g, "");
}
