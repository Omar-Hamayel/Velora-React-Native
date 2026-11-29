// STEP 5E food camera: photo or manual entry -> candidate foods (model estimates) -> the user confirms the food and
// the amount -> USDA nutrients -> assessment under approved rules -> save to meal history.
// The photo is re-encoded without EXIF on the device, sent once through the Backend and never stored.
import React, { useState } from "react";
import { ActivityIndicator, Platform, ScrollView, View } from "react-native";
import { useTranslation } from "react-i18next";
import * as ImagePicker from "expo-image-picker";
import { Text, TextInput } from "../components/LocalizedText";
import LocalizedView from "../components/LocalizedView";
import ErrorBanner from "../components/ErrorBanner";
import { translate } from "../localization/core";
import { analyzeFoodPhoto, assessMeal, confirmMeal, saveMeal, searchFoods, type Assessment, type ConfirmResponse,
  type FoodAnalysis, type FoodSearchResult, type MealItemInput } from "../api/v3Api";
import { nutrientLine, parseGrams, pick, restrictionText, type Lang } from "../v3/display";
import { Button, Card, Chip, COLORS, Header, s } from "../v3/ui";

type Choice = { foodId?: string; fdcId?: number; name: string; origin: MealItemInput["identityOrigin"]; confidence?: number;
  variants?: { fdc_id: number; description: string }[]; portions?: { description: string; gram_weight: number }[] };

const NUTRIENTS: [string, string][] = [["energy_kcal", "kcal"], ["protein_g", "g"], ["carbohydrate_g", "g"], ["total_fat_g", "g"],
  ["saturated_fat_g", "g"], ["fiber_g", "g"], ["total_sugars_g", "g"], ["added_sugars_g", "g"], ["sodium_mg", "mg"], ["potassium_mg", "mg"]];

export default function FoodCameraScreen({ onBack }: { onBack: () => void }) {
  const { i18n } = useTranslation();
  const lang: Lang = i18n.language === "ar" ? "ar" : "en";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<FoodAnalysis | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FoodSearchResult | null>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [variant, setVariant] = useState<number | null>(null);
  const [gramsText, setGramsText] = useState("");
  const [portion, setPortion] = useState<{ description: string; gram_weight: number } | null>(null);
  const [allergenOk, setAllergenOk] = useState(false);
  const [preview, setPreview] = useState<ConfirmResponse | null>(null);
  const [assessment, setAssessment] = useState<Assessment | null>(null);
  const [saved, setSaved] = useState(false);
  const [suggestPortion, setSuggestPortion] = useState(false);

  const run = async (fn: () => Promise<void>) => { setBusy(true); setError(null); try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } };

  const pickPhoto = (camera: boolean) => run(async () => {
    const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) { setError(translate("v3.food.permission")); return; }
    const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.6, exif: false, allowsEditing: false };
    const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
    if (res.canceled || !res.assets?.length) return;
    const asset = res.assets[0];
    const file = Platform.OS === "web" ? (asset.file ?? (await (await fetch(asset.uri)).blob())) : null;
    setAnalysis(await analyzeFoodPhoto({ uri: asset.uri, mimeType: asset.mimeType, file }, suggestPortion));
    setChoice(null); setPreview(null); setAssessment(null); setSaved(false);
  });

  const doSearch = () => run(async () => { if (query.trim()) setResults(await searchFoods(query.trim(), lang)); });

  const item = (): MealItemInput | null => {
    if (!choice) return null;
    const grams = portion ? null : parseGrams(gramsText);
    return { confirmedFoodId: choice.foodId ?? null, fdcId: choice.fdcId ?? null, variantFdcId: variant, identityConfirmed: true,
      grams, gramsConfirmed: grams !== null, portionDescription: portion?.description ?? null, portionQuantity: portion ? 1 : null,
      portionConfirmed: !!portion, recognitionConfidence: choice.confidence ?? null, allergenCheckConfirmedByUser: allergenOk,
      displayName: choice.name, identityOrigin: choice.origin };
  };

  const doPreview = () => run(async () => {
    const it = item(); if (!it) return;
    if (!it.gramsConfirmed && !it.portionConfirmed) { setError(translate("v3.food.amountRequired")); return; }
    setPreview(await confirmMeal([it]));
    setAssessment(await assessMeal([it]));
  });

  const doSave = () => run(async () => {
    const it = item(); if (!it) return;
    const r = await saveMeal([it], new Date().toISOString(), "meal", analysis?.analysis_id, `${Date.now()}-${choice?.name}`);
    setAssessment(r.assessment); setSaved(true);
  });

  const regionalChoices: Choice[] = (results?.regional ?? []).map(r => ({ foodId: r.food_id, name: lang === "ar" && r.name_ar ? r.name_ar : r.name_en,
    origin: "user_search", variants: r.variant_choice_required ? r.variants : undefined, portions: r.portions }));
  const usdaChoices: Choice[] = (results?.usda ?? []).map(u => ({ fdcId: u.fdc_id, name: u.description, origin: "user_search" }));

  return (
    <LocalizedView style={s.screen}>
      <Header title={translate("v3.food.title")} onBack={onBack} />
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <Card>
          <Text style={s.text}>{translate("v3.food.intro")}</Text>
          <View style={s.row}>
            <Chip label={translate("v3.food.askPortion")} active={suggestPortion} onPress={() => setSuggestPortion(!suggestPortion)} />
            <Button label={translate("v3.food.takePhoto")} onPress={() => void pickPhoto(true)} />
            <Button kind="ghost" label={translate("v3.food.choosePhoto")} onPress={() => void pickPhoto(false)} />
          </View>
          <Text style={s.muted}>{translate("v3.food.privacy")}</Text>
        </Card>
        {busy && <ActivityIndicator color={COLORS.teal} />}
        {error && <ErrorBanner message={error} />}
        {analysis && (
          <Card>
            <Text style={s.h2}>{translate(analysis.abstained ? "v3.food.notSure" : "v3.food.candidates")}</Text>
            <Text style={s.muted}>{translate("v3.food.confirmHint")}</Text>
            <View style={s.row}>
              {analysis.candidates.map(c => (
                <Chip key={c.rank} active={choice?.name === (lang === "ar" && c.name_ar ? c.name_ar : c.display_name)}
                  label={`${lang === "ar" && c.name_ar ? c.name_ar : c.display_name} · ${Math.round(c.confidence * 100)}%`}
                  onPress={() => c.kb_food_id ? setChoice({ foodId: c.kb_food_id, name: lang === "ar" && c.name_ar ? c.name_ar : c.display_name,
                    origin: "user_confirmed_candidate", confidence: c.confidence }) : setQuery(c.display_name)} />))}
            </View>
            <Text style={[s.muted, { fontSize: 11 }]}>{translate("v3.food.matchMeaning")}</Text>
          </Card>)}
        <Card>
          <Text style={s.h2}>{translate("v3.food.searchTitle")}</Text>
          <TextInput style={s.input} value={query} onChangeText={setQuery} placeholder={translate("v3.food.searchPlaceholder")} onSubmitEditing={() => void doSearch()} />
          <Button kind="ghost" label={translate("v3.food.search")} onPress={() => void doSearch()} />
          {results?.note && <Text style={s.muted}>{translate("v3.food.noArabicMatch")}</Text>}
          <View style={s.row}>
            {[...regionalChoices, ...usdaChoices].slice(0, 12).map((c, i) => (
              <Chip key={`${c.foodId ?? c.fdcId}-${i}`} label={c.name} active={choice?.name === c.name} onPress={() => { setChoice(c); setVariant(null); setPortion(null); }} />))}
          </View>
        </Card>
        {choice && (
          <Card>
            <Text style={s.h2}>{translate("v3.food.amountTitle", { name: choice.name })}</Text>
            {choice.variants && <><Text style={s.label}>{translate("v3.food.variant")}</Text>
              <View style={s.row}>{choice.variants.map(v => <Chip key={v.fdc_id} label={v.description} active={variant === v.fdc_id} onPress={() => setVariant(v.fdc_id)} />)}</View></>}
            <TextInput style={s.input} keyboardType="decimal-pad" value={gramsText} onChangeText={t => { setGramsText(t); setPortion(null); }}
              placeholder={translate("v3.food.gramsPlaceholder")} />
            {(choice.portions ?? []).length > 0 && <View style={s.row}>{choice.portions!.slice(0, 4).map(p => (
              <Chip key={p.description} label={`${p.description} (${p.gram_weight} g)`} active={portion?.description === p.description}
                onPress={() => { setPortion(p); setGramsText(""); }} />))}</View>}
            {analysis?.portion_suggestion?.plate?.mass_g ? <Text style={s.muted}>{translate("v3.food.suggestion", { g: Math.round(analysis.portion_suggestion.plate.mass_g) })}</Text> : null}
            <Chip label={translate("v3.food.allergenConfirm")} active={allergenOk} onPress={() => setAllergenOk(!allergenOk)} />
            <Button label={translate("v3.food.check")} onPress={() => void doPreview()} />
          </Card>)}
        {preview && (
          <Card>
            <Text style={s.h2}>{translate("v3.food.nutrition")}</Text>
            {preview.status !== "complete" && preview.items.flatMap(i => i.reasons).map((r, i) => <Text key={i} style={s.muted}>• {r}</Text>)}
            {preview.totals && NUTRIENTS.map(([k, u]) => <Text key={k} style={s.text}>{translate(`v3.nutrients.${k}`)}: {nutrientLine(preview.totals![k], u, lang)}</Text>)}
            <Text style={[s.muted, { fontSize: 11 }]}>{translate("v3.food.usdaSource")}</Text>
          </Card>)}
        {assessment && (
          <Card tone={assessment.state === "recommended" ? "default" : "notice"}>
            <Text style={s.h2}>{translate(`v3.assessment.${assessment.state}`, { defaultValue: assessment.state })}</Text>
            {(assessment.explanations ?? []).filter(e => e.kind !== "nutrient").map((e, i) => <Text key={i} style={s.muted}>• {pick(e, lang)}</Text>)}
            {(assessment.restrictions ?? []).map((r, i) => <Text key={i} style={s.text}>• {restrictionText(r, lang)}</Text>)}
            {(assessment.alternatives ?? []).length > 0 && <><Text style={s.label}>{translate("v3.food.alternatives")}</Text>
              {assessment.alternatives!.map(a => <Text key={a.candidate_id} style={s.text}>• {a.name_en}</Text>)}</>}
            {!saved ? <Button label={translate("v3.food.save")} onPress={() => void doSave()} /> : <Text style={[s.text, { color: COLORS.green }]}>{translate("v3.food.saved")}</Text>}
          </Card>)}
      </ScrollView>
    </LocalizedView>
  );
}
