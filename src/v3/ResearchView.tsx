// Developer-only research inspection on the Recommendations screen (local development builds only). Shows what the
// engine retrieves and ranks for the profile values the developer typed, before clinical approval gating, with the
// ranking components, exclusion and withholding reasons and the generated plan alternatives. Every item is a research
// candidate: pending specialist review and withheld from patients. The Backend enforces the role and the confirmation.
import React, { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Text } from "../components/LocalizedText";
import { translate } from "../localization/core";
import { ApiError } from "../api/authApi";
import { getResearchInspection, type Category, type ResearchCandidate, type ResearchInspection } from "../api/v3Api";
import type { Lang } from "./plan";
import { Button, Card, Chip, COLORS, s } from "./ui";

const TOP: (number | null)[] = [5, 10, 20, 50, 100, null];
const fmt = (v: unknown) => (typeof v === "number" ? String(Math.round(v * 1000) / 1000) : String(v ?? ""));

function CandidateRow({ c, lang }: { c: ResearchCandidate; lang: Lang }) {
  const name = (lang === "ar" && c.name_ar) || c.name_en || c.title_en || c.candidate_id;
  const comps = Object.entries(c.score_components ?? {}).map(([k, v]) => `${k} ${fmt(v)}`).join(" · ");
  const crit = c.nutritional_criteria ? Object.entries(c.nutritional_criteria).map(([k, v]) => `${k} ${fmt(v)}`).join(" · ") : "";
  return (
    <View style={{ gap: 2, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: COLORS.border }}>
      <Text style={s.text}>#{c.rank} {name}</Text>
      <Text style={s.muted}>{translate("v3.research.score")}: {fmt(c.research_score ?? c.ranking_score)}{comps ? ` (${comps})` : ""}</Text>
      {c.health_relevance !== undefined && <Text style={s.muted}>{translate("v3.research.relevance")}: {fmt(c.health_relevance)}</Text>}
      {!!crit && <Text style={s.muted}>{translate("v3.research.nutrients")}: {crit}</Text>}
      {(c.unknown_nutrients ?? []).length > 0 && <Text style={s.muted}>{translate("v3.research.unknown")}: {c.unknown_nutrients.join(", ")}</Text>}
      {(c.retrieval_reasons ?? []).slice(0, 3).map((r: string, i: number) => <Text key={i} style={[s.muted, { fontSize: 11 }]}>• {r}</Text>)}
      {(c.clinical_rule_flags ?? []).length > 0 && <Text style={[s.muted, { color: COLORS.amber }]}>
        {translate("v3.research.flags")}: {(c.clinical_rule_flags as any[]).map(f => f.rule ?? f.draft_rule ?? f.code ?? JSON.stringify(f)).join(", ")}</Text>}
      <Text style={[s.muted, { fontSize: 11 }]}>{c.clinical_eligibility_status} · {c.production_output_status}</Text>
    </View>);
}

export default function ResearchView({ category, lang }: { category: Category; lang: Lang }) {
  const [confirmed, setConfirmed] = useState(false);
  const [top, setTop] = useState<number | null>(10);
  const [data, setData] = useState<ResearchInspection | null>(null);
  const [extra, setExtra] = useState<ResearchCandidate[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (offset = 0) => {
    setBusy(true); setError(null);
    try {
      const r = await getResearchInspection([category], top, offset, offset === 0);
      if (offset === 0) { setData(r); setExtra([]); }
      else { setExtra(e => [...e, ...(r.categories[category]?.candidates ?? [])]); setData(d => d && ({ ...d, categories: { ...d.categories,
        [category]: { ...d.categories[category]!, next_offset: r.categories[category]?.next_offset ?? null } } })); }
    } catch (e) { setError(e instanceof ApiError && e.status === 403 ? translate("v3.research.forbidden") : (e as Error).message); }
    finally { setBusy(false); }
  };
  const cat = data?.categories[category];
  const prod = data?.production_comparison.categories[category];
  const alts = data?.plan_alternatives;
  return (
    <View style={{ gap: 10 }}>
      <Card tone="notice">
        <Text style={[s.h2, { color: COLORS.amber }]}>{translate("v3.research.banner")}</Text>
        <Chip label={translate("v3.research.confirm")} active={confirmed} onPress={() => setConfirmed(!confirmed)} />
        <View style={s.row}>{TOP.map(t => <Chip key={String(t)} label={t === null ? translate("v3.research.all") : `Top ${t}`}
          active={top === t} onPress={() => setTop(t)} />)}</View>
        <Button label={translate("v3.research.run")} disabled={!confirmed || busy} onPress={() => void run(0)} />
      </Card>
      {busy && <ActivityIndicator color={COLORS.teal} />}
      {!!error && <Text style={[s.text, { color: COLORS.error }]}>{error}</Text>}
      {(data?.measurement_relations ?? []).some(x => x.applies) && (
        <Card>
          <Text style={s.label}>{translate("v3.research.relationsTitle")}</Text>
          {data!.measurement_relations!.filter(x => x.applies).map(x => (
            <View key={x.relation_id} style={{ gap: 1 }}>
              <Text style={s.text}>• {lang === "ar" ? x.explanation_ar : x.explanation_en}</Text>
              <Text style={[s.muted, { fontSize: 11 }]}>{x.recommendation ? `${x.source} — ${x.recommendation}` : x.source}</Text>
            </View>))}
          {data!.measurement_relations!.filter(x => !x.applies || x.limitation).filter(x => x.limitation).map(x => (
            <Text key={`${x.relation_id}-lim`} style={[s.muted, { fontSize: 11 }]}>{translate("v3.research.limitation")}: {x.limitation}</Text>))}
        </Card>)}
      {cat && (
        <Card>
          <Text style={s.h2}>{translate("v3.research.counts", { records: cat.catalog_records, retrieved: cat.retrieved,
            feasible: cat.after_nonclinical_feasibility, ranked: cat.ranked_total })}</Text>
          <Text style={s.muted}>{cat.ranking}</Text>
          <Text style={s.label}>{translate("v3.research.excluded", { n: cat.exclusions.excluded })}</Text>
          {Object.entries(cat.exclusions.reasons).map(([k, n]) => <Text key={k} style={s.muted}>• {k}: {n}</Text>)}
          {(cat.exclusions.excluded_items ?? []).slice(0, 10).map(x => <Text key={x.candidate_id} style={[s.muted, { fontSize: 11 }]}>
            {x.name_en ?? x.candidate_id}: {x.reasons.join("; ")}</Text>)}
          <Text style={s.label}>{translate("v3.research.withheld")}</Text>
          <Text style={s.muted}>{data!.clinical_approval_status}</Text>
          {prod && <Text style={s.muted}>{translate("v3.research.production", { status: prod.status })}{prod.reason ? `: ${prod.reason}` : ""}</Text>}
          <Text style={s.label}>{translate("v3.research.ranked", { shown: cat.candidates.length + extra.length, total: cat.ranked_total })}</Text>
          {[...cat.candidates, ...extra].map(c => <CandidateRow key={`${c.candidate_id}-${c.rank}`} c={c} lang={lang} />)}
          {top === null && cat.next_offset !== null && (
            <Button kind="ghost" label={translate("v3.research.more")} disabled={busy}
              onPress={() => void run(cat.offset + cat.candidates.length + extra.length)} />)}
        </Card>)}
      {alts && category === "food" && (alts.food?.alternatives ?? []).map((a: any, i: number) => (
        <Card key={a.plan_id ?? i}>
          <Text style={s.h2}>{translate("v3.research.alternative", { n: i + 1 })}</Text>
          {(a.meals ?? []).map((m: any) => <Text key={m.meal_id} style={s.text}>• {m.meal_type}: {(lang === "ar" && m.name_ar) || m.name_en}</Text>)}
          <Text style={s.muted}>{a.daily_nutrients?.energy_kcal ?? "?"} kcal · {translate("v3.research.constraints")}: {String(a.all_constraints_satisfied)}</Text>
        </Card>))}
      {alts && category === "exercise" && (alts.exercise?.alternatives ?? []).map((a: any, i: number) => (
        <Card key={a.plan_id ?? i}>
          <Text style={s.h2}>{translate("v3.research.alternative", { n: i + 1 })} · {a.status}</Text>
          {(a.week ?? []).map((d: any) => <Text key={d.day} style={s.muted}>{d.day}: {(d.sessions ?? []).map((x: any) =>
            `${x.name_en}${typeof x.duration_min === "number" ? ` ${x.duration_min} min` : ""}`).join(", ") || "-"}</Text>)}
        </Card>))}
    </View>
  );
}
