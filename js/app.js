/*
 * app.js — DOM rendering and wiring. All computation lives in engine.js;
 * all numbers live in factors.js. This file only draws them.
 *
 * Privacy: state is held in a plain in-memory object. Nothing is persisted,
 * logged, or transmitted. There is no analytics in this project.
 */

(function () {
  'use strict';

  const model = globalThis.HEALTH_MODEL;
  const engine = globalThis.HEALTH_ENGINE;
  const joint = globalThis.HEALTH_JOINT;
  const baselines = globalThis.HEALTH_BASELINES;
  const state = engine.defaults(model);
  state.baselineId = 'us';
  const refs = engine.sourceIndex(model); // shared citation numbering (sources.html uses the same)
  let lastHeadline = null;

  function currentBaseline() {
    if (!baselines) return { le: model.baseline.lifeExpectancy };
    return baselines.populations.find((p) => p.id === state.baselineId) || baselines.populations[0];
  }

  const GROUPS = [
    { id: 'you', title: 'About you' },
    { id: 'movement', title: 'Movement' },
    { id: 'diet', title: 'Diet' },
    { id: 'substances', title: 'Substances' },
    { id: 'mind', title: 'Recovery & mind' },
    { id: 'extras', title: 'Extras' },
    { id: 'environment', title: 'Environment' },
    { id: 'advanced', title: 'Advanced — if you\'ve measured these' },
  ];

  const EVIDENCE_TITLE = {
    high: 'High confidence: large, consistent meta-analyses / pooled cohorts (still mostly observational).',
    moderate: 'Moderate confidence: meta-analytic but heterogeneous, small trials, or approximate conversions.',
    low: 'Low confidence: single cohorts, cross-sectional or indirect evidence. Directionally suggestive only.',
  };

  // ------------------------------------------------------------- rendering

  function el(html) {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }

  function renderInputs() {
    const host = document.getElementById('inputs');
    for (const group of GROUPS) {
      const primary = model.inputs.filter((i) => i.group === group.id && !i.extra);
      const extra = model.inputs.filter((i) => i.group === group.id && i.extra);
      if (!primary.length && !extra.length) continue;
      const section = el(`<section class="group"><h2>${group.title}</h2></section>`);
      if (group.id === 'diet') {
        section.appendChild(el('<p class="joint-band" id="band-diet"></p>'));
      }
      for (const input of primary) section.appendChild(renderInput(input));
      if (extra.length) {
        const details = el(`<details class="advanced-toggle">
        <summary>More inputs</summary>`);
        for (const input of extra) details.appendChild(renderInput(input));
        section.appendChild(details);
      }
      if (group.id === 'you') {
        const bmi = el('<div class="bmi-readout" id="bmi-readout" aria-live="polite"></div>');
        section.appendChild(bmi);
        section.appendChild(el('<p class="joint-band" id="band-bmi"></p>'));
      }
      host.appendChild(section);
    }
  }

  function renderInput(input) {
    const card = el(`<div class="input" id="card-${input.id}"></div>`);
    if (input.gatedBy) card.classList.add('gated');
    card.dataset.gate = input.gatedBy || '';
    if (input.dependsOn) {
      card.classList.add('dependent');
      card.dataset.dependsInput = input.dependsOn.input;
      card.dataset.dependsValue = input.dependsOn.value;
    }
    let control = '';
    if (input.kind === 'slider') {
      control = `
        <div class="input-head">
          <label for="in-${input.id}">${input.label}</label>
          <output class="input-value" id="val-${input.id}"></output>
        </div>
        <input type="range" id="in-${input.id}" data-id="${input.id}"
               min="${input.min}" max="${input.max}" step="${input.step}" value="${input.default}"
               aria-describedby="hint-${input.id}">`;
    } else if (input.kind === 'segmented') {
      const opts = input.options.map((o) => `
        <label class="seg-option">
          <input type="radio" name="in-${input.id}" data-id="${input.id}" value="${o.value}"
                 ${o.value === input.default ? 'checked' : ''}>
          <span>${o.label}</span>
        </label>`).join('');
      control = `
        <div class="input-head"><span class="input-label">${input.label}</span></div>
        <div class="segmented" role="radiogroup" aria-label="${input.label}">${opts}</div>`;
    } else if (input.kind === 'toggle') {
      control = `
        <div class="input-head toggle-head">
          <label for="in-${input.id}">${input.label}</label>
          <label class="switch">
            <input type="checkbox" id="in-${input.id}" data-id="${input.id}" ${input.default ? 'checked' : ''}>
            <span class="switch-track" aria-hidden="true"></span>
          </label>
        </div>`;
    }
    card.innerHTML = `${control}
      <p class="input-hint" id="hint-${input.id}">${input.hint || ''}</p>
      <p class="joint-band" id="band-${input.id}"></p>
      <div class="chips" id="chips-${input.id}"></div>`;
    return card;
  }

  function baselineOptions() {
    if (!baselines) return '<option value="us">United States</option>';
    return baselines.populations.map((p) =>
      `<option value="${p.id}" ${p.id === state.baselineId ? 'selected' : ''}>${p.label}</option>`
    ).join('');
  }

  function renderOutputs() {
    const host = document.getElementById('outputs');
    host.innerHTML = `
      <div class="baseline-row">
        <label for="baseline-select">Population baseline</label>
        <select id="baseline-select">${baselineOptions()}</select>
        <span class="baseline-note">UN WPP 2024 age tables; World Bank 2024 life expectancy at birth.</span>
      </div>
      <div class="output-tiles">
      <div class="output-card" id="out-lifeExpectancy">
        <h3>Expected age at death</h3>
        <div class="output-main">
          <div class="output-highlight">
            <div class="le-big"><output id="le-estimate">–</output><span class="le-unit">years</span></div>
          </div>
          <div class="output-info">
            <div class="le-delta" id="le-delta"></div>
            <div class="le-range" id="le-range"></div>
            <div class="percentile-badge">
              <span class="percentile-label">Habit percentile</span>
              <strong class="percentile-value" id="percentile-value">–</strong>
              <span class="percentile-note">of US adults (NHANES 2013–14)</span>
            </div>
          </div>
        </div>
        <details><summary>More</summary><p class="output-blurb"></p><p class="le-method">Expected age at death uses the selected country's UN WPP 2024 age-specific life table and the Li 2018 joint model's relative hazard. The old model used US life expectancy at birth and a Gompertz approximation; that is retired. The hazard gauge compares to the model's starting profile, while the life-expectancy baseline is the selected population's average — they are different references. These are population-level associations, not individual predictions.</p></details>
      </div>
      <hr class="output-divider">
      <div class="output-card" id="out-mortality">
        <h3>All-cause mortality hazard</h3>
        <div class="mort-top">
          <div class="output-highlight">
            <div class="hr-big"><output id="hr-estimate">–</output><span class="hr-unit">× starting profile</span></div>
          </div>
          <div class="mort-right">
            <div class="hr-sub" id="hr-sub"></div>
            <div class="gauge" id="hr-gauge" role="img" aria-label="Mortality hazard gauge">
              <div class="gauge-band" id="hr-band"></div>
              <div class="gauge-marker" id="hr-marker"></div>
              <div class="gauge-ref" title="Starting profile = 1.0"></div>
            </div>
            <div class="gauge-scale"><span>0.2×</span><span>1.0×</span><span>6.0×</span></div>
          </div>
        </div>
        <details><summary>Isolated input associations</summary><ul class="contrib" id="contrib-mortality"></ul><p class="ci-note">These are single-input deltas vs the model's starting profile. They overlap and are not multiplied into the joint headline. Ranges combine 95% CI, widened where evidence is thin.</p></details>
        <p class="joint-note">Headline: Li 2018 joint model (smoking × four non-smoking factors). No clamp — extreme profiles can move beyond the old 4.0× ceiling when the published table does. Hazard ratio, not absolute risk. Gauge reference = starting profile; the population baseline is separate.</p>
        <details class="lever-details"><summary>Concrete what-ifs (one at a time)</summary><ul class="lever-list" id="lever-list"></ul><p class="ci-note">Each row changes one input and re-runs the joint model. These are not additive.</p></details>
      </div>
      <div class="output-row split">
      <div class="output-card" id="out-cancer">
        <h3>Cancer mortality hazard</h3>
        <div class="hr-big"><output id="cancer-estimate">–</output><span class="hr-unit">× starting profile</span></div>
        <div class="hr-sub" id="cancer-sub"></div>
        <div class="gauge" id="cancer-gauge" role="img" aria-label="Cancer mortality hazard gauge">
          <div class="gauge-band" id="cancer-band"></div>
          <div class="gauge-marker" id="cancer-marker"></div>
          <div class="gauge-ref" title="Starting profile = 1.0"></div>
        </div>
        <div class="gauge-scale"><span>0.2×</span><span>1.0×</span><span>6.0×</span></div>
        <details><summary>Isolated input associations</summary><ul class="contrib" id="contrib-cancer"></ul><p class="ci-note">These are single-input deltas vs the model's starting profile, not the joint total. Ranges combine 95% CI, widened where evidence is thin.</p><p class="output-blurb"></p><p class="coverage-note" id="cancer-coverage"></p></details>
        <p class="joint-note" id="cancer-note">Headline: Li 2018 joint 5-factor model. Smoking is one of the five factors, not a separate axis.</p>
      </div>
      <div class="output-card" id="out-cvd">
        <h3>Cardiovascular mortality hazard</h3>
        <div class="hr-big"><output id="cvd-estimate">–</output><span class="hr-unit">× starting profile</span></div>
        <div class="hr-sub" id="cvd-sub"></div>
        <div class="gauge" id="cvd-gauge" role="img" aria-label="Cardiovascular mortality hazard gauge">
          <div class="gauge-band" id="cvd-band"></div>
          <div class="gauge-marker" id="cvd-marker"></div>
          <div class="gauge-ref" title="Starting profile = 1.0"></div>
        </div>
        <div class="gauge-scale"><span>0.2×</span><span>1.0×</span><span>6.0×</span></div>
        <details><summary>Isolated input associations</summary><ul class="contrib" id="contrib-cvd"></ul><p class="ci-note">These are single-input deltas vs the model's starting profile, not the joint total. Ranges combine 95% CI, widened where evidence is thin.</p><p class="output-blurb"></p><p class="coverage-note" id="cvd-coverage"></p></details>
        <p class="joint-note" id="cvd-note">Headline: Li 2018 joint 5-factor model. Smoking is one of the five factors, not a separate axis.</p>
      </div>
      </div>
      <hr class="output-divider">
      <div class="output-row split">
      <div class="output-card" id="out-cognition">
        <h3>Cognitive function</h3>
        <div class="band-meter" id="meter-cognition" role="img">
          <div class="band-ref" title="Average"></div>
          <div class="band-marker" id="marker-cognition"></div>
        </div>
        <div class="band-label" id="band-cognition">–</div>
        <p class="qual-text" style="margin-top:0.01cm;">qualitative estimate, generally thin evidence</p>
        <details><summary>More</summary><p class="output-blurb"></p><ul class="contrib" id="contrib-cognition"></ul></details>
      </div>
      <div class="output-card" id="out-happiness">
        <h3>Happiness / wellbeing</h3>
        <div class="band-meter" id="meter-happiness" role="img">
          <div class="band-ref" title="Average"></div>
          <div class="band-marker" id="marker-happiness"></div>
        </div>
        <div class="band-label" id="band-happiness">–</div>
        <p class="qual-text" style="margin-top:0.01cm;">qualitative estimate, generally thin evidence</p>
        <details><summary>More</summary><p class="output-blurb"></p><ul class="contrib" id="contrib-happiness"></ul></details>
      </div>
      </div>
      </div>
      <hr class="output-divider">
      <div class="output-card findings-card" id="out-findings">
        <h3>More findings</h3>
        <ul class="findings" id="findings-list"></ul>
      </div>`;
    for (const output of model.outputs) {
      const card = host.querySelector('#out-' + output.id);
      const blurb = card && card.querySelector('.output-blurb');
      if (blurb) blurb.textContent = output.blurb;
    }
    host.querySelectorAll('.ev').forEach((badge) => {
      badge.title = EVIDENCE_TITLE[badge.dataset.ev];
    });
  }

  // ------------------------------------------------------------- formatting

  function fmtSigned(x, digits = 1) {
    return (x > 0 ? '+' : x < 0 ? '−' : '±') + Math.abs(x).toFixed(digits);
  }

  function fmtPctFromHr(hr) {
    const pct = Math.round((1 - hr) * 100);
    if (pct > 0) return '−' + pct + '%';
    if (pct < 0) return '+' + Math.abs(pct) + '%';
    return '±0%';
  }

  function fmtPctValue(pct) {
    const r = Math.round(pct);
    if (r > 0) return '+' + r + '%';
    if (r < 0) return '−' + Math.abs(r) + '%';
    return '±0%';
  }

  function refLink(sourceKeys) {
    const keys = Array.isArray(sourceKeys) ? sourceKeys : [sourceKeys];
    return keys.map((key) => {
      const n = refs[key];
      return `<a class="chip-ref" href="sources.html#ref-${n}">[${n}]</a>`;
    }).join(' ');
  }

  // ------------------------------------------------------------- updating

  function announceResult() {
    const host = document.getElementById('result-status');
    if (!host || !lastHeadline) return;
    const h = lastHeadline;
    host.textContent = `Expected age at death ${h.lifeExpectancy.estimate.toFixed(1)} years. ` +
      `All-cause hazard ${h.allCause.hr.toFixed(2)} times the starting profile. ` +
      `Cancer ${h.cancer.hr.toFixed(2)} times; CVD ${h.cvd.hr.toFixed(2)} times. ` +
      `Habit percentile ${Math.round(h.percentile)} percent of US adults.`;
  }

  function update() {
    const marginal = engine.evaluate(model, state);
    const headline = joint.evaluate(model, state, { baseline: currentBaseline() });
    lastHeadline = headline;

    updateInputReadouts(marginal);
    updateChips(marginal);
    updateJointBands(headline);
    updateLifeExpectancy(headline);
    updateMortality(headline);
    updateCancer(headline);
    updateCvd(headline);
    updatePercentile(headline);
    updateLevers();
    updateBand('cognition', marginal.scores.cognition);
    updateBand('happiness', marginal.scores.happiness);
    updateContrib('mortality', marginal.contributions.mortality, 'hr', 'all-cause');
    updateContrib('cancer', marginal.contributions.cancer, 'hr', 'cancer');
    updateContrib('cvd', marginal.contributions.cvd, 'hr', 'CVD');
    updateContrib('cognition', marginal.contributions.cognition, 'points');
    updateContrib('happiness', marginal.contributions.happiness, 'points');
    updateFindings(marginal.findings);
    updateGates();
  }

  // Dim advanced inputs whose enabling toggle is off; hide conditional inputs
  // (e.g. cigarettes/day) when their parent option does not match.
  function updateGates() {
    document.querySelectorAll('.input.gated').forEach((card) => {
      const gate = card.dataset.gate;
      const open = !!state[gate];
      card.classList.toggle('gate-closed', !open);
      const slider = card.querySelector('input[type="range"]');
      if (slider) slider.disabled = !open;
    });
    document.querySelectorAll('.input.dependent').forEach((card) => {
      const open = state[card.dataset.dependsInput] === card.dataset.dependsValue;
      card.style.display = open ? '' : 'none';
      const slider = card.querySelector('input[type="range"]');
      if (slider) slider.disabled = !open;
    });
  }

  function updateFindings(findings) {
    const host = document.getElementById('findings-list');
    if (!findings.length) {
      host.innerHTML = '<li class="findings-empty">Nothing yet — findings appear here as your inputs match sourced effects.</li>';
      return;
    }
    const ICON = { good: '↓', bad: '↑', neutral: '↔' };
    host.innerHTML = findings.map((f) => `
      <li class="finding ${f.dir}">
        <span class="finding-icon" aria-hidden="true">${ICON[f.dir] || '±'}</span>
        <span class="finding-text">${f.text}</span>
        <span class="finding-meta">${f.input} ${refLink(f.source)}</span>
      </li>`).join('');
  }

  function updateInputReadouts(result) {
    for (const input of model.inputs) {
      if (input.kind !== 'slider') continue;
      const out = document.getElementById('val-' + input.id);
      if (out) out.textContent = `${result.values[input.id]} ${input.unit}`;
    }
    const bmi = document.getElementById('bmi-readout');
    if (bmi && result.bmi) {
      const contrib = result.contributions.mortality.find((c) => c.inputId === 'bmi');
      bmi.innerHTML = contrib
        ? `→ BMI ${result.bmi.toFixed(1)} (isolated mortality ${fmtPctFromHr(contrib.hr)} ${refLink(contrib.source)})`
        : `→ BMI ${result.bmi.toFixed(1)} (not used — measured body fat % supplied instead)`;
    }
  }

  function updateChips(result) {
    for (const input of model.inputs) {
      const host = document.getElementById('chips-' + input.id);
      if (!host) continue;
      const mine = result.contributions.mortality
        .concat(result.contributions.cancer, result.contributions.cvd, result.contributions.cognition, result.contributions.happiness)
        .filter((c) => c.inputId === input.id);
      const chips = [];
      for (const c of mine) {
        if (c.hr !== undefined && Math.abs(c.hr - 1) > 0.005) {
          const which = result.contributions.cancer.includes(c) ? 'cancer' : result.contributions.cvd.includes(c) ? 'CVD' : 'all-cause';
          chips.push(`<span class="chip ${c.hr < 1 ? 'good' : 'bad'}" title="${c.note}">${which} ${fmtPctFromHr(c.hr)} ${refLink(c.source)}</span>`);
        }
        if (c.points !== undefined && Math.abs(c.points) > 0.001) {
          const out = result.contributions.cognition.includes(c) ? 'cognition' : 'happiness';
          chips.push(`<span class="chip ${c.points > 0 ? 'good' : 'bad'}" title="${c.note}">${out} ${fmtSigned(c.points)} ${refLink(c.source)}</span>`);
        }
      }
      host.innerHTML = chips.join('');
    }
  }

  // Show the 1–5 band the joint headline actually uses for each core factor.
  // This is metadata, not another risk estimate: it makes the step functions
  // visible without adding a second score to the UI.
  function updateJointBands(result) {
    const byId = {};
    for (const f of result.factors || []) byId[f.id] = f;
    const text = (f) => {
      if (!f) return '';
      const detail = f.id === 'diet' ? 'composite diet score' : f.detail;
      const step = f.id === 'bmi' ? ' (one step)' : '';
      return `Headline factor ${f.score}/5 · ${detail}${step}`;
    };
    const note = 'The 1–5 factor score the joint headline uses. It is not a second risk estimate.';
    const bmiNote = 'The joint headline treats each BMI band as one step; within-band changes (e.g. 30 vs 34.9) do not move it.';
    const bmi = document.getElementById('band-bmi');
    if (bmi) { bmi.textContent = text(byId.bmi); bmi.title = bmiNote; }
    const diet = document.getElementById('band-diet');
    if (diet) { diet.textContent = text(byId.diet); diet.title = note; }
    for (const [factorId, inputId] of Object.entries({ activity: 'cardio', alcohol: 'alcohol', smoking: 'smoking' })) {
      const host = document.getElementById('band-' + inputId);
      if (host) { host.textContent = text(byId[factorId]); host.title = note; }
    }
  }

  function updateLifeExpectancy(result) {
    const le = result.lifeExpectancy;
    document.getElementById('le-estimate').textContent = le.estimate.toFixed(1);
    const delta = le.delta;
    document.getElementById('le-delta').innerHTML =
      `${fmtSigned(delta)} years vs. population baseline ${le.baseline.toFixed(1)}`;
    document.getElementById('le-range').textContent =
      `≈ ${le.remaining.toFixed(1)} more years from age ${result.age} · range ${le.low.toFixed(1)}–${le.high.toFixed(1)}`;
  }

  function updatePercentile(result) {
    const value = document.getElementById('percentile-value');
    if (!value) return;
    value.textContent = `${Math.round(result.percentile)}%`;
  }

  function updateLevers() {
    const host = document.getElementById('lever-list');
    if (!host) return;
    const bmi = engine.computeBmi(state);
    const candidates = [];
    const add = (label, changes) => {
      const cf = joint.counterfactual(model, state, changes, { baseline: currentBaseline() });
      if (cf.deltaYears > 0.05) candidates.push({ label, ...cf });
    };

    if (state.smoking === 'current') add('Smoking current → never', { smoking: 'never' });
    else if (state.smoking === 'former') add('Smoking former → never', { smoking: 'never' });
    if (state.cardio < 300) add(`Cardio ${state.cardio} → 300 min/week`, { cardio: 300 });
    if (bmi && bmi > 25) {
      const target = Math.round(24 * Math.pow(state.heightCm / 100, 2));
      if (target < state.weightKg) add(`BMI ${bmi.toFixed(1)} → 24.0 (${state.weightKg} → ${target} kg)`, { weightKg: target });
    }
    if (state.alcohol > 7) add(`Alcohol ${state.alcohol} → 0 drinks/week`, { alcohol: 0 });
    if (state.fiber < 30) add(`Fiber ${state.fiber} → 30 g/day`, { fiber: 30 });
    if (state.fruitVeg < 5) add(`Fruit & veg ${state.fruitVeg} → 5 servings/day`, { fruitVeg: 5 });
    if (state.nuts < 20) add(`Nuts ${state.nuts} → 20 g/day`, { nuts: 20 });
    if (state.processedMeat > 0.5) add(`Processed meat ${state.processedMeat} → 0.5/week`, { processedMeat: 0.5 });
    if (state.ssb > 1) add(`Sugary drinks ${state.ssb} → 1/week`, { ssb: 1 });

    candidates.sort((a, b) => b.deltaYears - a.deltaYears);
    const top = candidates.slice(0, 3);
    host.innerHTML = top.length
      ? top.map((c) => `<li><span class="lever-change">${c.label}</span><span class="lever-effect">${fmtPctValue(c.deltaHrPct)} all-cause · ${fmtSigned(c.deltaYears)} y ${refLink(['li2018'])}</span></li>`).join('')
      : '<li class="contrib-empty">Already at the model\'s core targets.</li>';
  }

  // Log-scale gauge updater shared by the mortality and cancer cards.
  function updateHrCard(ids, hrAvg, hrAvgLow, hrAvgHigh, subText) {
    document.getElementById(ids.estimate).textContent = hrAvg.toFixed(2);
    document.getElementById(ids.sub).textContent = subText;
    const lo = Math.log(0.2), hi = Math.log(6.0);
    const pos = (x) => Math.min(100, Math.max(0, ((Math.log(x) - lo) / (hi - lo)) * 100));
    document.querySelector('#' + ids.gauge + ' .gauge-ref').style.left = pos(1) + '%';
    document.getElementById(ids.marker).style.left = pos(hrAvg) + '%';
    const band = document.getElementById(ids.band);
    band.style.left = pos(hrAvgLow) + '%';
    band.style.width = pos(hrAvgHigh) - pos(hrAvgLow) + '%';
    document.getElementById(ids.gauge).setAttribute('aria-label',
      `Hazard ratio ${hrAvg.toFixed(2)} vs starting profile, range ${hrAvgLow.toFixed(2)} to ${hrAvgHigh.toFixed(2)}`);
  }

  function updateMortality(result) {
    const m = result.mortality;
    updateHrCard(
      { estimate: 'hr-estimate', sub: 'hr-sub', gauge: 'hr-gauge', marker: 'hr-marker', band: 'hr-band' },
      m.hrAvg, m.hrAvgLow, m.hrAvgHigh,
      `${fmtPctFromHr(m.hrAvg)} vs starting profile · plausible range ${m.hrAvgLow.toFixed(2)}–${m.hrAvgHigh.toFixed(2)}`
    );
  }

  function updateCancer(result) {
    const c = result.cancer;
    updateHrCard(
      { estimate: 'cancer-estimate', sub: 'cancer-sub', gauge: 'cancer-gauge', marker: 'cancer-marker', band: 'cancer-band' },
      c.hrAvg, c.hrAvgLow, c.hrAvgHigh,
      `${fmtPctFromHr(c.hrAvg)} vs starting profile · range ${c.hrAvgLow.toFixed(2)}–${c.hrAvgHigh.toFixed(2)}`
    );
    updateCauseNote('cancer-note', result);
    const cancerCoverage = document.getElementById('cancer-coverage');
    if (cancerCoverage) cancerCoverage.style.display = 'none';
  }

  function updateCvd(result) {
    const c = result.cvd;
    updateHrCard(
      { estimate: 'cvd-estimate', sub: 'cvd-sub', gauge: 'cvd-gauge', marker: 'cvd-marker', band: 'cvd-band' },
      c.hrAvg, c.hrAvgLow, c.hrAvgHigh,
      `${fmtPctFromHr(c.hrAvg)} vs starting profile · range ${c.hrAvgLow.toFixed(2)}–${c.hrAvgHigh.toFixed(2)}`
    );
    updateCauseNote('cvd-note', result);
    const cvdCoverage = document.getElementById('cvd-coverage');
    if (cvdCoverage) cvdCoverage.style.display = 'none';
  }

  // Li's cause-specific count table folds smoking into the five factors, so a
  // current smoker can look better on cancer/CVD than on the all-cause card.
  // Say so instead of adjusting the published table.
  function updateCauseNote(id, result) {
    const host = document.getElementById(id);
    if (!host) return;
    const base = 'Headline: Li 2018 joint 5-factor model. No clamp. Smoking is one of the five factors, not a separate axis.';
    host.textContent = result.smokingStatus === 'current'
      ? base + ' Current smoking may be understated here; the all-cause and life-expectancy cards treat smoking separately.'
      : base;
  }

  function updateBand(id, score) {
    // Map points vs the starting profile (-3..+3) to marker position. Marker
    // width = engine-computed fuzz: wider when contributing evidence is shakier.
    const p = Math.min(3, Math.max(-3, score.relPoints));
    const pct = ((p + 3) / 6) * 100;
    const fuzz = ((score.fuzz || 0.5) / 6) * 100;
    const marker = document.getElementById('marker-' + id);
    marker.style.left = `calc(${pct}% - ${fuzz}%)`;
    marker.style.width = fuzz * 2 + '%';
    document.getElementById('band-' + id).textContent =
      `${score.label}`;
    document.getElementById('meter-' + id).setAttribute('aria-label', score.label);
  }

  function updateContrib(outputId, contribs, field, label) {
    const host = document.getElementById('contrib-' + outputId);
    const nonzero = contribs
      .filter((c) => field === 'hr' ? Math.abs(c.hrDelta - 1) > 0.005 : Math.abs(c.pointsDelta) > 0.001)
      .sort((a, b) => field === 'hr'
        ? Math.abs(Math.log(b.hrDelta)) - Math.abs(Math.log(a.hrDelta))
        : Math.abs(b.pointsDelta) - Math.abs(a.pointsDelta));
    if (!nonzero.length) {
      host.innerHTML = '<li class="contrib-empty">Nothing pushing this yet — move some sliders.</li>';
      return;
    }
    host.innerHTML = nonzero.map((c) => {
      const effect = field === 'hr' ? `${label || 'all-cause'} ${fmtPctFromHr(c.hrDelta)}` : fmtSigned(c.pointsDelta);
      const dir = field === 'hr' ? (c.hrDelta < 1 ? 'good' : 'bad') : (c.pointsDelta > 0 ? 'good' : 'bad');
      return `<li>
        <span class="contrib-effect ${dir}">${effect}</span>
        <span class="contrib-label">${c.label}</span>
        ${Array.isArray(c.source) ? c.source.map((key) => `<a class="contrib-ref" href="sources.html#ref-${refs[key]}" title="${c.note}">[${refs[key]}]</a>`).join(' ') : `<a class="contrib-ref" href="sources.html#ref-${refs[c.source]}" title="${c.note}">[${refs[c.source]}]</a>`}
        <span class="ev small" data-ev="${c.evidence}" title="${EVIDENCE_TITLE[c.evidence]}">${c.evidence}</span>
      </li>`;
    }).join('');
  }

  // ------------------------------------------------------------- events

  function wireEvents() {
    document.getElementById('inputs').addEventListener('input', (e) => {
      const id = e.target.dataset && e.target.dataset.id;
      if (!id) return;
      if (e.target.type === 'checkbox') state[id] = e.target.checked;
      else if (e.target.type === 'radio') state[id] = e.target.value;
      else state[id] = parseFloat(e.target.value);
      update();
    });
    document.getElementById('inputs').addEventListener('change', () => announceResult());
    document.getElementById('reset').addEventListener('click', () => {
      Object.assign(state, engine.defaults(model));
      for (const input of model.inputs) {
        if (input.kind === 'slider') {
          document.getElementById('in-' + input.id).value = input.default;
        } else if (input.kind === 'segmented') {
          const radio = document.querySelector(`input[name="in-${input.id}"][value="${input.default}"]`);
          if (radio) radio.checked = true;
        } else if (input.kind === 'toggle') {
          document.getElementById('in-' + input.id).checked = input.default;
        }
      }
      update();
      announceResult();
    });
    const baselineSelect = document.getElementById('baseline-select');
    if (baselineSelect) {
      baselineSelect.addEventListener('change', (e) => {
        state.baselineId = e.target.value;
        update();
        announceResult();
      });
    }
  }

  // ------------------------------------------------------------- init

  renderInputs();
  renderOutputs();
  wireEvents();
  update();
  announceResult();

  const versionEl = document.getElementById('model-version');
  if (versionEl) versionEl.textContent = model.meta.version;
})();
