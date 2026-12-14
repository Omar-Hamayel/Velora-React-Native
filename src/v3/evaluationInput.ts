export const evaluationConditions = ["type_2_diabetes", "hypertension", "hypercholesterolemia", "insulin_resistance"] as const;
export const sampleReadings = { age:"52", height:"170", weight:"82", systolic_bp:"138", diastolic_bp:"84",
  fasting_glucose:"128", premeal_glucose:"128", hba1c:"7.2", ldl:"145", hdl:"38", total_cholesterol:"225", triglycerides:"210",
  daily_steps:"4800", sleep_duration:"7", temperature_c:"22" };
export type EvaluationReadings = typeof sampleReadings;
export function evaluationInput(readings: EvaluationReadings, conditions: readonly string[], insulin: boolean, wheat: boolean,
  clearance: boolean, weather: "clear" | "rain", locale: string, now = new Date()) {
  const units: Record<string,string> = {height:"cm",weight:"kg",systolic_bp:"mmHg",diastolic_bp:"mmHg",fasting_glucose:"mg/dL",
    premeal_glucose:"mg/dL",hba1c:"%",ldl:"mg/dL",hdl:"mg/dL",total_cholesterol:"mg/dL",triglycerides:"mg/dL",daily_steps:"steps/day",sleep_duration:"h/night"};
  const measurements = Object.entries(units).flatMap(([name,unit]) => {
    const v = readings[name as keyof EvaluationReadings].trim();
    if (!v) return [];
    const value = Number(v); if (!Number.isFinite(value)) throw Error("Invalid numeric input");
    return [{name,value,unit,timestamp:now.toISOString(),source:"user_entry",status:"user_reported",
      ...(name === "premeal_glucose" ? {context:"pre_exercise"} : {})}];
  });
  const age = Number(readings.age); if (!Number.isFinite(age) || age < 18 || age > 120) throw Error("Invalid adult age");
  if(readings.temperature_c.trim()&&!Number.isFinite(Number(readings.temperature_c)))throw Error("Invalid temperature");
  return {test_input:true,locale,top:10,include_plans:true,include_trace:true,user_context:{
    reference_date:now.toISOString().slice(0,10),reference_time:now.toISOString(),timezone:"UTC",
    medical_profile:{age,sex:"male",diagnosed_conditions:[...conditions],medications:insulin?[{name:"Test insulin",class:"insulin"}]:[],
      allergies:wheat?["wheat"]:[],complications:[],physical_limitations:[],medication_list_status:"complete",complication_status:"assessed",
      medical_clearance:clearance?"obtained":"unknown"},measurements,physical_activity:{fitness_level:"moderate"},
    lifestyle:{available_minutes_per_day:40,exercise_preferences:["walking"],available_equipment:[],indoor_outdoor_preference:"either"},
    environment:{weather,...(readings.temperature_c.trim()?{temperature_c:Number(readings.temperature_c)}:{})},history:{}}};
}
