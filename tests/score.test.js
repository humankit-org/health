/*
 * score.test.js — tests for the score-first model.
 * Run: node tests/score.test.js
 */

const model = require('../js/factors.js');
const life = require('../js/life.js');
const score = require('../js/score.js');
const baselines = require('../js/baselines.js');
const lifeTables = require('../js/life-tables.js');

let failures = 0;
function ok(cond, msg) {
  if (cond) console.log('  ok  ' + msg);
  else { failures++; console.error('FAIL  ' + msg); }
}
function approx(a, b, tol, msg) {
  ok(Math.abs(a - b) <= tol, `${msg} (got ${a.toFixed(4)}, want ~${b.toFixed(4)} ±${tol})`);
}
const engine = require('../js/engine.js');
const defaults = engine.defaults(model);

function withValues(over) { return { ...defaults, ...over }; }

console.log('\n[1] Score data integrity');
{
  ok(!!model.score, 'model.score exists');
  ok(model.score.factors.length === 5, 'five score factors');
  const ids = model.score.factors.map((f) => f.id).join(',');
  ok(ids === 'bmi,smoking,activity,diet,alcohol', 'factor order: ' + ids);
  approx(model.score.referenceLe50.female, 35.1, 1e-9, 'reference female LE50 = 35.1');
  approx(model.score.referenceLe50.male, 30.1, 1e-9, 'reference male LE50 = 30.1');
  ok(model.score.distribution.length === 20, 'distribution has 20 entries');
  const totalShare = model.score.distribution.reduce((s, r) => s + r.share, 0);
  approx(totalShare, 99.34, 0.01, 'distribution shares sum to published 99.34%');
  for (const key of model.score.source) ok(!!model.sources[key], 'score source exists: ' + key);
  for (const key of model.extraSources) ok(!!model.sources[key], 'extra source exists: ' + key);
}

console.log('\n[1b] Audit invariants');
{
  const t = model.score.twoAxis.leAt50;
  for (const sex of ['female', 'male']) {
    for (const status of ['never', 'past', 'current']) {
      const arr = t[sex][status];
      ok(arr.length === 5, sex + '/' + status + ' has five factor-count entries');
      ok(arr.every((v, i) => i === 0 || v >= arr[i - 1]), sex + '/' + status + ' is monotonic');
      ok(arr[arr.length - 1] > arr[0], sex + '/' + status + ' rises across factor counts');
    }
    for (let i = 0; i < 5; i++) {
      ok(t[sex].never[i] > t[sex].past[i] && t[sex].past[i] > t[sex].current[i],
        sex + ' never > past > current at ' + i + ' factors');
    }
  }
  const cats = model.score.smokingDose.categories;
  ok(cats.every((c, i) => i === 0 || c.max > cats[i - 1].max), 'smoking dose categories are sorted');
  ok(cats[cats.length - 1].max === Infinity, 'smoking dose categories end at Infinity');
  const weighted = (174422 * 2.02 + 163678 * 2.33 + 99716 * 2.87) / (174422 + 163678 + 99716);
  approx(weighted, 2.33, 0.01, 'weighted current-smoker HR is ~2.33');
  for (const factor of model.score.factors) {
    if (factor.anchors) {
      ok(factor.anchors.every((a, i) => i === 0 || a.x > factor.anchors[i - 1].x), factor.id + ' anchors sorted');
      ok(factor.anchors.every((a) => a.score >= 1 && a.score <= 5), factor.id + ' anchor scores in 1..5');
    }
    if (factor.kind === 'steps' && factor.steps) {
      ok(factor.steps.every((s, i) => i === 0 || s.max > factor.steps[i - 1].max), factor.id + ' score steps sorted');
      ok(factor.steps[factor.steps.length - 1].max === Infinity, factor.id + ' score steps end at Infinity');
    }
    if (factor.id === 'smoking') {
      ok(['never', 'former', 'current'].every((v) => factor.options[v] !== undefined), 'smoking score options complete');
    }
  }
  for (const c of model.score.diet.components) {
    if (c.anchors) {
      ok(c.anchors.every((a, i) => i === 0 || a.x > c.anchors[i - 1].x), 'diet/' + c.id + ' anchors sorted');
      ok(c.anchors.every((a) => a.points >= 0 && a.points <= 1), 'diet/' + c.id + ' anchor points in 0..1');
    }
    if (c.steps) {
      ok(c.steps.every((s, i) => i === 0 || s.max > c.steps[i - 1].max), 'diet/' + c.id + ' steps sorted');
      ok(c.steps[c.steps.length - 1].max === Infinity, 'diet/' + c.id + ' steps end at Infinity');
    }
  }
}

console.log('\n[2] Factor scoring');
{
  const d = score.factorScores(model, defaults);
  const map = Object.fromEntries(d.map((f) => [f.id, f.score]));
  ok(Math.abs(map.bmi - 3) < 0.1, 'default BMI 29.8 -> ~3 (' + map.bmi.toFixed(3) + ')');
  ok(map.smoking === 5, 'default never smoker -> 5');
  ok(map.activity === 3, 'default 60 min/wk -> 3');
  ok(Math.abs(map.diet - 2.54) < 0.05, 'default diet -> ~2.54 (' + map.diet.toFixed(3) + ')');
  ok(map.alcohol === 5, 'default 2.5 drinks/wk -> 5 (flattened alcohol band)');
  ok(score.totalScore(model, defaults) === 19, 'default profile scores 19/25');
}

console.log('\n[2b] Continuous thresholds and monotonicity');
{
  const factor = (id, over) => score.factorScores(model, withValues(over)).find((f) => f.id === id).score;
  const bmiScore = (bmi) => factor('bmi', { heightCm: 200, weightKg: bmi * 4 });
  approx(bmiScore(24.9), 4, 1e-9, 'BMI 24.9 -> score 4 (low-risk)');
  ok(bmiScore(25.0) < 4, 'BMI 25.0 -> below 4 (not low-risk)');
  ok(bmiScore(25.0) > 3.9, 'BMI 25.0 is just below the threshold');
  ok(bmiScore(30) > bmiScore(33), 'BMI 30 scores higher than BMI 33 (within-band gradient)');
  ok(bmiScore(33) > bmiScore(35), 'BMI 33 scores higher than BMI 35');
  approx(bmiScore(18.5), 4, 1e-9, 'BMI 18.5 enters the low-risk band at 4');
  ok(bmiScore(18.4) < 4 && bmiScore(18.4) > 3, 'BMI 18.4 is just below the low-risk band (got ' + bmiScore(18.4).toFixed(2) + ')');
  ok(Math.abs(bmiScore(18.4) - bmiScore(18.6)) < 0.6, 'no cliff across BMI 18.5');
  ok(bmiScore(16) < bmiScore(18), 'underweight scores worse than near-normal weight');
  ok(Math.abs(bmiScore(24.9) - bmiScore(20)) < 1e-9, 'low-risk BMI band is flat at 4');

  const actScore = (min) => factor('activity', { cardio: min });
  ok(actScore(209.9) < 4, 'activity 209.9 -> below 4');
  approx(actScore(210), 4, 1e-9, 'activity 210 -> score 4 (low-risk)');
  approx(actScore(360), 5, 1e-9, 'activity 360 -> score 5');
  let actMono = true;
  for (let m = 0; m < 600; m += 15) if (actScore(m + 15) < actScore(m) - 1e-9) actMono = false;
  ok(actMono, 'activity score is non-decreasing over 0–600');

  const alcScore = (drinks) => factor('alcohol', { alcohol: drinks });
  approx(alcScore(14), 4, 1e-9, 'alcohol 14 -> score 4 (threshold)');
  ok(alcScore(14.1) < 4, 'alcohol 14.1 -> below 4');
  ok(alcScore(2.5) === alcScore(7), 'alcohol flat within 0–7');
  ok(alcScore(20) < alcScore(14), 'alcohol 20 scores below 14');

  const dietScore = (over) => score.dietScore(model, withValues(over)).score;
  ok(dietScore({ fiber: 30 }) > dietScore({ fiber: 16 }), 'diet fiber is graded');
  ok(dietScore({ ssb: 0 }) > dietScore({ ssb: 4.9 }), 'diet sugary drinks are graded');
}

console.log('\n[3] Percentiles');
{
  approx(score.percentile(model, 16), 49.9, 0.5, 'score 16 is ~50th percentile');
  ok(score.percentile(model, 6) < 1, 'score 6 is near the bottom');
  ok(score.percentile(model, 22) > 90, 'score 22 is above 90%');
  ok(score.percentile(model, 25) > 99, 'score 25 is above 99%');
  ok(score.percentile(model, 16) < score.percentile(model, 17), 'percentile increases with score');
}

console.log('\n[4b] Two-axis smoking model');
{
  const healthy = withValues(baselines.defaultProfiles.healthy.values);
  const smoker = { ...healthy, smoking: 'current' };
  const hf = score.factorScores(model, healthy);
  const sf = score.factorScores(model, smoker);
  const neverLe = score.twoAxisLe50(model, hf, healthy, 'female');
  const currentLe = score.twoAxisLe50(model, sf, smoker, 'female');
  ok(neverLe > currentLe, 'never-smoker LE50 > current-smoker LE50 at the same other factors');
  ok(score.hrForLe50(model, neverLe, 'female') < score.hrForLe50(model, currentLe, 'female'),
    'never-smoker HR is better than current-smoker HR');
  approx(score.referenceLe50(model, 'female'), 35.1, 1e-9, 'female reference LE50 = 35.1');
  approx(score.referenceLe50(model, 'male'), 30.1, 1e-9, 'male reference LE50 = 30.1');
}

console.log('\n[5] Life model');
{
  const le79 = life.leWithHr(79, 0, 1);
  approx(le79, 79, 0.2, 'Gompertz calibrated to LE 79 at birth');
  const at40 = life.leWithHr(79, 40, 1);
  ok(at40 > 30 && at40 < 45, 'LE at 40 is plausible (' + at40.toFixed(1) + ')');
  const better = life.leWithHr(79, 40, 0.8);
  ok(better > at40, 'HR 0.8 increases remaining LE');
  const worse = life.leWithHr(79, 40, 1.5);
  ok(worse < at40, 'HR 1.5 decreases remaining LE');
  ok(life.leWithHr(79, 80, 0.8) < 15, 'remaining LE at 80 is small');

  ok(lifeTables.ages.length === life.EX_AGES.length, 'WPP age list matches life.EX_AGES');
  ok(lifeTables.ages.every((a, i) => a === life.EX_AGES[i]), 'WPP age list values match');
  const dk = baselines.populations.find((p) => p.id === 'dk');
  ok(Array.isArray(dk.ex.male) && dk.ex.male.length === life.EX_AGES.length, 'Denmark male ex table present');
  ok(Array.isArray(dk.ex.female) && dk.ex.female.length === life.EX_AGES.length, 'Denmark female ex table present');
  approx(dk.ex.male[0], dk.le.male, 1e-9, 'Denmark male ex(0) equals World Bank LE');
  approx(dk.ex.female[0], dk.le.female, 1e-9, 'Denmark female ex(0) equals World Bank LE');
  const ex40 = life.interpolateEx(dk.ex.male, 40);
  approx(ex40, dk.ex.male[life.EX_AGES.indexOf(40)], 1e-9, 'interpolateEx hits age 40');
  approx(life.leWithHrFromEx(dk.ex.male, 40, 1), ex40, 0.05, 'leWithHrFromEx(hr=1) reproduces ex(40)');
  ok(life.leWithHrFromEx(dk.ex.male, 40, 0.8) > ex40, 'leWithHrFromEx(hr<1) increases remaining LE');
  for (const p of baselines.populations) {
    if (!p.ex) continue;
    for (const sex of ['male', 'female']) {
      const arr = p.ex[sex];
      ok(arr.length === life.EX_AGES.length, p.id + '/' + sex + ' ex length');
      approx(arr[0], p.le[sex], 1e-9, p.id + '/' + sex + ' ex(0) matches LE');
      let mono = true;
      for (let i = 1; i < arr.length - 1; i++) if (arr[i] < arr[i + 1] - 0.02) mono = false;
      ok(mono, p.id + '/' + sex + ' ex is monotonic from age 1');
    }
  }
}

console.log('\n[6] Score scenarios');
{
  const us = baselines.populations.find((p) => p.id === 'us');
  const dk = baselines.populations.find((p) => p.id === 'dk');
  const baselineEval = score.evaluate(model, defaults, { baseline: dk });
  ok(Array.isArray(baselineEval.ex) && baselineEval.ex.length === life.EX_AGES.length, 'evaluate exposes the WPP ex table');
  approx(baselineEval.ex[0], baselineEval.baselineLe, 1e-9, 'evaluate ex(0) equals baseline LE');
  approx(baselineEval.baselineExpectedAge, baselineEval.age + life.interpolateEx(baselineEval.ex, baselineEval.age), 1e-9,
    'baseline expected age uses the real ex(age)');
  const smokerProfile = score.evaluate(model, withValues(baselines.defaultProfiles.smoker.values), { baseline: us });
  ok(Math.round(smokerProfile.score) === 17, 'US defaults + 10/day scores ~17/25 (' + smokerProfile.score.toFixed(2) + ')');
  ok(smokerProfile.hr > 1, 'smoker is worse than the median risk (two-axis model)');
  ok(smokerProfile.delta < 0, 'smoker loses years vs the median risk');
  ok(smokerProfile.expectedAge > smokerProfile.age, 'smoker expected age > current age');

  const light = score.evaluate(model, withValues({ ...defaults, smoking: 'current', cigarettesPerDay: 3 }), { baseline: us });
  const heavy = score.evaluate(model, withValues({ ...defaults, smoking: 'current', cigarettesPerDay: 30 }), { baseline: us });
  ok(light.hr < heavy.hr, '3/day smoker has a lower HR than 30/day');
  ok(light.score > heavy.score, '3/day smoker scores higher than 30/day');
  ok(score.smokingDoseCategory(model, 3).points === 3, '3/day -> 3 smoking points');
  ok(score.smokingDoseCategory(model, 20).points === 2, '20/day -> 2 smoking points');
  ok(score.smokingDoseCategory(model, 30).points === 1, '30/day -> 1 smoking point');

  const healthy = score.evaluate(model, withValues(baselines.defaultProfiles.healthy.values), { baseline: baselines.populations.find((p) => p.id === 'us') });
  ok(healthy.score >= 22 && healthy.score <= 24, 'health-conscious score is ~23 (' + healthy.score + ')');
  ok(healthy.hr < 0.8, 'health-conscious HR < 0.8 (' + healthy.hr.toFixed(3) + ')');
  ok(healthy.delta > 3 && healthy.delta < 8.5, 'health-conscious gain is 3–8.5 years (' + healthy.delta.toFixed(2) + ')');
  ok(healthy.score < 25, 'health-conscious profile is not maxed');

  const runner = score.evaluate(model, withValues(baselines.defaultProfiles.runner.values), { baseline: baselines.populations.find((p) => p.id === 'us') });
  ok(runner.score >= healthy.score, 'runner score >= health-conscious score');
  ok(runner.hr <= healthy.hr, 'runner HR <= health-conscious HR');

  const smoker = score.evaluate(model, withValues({ ...baselines.defaultProfiles.healthy.values, smoking: 'current' }), { baseline: baselines.populations.find((p) => p.id === 'us') });
  ok(smoker.score < healthy.score, 'smoker scores lower than non-smoker');
  ok(smoker.hr > healthy.hr, 'smoker HR is worse than non-smoker');

  const obese = score.evaluate(model, withValues({ ...baselines.defaultProfiles.healthy.values, heightCm: 178, weightKg: 111 }), { baseline: baselines.populations.find((p) => p.id === 'us') });
  ok(obese.score < healthy.score, 'obese profile scores lower than lean profile');
  ok(obese.hr > healthy.hr, 'obese HR is worse than lean profile');
  ok(obese.hr < 2, 'obese HR is not absurd (' + obese.hr.toFixed(2) + ')');
}

console.log('\n[7] Top levers');
{
  const us = baselines.populations.find((p) => p.id === 'us');
  const desk = withValues(baselines.defaultProfiles.desk.values);
  const levers = score.topLevers(model, desk, { baseline: us }, 3);
  ok(levers.length > 0, 'desk profile has levers');
  ok(levers.length <= 3, 'top 3 returns at most 3');
  ok(levers[0].gain >= levers[levers.length - 1].gain, 'levers sorted by gain');
  const healthy = withValues(baselines.defaultProfiles.healthy.values);
  const healthyLevers = score.topLevers(model, healthy, { baseline: us }, 3);
  ok(healthyLevers.length <= levers.length, 'health-conscious profile has no more levers than desk profile');
}

console.log('\n[8] Baselines');
{
  ok(baselines.populations.length >= 20, 'at least 20 populations');
  const byId = Object.fromEntries(baselines.populations.map((p) => [p.id, p]));
  ok(!!byId.jp && !!byId.us && !!byId.world && !!byId.eu && !!byId.dk, 'key baselines exist');
  ok(byId.jp.le.total > byId.us.le.total, 'Japan baseline > US');
  ok(byId.eu.le.total > byId.us.le.total, 'EU baseline > US');
  ok(byId.us.le.total > byId.world.le.total, 'US baseline > world');
  for (const p of baselines.populations) {
    ok(p.le.male > 0 && p.le.female > 0, p.id + ' has male/female LE');
    ok(!!model.sources[p.source], p.id + ' source exists');
  }
  const us = score.evaluate(model, defaults, { baseline: byId.us });
  const jp = score.evaluate(model, defaults, { baseline: byId.jp });
  ok(jp.expectedAge > us.expectedAge, 'same score gives higher expected age in Japan');
}

console.log('\n[8b] Country default profiles');
{
  for (const p of baselines.populations) {
    ok(!!baselines.defaultProfiles[p.defaultProfile], p.id + ' defaultProfile exists');
  }
  const dk = baselines.profileForPopulation('dk');
  approx(dk.values.weightKg, 73, 0.6, 'Denmark BMI 25.3 -> 73 kg');
  approx(dk.values.alcohol, 13, 0.1, 'Denmark alcohol -> 13 drinks/week');
  approx(dk.values.cardio, 195, 0.1, 'Denmark insufficient PA -> 195 min/week');
  ok(dk.values.fiber === 20, 'Denmark inherits the EU diet pattern');
  const jp = baselines.profileForPopulation('jp');
  ok(jp.values.fish === 'lots', 'Japan profile uses fish lots');
  approx(jp.values.weightKg, 66, 0.6, 'Japan BMI 22.7 -> 66 kg');
  const jpScore = score.totalScore(model, withValues(jp.values));
  ok(jpScore >= 20 && jpScore <= 22, 'Japan default scores ~21 (' + jpScore + ')');
  const us = baselines.profileForPopulation('us');
  approx(us.values.weightKg, 84, 0.6, 'US BMI 28.9 -> 84 kg');
}

console.log('\n[9] Default profiles');
{
  function checkProfileValues(label, values) {
    for (const [key, val] of Object.entries(values)) {
      const input = model.inputs.find((i) => i.id === key);
      ok(!!input, label + ' input exists: ' + key);
      if (!input) continue;
      if (input.kind === 'slider') {
        ok(val >= input.min && val <= input.max, label + '/' + key + ' in range (' + val + ')');
      } else if (input.kind === 'segmented') {
        ok(input.options.some((o) => o.value === val), label + '/' + key + ' valid option (' + val + ')');
      } else if (input.kind === 'toggle') {
        ok(typeof val === 'boolean', label + '/' + key + ' is boolean');
      }
    }
  }
  for (const [id, p] of Object.entries(baselines.defaultProfiles)) {
    ok(!!p.label && p.values && typeof p.values === 'object', id + ' profile shape');
    checkProfileValues(id, p.values);
  }
  for (const pop of baselines.populations) {
    checkProfileValues('country/' + pop.id, baselines.profileForPopulation(pop.id).values);
    if (pop.data) {
      ok(pop.data.bmi > 15 && pop.data.bmi < 35, pop.id + ' BMI data plausible');
      ok(pop.data.alcoholLitres >= 0 && pop.data.alcoholLitres < 25, pop.id + ' alcohol data plausible');
      ok(pop.data.insufficientPA >= 0 && pop.data.insufficientPA <= 100, pop.id + ' PA data plausible');
    }
  }
  const us = score.totalScore(model, withValues(baselines.defaultProfiles.us.values));
  ok(us === 18, 'US-style profile scores 18/25');
  const healthy = score.totalScore(model, withValues(baselines.defaultProfiles.healthy.values));
  ok(healthy > 20, 'Health-conscious profile scores >20');
}

console.log('\n' + (failures ? failures + ' FAILURES' : 'ALL SCORE TESTS PASSED'));
process.exit(failures ? 1 : 0);
