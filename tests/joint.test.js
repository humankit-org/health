/*
 * joint.test.js — tests for the joint headline model.
 * Run: node tests/joint.test.js
 */

const model = require('../js/factors.js');
const engine = require('../js/engine.js');
const score = require('../js/score.js');
const joint = require('../js/joint.js');
const baselines = require('../js/baselines.js');
const fs = require('fs');
const path = require('path');

let failures = 0;
function ok(cond, msg) {
  if (cond) console.log('  ok  ' + msg);
  else { failures++; console.error('FAIL  ' + msg); }
}
function approx(a, b, tol, msg) {
  ok(Math.abs(a - b) <= tol, `${msg} (got ${a.toFixed(4)}, want ~${b.toFixed(4)} ±${tol})`);
}

const us = baselines.populations.find((p) => p.id === 'us');
const defaults = engine.defaults(model);
const withValues = (over) => ({ ...defaults, ...over });

console.log('\n[1] Joint table integrity');
{
  ok(!!model.score.causeSpecific, 'cause-specific joint table exists');
  for (const cause of ['allCause', 'cancer', 'cvd']) {
    const rows = model.score.causeSpecific[cause];
    ok(Array.isArray(rows) && rows.length === 6, cause + ' has six count rows');
    ok(rows[0].hr === 1, cause + ' zero-factor row is the reference');
    for (let i = 1; i < rows.length; i++) {
      ok(rows[i].hr <= rows[i - 1].hr, cause + ' HR decreases with more factors at ' + i);
      ok(rows[i].hrLow <= rows[i].hr + 1e-9 && rows[i].hr <= rows[i].hrHigh + 1e-9,
        cause + ' CI brackets central at ' + i);
    }
    ok(rows[5].hr < rows[4].hr, cause + ' five-factor row is best');
  }
  approx(model.score.causeSpecific.allCause[5].hr, 0.26, 1e-9, 'all-cause five-factor HR 0.26');
  approx(model.score.causeSpecific.cancer[5].hr, 0.35, 1e-9, 'cancer five-factor HR 0.35');
  approx(model.score.causeSpecific.cvd[5].hr, 0.18, 1e-9, 'CVD five-factor HR 0.18');
  for (const key of model.score.causeSpecific.source) {
    ok(!!model.sources[key], 'joint source exists: ' + key);
  }
}

console.log('\n[2] Low-risk count');
{
  const healthy = withValues(baselines.defaultProfiles.healthy.values);
  const h = joint.lowRiskCount(model, healthy);
  ok(h.count >= 3 && h.count <= 5, 'healthy profile has 3–5 low-risk factors (' + h.count + ')');
  ok(h.parts.length === 5, 'low-risk count returns five factors');
  const desk = withValues(baselines.defaultProfiles.desk.values);
  const d = joint.lowRiskCount(model, desk);
  ok(d.count < h.count, 'desk profile has fewer low-risk factors than healthy');
  const smoker = withValues({ ...baselines.defaultProfiles.healthy.values, smoking: 'current' });
  const s = joint.lowRiskCount(model, smoker);
  ok(!s.parts.find((p) => p.id === 'smoking').low, 'current smoker is not low-risk');

  const activity = model.score.factors.find((f) => f.id === 'activity');
  ok(activity && Array.isArray(activity.anchors) && activity.anchors.length >= 5,
    'activity has continuous band anchors');
}

console.log('\n[3] Joint evaluation and ranking');
{
  const avg = joint.evaluate(model, defaults, { baseline: us });
  approx(avg.allCause.hr, 1, 1e-9, 'starting profile is 1.0× all-cause');
  approx(avg.cancer.hr, 1, 1e-9, 'starting profile is 1.0× cancer');
  approx(avg.cvd.hr, 1, 1e-9, 'starting profile is 1.0× CVD');
  ok(avg.lifeExpectancy.estimate > 75 && avg.lifeExpectancy.estimate < 90,
    'starting expected age plausible (' + avg.lifeExpectancy.estimate.toFixed(1) + ')');
  ok(avg.percentile >= 0 && avg.percentile <= 100, 'percentile in range');

  const healthy = joint.evaluate(model, withValues(baselines.defaultProfiles.healthy.values), { baseline: us });
  const obese = joint.evaluate(model, withValues({ ...baselines.defaultProfiles.healthy.values, heightCm: 178, weightKg: 111 }), { baseline: us });
  const smoker = joint.evaluate(model, withValues({ ...baselines.defaultProfiles.healthy.values, smoking: 'current' }), { baseline: us });

  ok(healthy.allCause.hr < 1, 'healthy profile has lower all-cause HR than starting profile');
  ok(healthy.lifeExpectancy.delta > avg.lifeExpectancy.delta, 'healthy profile gains more years');
  ok(obese.allCause.hr > healthy.allCause.hr, 'obese non-smoker is worse than lean non-smoker');
  ok(smoker.allCause.hr > healthy.allCause.hr, 'healthy smoker is worse than healthy non-smoker');
  ok(smoker.cancer.hr >= healthy.cancer.hr, 'smoker is not better on the cancer joint model');
  ok(healthy.cancer.hr < 1 && healthy.cvd.hr < 1, 'healthy profile improves cancer and CVD');
  ok(!healthy.allCause.clamped && !healthy.cancer.clamped && !healthy.cvd.clamped,
    'joint headline is not clamped');
}

console.log('\n[4] Life expectancy');
{
  const at40 = joint.evaluate(model, { ...defaults, age: 40 }, { baseline: us });
  const at70 = joint.evaluate(model, { ...defaults, age: 70 }, { baseline: us });
  ok(at40.lifeExpectancy.remaining > at70.lifeExpectancy.remaining, 'remaining years fall with age');
  ok(at40.lifeExpectancy.estimate > 40 && at40.lifeExpectancy.estimate < 100, 'expected age at 40 plausible');
  const jp = baselines.populations.find((p) => p.id === 'jp');
  const usEval = joint.evaluate(model, defaults, { baseline: us });
  const jpEval = joint.evaluate(model, defaults, { baseline: jp });
  ok(jpEval.lifeExpectancy.estimate > usEval.lifeExpectancy.estimate, 'Japan baseline gives higher expected age');
}

console.log('\n[5] Counterfactual');
{
  const current = withValues(baselines.defaultProfiles.desk.values);
  const cf = joint.counterfactual(model, current, { cardio: 300 }, { baseline: us });
  ok(cf.modified.allCause.hr < cf.current.allCause.hr, 'more cardio lowers all-cause HR');
  ok(cf.deltaHrPct < 0, 'counterfactual reports a negative HR change');
  ok(cf.deltaYears > 0, 'counterfactual reports added years');
  ok(Number.isFinite(cf.deltaCancerHrPct) && Number.isFinite(cf.deltaCvdHrPct), 'counterfactual reports cause-specific changes');
}

console.log('\n[6] Score/percentile consistency');
{
  const values = withValues(baselines.defaultProfiles.healthy.values);
  const s = score.evaluate(model, values, { baseline: us });
  const j = joint.evaluate(model, values, { baseline: us });
  approx(j.score, s.score, 1e-9, 'joint score matches score module');
  approx(j.percentile, s.percentile, 1e-9, 'joint percentile matches score module');
}

console.log('\n[7] Clamp regression and calibration');
{
  const healthy = joint.evaluate(model, withValues(baselines.defaultProfiles.healthy.values), { baseline: us });
  const worst = joint.evaluate(model, withValues({
    smoking: 'current', cigarettesPerDay: 30, cardio: 0, alcohol: 30,
    weightKg: 130, heightCm: 165, fiber: 5, fruitVeg: 0, nuts: 0,
    fish: 'none', processedMeat: 14, ssb: 21,
  }), { baseline: us });

  ok(healthy.allCause.hr > 0.2 && healthy.allCause.hr < 0.85,
    'health-conscious profile is a finite combined estimate (' + healthy.allCause.hr.toFixed(2) + ')');
  ok(worst.allCause.hr > 4.0,
    'worst profile exceeds the old clamp ceiling (' + worst.allCause.hr.toFixed(2) + ')');
  ok(worst.allCause.hr < 8,
    'worst profile stays finite and plausible (' + worst.allCause.hr.toFixed(2) + ')');
  ok(healthy.cancer.hr > 0.2 && healthy.cvd.hr > 0.1 && healthy.cancer.hr < 1 && healthy.cvd.hr < 1,
    'cause-specific cards are finite combined estimates below the starting profile');
  ok(!healthy.allCause.clamped && !worst.allCause.clamped,
    'joint all-cause result is explicitly unclamped at both extremes');
}

console.log('\n[8] Legacy-total quarantine');
{
  const appSrc = fs.readFileSync(path.join(__dirname, '..', 'js', 'app.js'), 'utf8');
  ok(!/marginal\.(mortality|cancer|cvd|lifeExpectancy)\.(hr|hrAvg|hrAvgRaw|years|yearsLow|yearsHigh|clamped|estimate|delta)/.test(appSrc),
    'app.js never reads a legacy marginal total');
  ok(/joint\.evaluate/.test(appSrc), 'app.js takes the headline from joint.evaluate');

  const legacy = engine.evaluate(model, defaults);
  ok(legacy.legacyTotals === true, 'engine results are marked legacy');
  ok(typeof legacy.mortality.clamped === 'boolean', 'legacy clamp remains testable in the legacy layer');
  const headline = joint.evaluate(model, defaults, { baseline: us });
  ok(!headline.legacyTotals, 'joint headline is not a legacy total');
}

console.log('\n[9] All-cause uncertainty');
{
  const start = joint.evaluate(model, defaults, { baseline: us });
  ok(start.allCause.hrLow < start.allCause.hr && start.allCause.hr < start.allCause.hrHigh,
    'all-cause range brackets the central estimate');
  const logWidth = (r) => Math.log(r.allCause.hrHigh / r.allCause.hrLow);
  ok(logWidth(start) > 0.2,
    'all-cause range includes model uncertainty, not just the narrow Table 2 CI (' + logWidth(start).toFixed(2) + ')');

  const light = joint.evaluate(model, withValues({ smoking: 'current', cigarettesPerDay: 3 }), { baseline: us });
  const heavy = joint.evaluate(model, withValues({ smoking: 'current', cigarettesPerDay: 30 }), { baseline: us });
  ok(logWidth(heavy) > logWidth(light),
    'heavy smoking widens the all-cause range (published dose CI)');

  ok(model.score.allCauseModelLogSe > 0, 'model-form log-SE term is present');
  ok(model.score.uncertaintyLogSe === undefined, 'old placeholder uncertaintyLogSe is removed');
}

console.log('\n[10] Continuous joint response and measured inputs');
{
  const start = joint.evaluate(model, defaults, { baseline: us });
  approx(start.allCause.hr, 1, 1e-9, 'starting profile remains 1.0× all-cause');
  approx(start.lifeExpectancy.estimate, 85.34, 0.05,
    'starting expected age ~85.3 (was 85.6 before continuous diet scoring)');
  ok(start.lowRiskCount === 2, 'starting profile remains count 2');

  const low = joint.evaluate(model, withValues({ cardio: 150 }), { baseline: us });
  const high = joint.evaluate(model, withValues({ cardio: 300 }), { baseline: us });
  ok(high.allCause.hr < low.allCause.hr, 'more cardio lowers joint all-cause HR');

  const b30 = joint.evaluate(model, withValues({ heightCm: 175, weightKg: 92 }), { baseline: us });
  const b33 = joint.evaluate(model, withValues({ heightCm: 175, weightKg: 101 }), { baseline: us });
  ok(b33.allCause.hr > b30.allCause.hr, 'BMI 33 has higher joint all-cause HR than BMI 30 (gradient restored)');

  const scoresAt = (id, over) => score.factorScores(model, withValues(over)).find((f) => f.id === id).score;
  for (const [v, want] of [[20, 1], [33, 3], [40, 4.58], [60, 5]]) {
    approx(scoresAt('activity', { vo2maxOn: true, vo2max: v }), want, 0.05, 'VO2 max ' + v + ' -> activity score ~' + want);
  }
  const v20 = joint.evaluate(model, withValues({ vo2maxOn: true, vo2max: 20 }), { baseline: us });
  const v60 = joint.evaluate(model, withValues({ vo2maxOn: true, vo2max: 60 }), { baseline: us });
  ok(v60.allCause.hr < v20.allCause.hr, 'higher measured VO2 max lowers joint all-cause HR');
  const vOnCardioA = joint.evaluate(model, withValues({ vo2maxOn: true, vo2max: 40, cardio: 0 }), { baseline: us });
  const vOnCardioB = joint.evaluate(model, withValues({ vo2maxOn: true, vo2max: 40, cardio: 600 }), { baseline: us });
  approx(vOnCardioA.allCause.hr, vOnCardioB.allCause.hr, 1e-12, 'VO2 max supersedes cardio in the joint model');

  const bf25 = joint.evaluate(model, withValues({ bodyFatOn: true, bodyFat: 25 }), { baseline: us });
  const bf35 = joint.evaluate(model, withValues({ bodyFatOn: true, bodyFat: 35 }), { baseline: us });
  const bf50 = joint.evaluate(model, withValues({ bodyFatOn: true, bodyFat: 50 }), { baseline: us });
  ok(bf25.allCause.hr < bf35.allCause.hr && bf35.allCause.hr < bf50.allCause.hr,
    'higher measured body fat raises joint all-cause HR (25 < 35 < 50)');
  const bfWeightsA = joint.evaluate(model, withValues({ bodyFatOn: true, bodyFat: 35, heightCm: 160, weightKg: 55 }), { baseline: us });
  const bfWeightsB = joint.evaluate(model, withValues({ bodyFatOn: true, bodyFat: 35, heightCm: 190, weightKg: 120 }), { baseline: us });
  approx(bfWeightsA.allCause.hr, bfWeightsB.allCause.hr, 1e-12, 'body fat supersedes height/weight in the joint model');
}

console.log('\n[11] Li core × non-core marginal extras');
{
  const base = joint.evaluate(model, defaults, { baseline: us });
  approx(base.allCause.extrasHr, 1, 1e-9, 'default extra modifier is 1 for all-cause');
  approx(base.cancer.extrasHr, 1, 1e-9, 'default extra modifier is 1 for cancer');
  approx(base.cvd.extrasHr, 1, 1e-9, 'default extra modifier is 1 for CVD');
  const extraBase = require('../js/engine.js').evaluateRaw(model, defaults);
  const cm = require('../js/combiner.js');
  const mods = cm.extraModifiers(model, extraBase.contributions, extraBase.contributions, {});
  approx(mods.mortality.logSe, 0, 1e-12, 'default extra uncertainty cancels to 0');
  approx(mods.cancer.logSe, 0, 1e-12, 'default extra cancer uncertainty cancels to 0');
  approx(mods.cvd.logSe, 0, 1e-12, 'default extra CVD uncertainty cancels to 0');
  approx(base.allCause.hrLow, base.allCause.liHrLow, 1e-12, 'default extra modifier leaves Li all-cause lower bound unchanged');
  approx(base.allCause.hrHigh, base.allCause.liHrHigh, 1e-12, 'default extra modifier leaves Li all-cause upper bound unchanged');

  const sleep5 = joint.evaluate(model, withValues({ sleep: 5 }), { baseline: us });
  ok(sleep5.allCause.hr > 1, 'short sleep raises combined all-cause HR (' + sleep5.allCause.hr.toFixed(3) + ')');
  ok(sleep5.cvd.hr > 1, 'short sleep raises combined CVD HR (' + sleep5.cvd.hr.toFixed(3) + ')');
  approx(sleep5.cancer.hr, sleep5.cancer.liHr, 1e-12, 'sleep does not move cancer (no cancer effect)');
  ok(sleep5.lifeExpectancy.estimate < base.lifeExpectancy.estimate,
    'short sleep lowers expected age through the combined all-cause hazard');
  const sleepLiOnly = score.evaluate(model, withValues({ sleep: 5 }), { baseline: us });
  approx(sleepLiOnly.expectedAge, base.lifeExpectancy.estimate, 1e-9,
    'legacy Li-only score still ignores sleep (sanity check)');
  ok(Math.abs(sleep5.lifeExpectancy.estimate - sleepLiOnly.expectedAge) > 0.5,
    'combined expected age differs from Li-only expected age when an extra moves');

  const coffee0 = joint.evaluate(model, withValues({ coffee: 0 }), { baseline: us });
  const coffee4 = joint.evaluate(model, withValues({ coffee: 4 }), { baseline: us });
  ok(coffee0.allCause.hr > 1 && coffee0.cancer.hr > 1 && coffee0.cvd.hr > 1,
    'no coffee raises all-cause, cancer, and CVD vs the default 2 cups');
  ok(coffee4.allCause.hr < 1 && coffee4.cancer.hr < 1 && coffee4.cvd.hr < 1,
    '3-4 cups lowers all-cause, cancer, and CVD vs the default 2 cups');

  // Core-only moves must not change the extras multiplier (no double count).
  for (const over of [
    { cardio: 300 },
    { heightCm: 175, weightKg: 95 },
    { smoking: 'current', cigarettesPerDay: 20 },
    { fiber: 35, fruitVeg: 5, nuts: 35, fish: 'lots', processedMeat: 0, ssb: 0, alcohol: 0 },
  ]) {
    const r = joint.evaluate(model, withValues(over), { baseline: us });
    for (const [key, obj] of [['all-cause', r.allCause], ['cancer', r.cancer], ['cvd', r.cvd]]) {
      approx(obj.extrasHr, 1, 1e-9, 'core-only change leaves ' + key + ' extras multiplier at 1');
    }
  }

  // Measured inputs supersede their estimate and are core, never extras.
  const vo2 = joint.evaluate(model, withValues({ vo2maxOn: true, vo2max: 45, cardio: 30 }), { baseline: us });
  approx(vo2.allCause.extrasHr, 1, 1e-9, 'measured VO2 max is not re-multiplied as an extra');
  ok(vo2.allCause.hr < base.allCause.hr, 'higher measured VO2 max improves the joint core model');
  const bf = joint.evaluate(model, withValues({ bodyFatOn: true, bodyFat: 30 }), { baseline: us });
  approx(bf.allCause.extrasHr, 1, 1e-9, 'measured body fat is not re-multiplied as an extra');

  // Every non-core input with a sourced mortality/cancer/CVD effect moves the
  // matching headline output when moved to an alternative value, and leaves
  // outputs it has no effect on unchanged.
  for (const input of model.inputs) {
    if (model.combiner.coreInputs.includes(input.id)) continue;
    const outputs = [...new Set(input.effects.map((e) => e.output)
      .filter((o) => ['mortality', 'cancer', 'cvd'].includes(o)))];
    if (!outputs.length) continue;
    const candidates = input.kind === 'slider'
      ? [input.min, input.max]
      : input.kind === 'segmented'
        ? input.options.map((o) => o.value)
        : [!input.default];
    for (const out of ['mortality', 'cancer', 'cvd']) {
      const key = out === 'mortality' ? 'allCause' : out;
      if (!outputs.includes(out)) {
        // Choose any alternative value; an unrelated output must stay put.
        const alt = candidates.find((v) => v !== input.default);
        const vals = { ...defaults, [input.id]: alt };
        if (input.gatedBy) vals[input.gatedBy] = true;
        const r = joint.evaluate(model, vals, { baseline: us });
        approx(r[key].hr, base[key].hr, 1e-12,
          input.id + ' leaves ' + key + ' unchanged (no sourced effect)');
        continue;
      }
      let moved = false;
      for (const alt of candidates) {
        if (alt === input.default) continue;
        const vals = { ...defaults, [input.id]: alt };
        if (input.gatedBy) vals[input.gatedBy] = true;
        const r = joint.evaluate(model, vals, { baseline: us });
        if (Math.abs(r[key].hr / base[key].hr - 1) > 1e-6) { moved = true; break; }
      }
      ok(moved, input.id + ' moves the combined ' + key + ' headline');
    }
  }

  // Mind-only extras must not move mortality/cancer/CVD.
  for (const id of ['screenTime', 'meditation', 'creatine', 'ironDeficiency', 'cognitiveTraining']) {
    const input = model.inputs.find((i) => i.id === id);
    if (!input) continue;
    const alt = input.kind === 'slider'
      ? (input.default === input.min ? input.max : input.min)
      : input.kind === 'segmented'
        ? input.options.map((o) => o.value).find((v) => v !== input.default)
        : !input.default;
    const vals = { ...defaults, [id]: alt };
    const r = joint.evaluate(model, vals, { baseline: us });
    approx(r.allCause.hr, base.allCause.hr, 1e-12, id + ' does not move all-cause');
    approx(r.cancer.hr, base.cancer.hr, 1e-12, id + ' does not move cancer');
    approx(r.cvd.hr, base.cvd.hr, 1e-12, id + ' does not move CVD');
  }
}

if (failures) {
  console.error('\n' + failures + ' joint test(s) failed.');
  process.exit(1);
}
console.log('\nAll joint tests passed.');
