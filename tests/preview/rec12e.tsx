// Standalone, fictional presentation preview. No login, API calls, database or native-health access.
import React from "react";
import { registerRootComponent } from "expo";
import { ScrollView } from "react-native";
import { I18nextProvider } from "react-i18next";
import { i18n } from "../../src/localization/core";
import LocalizedView from "../../src/components/LocalizedView";
import { Text } from "../../src/components/LocalizedText";
import RecommendationCard from "../../src/v3/RecommendationCard";
import RecommendationBoard from "../../src/v3/RecommendationBoard";
import PlanView from "../../src/v3/PlanView";
import type { PlanResponse, RecommendationItem, RecommendationsResponse } from "../../src/api/v3Api";
import { s } from "../../src/v3/ui";

const lang = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("lang") === "ar" ? "ar" : "en";
void i18n.changeLanguage(lang);
if (typeof document !== "undefined") { document.documentElement.dir = lang === "ar" ? "rtl" : "ltr"; document.documentElement.lang = lang; }
const item = {
  id: "preview-stable-1", candidate_id: "preview-exercise-1", category: "exercise", rank: 1, ranking_score: 0.72,
  name_en: "A fictional activity with a long title to check wrapping", name_ar: "نشاط خيالي بعنوان طويل للتحقق من محاذاة النص عند امتداده إلى أكثر من سطر",
  description_en: "Presentation test only. This is not an exercise prescription.", description_ar: "مثال لاختبار الواجهة فقط. لا يمثل وصفة للتمارين أو إرشادًا طبيًا.",
  targeted_conditions: ["type_2_diabetes"], today_status: "modified",
  personal_reasons: [{ en: "A stored explanation that wraps over several lines on a narrow phone screen.", ar: "تفسير محفوظ طويل لاختبار التفاف النص على شاشة هاتف ضيقة واستمرار محاذاة كل سطر من جهة اليمين." }],
  restrictions: [{ code: "INTERNAL-RULE", text_en: "Stored precaution for display testing.", text_ar: "ملاحظة احترازية محفوظة لاختبار العرض." }],
  missing_information: ["fasting_glucose: missing (Q99)", "unknown_internal_field: Q99"],
  relevant_measurements: [{ name: "systolic_bp", value: 128, unit: "mmHg", measured_at: "2026-12-14T08:00:00Z" }],
  fitt_vp: {}, eligibility_status: "eligible_with_restrictions", test_only: false
} as unknown as RecommendationItem;
const data = { categories: { food: { status: "withheld", items: [], withheld_because: [{ type: "information_required", item: "fasting_glucose: missing (Q99)" }] } } } as unknown as RecommendationsResponse;
const plan = {
  status: "generated", test_only: false, plan_version: "INTERNAL-PLAN-VERSION", changed_components: [],
  plan: { release: { components: { food: { status: "released", released: true } } },
    food: { status: "generated", plans: [{ meals: [{ meal_id: "preview-meal", meal_type: "breakfast", name_en: "Fictional meal", name_ar: "وجبة خيالية",
      ingredients: [{ name_en: "Example ingredient", name_ar: "مكوّن توضيحي", grams: 42.5 }], nutrients: {} }], daily_nutrients: {}, missing_nutrients: ["added_sugars_g"] }] },
    exercise: { status: "incomplete", plans: [{ status: "incomplete", week: [{ day: "Mon", sessions: [{ name_en: "Fictional activity", name_ar: "نشاط خيالي", duration_min: null, intensity: "moderate" }] }] }] },
    daily_habits: { daily_schedule: [{ slot: "morning", action_en: "Example stored action", action_ar: "إجراء محفوظ للتوضيح" }] },
    wellness: { week: [{ day: "Tue", focus: { title_en: "Example", title_ar: "مثال", action_en: "Stored text", action_ar: "نص محفوظ" } }] },
    integrated: { daily_plan: { timeline: [{ slot: "after_meal", kind: "habit", title_en: "Example activity", title_ar: "نشاط توضيحي" }] } }
  }
} as unknown as PlanResponse;

function Preview() {
  return <I18nextProvider i18n={i18n}><LocalizedView style={s.screen}><ScrollView contentContainerStyle={s.body}>
    <Text style={s.h2}>{lang === "ar" ? "معاينة خيالية لاختبار الواجهة" : "Fictional presentation test preview"}</Text>
    <RecommendationCard item={item} lang={lang} initiallyOpen />
    <RecommendationBoard data={data} category="food" lang={lang} />
    <RecommendationCard item={{ ...item, id: "fallback", name_en: "English-only stored title", name_ar: null, description_ar: null }} lang={lang} />
    <PlanView data={plan} lang={lang} onRefresh={() => undefined} />
  </ScrollView></LocalizedView></I18nextProvider>;
}
registerRootComponent(Preview);
