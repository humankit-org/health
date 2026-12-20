/*
 * combiner.js — combines the Li 2018 core with non-core marginal effects.
 *
 * Li 2018's joint model covers the five core factors (BMI, smoking, activity,
 * diet, alcohol). Every other input keeps its sourced marginal HR; this module
 * aggregates those effects per output relative to a reference profile (the
 * input defaults). Core inputs are excluded so nothing is counted twice.
 *
 * Pure math, no DOM. All thresholds and function parameters live in
 * factors.js (model.combiner); this file only evaluates them.
 */
(function (root, factory) {
  const combiner = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = combiner;
  root.HEALTH_COMBINER = combiner;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const OUTPUTS = ['mortality', 'cancer', 'cvd'];

  function widenBound(center, bound, w) {
    if (center <= 0 || bound <= 0) return bound;
    return Math.exp(Math.log(center) + (Math.log(bound) - Math.log(center)) * w);
  }

  // Published CI -> log-space SE, widened for thin evidence exactly like the
  // legacy marginal engine does. Returns 0 when bounds are absent/empty.
  function effectLogSe(model, record) {
    const widen = (model.constants && model.constants.uncertaintyWiden) || {};
    const w = widen[record.evidence] !== undefined ? widen[record.evidence] : 1;
    if (!(record.hr > 0 && record.hrLow > 0 && record.hrHigh > record.hrLow)) return 0;
    const lo = widenBound(record.hr, record.hrLow, w);
    const hi = widenBound(record.hr, record.hrHigh, w);
    return (Math.log(hi) - Math.log(lo)) / (2 * 1.96);
  }

  // Uncertainty of the ratio current/reference. Same step/value cancels exactly
  // (so the starting profile adds no extra spread); otherwise the two effect
  // CIs are combined in quadrature as a conservative approximation.
  function deltaLogSe(model, current, reference) {
    if (reference &&
        current.hr === reference.hr &&
        current.hrLow === reference.hrLow &&
        current.hrHigh === reference.hrHigh) return 0;
    const cur = effectLogSe(model, current);
    const ref = reference ? effectLogSe(model, reference) : 0;
    return Math.sqrt(cur * cur + ref * ref);
  }

  /*
   * Aggregate the non-core marginal effects for one evaluation.
   *
   * `contributions` is engine.evaluateRaw(current).contributions;
   * `referenceContributions` is the same for the reference profile (the input
   * defaults). Per output this returns { hr, logSe, rows } where hr is the
   * combined ratio vs the reference, logSe its log-space standard error, and
   * rows the non-core effects that entered the product. At the reference
   * profile every ratio is 1 and logSe is 0.
   */
  function extraModifiers(model, contributions, referenceContributions, opts) {
    const cfg = (model && model.combiner) || {};
    const core = new Set(cfg.coreInputs || []);
    const out = {};
    for (const output of OUTPUTS) {
      const currentRows = ((contributions && contributions[output]) || [])
        .filter((r) => r.hrDelta !== undefined && !core.has(r.inputId));
      const refRows = ((referenceContributions && referenceContributions[output]) || [])
        .filter((r) => r.hrDelta !== undefined && !core.has(r.inputId));
      const refById = new Map(refRows.map((r) => [r.inputId, r]));

      const rows = [];
      let logHr = 0;
      let variance = 0;
      for (const r of currentRows) {
        const ref = refById.get(r.inputId);
        const delta = ref ? r.hr / ref.hr : r.hrDelta;
        if (!(delta > 0)) continue;
        const se = deltaLogSe(model, r, ref);
        logHr += Math.log(delta);
        variance += se * se;
        rows.push({
          inputId: r.inputId,
          label: r.label,
          value: r.value,
          evidence: r.evidence,
          source: r.source,
          note: r.note,
          hrDelta: delta,
          logDelta: Math.log(delta),
          logSe: se,
        });
      }
      out[output] = { hr: Math.exp(logHr), logSe: Math.sqrt(variance), rows };
    }
    return out;
  }

  return {
    OUTPUTS,
    extraModifiers,
    effectLogSe,
    deltaLogSe,
  };
});
