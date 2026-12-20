/*
 * combiner.test.js — tests for diminishing-returns rails and combiner settings.
 * Run: node tests/combiner.test.js
 */

const model = require('../js/factors.js');
const engine = require('../js/engine.js');
const combiner = require('../js/combiner.js');
const joint = require('../js/joint.js');
const score = require('../js/score.js');
const baselines = require('../js/baselines.js');

let failures = 0;
function ok(cond, msg) {
  if (cond) console.log('  ok  ' + msg);
  else { failures++; console.error('FAIL  ' + msg); }
}
function approx(a, b, tol, msg) {
  ok(Math.abs(a - b) <= tol, `${msg} (got ${a.toFixed(6)}, want ~${b.toFixed(6)} ±${tol})`);
}

const us = baselines.populations.find((p) => p.id === 'us');
const defaults = engine.defaults(model);
const withValues = (over) => ({ ...defaults, ...over });
const FNS = Object.keys(model.combiner.functions);
const CFG = model.combiner;

console.log('\n[1] Combiner configuration');
{
  ok(FNS.includes('none') && FNS.includes('smooth') && FNS.includes('logistic') && FNS.includes('bracket'),
    'all four tail functions are configured');
  const d = combiner.defaultSettings(model);
  ok(d.upper === CFG.defaults.upper && d.lower === CFG.defaults.lower && d.mode === CFG.defaults.mode,
    'default settings come from factors.js');
  ok(CFG.rails.allCause && CFG.rails.cancer && CFG.rails.cvd,
    'rails are configured for all-cause, cancer, and CVD');
  approx(CFG.rails.allCause.lowHr, 0.688, 1e-12, 'all-cause lower edge is 0.688');
  approx(CFG.rails.allCause.highHr, 4.42, 1e-12, 'all-cause upper edge is 4.42');
  ok(CFG.rails.allCause.lowHr < CFG.rails.allCause.highHr, 'all-cause rails are ordered');
  for (const key of ['cancer', 'cvd']) {
    ok(CFG.rails[key].lowHr > 0 && CFG.rails[key].lowHr < CFG.rails[key].highHr,
      key + ' rails are positive and ordered');
  }
}

console.log('\n[2] Rails are identity inside the envelope and none is identity everywhere');
{
  for (const output of ['allCause', 'cancer', 'cvd']) {
    for (const fn of FNS) {
      const st = { upper: fn, lower: fn, mode: 'multiply' };
      const rail = CFG.rails[output];
      for (const hr of [rail.lowHr * 0.95, rail.lowHr, 1, rail.highHr, rail.highHr * 1.05]) {
        // Values inside the edge must be untouched; values at the edge are
        // also unchanged for every continuous tail (tail(0) = 0).
        if (hr >= rail.lowHr && hr <= rail.highHr) {
          approx(combiner.applyRail(model, output, hr, st), hr, 1e-12,
            output + '/' + fn + ' identity at ' + hr.toFixed(3));
        }
      }
      if (fn === 'none') {
        for (const hr of [rail.lowHr * 0.2, rail.lowHr * 0.8, rail.highHr * 1.5, rail.highHr * 10]) {
          approx(combiner.applyRail(model, output, hr, st), hr, 1e-12,
            output + '/none identity outside the rail at ' + hr.toFixed(3));
        }
      }
    }
  }
}

console.log('\n[3] Smooth, logistic, and bracket tail math');
{
  const rail = CFG.rails.allCause;
  const upperRaw = rail.highHr * Math.exp(0.5);
  const lowerRaw = rail.lowHr * Math.exp(-0.5);

  // Smooth: L*(1-exp(-d/L)); asymptote L.
  {
    const st = { upper: 'smooth', lower: 'smooth', mode: 'multiply' };
    const L = CFG.functions.smooth.tailLog;
    const d = 0.5;
    approx(combiner.applyRail(model, 'allCause', upperRaw, st),
      rail.highHr * Math.exp(L * (1 - Math.exp(-d / L))), 1e-12,
      'smooth upper tail matches formula');
    approx(combiner.applyRail(model, 'allCause', lowerRaw, st),
      rail.lowHr * Math.exp(-L * (1 - Math.exp(-d / L))), 1e-12,
      'smooth lower tail matches formula');
    // Continuity at the edge from above/below.
    approx(combiner.applyRail(model, 'allCause', rail.highHr * (1 + 1e-9), st), rail.highHr, 1e-8,
      'smooth upper rail is continuous at the edge');
    approx(combiner.applyRail(model, 'allCause', rail.lowHr * (1 - 1e-9), st), rail.lowHr, 1e-8,
      'smooth lower rail is continuous at the edge');
    // Asymptote as d -> large.
    const farUpper = combiner.applyRail(model, 'allCause', rail.highHr * Math.exp(100), st);
    approx(farUpper, rail.highHr * Math.exp(L), 1e-6,
      'smooth upper tail approaches highHr * exp(tailLog)');
    const farLower = combiner.applyRail(model, 'allCause', rail.lowHr * Math.exp(-100), st);
    approx(farLower, rail.lowHr * Math.exp(-L), 1e-6,
      'smooth lower tail approaches lowHr * exp(-tailLog)');
    // Slope at the edge is 1 (tail'(0) = 1).
    const eps = 1e-5;
    const slope = (combiner.tail(model, 'smooth', eps) - combiner.tail(model, 'smooth', 0)) / eps;
    approx(slope, 1, 1e-4, 'smooth tail has slope 1 at the edge');
  }

  // Logistic: L*(2/(1+exp(-d/k))-1), k = L/2.
  {
    const st = { upper: 'logistic', lower: 'logistic', mode: 'multiply' };
    const L = CFG.functions.logistic.tailLog;
    const k = L / 2;
    const d = 0.5;
    const tail = L * (2 / (1 + Math.exp(-d / k)) - 1);
    approx(combiner.applyRail(model, 'allCause', upperRaw, st),
      rail.highHr * Math.exp(tail), 1e-12, 'logistic upper tail matches formula');
    approx(combiner.applyRail(model, 'allCause', lowerRaw, st),
      rail.lowHr * Math.exp(-tail), 1e-12, 'logistic lower tail matches formula');
    approx(combiner.applyRail(model, 'allCause', rail.highHr * (1 + 1e-9), st), rail.highHr, 1e-8,
      'logistic upper rail is continuous at the edge');
    approx(combiner.applyRail(model, 'allCause', rail.lowHr * (1 - 1e-9), st), rail.lowHr, 1e-8,
      'logistic lower rail is continuous at the edge');
    const farUpper = combiner.applyRail(model, 'allCause', rail.highHr * Math.exp(100), st);
    approx(farUpper, rail.highHr * Math.exp(L), 1e-6,
      'logistic upper tail approaches highHr * exp(tailLog)');
    const eps = 1e-5;
    const slope = (combiner.tail(model, 'logistic', eps) - combiner.tail(model, 'logistic', 0)) / eps;
    approx(slope, 1, 1e-4, 'logistic tail has slope 1 at the edge');
  }

  // Bracket: integrate stepwise keep rates.
  {
    const st = { upper: 'bracket', lower: 'bracket', mode: 'multiply' };
    const tailAt = (d) => {
      const b = CFG.functions.bracket.brackets;
      return Math.min(d, b[0].width) * b[0].keep +
        Math.min(Math.max(d - b[0].width, 0), b[1].width) * b[1].keep +
        Math.max(d - b[0].width - b[1].width, 0) * b[2].keep;
    };
    for (const d of [0.2, 0.5, 1.0, 2.0]) {
      const expectedUpper = rail.highHr * Math.exp(tailAt(d));
      approx(combiner.applyRail(model, 'allCause', rail.highHr * Math.exp(d), st), expectedUpper, 1e-12,
        'bracket upper matches hand-computed piecewise value at d=' + d);
      const expectedLower = rail.lowHr * Math.exp(-tailAt(d));
      approx(combiner.applyRail(model, 'allCause', rail.lowHr * Math.exp(-d), st), expectedLower, 1e-12,
        'bracket lower matches hand-computed piecewise value at d=' + d);
    }
    const d = 0.5;
    approx(combiner.tail(model, 'bracket', d), 0.35 * 0.5 + 0.15 * 0.25, 1e-12,
      'bracket tail at d=0.5 is 0.2125');
  }

  // Monotonicity and compression outside the edge for every function.
  for (const fn of FNS) {
    const st = { upper: fn, lower: fn, mode: 'multiply' };
    const upp = [1.01, 1.2, 2, 10, 100].map((d) =>
      combiner.applyRail(model, 'allCause', rail.highHr * Math.exp(d), st));
    const low = [1.01, 1.2, 2, 10, 100].map((d) =>
      combiner.applyRail(model, 'allCause', rail.lowHr * Math.exp(-d), st));
    ok(upp.every((v, i) => i === 0 || v >= upp[i - 1]), fn + ' upper rail is nondecreasing');
    ok(low.every((v, i) => i === 0 || v <= low[i - 1]), fn + ' lower rail is nonincreasing');
    if (fn !== 'none') {
      ok(combiner.applyRail(model, 'allCause', rail.highHr * Math.exp(1), st) < rail.highHr * Math.exp(1),
        fn + ' compresses the upper tail');
      ok(combiner.applyRail(model, 'allCause', rail.lowHr * Math.exp(-1), st) > rail.lowHr * Math.exp(-1),
        fn + ' compresses the lower tail');
    }
  }
}

console.log('\n[4] Rails in the joint headline and life expectancy');
{
  const worst = withValues({
    smoking: 'current', cigarettesPerDay: 30, cardio: 0, alcohol: 30,
    weightKg: 130, heightCm: 165, fiber: 5, fruitVeg: 0, nuts: 0,
    fish: 'none', processedMeat: 14, ssb: 21,
    sleep: 4, steps: 0, sitting: 14, stress: 10, social: 0, pm25: 30, coffee: 0,
  });
  const healthy = withValues(baselines.defaultProfiles.healthy.values);
  const runner = withValues(baselines.defaultProfiles.runner.values);

  for (const [label, values] of [['worst', worst], ['healthy', healthy], ['runner', runner]]) {
    for (const fn of FNS) {
      const st = { upper: fn, lower: fn, mode: 'multiply' };
      const r = joint.evaluate(model, values, { baseline: us, combiner: st });
      for (const [outKey, out] of [['allCause', r.allCause], ['cancer', r.cancer], ['cvd', r.cvd]]) {
        approx(out.hr, combiner.applyRail(model, outKey, out.unrailedHr, st), 1e-12,
          label + '/' + fn + ' ' + outKey + ' central HR uses applyRail');
        approx(out.hrLow, combiner.applyRail(model, outKey, out.unrailedHrLow, st), 1e-12,
          label + '/' + fn + ' ' + outKey + ' lower bound uses applyRail');
        approx(out.hrHigh, combiner.applyRail(model, outKey, out.unrailedHrHigh, st), 1e-12,
          label + '/' + fn + ' ' + outKey + ' upper bound uses applyRail');
        ok(out.hrLow <= out.hr + 1e-12 && out.hr <= out.hrHigh + 1e-12,
          label + '/' + fn + ' ' + outKey + ' bounds still bracket the estimate');
      }
      ok(r.lifeExpectancy.low <= r.lifeExpectancy.estimate + 1e-12 &&
         r.lifeExpectancy.estimate <= r.lifeExpectancy.high + 1e-12,
        label + '/' + fn + ' expected-age range brackets the estimate');
      // Expected age comes from the railed combined all-cause hazard.
      const ref = score.evaluate(model, {
        ...defaults, age: values.age, sex: values.sex,
      }, { baseline: us });
      const manual = score.expectedFromHr(
        model, values,
        r.allCause.hr * ref.hr,
        r.allCause.hrLow * ref.hr,
        r.allCause.hrHigh * ref.hr,
        { baseline: us }
      );
      approx(r.lifeExpectancy.estimate, manual.expectedAge, 1e-12,
        label + '/' + fn + ' expected age matches score.expectedFromHr on railed HR');
      approx(r.lifeExpectancy.low, manual.expectedLow, 1e-12,
        label + '/' + fn + ' expected-age lower bound matches railed HR');
      approx(r.lifeExpectancy.high, manual.expectedHigh, 1e-12,
        label + '/' + fn + ' expected-age upper bound matches railed HR');
    }
  }

  // Changing the selected function moves extreme values but not interior ones.
  const extremeNone = joint.evaluate(model, worst, { baseline: us, combiner: { upper: 'none', lower: 'none', mode: 'multiply' } });
  const extremeSmooth = joint.evaluate(model, worst, { baseline: us, combiner: { upper: 'smooth', lower: 'smooth', mode: 'multiply' } });
  const extremeLogistic = joint.evaluate(model, worst, { baseline: us, combiner: { upper: 'logistic', lower: 'logistic', mode: 'multiply' } });
  ok(extremeSmooth.allCause.hr < extremeNone.allCause.hr && extremeLogistic.allCause.hr < extremeNone.allCause.hr,
    'upper tail choice changes the extreme all-cause headline');
  ok(extremeSmooth.lifeExpectancy.estimate > extremeNone.lifeExpectancy.estimate,
    'upper tail choice changes extreme expected age in the expected direction');
  ok(extremeSmooth.allCause.hr !== extremeLogistic.allCause.hr,
    'smooth vs logistic produce different extreme values');

  const healthyNone = joint.evaluate(model, healthy, { baseline: us, combiner: { upper: 'none', lower: 'none', mode: 'multiply' } });
  const healthySmooth = joint.evaluate(model, healthy, { baseline: us, combiner: { upper: 'smooth', lower: 'smooth', mode: 'multiply' } });
  ok(healthySmooth.allCause.hr > healthyNone.allCause.hr,
    'lower tail choice changes the extreme healthy all-cause headline');

  const inner = joint.evaluate(model, withValues({ sleep: 5 }), { baseline: us });
  for (const fn of FNS) {
    const r = joint.evaluate(model, withValues({ sleep: 5 }), { baseline: us, combiner: { upper: fn, lower: fn, mode: 'multiply' } });
    approx(r.allCause.hr, inner.allCause.hr, 1e-12,
      'function choice does not change an interior all-cause estimate (' + fn + ')');
  }
}

console.log('\n[5] Settings validation and persistence');
{
  ok(combiner.STORAGE_KEY === 'health.combiner', 'storage key is health.combiner');
  const d = combiner.defaultSettings(model);
  const invalid = combiner.sanitize(model, { upper: 'bogus', lower: 42, mode: 'nope', sleep: 4, weightKg: 200 });
  ok(invalid.upper === d.upper && invalid.lower === d.lower && invalid.mode === d.mode,
    'invalid function/mode names fall back to defaults');
  ok(Object.keys(invalid).sort().join(',') === 'lower,mode,upper',
    'sanitize drops any non-preference fields (never stores health inputs)');

  const valid = combiner.sanitize(model, { upper: 'logistic', lower: 'bracket', mode: 'multiply' });
  ok(valid.upper === 'logistic' && valid.lower === 'bracket' && valid.mode === 'multiply',
    'valid settings are preserved');

  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
  };
  const saved = combiner.saveSettings(model, { upper: 'logistic', lower: 'none', mode: 'multiply', calories: 2300 }, mockStorage);
  ok(saved.upper === 'logistic' && saved.lower === 'none', 'saveSettings returns sanitized settings');
  const raw = JSON.parse(store.get(combiner.STORAGE_KEY));
  ok(Object.keys(raw).sort().join(',') === 'lower,mode,upper',
    'only {upper, lower, mode} is persisted');
  const loaded = combiner.loadSettings(model, mockStorage);
  ok(loaded.upper === 'logistic' && loaded.lower === 'none' && loaded.mode === 'multiply',
    'loadSettings round-trips the preference');

  const badStorage = {
    getItem: () => '{not valid json',
    setItem: () => {},
  };
  const fallback = combiner.loadSettings(model, badStorage);
  ok(fallback.upper === d.upper && fallback.lower === d.lower && fallback.mode === d.mode,
    'malformed stored JSON falls back to defaults');

  const brokenStorage = {
    getItem: () => { throw new Error('blocked'); },
    setItem: () => { throw new Error('blocked'); },
  };
  const safeLoad = combiner.loadSettings(model, brokenStorage);
  const safeSave = combiner.saveSettings(model, valid, brokenStorage);
  ok(safeLoad.upper === d.upper && safeSave.upper === 'logistic',
    'storage exceptions are swallowed (privacy mode / file:// still works)');

  const modes = combiner.sanitize(model, { upper: 'bracket', lower: 'smooth', mode: 'domains' });
  ok(modes.mode === 'domains', 'domain mode is a valid persisted preference');
  combiner.saveSettings(model, modes, mockStorage);
  const loadedDomains = combiner.loadSettings(model, mockStorage);
  ok(loadedDomains.mode === 'domains', 'domain mode round-trips through storage');
  ok(loadedDomains.upper === 'bracket' && loadedDomains.lower === 'smooth',
    'function choices round-trip alongside domain mode');
}

console.log('\n[6] Domain grouping (mode = domains)');
{
  const baseRaw = engine.evaluateRaw(model, defaults);
  const baseMul = joint.evaluate(model, defaults, { baseline: us, combiner: { upper: 'smooth', lower: 'smooth', mode: 'multiply' } });
  const baseDom = joint.evaluate(model, defaults, { baseline: us, combiner: { upper: 'smooth', lower: 'smooth', mode: 'domains' } });
  for (const key of ['allCause', 'cancer', 'cvd']) {
    approx(baseDom[key].hr, 1, 1e-9, 'domain mode starting profile is 1.0× ' + key);
    approx(baseDom[key].hr, baseMul[key].hr, 1e-12, 'both modes agree at the starting profile for ' + key);
  }
  const defExtra = combiner.extraModifiers(model, baseRaw.contributions, baseRaw.contributions, { mode: 'domains' });
  for (const out of ['mortality', 'cancer', 'cvd']) {
    approx(defExtra[out].hr, 1, 1e-12, 'default domain extra is 1 for ' + out);
    approx(defExtra[out].logSe, 0, 1e-12, 'default domain uncertainty is 0 for ' + out);
    ok(defExtra[out].byDomain && Object.keys(defExtra[out].byDomain).length > 0,
      'domain output exposes byDomain for ' + out);
  }

  // Two overlapping activity extras worsened: multiply compounds, domains
  // takes the geometric mean across all effectful activity members (6 for
  // all-cause; gated-off grip/rhr count as neutral 1).
  const vals = withValues({ steps: 0, occupationalPA: 10 });
  const curRaw = engine.evaluateRaw(model, vals);
  const modsMul = combiner.extraModifiers(model, curRaw.contributions, baseRaw.contributions, { mode: 'multiply' });
  const modsDom = combiner.extraModifiers(model, curRaw.contributions, baseRaw.contributions, { mode: 'domains' });
  const activity = modsDom.mortality.byDomain.activity;
  ok(activity && activity.count === 6, 'activity domain all-cause denominator is 6 configured effectful members');
  const dSteps = modsDom.mortality.rows.find((r) => r.inputId === 'steps').hrDelta;
  const dOcc = modsDom.mortality.rows.find((r) => r.inputId === 'occupationalPA').hrDelta;
  ok(dSteps > 1 && dOcc > 1, 'both activity extras worsen all-cause in this scenario');
  approx(modsMul.mortality.hr, dSteps * dOcc, 1e-12,
    'multiply mode compounds the two activity extras');
  approx(activity.hr, Math.pow(dSteps * dOcc, 1 / 6), 1e-12,
    'domain mode equals the geometric mean across all six activity members');
  approx(modsDom.mortality.hr, activity.hr, 1e-12,
    'only the activity domain moves all-cause in this scenario');
  ok(modsDom.mortality.hr < modsMul.mortality.hr,
    'domain mode is strictly less extreme than multiply mode for two worsened activity extras');
  const jDom = joint.evaluate(model, vals, { baseline: us, combiner: { mode: 'domains' } });
  const jMul = joint.evaluate(model, vals, { baseline: us, combiner: { mode: 'multiply' } });
  ok(jDom.allCause.hr > 1 && jDom.allCause.hr < jMul.allCause.hr,
    'joint all-cause uses the domain average (less extreme than multiply)');
  ok(jDom.lifeExpectancy.estimate < baseDom.lifeExpectancy.estimate &&
     jDom.lifeExpectancy.estimate > jMul.lifeExpectancy.estimate,
    'expected age reflects the domain-averaged all-cause hazard');
  // SE of a domain = sqrt(sum(se^2))/n.
  const actRows = activity.rows;
  const expectedSe = Math.sqrt(actRows.reduce((s, r) => s + r.logSe * r.logSe, 0)) / activity.count;
  approx(activity.logSe, expectedSe, 1e-12, 'domain log-SE is sqrt(sum(se^2))/n');

  // Core inputs stay excluded in domains mode.
  for (const over of [
    { cardio: 300 },
    { heightCm: 175, weightKg: 95 },
    { smoking: 'current', cigarettesPerDay: 20 },
    { fiber: 35, alcohol: 0, ssb: 0, processedMeat: 0 },
  ]) {
    const r = joint.evaluate(model, withValues(over), { baseline: us, combiner: { mode: 'domains' } });
    for (const key of ['allCause', 'cancer', 'cvd']) {
      approx(r[key].extrasHr, 1, 1e-9, 'core-only change leaves domain extras at 1 (' + key + ')');
    }
  }

  // Gated-off measured inputs count as neutral and gate toggles alone must not
  // change the denominator/output.
  const gateA = joint.evaluate(model, defaults, { baseline: us, combiner: { mode: 'domains' } });
  const gateB = joint.evaluate(model, withValues({ gripOn: true, rhrOn: true }), { baseline: us, combiner: { mode: 'domains' } });
  approx(gateB.allCause.hr, gateA.allCause.hr, 1e-12,
    'enabling grip/RHR gates at their defaults does not move all-cause in domains mode');
  approx(gateB.cvd.hr, gateA.cvd.hr, 1e-12,
    'enabling grip/RHR gates at their defaults does not move CVD in domains mode');

  // Every non-core effectful input still moves its matching headline output
  // in domains mode, and does not move outputs it has no effect on.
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
        const alt = candidates.find((v) => v !== input.default);
        const testVals = { ...defaults, [input.id]: alt };
        if (input.gatedBy) testVals[input.gatedBy] = true;
        const r = joint.evaluate(model, testVals, { baseline: us, combiner: { mode: 'domains' } });
        approx(r[key].hr, baseDom[key].hr, 1e-12,
          input.id + ' leaves ' + key + ' unchanged in domains mode (no sourced effect)');
        continue;
      }
      let moved = false;
      for (const alt of candidates) {
        if (alt === input.default) continue;
        const testVals = { ...defaults, [input.id]: alt };
        if (input.gatedBy) testVals[input.gatedBy] = true;
        const r = joint.evaluate(model, testVals, { baseline: us, combiner: { mode: 'domains' } });
        if (Math.abs(r[key].hr / baseDom[key].hr - 1) > 1e-6) { moved = true; break; }
      }
      ok(moved, input.id + ' still moves combined ' + key + ' in domains mode');
    }
  }
}

if (failures) {
  console.error('\n' + failures + ' combiner test(s) failed.');
  process.exit(1);
}
console.log('\nAll combiner tests passed.');
