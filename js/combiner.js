/*
 * combiner.js — combines the Li 2018 core with non-core marginal effects.
 *
 * Li 2018's joint model covers the five core factors (BMI, smoking, activity,
 * diet, alcohol). Every other input keeps its sourced marginal HR; this module
 * aggregates those effects per output relative to a reference profile (the
 * input defaults). Core inputs are excluded so nothing is counted twice.
 *
 * It also owns the configurable diminishing-returns rails and the tiny model
 * preference persisted in localStorage. Only {upper, lower, mode} is stored;
 * health inputs never enter this module or storage.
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
  const STORAGE_KEY = 'health.combiner';
  const RAIL_KEYS = { mortality: 'allCause', allCause: 'allCause', cancer: 'cancer', cvd: 'cvd' };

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
   *
   * In `domains` mode each output also has `byDomain`: domain members are
   * averaged in log space (geometric mean) within a domain, then domains are
   * multiplied. The denominator is the number of configured domain members
   * with a sourced effect for that output, so defaults and gated-off members
   * contribute a neutral 1 and gate toggles cannot change the denominator.
   */
  function extraModifiers(model, contributions, referenceContributions, opts) {
    const cfg = (model && model.combiner) || {};
    const core = new Set(cfg.coreInputs || []);
    const settings = sanitize(model, opts || {});
    const domainsCfg = cfg.domains || {};

    // Which configured domain (if any) owns each input, and which outputs
    // each input can affect at all.
    const domainByInput = new Map();
    for (const [domainKey, ids] of Object.entries(domainsCfg)) {
      for (const id of (ids || [])) {
        if (!domainByInput.has(id)) domainByInput.set(id, domainKey);
      }
    }
    const inputOutputs = new Map();
    for (const input of ((model && model.inputs) || [])) {
      const set = new Set();
      for (const effect of (input.effects || [])) {
        if (OUTPUTS.includes(effect.output)) set.add(effect.output);
      }
      inputOutputs.set(input.id, set);
    }

    const out = {};
    for (const output of OUTPUTS) {
      const currentRows = ((contributions && contributions[output]) || [])
        .filter((r) => r.hrDelta !== undefined && !core.has(r.inputId));
      const refRows = ((referenceContributions && referenceContributions[output]) || [])
        .filter((r) => r.hrDelta !== undefined && !core.has(r.inputId));
      const refById = new Map(refRows.map((r) => [r.inputId, r]));

      const rowInfos = [];
      for (const r of currentRows) {
        const ref = refById.get(r.inputId);
        const delta = ref ? r.hr / ref.hr : r.hrDelta;
        if (!(delta > 0)) continue;
        const se = deltaLogSe(model, r, ref);
        rowInfos.push({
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

      if (settings.mode !== 'domains') {
        let logHr = 0;
        let variance = 0;
        for (const info of rowInfos) {
          logHr += info.logDelta;
          variance += info.logSe * info.logSe;
        }
        out[output] = {
          hr: Math.exp(logHr),
          logSe: Math.sqrt(variance),
          rows: rowInfos,
          mode: 'multiply',
        };
        continue;
      }

      const byId = new Map(rowInfos.map((info) => [info.inputId, info]));
      const byDomain = {};
      const assigned = new Set();
      let logHr = 0;
      let variance = 0;

      for (const [domainKey, ids] of Object.entries(domainsCfg)) {
        const members = (ids || []).filter((id) =>
          !core.has(id) && inputOutputs.get(id) && inputOutputs.get(id).has(output)
        );
        if (!members.length) continue;
        const n = members.length;
        const domainRows = [];
        let sumLog = 0;
        let sumVar = 0;
        for (const id of members) {
          assigned.add(id);
          const info = byId.get(id);
          if (!info) continue; // gated off / absent: neutral 1
          domainRows.push({ ...info, domain: domainKey });
          sumLog += info.logDelta;
          sumVar += info.logSe * info.logSe;
        }
        const avgLog = sumLog / n;
        const avgSe = Math.sqrt(sumVar) / n;
        byDomain[domainKey] = {
          key: domainKey,
          hr: Math.exp(avgLog),
          logHr: avgLog,
          logSe: avgSe,
          count: n,
          rows: domainRows,
        };
        logHr += avgLog;
        variance += avgSe * avgSe;
      }

      // Any active extra not listed in a configured domain keeps its own
      // single-input domain (geometric mean of one = its own effect).
      for (const info of rowInfos) {
        if (assigned.has(info.inputId)) continue;
        const key = domainByInput.get(info.inputId) || info.inputId;
        const avgSe = info.logSe;
        byDomain[key] = {
          key,
          hr: info.hrDelta,
          logHr: info.logDelta,
          logSe: avgSe,
          count: 1,
          rows: [{ ...info, domain: key }],
          fallback: !domainByInput.has(info.inputId),
        };
        logHr += info.logDelta;
        variance += avgSe * avgSe;
      }

      out[output] = {
        hr: Math.exp(logHr),
        logSe: Math.sqrt(variance),
        rows: rowInfos,
        byDomain,
        mode: 'domains',
      };
    }
    return out;
  }

  // -------------------------------------------------------------- settings

  function defaultSettings(model) {
    const cfg = (model && model.combiner) || {};
    const fns = Object.keys(cfg.functions || {});
    const modes = (Array.isArray(cfg.modes) && cfg.modes.length) ? cfg.modes : ['multiply'];
    const d = cfg.defaults || {};
    const fallbackFn = fns.includes('smooth') ? 'smooth' : (fns.includes('none') ? 'none' : fns[0]);
    return {
      upper: fns.includes(d.upper) ? d.upper : fallbackFn,
      lower: fns.includes(d.lower) ? d.lower : fallbackFn,
      mode: modes.includes(d.mode) ? d.mode : modes[0],
    };
  }

  function sanitize(model, input) {
    const cfg = (model && model.combiner) || {};
    const d = defaultSettings(model);
    const src = input && typeof input === 'object' ? input : {};
    const fns = Object.keys(cfg.functions || {});
    const modes = (Array.isArray(cfg.modes) && cfg.modes.length) ? cfg.modes : ['multiply'];
    const pickFn = (value, fallback) => (fns.includes(value) ? value : fallback);
    const mode = modes.includes(src.mode) ? src.mode : d.mode;
    return {
      upper: pickFn(src.upper, d.upper),
      lower: pickFn(src.lower, d.lower),
      mode,
    };
  }

  function getStorage(storage) {
    if (storage) return storage;
    try {
      if (typeof globalThis !== 'undefined' && globalThis.localStorage) return globalThis.localStorage;
    } catch (e) { /* file:// or privacy mode */ }
    return null;
  }

  function loadSettings(model, storage) {
    const store = getStorage(storage);
    if (!store) return defaultSettings(model);
    try {
      const raw = store.getItem(STORAGE_KEY);
      if (!raw) return defaultSettings(model);
      return sanitize(model, JSON.parse(raw));
    } catch (e) {
      return defaultSettings(model);
    }
  }

  function saveSettings(model, input, storage) {
    const clean = sanitize(model, input);
    const store = getStorage(storage);
    if (store) {
      try { store.setItem(STORAGE_KEY, JSON.stringify(clean)); } catch (e) { /* ignore */ }
    }
    return clean;
  }

  // ---------------------------------------------------------------- rails

  /*
   * Tail compression for a log-distance d beyond an edge. All four functions
   * are continuous, nondecreasing, and equal 0 at d = 0. `none` is identity
   * (no diminishing returns). Parameters live in model.combiner.functions.
   */
  function tail(model, name, d) {
    if (!(d > 0)) return 0;
    const cfg = (model && model.combiner) || {};
    const params = (cfg.functions && cfg.functions[name]) || {};
    if (name === 'none') return d;
    if (name === 'smooth') {
      const L = Number(params.tailLog);
      if (!(L > 0)) return d;
      return L * (1 - Math.exp(-d / L));
    }
    if (name === 'logistic') {
      const L = Number(params.tailLog);
      if (!(L > 0)) return d;
      const k = params.k !== undefined ? Number(params.k) : L / 2;
      if (!(k > 0)) return d;
      return L * (2 / (1 + Math.exp(-d / k)) - 1);
    }
    if (name === 'bracket') {
      const brackets = Array.isArray(params.brackets) ? params.brackets : [];
      if (!brackets.length) return d;
      let remaining = d;
      let sum = 0;
      for (let i = 0; i < brackets.length; i++) {
        if (remaining <= 0) break;
        const b = brackets[i] || {};
        const width = b.width === undefined ? Infinity : Number(b.width);
        const keep = Number(b.keep);
        if (!Number.isFinite(keep)) continue;
        const take = Number.isFinite(width) ? Math.min(remaining, Math.max(0, width)) : remaining;
        sum += take * keep;
        remaining -= take;
        // If a config ends with a finite bracket, extend its rate so the tail
        // still grows rather than flattening to a hard cap.
        if (i === brackets.length - 1 && remaining > 0) {
          sum += remaining * keep;
          remaining = 0;
        }
      }
      return sum;
    }
    return d;
  }

  /*
   * Apply the configured rail for one output (`mortality`/`allCause`,
   * `cancer`, `cvd`) to a hazard ratio. Identity inside [lowHr, highHr].
   * Applied to central estimates and both CI bounds; all tail functions are
   * nondecreasing, so bound ordering is preserved.
   */
  function applyRail(model, output, hr, settings) {
    if (!(hr > 0)) return hr;
    const cfg = (model && model.combiner) || {};
    const key = RAIL_KEYS[output] || output;
    const rail = cfg.rails && cfg.rails[key];
    if (!rail) return hr;
    const st = sanitize(model, settings);
    if (rail.highHr > 0 && hr > rail.highHr) {
      const d = Math.log(hr) - Math.log(rail.highHr);
      return Math.exp(Math.log(rail.highHr) + tail(model, st.upper, d));
    }
    if (rail.lowHr > 0 && hr < rail.lowHr) {
      const d = Math.log(rail.lowHr) - Math.log(hr);
      return Math.exp(Math.log(rail.lowHr) - tail(model, st.lower, d));
    }
    return hr;
  }

  return {
    OUTPUTS,
    STORAGE_KEY,
    extraModifiers,
    effectLogSe,
    deltaLogSe,
    defaultSettings,
    sanitize,
    loadSettings,
    saveSettings,
    tail,
    applyRail,
  };
});
