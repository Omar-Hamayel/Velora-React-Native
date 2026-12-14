"""Read-only pinned-engine parity test. Fictional profiles only; no application database or rule changes."""
import argparse, copy, gzip, hashlib, json, os, subprocess, sys, time
from pathlib import Path

ap = argparse.ArgumentParser()
ap.add_argument("--snapshot", type=Path, required=True)
ap.add_argument("--profiles", type=Path, required=True)
ap.add_argument("--output", type=Path, required=True)
args = ap.parse_args()
args.output = args.output.resolve(); args.output.mkdir(parents=True, exist_ok=True)
sys.dont_write_bytecode = True
for key in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"): os.environ[key] = "1"
os.environ["VELORA_RELEASE_POLICY"] = "production"
expected = "24fe60bacf527fc8711081c27f896f76970f62f5"
commit = subprocess.check_output(["git", "-C", str(args.snapshot), "rev-parse", "HEAD"], text=True).strip()
assert commit == expected, (commit, expected)

# No Python filesystem mutation can escape this test's output directory, including cache rebuild attempts.
writeflags = os.O_WRONLY | os.O_RDWR | os.O_CREAT | os.O_TRUNC | os.O_APPEND
def check(path):
    if isinstance(path, (str, bytes, os.PathLike)):
        resolved = Path(os.fsdecode(path)).resolve()
        if not resolved.is_relative_to(args.output): raise PermissionError("Read-only parity test blocked write: " + str(resolved))
def guard(event, values):
    if event == "open":
        mode, flags = values[1:3]
        if isinstance(mode, str) and any(c in mode for c in "wax+") or isinstance(flags, int) and flags & writeflags: check(values[0])
    elif event in ("os.mkdir", "os.remove", "os.rmdir"): check(values[0])
    elif event in ("os.rename", "os.replace"): check(values[0]); check(values[1])
sys.addaudithook(guard)
sys.path.insert(0, str(args.snapshot.resolve()))
from ml.v2.recommendation import engine as E, user_context as UC, production_direct as PD, production_release as PR
from ml.v2.recommendation.expansion import food_expansion as FE
from ml.v2.recommendation.generators import lifestyle_plan_generator as LP
engine = E.RecommendationEngine(E.EngineConfig(mode="production", catalog="expanded", fdc_db=FE.DEFAULT_FDC_DB))
profiles = json.loads(args.profiles.read_text(encoding="utf-8-sig"))
selected = {}
for pid, record in profiles.items():
    assert record.get("fictional") is True
    selected.setdefault(record["combination_mask"], (pid, record["raw"]))
assert set(selected) == set(range(16))

def direct_sig(result):
    return {c: {"status": r["status"], "items": [{
        "id": x["recommendation_id"], "candidate_id": x["candidate"]["candidate_id"],
        **{k: x.get(k) for k in ("ranking_rank", "ranking_score", "clinical_eligibility_status", "today_status")}
    } for x in r["recommendations"]]} for c, r in result["categories"].items()}

def plan_sig(plan):
    return {
      "food_status": plan.get("food", {}).get("status"),
      "food": [[{"meal_id": m["meal_id"], "meal_type": m["meal_type"], "nutrients": m.get("nutrients"),
        "ingredients": [{k: x.get(k) for k in ("food_id", "grams", "portion_kind")} for x in m["ingredients"]]}
        for m in p.get("meals", [])] for p in plan.get("food", {}).get("plans", [])],
      "exercise_status": plan.get("exercise", {}).get("status"),
      "exercise": [{"status": p.get("status"), "week": [{"day": d["day"], "sessions": [
        {k: x.get(k) for k in ("candidate_id", "type", "duration_min", "intensity", "status")} for x in d["sessions"]]}
        for d in p.get("week", [])]} for p in plan.get("exercise", {}).get("plans", [])],
      "habits": [{k: x.get(k) for k in ("habit_id", "slot", "time")} for x in plan.get("daily_habits", {}).get("daily_schedule", [])],
      "wellness": [{"day": d.get("day"), "id": (d.get("focus") or {}).get("wellness_id")} for d in plan.get("wellness", {}).get("week", [])],
      "timeline": [{k: x.get(k) for k in ("item_id", "kind", "slot", "time")} for x in plan.get("integrated", {}).get("daily_plan", {}).get("timeline", [])],
      "release": {c: {k: r.get(k) for k in ("released", "status")} for c, r in plan.get("release", {}).get("components", {}).items()}
    }

rows = []; t = time.perf_counter()
for mask, (pid, raw) in sorted(selected.items()):
    outputs = {}; signatures = {}
    for locale in ("en", "ar"):
        data = copy.deepcopy(raw); data["locale"] = locale
        ctx = UC.UserContext.from_dict(data)
        direct = {policy: PD.recommend(ctx, engine.rules, policy=policy) for policy in ("production", "physician_signed_pilot")}
        plan = LP.generate(ctx, seed=0); released = {}
        for policy in direct:
            os.environ["VELORA_RELEASE_POLICY"] = policy
            released[policy] = PR.release(plan, ctx, engine.rules)
        os.environ["VELORA_RELEASE_POLICY"] = "production"
        outputs[locale] = {"direct": direct, "internal_plan": plan, "released_plans": released}
        signatures[locale] = {"direct": {p: direct_sig(x) for p, x in direct.items()}, "internal_plan": plan_sig(plan),
                              "released_plans": {p: plan_sig(x) for p, x in released.items()}}
    fields = {key: signatures["en"][key] == signatures["ar"][key] for key in signatures["en"]}
    with gzip.open(args.output / (pid + ".json.gz"), "wt", encoding="utf-8") as f:
        json.dump({"profile_id": pid, "raw": raw, "outputs": outputs, "signatures": signatures}, f, default=str)
    rows.append({"profile_id": pid, "combination_mask": mask, "equal": fields})
    print(pid, mask, fields, flush=True)
result = {"engine_commit": commit, "fictional_profiles": len(rows), "locales": ["en", "ar"],
          "policies": ["production", "physician_signed_pilot"], "rows": rows,
          "all_equal": all(all(row["equal"].values()) for row in rows), "seconds": time.perf_counter()-t,
          "input_sha256": hashlib.sha256(args.profiles.read_bytes()).hexdigest(),
          "scope": "offline unchanged committed engine; actual recommendation IDs/ranks/scores/eligibility and actual internal/released plan quantities; no HTTP or application DB"}
(args.output / "results.json").write_text(json.dumps(result, indent=2))
if not result["all_equal"]: raise SystemExit(1)
