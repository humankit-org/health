/*
 * score.js — the headline model.
 *
 * The old engine multiplies marginal HRs. This module does something simpler
 * and better calibrated: it scores five factors (1–5 each), sums to the
 * Li 2018 expanded low-risk score (6–25), and maps that score to the
 * published life-expectancy-at-50 table (Li 2018 eFigure 8B).
 *
 * The score itself is a joint model: it never adds up 30 overlapping HRs.
 * The marginal effects remain available in engine.js for Explore/Stack.
 */
(function (root, factory) {
  const life = typeof module !== 'undefined' && module.exports
    ? require('./life.js')
    : root.HEALTH_LIFE;
  const score = factory(life);
  if (typeof module !== 'undefined' && module.exports) module.exports = score;
  root.HEALTH_SCORE = score;
})(typeof self !== 'undefined' ? self : globalThis, function (life) {
  'use strict';

  const MAX_FACTOR = 5;

  function clamp(x, lo, hi) {
    return Math.min(hi, Math.max(lo, x));
  }

  function computeBmi(values) {
    const m = values.heightCm / 100;
    if (!m || m <= 0) return null;
    return values.weightKg / (m * m);
  }

  function stepScore(steps, value) {
    for (const s of steps) {
      if (value <= s.max) return s;
    }
    return steps[steps.length - 1];
  }

  function optionScore(options, value) {
    if (options && options[value] !== undefined) return options[value];
    const keys = Object.keys(options || {});
    return keys.length ? options[keys[0]] : 0;
  }

  function dietScore(model, values) {
    const components = (model.score.diet && model.score.diet.components) || [];
    const parts = [];
    let sum = 0;
    for (const c of components) {
      const value = values[c.input];
      let points = 0;
      let detail = String(value);
      if (c.steps) {
        const step = stepScore(c.steps, value);
        points = step.score;
        detail = step.label || String(value);
      } else if (c.options) {
        points = optionScore(c.options, value);
        detail = String(value);
      }
      parts.push({ id: c.id, label: c.label, points, detail });
      sum += points;
    }
    const avg = components.length ? sum / components.length : 0;
    const score = clamp(Math.round(1 + 4 * avg), 1, MAX_FACTOR);
    return { score, avg, parts };
  }

  function smokingDoseCategory(model, perDay) {
    const dose = perDay === undefined || perDay === null ? 10 : perDay;
    const cats = model.score.smokingDose.categories;
    return cats.find((c) => dose <= c.max) || cats[cats.length - 1];
  }

  function factorScores(model, values) {
    const out = [];
    for (const factor of model.score.factors) {
      let points = 0;
      let detail = '';
      if (factor.kind === 'steps') {
        let value = values[factor.input];
        if (factor.input === 'bmi') value = computeBmi(values);
        if (value === null || value === undefined) value = 0;
        const step = stepScore(factor.steps, value);
        points = step.score;
        detail = step.label || (factor.input === 'bmi' ? 'BMI ' + value.toFixed(1) : String(value));
      } else if (factor.kind === 'options') {
        const raw = values[factor.input];
        if (factor.id === 'smoking' && raw === 'current') {
          const dose = smokingDoseCategory(model, values.cigarettesPerDay);
          points = dose.points;
          detail = 'current, ' + dose.label;
        } else {
          points = optionScore(factor.options, raw);
          detail = String(raw);
        }
      } else if (factor.kind === 'composite') {
        const d = dietScore(model, values);
        points = d.score;
        detail = d.parts.map((p) => p.label + ' ' + p.points).join(', ');
      }
      points = clamp(points, 1, MAX_FACTOR);
      out.push({
        id: factor.id,
        label: factor.label,
        score: points,
        max: MAX_FACTOR,
        detail,
      });
    }
    return out;
  }

  function totalScore(model, values) {
    const factors = factorScores(model, values);
    const raw = factors.reduce((s, f) => s + f.score, 0);
    return clamp(raw, model.score.minScore, model.score.maxScore);
  }

  // Normalised NHANES distribution, with cumulative midpoints. The midpoint
  // avoids saying "better than 56%" for the median category: score 16's own
  // band straddles the median, so its midpoint is ~50%.
  const _distCache = new WeakMap();
  function distribution(model) {
    if (_distCache.has(model)) return _distCache.get(model);
    const rows = model.score.distribution || [];
    const total = rows.reduce((s, r) => s + r.share, 0) || 1;
    let cum = 0;
    const out = rows.map((r) => {
      const share = (r.share / total) * 100;
      const before = cum;
      cum += share;
      return { score: r.score, share, cumBefore: before, cumAfter: cum, mid: before + share / 2 };
    });
    _distCache.set(model, out);
    return out;
  }

  function percentile(model, score) {
    const rows = distribution(model);
    if (!rows.length) return 50;
    if (score < rows[0].score) return 0;
    if (score >= rows[rows.length - 1].score) return 100;
    for (const r of rows) {
      if (r.score === score) return r.mid;
      if (score < r.score) return r.cumBefore;
    }
    return 100;
  }

  /*
   * Convert the published LE-at-50 table into a monotonic HR curve relative to
   * the median score. The HR is what lets us transport the score to other
   * countries and ages. The published LE table is the calibration anchor.
   */
  const _hrCache = new WeakMap();
  function hrTable(model) {
    if (_hrCache.has(model)) return _hrCache.get(model);
    const { minScore, maxScore, medianScore, leAt50, uncertaintyLogSe } = model.score;
    const xs = [];
    for (let s = minScore; s <= maxScore; s++) xs.push(s);
    const bySex = {};
    for (const sex of ['female', 'male']) {
      const raw = leAt50[sex];
      if (!raw || raw.length !== xs.length) throw new Error('score LE table missing for ' + sex);
      const smoothed = life.monotonic(raw);
      const medianIdx = medianScore - minScore;
      const baseMu0 = life.calibrateMu0(smoothed[medianIdx], 50);
      const rows = xs.map((score, i) => {
        const hr = score === medianScore
          ? 1
          : life.hrForTargetLe(baseMu0, 50, smoothed[i]);
        return { score, le: smoothed[i], hr };
      });
      bySex[sex] = rows;
    }
    // Unspecified = geometric mean of the two sex-specific HR curves.
    const unspecified = xs.map((score) => {
      const f = bySex.female.find((r) => r.score === score);
      const m = bySex.male.find((r) => r.score === score);
      return { score, hr: Math.sqrt(f.hr * m.hr), le: (f.le + m.le) / 2 };
    });
    bySex.unspecified = unspecified;
    const out = { xs, bySex, uncertaintyLogSe };
    _hrCache.set(model, out);
    return out;
  }

  function hrForScore(model, score, sex) {
    const t = hrTable(model);
    const key = sex === 'female' || sex === 'male' ? sex : 'unspecified';
    const rows = t.bySex[key];
    const xs = rows.map((r) => r.score);
    const hrs = rows.map((r) => r.hr);
    return life.interp(score, xs, hrs);
  }

  function baselineLe(baseline, sex) {
    const le = baseline.le || baseline;
    if (le[sex] !== undefined) return le[sex];
    if (le.total !== undefined) return le.total;
    if (le.male !== undefined && le.female !== undefined) return (le.male + le.female) / 2;
    throw new Error('baseline has no life expectancy for ' + sex);
  }

  function sexKey(sex) {
    return sex === 'female' || sex === 'male' ? sex : 'unspecified';
  }

  function smokingStatus(values) {
    if (values.smoking === 'current') return 'current';
    if (values.smoking === 'former') return 'past';
    return 'never';
  }

  function nonSmokingSubscore(factors) {
    return factors.reduce((s, f) => s + (f.id === 'smoking' ? 0 : f.score), 0);
  }

  function twoAxisCount(model, factors) {
    const t = model.score.twoAxis;
    const sub = nonSmokingSubscore(factors);
    return clamp((sub - t.minSubscore) / (t.maxSubscore - t.minSubscore) * 4, 0, 4);
  }

  function twoAxisLe50(model, factors, values, sex) {
    const t = model.score.twoAxis;
    const status = smokingStatus(values);
    const f = t.leAt50.female[status];
    const m = t.leAt50.male[status];
    const arr = sex === 'female' ? f : sex === 'male' ? m : f.map((v, i) => (v + m[i]) / 2);
    return life.interp(twoAxisCount(model, factors), [0, 1, 2, 3, 4], arr);
  }

  function referenceLe50(model, sex) {
    const idx = model.score.medianScore - model.score.minScore;
    const f = model.score.leAt50.female[idx];
    const m = model.score.leAt50.male[idx];
    return sex === 'female' ? f : sex === 'male' ? m : (f + m) / 2;
  }

  const _baseMuCache = new WeakMap();
  function baseMu0(model, sex) {
    if (!_baseMuCache.has(model)) _baseMuCache.set(model, {});
    const cache = _baseMuCache.get(model);
    if (cache[sex] === undefined) cache[sex] = life.calibrateMu0(referenceLe50(model, sex), 50);
    return cache[sex];
  }

  function hrForLe50(model, le50, sex) {
    const key = sexKey(sex);
    if (key === 'unspecified') {
      const f = hrForLe50(model, le50, 'female');
      const m = hrForLe50(model, le50, 'male');
      return Math.sqrt(f * m);
    }
    const ref = referenceLe50(model, key);
    if (Math.abs(le50 - ref) < 1e-9) return 1;
    return life.hrForTargetLe(baseMu0(model, key), 50, le50);
  }

  function evaluateFactors(model, values, factors, options) {
    const opts = options || {};
    const baseline = opts.baseline || { le: model.baseline.lifeExpectancy };
    const age = values.age === undefined ? 40 : values.age;
    const sex = sexKey(values.sex);
    const leBase = baselineLe(baseline, sex);
    const rawScore = factors.reduce((s, f) => s + f.score, 0);
    const score = clamp(rawScore, model.score.minScore, model.score.maxScore);
    const le50 = twoAxisLe50(model, factors, values, sex);
    const baseHr = hrForLe50(model, le50, sex);
    let smokingDoseMultiplier = 1;
    if (values.smoking === 'current') {
      const dose = smokingDoseCategory(model, values.cigarettesPerDay);
      smokingDoseMultiplier = dose.hr / model.score.smokingDose.averageHr;
    }
    const hr = baseHr * smokingDoseMultiplier;
    const se = model.score.uncertaintyLogSe || 0;
    const wide = life.widenHr(hr, se);
    // The score's HR curve is calibrated on US data. For other baselines we
    // keep the US age pattern and shift the whole curve by the country's LE-at-
    // birth gap. This avoids the Gompertz model distorting high-mortality
    // countries (where a survivor to 40 should not have a lower expected age
    // at death than LE at birth). Real UN life tables are the next step.
    const refLe = model.score.referenceLe || 79;
    const usRemaining = life.leWithHr(refLe, age, hr);
    const usBase = life.leWithHr(refLe, age, 1);
    const shift = leBase - refLe;
    const baseRemaining = usBase + shift;
    const remaining = baseRemaining + (usRemaining - usBase);
    const usLow = life.leWithHr(refLe, age, wide.high);
    const usHigh = life.leWithHr(refLe, age, wide.low);
    const remainingLow = baseRemaining + (usLow - usBase);
    const remainingHigh = baseRemaining + (usHigh - usBase);
    return {
      score, rawScore, minScore: model.score.minScore, maxScore: model.score.maxScore,
      medianScore: model.score.medianScore,
      percentile: percentile(model, score),
      factors,
      le50, twoAxisCount: twoAxisCount(model, factors), smokingStatus: smokingStatus(values),
      smokingDoseMultiplier,
      hr, hrLow: wide.low, hrHigh: wide.high,
      age, sex, baseline,
      baselineLe: leBase,
      remaining, baselineRemaining: baseRemaining,
      expectedAge: age + remaining,
      baselineExpectedAge: age + baseRemaining,
      delta: remaining - baseRemaining,
      expectedLow: age + remainingLow,
      expectedHigh: age + remainingHigh,
    };
  }

  function evaluate(model, values, options) {
    return evaluateFactors(model, values, factorScores(model, values), options);
  }

  /*
   * One-factor "what if" within the joint score: if this factor were maxed,
   * how many years would the model add? These are deliberately NOT additive.
   */
  function topLevers(model, values, options, n) {
    const opts = options || {};
    const current = evaluate(model, values, opts);
    const levers = [];
    for (const f of current.factors) {
      if (f.score >= MAX_FACTOR) continue;
      const modifiedFactors = current.factors.map((x) => x.id === f.id ? { ...x, score: MAX_FACTOR } : x);
      const modifiedValues = f.id === 'smoking' ? { ...values, smoking: 'never' } : values;
      const modified = evaluateFactors(model, modifiedValues, modifiedFactors, opts);
      const gain = modified.remaining - current.remaining;
      if (gain > 0.01) {
        levers.push({
          id: f.id, label: f.label, from: f.score, to: MAX_FACTOR,
          score: modified.score, gain,
        });
      }
    }
    levers.sort((a, b) => b.gain - a.gain);
    return typeof n === 'number' ? levers.slice(0, n) : levers;
  }

  return {
    computeBmi,
    stepScore,
    dietScore,
    factorScores,
    totalScore,
    distribution,
    percentile,
    hrTable,
    hrForScore,
    smokingStatus,
    smokingDoseCategory,
    nonSmokingSubscore,
    twoAxisCount,
    twoAxisLe50,
    referenceLe50,
    hrForLe50,
    evaluate,
    topLevers,
    MAX_FACTOR,
  };
});
