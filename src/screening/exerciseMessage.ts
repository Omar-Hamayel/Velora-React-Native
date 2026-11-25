export function exerciseMessageKey(codes:string[]):string {
  const has=(part:string)=>codes.some(c=>c.includes(part));
  const key=has("GLUCOSE_REQUIRES") ? "glucose" : has("BLOOD_PRESSURE_REQUIRES") ? "pressure" :
    has("WARNING_SYMPTOM") || has("SYMPTOMS_SEEK") ? "symptoms" : has("OUTDATED") || has("CONDITIONS_CHANGED") ? "stale" :
    has("CONFLICT") ? "conflict" : has("INCOMPLETE") || has("NOT_PROVIDED") ? "incomplete" : has("CLEARANCE") ? "clearance" : "restriction";
  return `recommendationUi.exerciseHolds.${key}`;
}
