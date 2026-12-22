/*
 * joint.js — the joint headline model.
 *
 * The marginal engine (engine.js) answers "what is this input associated
 * with?" It is deliberately isolated: those HRs overlap and must not be used
 * as the whole headline. This module owns the totals:
 *
 *   - all-cause / life expectancy: Li 2018 two-axis table (smoking status ×
 *     0–4 non-smoking factors) for the five core factors, applied to the
 *     selected WPP ex(age) curve.
 *   - cancer / CVD: Li 2018 Table 2 joint count-specific HRs (0–5 factors) for
 *     the same core factors.
 *   - Non-core inputs multiply their sourced marginal HR (vs the starting
 *     profile) on top of the Li core estimate; see combiner.js. Inputs without
 *     a sourced effect on an output do not move that output.
 *
 * Expected age is derived from the combined all-cause hazard, not Li alone.
 * The per-input marginals remain in engine.js for attribution chips and
 * contribution lists.
 *
 * 1.0× is the model's starting profile (the input defaults), not the
 * population median. That keeps the old UI's reset-to-1.0 behaviour. The
 * starting profile is healthier than the population average; label it
 * accordingly.
 */
(function (root, factory) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const score = isNode ? require('./score.js') : root.HEALTH_SCORE;
  const engine = isNode ? require('./engine.js') : root.HEALTH_ENGINE;
  const combiner = isNode ? require('./combiner.js') : root.HEALTH_COMBINER;
  const joint = factory(score, engine, combiner);
  if (isNode) module.exports = joint;
  root.HEALTH_JOINT = joint;
})(typeof self !== 'undefined' ? self : globalThis, function (score, engine, combiner) {
  'use strict';

  const CAUSES = ['cancer', 'cvd'];

  function defaults(model) {
    const out = {};
    for (const input of model.inputs) out[input.id] = input.default;
    return out;
  }

  function lowRiskCount(model, values) {
    const factors = score.factorScores(model, values);
    const min = (model.score.causeSpecific && model.score.causeSpecific.lowRisk)
      || { minScore: 4, smokingMinScore: 5 };
    let count = 0;
    const parts = factors.map((f) => {
      const threshold = f.id === 'smoking' ? min.smokingMinScore : min.minScore;
      const low = f.score >= threshold;
      if (low) count++;
      return { id: f.id, label: f.label, score: f.score, low };
    });
    return { count, parts, factors };
  }

  function causeRow(model, cause, count) {
    const table = model.score.causeSpecific[cause];
    if (!table) throw new Error('No joint cause table for ' + cause);
    return table[Math.max(0, Math.min(table.length - 1, count))];
  }

  function smokingCauseFactor(model, values, cause) {
    const input = model.inputs.find((i) => i.id === 'smoking');
    const effect = input && input.effects.find((e) => e.output === cause && e.type === 'byOption');
    if (!effect) return { hr: 1, hrLow: 1, hrHigh: 1 };
    const status = values.smoking || 'never';
    const entry = effect.byOption[status] || effect.byOption.never;
    let hr = entry.hr;
    let hrLow = entry.hrLow;
    let hrHigh = entry.hrHigh;
    if (status === 'current') {
      const dose = score.smokingDoseCategory(model, values.cigarettesPerDay);
      const avg = model.score.smokingDose.averageHr;
      hr *= dose.hr / avg;
      hrLow *= dose.hrLow / avg;
      hrHigh *= dose.hrHigh / avg;
    }
    return { hr, hrLow, hrHigh };
  }

  function smokingIsLowRisk(model, values) {
    const parts = lowRiskCount(model, values).parts;
    const part = parts.find((p) => p.id === 'smoking');
    return !!(part && part.low);
  }

  function causeEval(model, values, cause, referenceValues) {
    const current = lowRiskCount(model, values);
    const reference = lowRiskCount(model, referenceValues);
    // Li's Table 2 counts smoking as one of the five factors. To keep smoking
    // separate and dose-responsive (as in the all-cause model), count the
    // non-smoking factors and force smoking to "never" for the Li row, then
    // multiply by the smoking marginal relative to never.
    const currentNonSmoking = current.count - (smokingIsLowRisk(model, values) ? 1 : 0);
    const refNonSmoking = reference.count - (smokingIsLowRisk(model, referenceValues) ? 1 : 0);
    const row = causeRow(model, cause, Math.min(5, currentNonSmoking + 1));
    const ref = causeRow(model, cause, Math.min(5, refNonSmoking + 1));
    const smoke = smokingCauseFactor(model, values, cause);
    const refSmoke = smokingCauseFactor(model, referenceValues, cause);
    const smokeRatio = smoke.hr / refSmoke.hr;
    const smokeLowRatio = smoke.hrLow / refSmoke.hr;
    const smokeHighRatio = smoke.hrHigh / refSmoke.hr;
    const liHr = row.hr / ref.hr;
    const liHrLow = row.hrLow / ref.hr;
    const liHrHigh = row.hrHigh / ref.hr;
    return {
      hr: liHr * smokeRatio,
      hrLow: liHrLow * smokeLowRatio,
      hrHigh: liHrHigh * smokeHighRatio,
      rawHr: row.hr,
      rawHrLow: row.hrLow,
      rawHrHigh: row.hrHigh,
      count: current.count,
      referenceCount: reference.count,
      lowRisk: current.parts,
      table: model.score.causeSpecific[cause],
      smokingFactor: smoke.hr,
      liHrWithoutSmoking: liHr,
    };
  }

  // Combine one cause-specific Li HR with the matching non-core extras, then
  // apply that output's diminishing-returns rail. `extra` is a
  // combiner.extraModifiers result (normalised to the starting profile).
  function combineCause(model, cause, extra, output, settings) {
    const ex = extra[output];
    const ratioLow = ex.hr * Math.exp(-1.96 * ex.logSe);
    const ratioHigh = ex.hr * Math.exp(1.96 * ex.logSe);
    const unrailedHr = cause.hr * ex.hr;
    const unrailedHrLow = cause.hrLow * ratioLow;
    const unrailedHrHigh = cause.hrHigh * ratioHigh;
    return {
      ...cause,
      liHr: cause.hr,
      liHrLow: cause.hrLow,
      liHrHigh: cause.hrHigh,
      extrasHr: ex.hr,
      extrasHrLow: ratioLow,
      extrasHrHigh: ratioHigh,
      unrailedHr,
      unrailedHrLow,
      unrailedHrHigh,
      hr: combiner.applyRail(model, output, unrailedHr, settings),
      hrLow: combiner.applyRail(model, output, unrailedHrLow, settings),
      hrHigh: combiner.applyRail(model, output, unrailedHrHigh, settings),
    };
  }

  function noData(model, output) {
    const covered = new Set();
    for (const input of model.inputs) {
      for (const effect of input.effects) {
        if (effect.output === output) covered.add(input.id);
      }
    }
    return model.inputs
      .filter((i) => i.group !== 'you' && i.effects.length > 0 && !covered.has(i.id))
      .map((i) => i.label);
  }

  const _refCache = new WeakMap();

  function referenceEvaluation(model, referenceValues, baseline) {
    if (!_refCache.has(model)) _refCache.set(model, new Map());
    const cache = _refCache.get(model);
    const baseKey = baseline && baseline.id ? baseline.id : 'default';
    const key = baseKey + '|' + referenceValues.age + '|' + referenceValues.sex + '|' + referenceValues.weightKg;
    // A custom reference profile (opts.referenceValues) can change any input;
    // only cache the common case of the model defaults plus age/sex.
    const extra = Object.keys(referenceValues).filter((k) => {
      const input = model.inputs.find((i) => i.id === k);
      return input && referenceValues[k] !== input.default && !['age', 'sex'].includes(k);
    });
    const cacheKey = extra.length ? key + '|' + JSON.stringify(referenceValues) : key;
    if (cache.has(cacheKey)) return cache.get(cacheKey);
    const ref = score.evaluate(model, referenceValues, { baseline });
    const rawRef = engine.evaluateRaw(model, referenceValues);
    const out = { ref, rawRef };
    cache.set(cacheKey, out);
    return out;
  }

  function evaluate(model, values, options) {
    const opts = options || {};
    const baseline = opts.baseline || { le: model.baseline.lifeExpectancy };
    const settings = combiner.sanitize(model, opts.combiner || {});
    const referenceValues = {
      ...defaults(model),
      ...(opts.referenceValues || {}),
      age: values.age,
      sex: values.sex,
    };

    const all = score.evaluate(model, values, { baseline });
    const cachedRef = referenceEvaluation(model, referenceValues, baseline);
    const ref = cachedRef.ref;

    // Non-core marginal effects, normalised to the reference profile.
    const rawCurrent = engine.evaluateRaw(model, values);
    const rawRef = cachedRef.rawRef;
    const extra = combiner.extraModifiers(
      model, rawCurrent.contributions, rawRef.contributions, settings
    );

    const extraRatio = (output) => extra[output].hr;
    const extraLow = (output) =>
      extra[output].hr * Math.exp(-1.96 * extra[output].logSe);
    const extraHigh = (output) =>
      extra[output].hr * Math.exp(1.96 * extra[output].logSe);

    const liHr = all.hr / ref.hr;
    const liLow = all.hrLow / ref.hr;
    const liHigh = all.hrHigh / ref.hr;
    const unrailedHr = liHr * extraRatio('mortality');
    const unrailedHrLow = liLow * extraLow('mortality');
    const unrailedHrHigh = liHigh * extraHigh('mortality');
    const hr = combiner.applyRail(model, 'allCause', unrailedHr, settings);
    const hrLow = combiner.applyRail(model, 'allCause', unrailedHrLow, settings);
    const hrHigh = combiner.applyRail(model, 'allCause', unrailedHrHigh, settings);

    // Expected age uses the combined (Li core + extras, railed) all-cause
    // hazard on the absolute Li scale, not the starting-profile-normalised
    // gauge scale. Multiplying the normalised HR back by ref.hr preserves the
    // existing 85.3-year starting age and leaves the population baseline
    // untouched.
    const leHr = hr * ref.hr;
    const leHrLow = hrLow * ref.hr;
    const leHrHigh = hrHigh * ref.hr;
    const le = score.expectedFromHr(model, values, leHr, leHrLow, leHrHigh, { baseline });

    const cancer = combineCause(
      model, causeEval(model, values, 'cancer', referenceValues), extra, 'cancer', settings
    );
    const cvd = combineCause(
      model, causeEval(model, values, 'cvd', referenceValues), extra, 'cvd', settings
    );

    const extraAll = extraRatio('mortality');
    const extraAllLow = extraLow('mortality');
    const extraAllHigh = extraHigh('mortality');

    return {
      score: all.score,
      percentile: all.percentile,
      factors: all.factors,
      lowRiskCount: lowRiskCount(model, values).count,
      referenceCount: lowRiskCount(model, referenceValues).count,
      referenceLabel: 'starting profile',
      age: all.age,
      sex: all.sex,
      baseline,
      combiner: settings,
      allCause: {
        hr, hrLow, hrHigh,
        hrAvg: hr, hrAvgLow: hrLow, hrAvgHigh: hrHigh,
        unrailedHr, unrailedHrLow, unrailedHrHigh,
        liHr, liHrLow: liLow, liHrHigh: liHigh,
        extrasHr: extraAll, extrasHrLow: extraAllLow, extrasHrHigh: extraAllHigh,
        clamped: false,
        label: 'Li 2018 core × marginal extras',
      },
      mortality: {
        hr, hrLow, hrHigh,
        hrAvg: hr, hrAvgLow: hrLow, hrAvgHigh: hrHigh,
        unrailedHr, unrailedHrLow, unrailedHrHigh,
        liHr, liHrLow: liLow, liHrHigh: liHigh,
        extrasHr: extraAll, extrasHrLow: extraAllLow, extrasHrHigh: extraAllHigh,
        clamped: false,
        label: 'Li 2018 core × marginal extras',
      },
      cancer: {
        ...cancer,
        hrAvg: cancer.hr, hrAvgLow: cancer.hrLow, hrAvgHigh: cancer.hrHigh,
        clamped: false,
        noData: noData(model, 'cancer'),
        label: 'Li 2018 joint 5-factor model × marginal extras',
      },
      cvd: {
        ...cvd,
        hrAvg: cvd.hr, hrAvgLow: cvd.hrLow, hrAvgHigh: cvd.hrHigh,
        clamped: false,
        noData: noData(model, 'cvd'),
        label: 'Li 2018 joint 5-factor model × marginal extras',
      },
      lifeExpectancy: {
        baseline: le.baselineExpectedAge,
        estimate: le.expectedAge,
        low: le.expectedLow,
        high: le.expectedHigh,
        delta: le.delta,
        remaining: le.remaining,
        baselineRemaining: le.baselineRemaining,
        clamped: false,
      },
      smokingStatus: all.smokingStatus,
      twoAxisCount: all.twoAxisCount,
      smokingDoseMultiplier: all.smokingDoseMultiplier,
    };
  }

  /*
   * One-at-a-time counterfactual. Re-runs the joint model with a single input
   * changed. This is how "what would this slider do?" should be answered:
   * each answer is a separate what-if and is not additive with the others.
   */
  function counterfactual(model, values, changes, options) {
    const current = evaluate(model, values, options);
    const modified = evaluate(model, { ...values, ...changes }, options);
    const delta = (a, b) => b - a;
    return {
      current,
      modified,
      deltaHr: delta(current.allCause.hr, modified.allCause.hr),
      deltaHrPct: (modified.allCause.hr / current.allCause.hr - 1) * 100,
      deltaYears: delta(current.lifeExpectancy.estimate, modified.lifeExpectancy.estimate),
      deltaCancerHrPct: (modified.cancer.hr / current.cancer.hr - 1) * 100,
      deltaCvdHrPct: (modified.cvd.hr / current.cvd.hr - 1) * 100,
    };
  }

  return {
    defaults,
    lowRiskCount,
    causeRow,
    causeEval,
    evaluate,
    counterfactual,
  };
});
