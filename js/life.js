/*
 * life.js — small Gompertz life-table model.
 *
 * Why this exists: the old engine translated an HR into years with a single
 * Gompertz shortcut. The redesign needs age-aware estimates: "expected age at
 * death" and "years remaining" from the user's current age. This module is
 * pure math, dependency-free, and node-testable.
 *
 * Model: force of mortality mu(x) = mu0 * exp(beta * x), beta = ln2 / MRRT.
 * Survival S(x) = exp(-(mu0/beta) * (exp(beta*x) - 1)).
 * A hazard ratio scales mu(x) from the current age onward:
 *   S(a+t)/S(a) = exp(-hr * (Lambda(a+t) - Lambda(a))).
 *
 * This is an approximation, not an actuarial life table. It is calibrated to a
 * population's life expectancy at birth; the site labels it as approximate.
 */
(function (root, factory) {
  const life = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = life;
  root.HEALTH_LIFE = life;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const MAX_AGE = 120;
  const STEP = 0.25;
  // Must match the age-group starts in js/life-tables.js.
  const EX_AGES = [0, 1, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100];

  function betaFor(mrrtYears) {
    return Math.LN2 / (mrrtYears || 7);
  }

  // Lambda(x) = integral_0^x mu(t) dt.
  function lambda(mu0, age, beta) {
    return (mu0 / beta) * (Math.exp(beta * age) - 1);
  }

  function survival(mu0, age, beta) {
    return Math.exp(-lambda(mu0, age, beta));
  }

  /*
   * Remaining life expectancy at `age`, with an optional hazard ratio applied
   * from `age` onward. Midpoint integration in 0.25-year steps. At age 120 the
   * integrand is effectively zero.
   */
  function remainingLe(mu0, age, opts) {
    const o = opts || {};
    const beta = betaFor(o.mrrtYears);
    const hr = o.hr === undefined ? 1 : o.hr;
    const maxAge = o.maxAge || MAX_AGE;
    if (age >= maxAge) return 0;
    const lamAge = lambda(mu0, age, beta);
    let total = 0;
    for (let t = STEP / 2; t < maxAge - age; t += STEP) {
      const lam = lambda(mu0, age + t, beta);
      total += Math.exp(-hr * (lam - lamAge)) * STEP;
    }
    return total;
  }

  /*
   * Find mu0 so that remaining life expectancy at `age` equals targetLe.
   * Remaining LE is monotonically decreasing in mu0.
   */
  function calibrateMu0(targetLe, age, opts) {
    const o = opts || {};
    const a = age || 0;
    let lo = 1e-12;
    let hi = 1;
    for (let i = 0; i < 120; i++) {
      const mid = (lo + hi) / 2;
      if (remainingLe(mid, a, o) > targetLe) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }

  /*
   * Find the hazard ratio that turns a baseline model (calibrated to baseMu0)
   * into a target remaining LE at `age`. Used to turn the published score
   * LE-at-50 table into an HR curve.
   */
  function hrForTargetLe(baseMu0, age, targetLe, opts) {
    const o = opts || {};
    let lo = 0.02;
    let hi = 20;
    for (let i = 0; i < 120; i++) {
      const mid = (lo + hi) / 2;
      if (remainingLe(baseMu0, age, { ...o, hr: mid }) > targetLe) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }

  /*
   * Life expectancy at `age` for a population with life expectancy
   * `baselineLe` at birth, with a hazard ratio applied from `age` onward.
   */
  function leWithHr(baselineLe, age, hr, opts) {
    const o = opts || {};
    const mu0 = calibrateMu0(baselineLe, 0, o);
    return remainingLe(mu0, age || 0, { ...o, hr: hr === undefined ? 1 : hr });
  }

  function expectedAge(baselineLe, age, hr, opts) {
    return (age || 0) + leWithHr(baselineLe, age, hr, opts);
  }

  function interpolateEx(ex, age) {
    if (!ex || !ex.length) return null;
    return interp(age, EX_AGES, ex);
  }

  /*
   * Use a real ex(age) baseline and a Gompertz relative shape: calibrate the
   * Gompertz model to the baseline remaining LE at the user's age, then apply
   * the hazard ratio from that age onward. This keeps the real age-specific
   * baseline while avoiding a full qx table.
   */
  function leWithHrFromEx(ex, age, hr, opts) {
    const target = interpolateEx(ex, age);
    if (target === null) return null;
    const mu0 = calibrateMu0(target, age, opts);
    return remainingLe(mu0, age, { ...(opts || {}), hr: hr === undefined ? 1 : hr });
  }

  // Pool-adjacent-violators: non-decreasing fit, used to smooth the published
  // LE-at-50 table (some source labels are non-monotonic).
  function monotonic(values) {
    const blocks = values.map((v) => ({ sum: v, n: 1 }));
    let i = 0;
    while (i < blocks.length - 1) {
      if (blocks[i].sum / blocks[i].n > blocks[i + 1].sum / blocks[i + 1].n) {
        blocks[i].sum += blocks[i + 1].sum;
        blocks[i].n += blocks[i + 1].n;
        blocks.splice(i + 1, 1);
        if (i > 0) i--;
      } else {
        i++;
      }
    }
    const out = [];
    for (const b of blocks) {
      const avg = b.sum / b.n;
      for (let j = 0; j < b.n; j++) out.push(avg);
    }
    return out;
  }

  function interp(x, xs, ys) {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
    for (let i = 1; i < xs.length; i++) {
      if (x <= xs[i]) {
        const t = (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
        return ys[i - 1] + t * (ys[i] - ys[i - 1]);
      }
    }
    return ys[ys.length - 1];
  }

  function widenHr(hr, logSe) {
    const se = logSe === undefined ? 0 : logSe;
    return {
      low: hr * Math.exp(-1.96 * se),
      high: hr * Math.exp(1.96 * se),
    };
  }

  return {
    MAX_AGE,
    EX_AGES,
    betaFor,
    lambda,
    survival,
    remainingLe,
    calibrateMu0,
    hrForTargetLe,
    leWithHr,
    expectedAge,
    interpolateEx,
    leWithHrFromEx,
    monotonic,
    interp,
    widenHr,
  };
});
