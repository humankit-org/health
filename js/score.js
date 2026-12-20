/*
 * score.js — joint score, percentile, and two-axis life-expectancy math.
 *
 * The old engine multiplies marginal HRs. This module scores five factors
 * (1–5 each), sums to the Li 2018 expanded low-risk score (6–25), and maps
 * that score to the NHANES percentile. The headline life-expectancy estimate
 * uses the smoking-stratified two-axis table (Li 2018 eFigure 4), not the
 * product of 30 marginals.
 *
 * The marginal effects remain in engine.js for attribution chips and
 * contribution lists. joint.js combines this module with the cause-specific
 * count tables.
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

  // Piecewise-linear interpolation between x-sorted anchors. `key` selects the
  // value field ('score' for factors, 'points' for diet components).
  function anchorScore(anchors, x, key) {
    const k = key || 'score';
    if (!anchors || !anchors.length) return 0;
    if (x <= anchors[0].x) return anchors[0][k];
    for (let i = 0; i < anchors.length - 1; i++) {
      const a = anchors[i], b = anchors[i + 1];
      if (x <= b.x) {
        const t = (x - a.x) / (b.x - a.x);
        return a[k] + t * (b[k] - a[k]);
      }
    }
    return anchors[anchors.length - 1][k];
  }

  // Deurenberg 1991: body fat % -> BMI-equivalent, and the inverse. Used when
  // measured body fat supersedes height/weight in the joint model.
  function sexNumber(values) {
    return values.sex === 'female' ? 0 : values.sex === 'male' ? 1 : 0.5;
  }
  function bodyFatBmiEquivalent(values) {
    const age = values.age === undefined ? 40 : values.age;
    return (values.bodyFat + 5.4 + 10.8 * sexNumber(values) - 0.23 * age) / 1.20;
  }
  function bmiEquivalentToBodyFat(values, bmi) {
    const age = values.age === undefined ? 40 : values.age;
    return bmi * 1.20 - 5.4 - 10.8 * sexNumber(values) + 0.23 * age;
  }

  // VO2 max -> equivalent reported-activity minutes (Kodama 2009 per-MET HR
  // mapped onto Arem 2015's minute dose-response; anchored at VO2 max 33 =
  // 60 min/week). Approximation, calibrated so measured fitness feeds the same
  // Li 2018 activity factor without stacking with the cardio slider.
  function vo2maxEquivalentMinutes(model, values) {
    const eq = model.score.vo2maxEquivalence;
    if (!eq) return values.cardio || 0;
    const v = values.vo2max === undefined ? eq.kodama.ref : values.vo2max;
    const K = Math.pow(eq.kodama.hr, (v - eq.kodama.ref) / eq.kodama.per);
    const lnH = Math.log(K * eq.arem.refHr);
    const anchors = eq.arem.anchors;
    const last = anchors[anchors.length - 1];
    if (lnH >= Math.log(anchors[0].hr)) return 0;
    if (lnH <= Math.log(last.hr)) return last.x;
    for (let i = 0; i < anchors.length - 1; i++) {
      const a = anchors[i], b = anchors[i + 1];
      const la = Math.log(a.hr), lb = Math.log(b.hr);
      if (lnH >= lb) {
        const t = (lnH - la) / (lb - la);
        return a.x + t * (b.x - a.x);
      }
    }
    return last.x;
  }

  function vo2maxForMinutes(model, minutes) {
    const eq = model.score.vo2maxEquivalence;
    if (!eq) return null;
    const anchors = eq.arem.anchors;
    const first = anchors[0], last = anchors[anchors.length - 1];
    let lnH;
    if (minutes <= first.x) lnH = Math.log(first.hr);
    else if (minutes >= last.x) lnH = Math.log(last.hr);
    else {
      for (let i = 0; i < anchors.length - 1; i++) {
        const a = anchors[i], b = anchors[i + 1];
        if (minutes <= b.x) {
          const t = (minutes - a.x) / (b.x - a.x);
          const la = Math.log(a.hr), lb = Math.log(b.hr);
          lnH = la + t * (lb - la);
          break;
        }
      }
    }
    const K = Math.exp(lnH) / eq.arem.refHr;
    return eq.kodama.ref + eq.kodama.per * Math.log(K) / Math.log(eq.kodama.hr);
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
      if (c.anchors) {
        points = anchorScore(c.anchors, value, 'points');
      } else if (c.steps) {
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
    const score = clamp(1 + 4 * avg, 1, MAX_FACTOR);
    return { score, avg, parts };
  }

  function smokingDoseCategory(model, perDay) {
    const dose = perDay === undefined || perDay === null ? 10 : perDay;
    const cats = model.score.smokingDose.categories;
    return cats.find((c) => dose <= c.max) || cats[cats.length - 1];
  }

  // Published CI -> log-space standard error. Returns 0 when the row is the
  // reference (no width) or the bounds are unusable.
  function logSeFromBounds(central, low, high) {
    if (!(central > 0 && low > 0 && high > low)) return 0;
    return (Math.log(high) - Math.log(low)) / (2 * 1.96);
  }

  // Number of the five factors at or above the low-risk threshold. This is the
  // count that indexes Li 2018 Table 2 for the cause-specific and all-cause
  // ranges. It mirrors joint.lowRiskCount by design.
  function lowRiskFactorCount(model, factors) {
    const min = (model.score.causeSpecific && model.score.causeSpecific.lowRisk)
      || { minScore: 4, smokingMinScore: 5 };
    let count = 0;
    for (const f of factors) {
      const threshold = f.id === 'smoking' ? min.smokingMinScore : min.minScore;
      if (f.score >= threshold) count++;
    }
    return count;
  }

  // All-cause HR standard error: published count-row CI + smoking-dose CI (when
  // current) + the model-form term, combined in quadrature in log space.
  function allCauseLogSe(model, factors, values) {
    const cs = model.score.causeSpecific;
    let variance = Math.pow(model.score.allCauseModelLogSe || 0, 2);
    if (cs && Array.isArray(cs.allCause) && cs.allCause.length) {
      const count = lowRiskFactorCount(model, factors);
      const row = cs.allCause[Math.max(0, Math.min(cs.allCause.length - 1, count))];
      const rowSe = logSeFromBounds(row.hr, row.hrLow, row.hrHigh);
      variance += rowSe * rowSe;
    }
    if (values.smoking === 'current') {
      const dose = smokingDoseCategory(model, values.cigarettesPerDay);
      const doseSe = logSeFromBounds(dose.hr, dose.hrLow, dose.hrHigh);
      variance += doseSe * doseSe;
    }
    return Math.sqrt(variance);
  }

  function factorScores(model, values) {
    const out = [];
    for (const factor of model.score.factors) {
      let points = 0;
      let detail = '';
      if (factor.kind === 'steps') {
        if (factor.input === 'bmi') {
          const useBodyFat = values.bodyFatOn && typeof values.bodyFat === 'number';
          const bmiValue = useBodyFat ? bodyFatBmiEquivalent(values) : computeBmi(values);
          detail = useBodyFat
            ? 'body fat ' + values.bodyFat + '%'
            : 'BMI ' + (bmiValue === null ? '–' : bmiValue.toFixed(1));
          const v = bmiValue === null || bmiValue === undefined ? 0 : bmiValue;
          if (v < 18.5) points = 2;
          else points = factor.anchors ? anchorScore(factor.anchors, v) : 1;
        } else if (factor.input === 'cardio') {
          const useVo2 = values.vo2maxOn && typeof values.vo2max === 'number';
          const minutes = useVo2 ? vo2maxEquivalentMinutes(model, values) : values[factor.input];
          detail = useVo2
            ? 'VO2 max ' + values.vo2max + ' (~' + Math.round(minutes) + ' min/wk)'
            : minutes + ' min/wk';
          points = factor.anchors ? anchorScore(factor.anchors, minutes) : 1;
        } else if (factor.anchors) {
          const value = values[factor.input];
          points = anchorScore(factor.anchors, value);
          detail = String(value);
        } else {
          let value = values[factor.input];
          if (value === null || value === undefined) value = 0;
          const step = stepScore(factor.steps, value);
          points = step.score;
          detail = step.label || String(value);
        }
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
    return clamp(Math.round(raw), model.score.minScore, model.score.maxScore);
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

  function baselineLe(baseline, sex) {
    const le = baseline.le || baseline;
    if (le[sex] !== undefined) return le[sex];
    if (le.total !== undefined) return le.total;
    if (le.male !== undefined && le.female !== undefined) return (le.male + le.female) / 2;
    throw new Error('baseline has no life expectancy for ' + sex);
  }

  function exForSex(baseline, sex) {
    if (!baseline || !baseline.ex) return null;
    if (sex === 'female' || sex === 'male') return baseline.ex[sex] || null;
    const m = baseline.ex.male;
    const f = baseline.ex.female;
    if (!m || !f) return null;
    const avg = m.map((v, i) => (v + f[i]) / 2);
    const target = baseline.le && baseline.le.total !== undefined ? baseline.le.total : avg[0];
    const shift = target - avg[0];
    return avg.map((v) => v + shift);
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
    const ref = model.score.referenceLe50;
    return sex === 'female' ? ref.female : sex === 'male' ? ref.male : (ref.female + ref.male) / 2;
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

  /*
   * Expected-age estimates from a hazard ratio (and its CI bounds), using the
   * selected baseline's ex(age) curve when available. Used by score.evaluate
   * for the Li-only HR, and by joint.evaluate for the combined core + extras
   * (and railed) HR.
   */
  function expectedFromHr(model, values, hr, hrLow, hrHigh, options) {
    const opts = options || {};
    const baseline = opts.baseline || { le: model.baseline.lifeExpectancy };
    const age = values.age === undefined ? 40 : values.age;
    const sex = sexKey(values.sex);
    const exTable = exForSex(baseline, sex);
    const leBase = exTable ? exTable[0] : baselineLe(baseline, sex);
    // If the baseline has a real WPP ex(age) curve, anchor the Gompertz model
    // to the baseline remaining LE at the user's age and apply the HR from
    // there. Otherwise fall back to the old US-curve-plus-country-shift model.
    let baseRemaining, remaining, remainingLow, remainingHigh;
    if (exTable) {
      baseRemaining = life.interpolateEx(exTable, age);
      remaining = life.leWithHrFromEx(exTable, age, hr);
      remainingLow = life.leWithHrFromEx(exTable, age, hrHigh);
      remainingHigh = life.leWithHrFromEx(exTable, age, hrLow);
    } else {
      const refLe = model.score.referenceLe || 79;
      const usRemaining = life.leWithHr(refLe, age, hr);
      const usBase = life.leWithHr(refLe, age, 1);
      const shift = leBase - refLe;
      baseRemaining = usBase + shift;
      remaining = baseRemaining + (usRemaining - usBase);
      const usLow = life.leWithHr(refLe, age, hrHigh);
      const usHigh = life.leWithHr(refLe, age, hrLow);
      remainingLow = baseRemaining + (usLow - usBase);
      remainingHigh = baseRemaining + (usHigh - usBase);
    }
    return {
      ex: exTable,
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

  function evaluateFactors(model, values, factors, options) {
    const opts = options || {};
    const baseline = opts.baseline || { le: model.baseline.lifeExpectancy };
    const rawScore = factors.reduce((s, f) => s + f.score, 0);
    const score = clamp(rawScore, model.score.minScore, model.score.maxScore);
    const sex = sexKey(values.sex);
    const le50 = twoAxisLe50(model, factors, values, sex);
    const baseHr = hrForLe50(model, le50, sex);
    let smokingDoseMultiplier = 1;
    if (values.smoking === 'current') {
      const dose = smokingDoseCategory(model, values.cigarettesPerDay);
      smokingDoseMultiplier = dose.hr / model.score.smokingDose.averageHr;
    }
    const hr = baseHr * smokingDoseMultiplier;
    const se = allCauseLogSe(model, factors, values);
    const wide = life.widenHr(hr, se);
    const le = expectedFromHr(model, values, hr, wide.low, wide.high, { baseline });
    return {
      score, rawScore, minScore: model.score.minScore, maxScore: model.score.maxScore,
      medianScore: model.score.medianScore,
      percentile: percentile(model, Math.round(score)),
      factors,
      le50, twoAxisCount: twoAxisCount(model, factors), smokingStatus: smokingStatus(values),
      smokingDoseMultiplier,
      hr, hrLow: wide.low, hrHigh: wide.high,
      ...le,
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
    anchorScore,
    bodyFatBmiEquivalent,
    bmiEquivalentToBodyFat,
    vo2maxEquivalentMinutes,
    vo2maxForMinutes,
    dietScore,
    factorScores,
    totalScore,
    distribution,
    percentile,
    smokingStatus,
    smokingDoseCategory,
    nonSmokingSubscore,
    twoAxisCount,
    twoAxisLe50,
    referenceLe50,
    hrForLe50,
    expectedFromHr,
    evaluate,
    topLevers,
    MAX_FACTOR,
  };
});
