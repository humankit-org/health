/*
 * joint.js — the joint headline model.
 *
 * The marginal engine (engine.js) answers "what is this input associated
 * with?" It is deliberately isolated: those HRs overlap and must not be
 * multiplied into a total. This module owns the totals:
 *
 *   - all-cause / life expectancy: Li 2018 two-axis table (smoking status ×
 *     0–4 non-smoking factors), applied to the selected WPP ex(age) curve.
 *   - cancer / CVD: Li 2018 Table 2 joint count-specific HRs (0–5 factors).
 *
 * Both are published joint models. No clamp is applied. The per-input
 * marginals remain in engine.js for attribution chips and contribution lists.
 *
 * 1.0× is the model's starting profile (the input defaults), not the
 * population median. That keeps the old UI's reset-to-1.0 behaviour. The
 * starting profile is healthier than the population average; label it
 * accordingly.
 */
(function (root, factory) {
  const score = typeof module !== 'undefined' && module.exports
    ? require('./score.js')
    : root.HEALTH_SCORE;
  const joint = factory(score);
  if (typeof module !== 'undefined' && module.exports) module.exports = joint;
  root.HEALTH_JOINT = joint;
})(typeof self !== 'undefined' ? self : globalThis, function (score) {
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

  function causeEval(model, values, cause, referenceValues) {
    const current = lowRiskCount(model, values);
    const reference = lowRiskCount(model, referenceValues);
    const row = causeRow(model, cause, current.count);
    const ref = causeRow(model, cause, reference.count);
    return {
      hr: row.hr / ref.hr,
      hrLow: row.hrLow / ref.hr,
      hrHigh: row.hrHigh / ref.hr,
      rawHr: row.hr,
      rawHrLow: row.hrLow,
      rawHrHigh: row.hrHigh,
      count: current.count,
      referenceCount: reference.count,
      lowRisk: current.parts,
      table: model.score.causeSpecific[cause],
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

  function evaluate(model, values, options) {
    const opts = options || {};
    const baseline = opts.baseline || { le: model.baseline.lifeExpectancy };
    const referenceValues = {
      ...defaults(model),
      ...(opts.referenceValues || {}),
      age: values.age,
      sex: values.sex,
    };

    const all = score.evaluate(model, values, { baseline });
    const ref = score.evaluate(model, referenceValues, { baseline });
    const hr = all.hr / ref.hr;
    const hrLow = all.hrLow / ref.hr;
    const hrHigh = all.hrHigh / ref.hr;

    const cancer = causeEval(model, values, 'cancer', referenceValues);
    const cvd = causeEval(model, values, 'cvd', referenceValues);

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
      allCause: {
        hr, hrLow, hrHigh,
        hrAvg: hr, hrAvgLow: hrLow, hrAvgHigh: hrHigh,
        clamped: false,
        label: 'Li 2018 joint model',
      },
      mortality: {
        hr, hrLow, hrHigh,
        hrAvg: hr, hrAvgLow: hrLow, hrAvgHigh: hrHigh,
        clamped: false,
        label: 'Li 2018 joint model',
      },
      cancer: {
        ...cancer,
        hrAvg: cancer.hr, hrAvgLow: cancer.hrLow, hrAvgHigh: cancer.hrHigh,
        clamped: false,
        noData: noData(model, 'cancer'),
        label: 'Li 2018 joint 5-factor model',
      },
      cvd: {
        ...cvd,
        hrAvg: cvd.hr, hrAvgLow: cvd.hrLow, hrAvgHigh: cvd.hrHigh,
        clamped: false,
        noData: noData(model, 'cvd'),
        label: 'Li 2018 joint 5-factor model',
      },
      lifeExpectancy: {
        baseline: all.baselineExpectedAge,
        estimate: all.expectedAge,
        low: all.expectedLow,
        high: all.expectedHigh,
        delta: all.delta,
        remaining: all.remaining,
        baselineRemaining: all.baselineRemaining,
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
