/*
 * app.js — DOM rendering and wiring. All computation lives in engine.js;
 * all numbers live in factors.js. This file only draws them.
 *
 * Privacy: health input state is kept in memory and in this tab's
 * sessionStorage (key "health.state") so navigating to About/Sources and back
 * preserves it; it is never sent, logged, or transmitted and clears when the
 * tab closes. The model-function preference (upper/lower tail function,
 * grouping mode) is kept in localStorage under "health.combiner"; it contains
 * no health inputs. There is no analytics in this project.
 */

(function () {
  'use strict';

  const model = globalThis.HEALTH_MODEL;
  const engine = globalThis.HEALTH_ENGINE;
  const joint = globalThis.HEALTH_JOINT;
  const score = globalThis.HEALTH_SCORE;
  const combiner = globalThis.HEALTH_COMBINER;
  const baselines = globalThis.HEALTH_BASELINES;
  const calcState = globalThis.HEALTH_STATE;
  const baselineIds = baselines ? baselines.populations.map((p) => p.id) : ['eu'];
  const state = engine.defaults(model);
  state.baselineId = 'eu';
  if (calcState) {
    Object.assign(state, calcState.loadState(model, null, {
      baselineIds,
      defaultBaseline: 'eu',
    }));
  }
  const refs = engine.sourceIndex(model); // shared citation numbering (sources.html uses the same)
  let lastHeadline = null;
  let combinerSettings = combiner ? combiner.loadSettings(model) : null;

  function persistState() {
    if (!calcState) return;
    calcState.saveState(model, state, null, { baselineIds, defaultBaseline: 'eu' });
  }

  function jointOptions() {
    return { baseline: currentBaseline(), combiner: combinerSettings || undefined };
  }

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
               min="${input.min}" max="${input.max}" step="${input.step}" value="${state[input.id]}"
               aria-describedby="hint-${input.id}">`;
    } else if (input.kind === 'segmented') {
      const opts = input.options.map((o) => `
        <label class="seg-option">
          <input type="radio" name="in-${input.id}" data-id="${input.id}" value="${o.value}"
                 ${o.value === state[input.id] ? 'checked' : ''}>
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
            <input type="checkbox" id="in-${input.id}" data-id="${input.id}" ${state[input.id] ? 'checked' : ''}>
            <span class="switch-track" aria-hidden="true"></span>
          </label>
        </div>`;
    }
    card.innerHTML = `${control}
      <p class="input-hint sr-only" id="hint-${input.id}">${input.hint || ''}</p>
      <div class="chips" id="chips-${input.id}"></div>`;
    return card;
  }

  function baselineOptions() {
    if (!baselines) return '<option value="eu">European Union</option>';
    return [...baselines.populations]
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }))
      .map((p) =>
        `<option value="${p.id}" ${p.id === state.baselineId ? 'selected' : ''}>${p.label}</option>`
      ).join('');
  }

  function renderOutputs() {
    const host = document.getElementById('outputs');
    host.innerHTML = `
      <div class="baseline-row">
        <label for="baseline-select">Population baseline</label>
        <select id="baseline-select">${baselineOptions()}</select>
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
          </div>
        </div>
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
        <details class="stat-details"><summary>What affects this</summary><p class="stat-hint">From biggest to smallest impacting factors</p><ul class="stat-contrib" id="contrib-allcause"></ul><p class="stat-calc-link"><a href="sources.html#how-is-the-number-calculated">how is the number calculated</a></p></details>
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
        <details class="stat-details"><summary>What affects this</summary><p class="stat-hint">From biggest to smallest impacting factors</p><ul class="stat-contrib" id="contrib-cancer"></ul><p class="stat-calc-link"><a href="sources.html#how-is-the-number-calculated">how is the number calculated</a></p></details>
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
        <details class="stat-details"><summary>What affects this</summary><p class="stat-hint">From biggest to smallest impacting factors</p><ul class="stat-contrib" id="contrib-cvd"></ul><p class="stat-calc-link"><a href="sources.html#how-is-the-number-calculated">how is the number calculated</a></p></details>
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
        <details class="stat-details"><summary>What affects this</summary><ul class="stat-contrib" id="contrib-cognition"></ul><p class="stat-calc-link"><a href="sources.html#how-is-the-number-calculated">how is the number calculated</a></p></details>
      </div>
      <div class="output-card" id="out-happiness">
        <h3>Happiness / wellbeing</h3>
        <div class="band-meter" id="meter-happiness" role="img">
          <div class="band-ref" title="Average"></div>
          <div class="band-marker" id="marker-happiness"></div>
        </div>
        <div class="band-label" id="band-happiness">–</div>
        <details class="stat-details"><summary>What affects this</summary><ul class="stat-contrib" id="contrib-happiness"></ul><p class="stat-calc-link"><a href="sources.html#how-is-the-number-calculated">how is the number calculated</a></p></details>
      </div>
      </div>
      </div>
      <hr class="output-divider">
      <div class="output-card findings-card" id="out-findings">
        <h3>More findings</h3>
        <ul class="findings" id="findings-list"></ul>
      </div>`;
  }

  // ------------------------------------------------------------- formatting

  function fmtSigned(x, digits = 1) {
    return (x > 0 ? '+' : x < 0 ? '−' : '±') + Math.abs(x).toFixed(digits);
  }

  function fmtPctValue(pct) {
    const n = Math.round(pct);
    if (n > 0) return '−' + n + '%';
    if (n < 0) return '+' + Math.abs(n) + '%';
    return '±0%';
  }

  function fmtPctFromHr(hr) {
    return fmtPctValue((1 - hr) * 100);
  }

  const CHIP_TWEEN_MS = 180;
  const chipHostEls = new WeakMap();

  function reduceMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function chipValueText(state, value) {
    return state.kind === 'hr' ? fmtPctValue(value) : fmtSigned(value);
  }

  function animateChip(state) {
    if (state.raf) {
      cancelAnimationFrame(state.raf);
      state.raf = 0;
    }
    const render = () => {
      state.valueEl.textContent = chipValueText(state, state.current);
    };
    if (reduceMotion()) {
      state.current = state.target;
      render();
      return;
    }
    const from = state.current;
    const to = state.target;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / CHIP_TWEEN_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      state.current = from + (to - from) * eased;
      render();
      if (t < 1) {
        state.raf = requestAnimationFrame(tick);
      } else {
        state.current = to;
        state.raf = 0;
        render();
      }
    };
    state.raf = requestAnimationFrame(tick);
  }

  function renderChipHost(host, chips) {
    let states = chipHostEls.get(host);
    if (!states) {
      states = new Map();
      chipHostEls.set(host, states);
    }
    const wanted = new Set(chips.map((c) => c.key));
    for (const [key, state] of states) {
      if (!wanted.has(key)) {
        if (state.raf) cancelAnimationFrame(state.raf);
        state.el.remove();
        states.delete(key);
      }
    }
    chips.forEach((spec, idx) => {
      let state = states.get(spec.key);
      if (!state) {
        const el = document.createElement('span');
        const label = document.createElement('span');
        label.className = 'chip-label';
        label.textContent = spec.label + ' ';
        const valueEl = document.createElement('span');
        valueEl.className = 'chip-val';
        const src = document.createElement('span');
        src.className = 'chip-src';
        src.innerHTML = refLink(spec.source);
        el.append(label, valueEl, document.createTextNode(' '), src);
        state = {
          el, valueEl, kind: spec.kind,
          current: spec.value, target: spec.value, raf: 0,
        };
        state.valueEl.textContent = chipValueText(state, spec.value);
        states.set(spec.key, state);
      }
      state.el.className = 'chip ' + spec.cls;
      state.el.title = spec.note || '';
      const prevTarget = state.target;
      state.target = spec.value;
      const currentText = chipValueText(state, state.current);
      const targetText = chipValueText(state, state.target);
      if (state.raf) {
        if (prevTarget !== state.target) animateChip(state);
      } else if (currentText !== targetText) {
        animateChip(state);
      } else {
        state.current = state.target;
      }
      const desired = host.children[idx] || null;
      if (state.el !== desired) host.insertBefore(state.el, desired);
    });
    for (const node of [...host.childNodes]) {
      if (node.nodeType === 3) node.remove();
    }
    chips.forEach((spec, idx) => {
      if (!idx) return;
      host.insertBefore(document.createTextNode(' '), states.get(spec.key).el);
    });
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
      `Cancer ${h.cancer.hr.toFixed(2)} times; CVD ${h.cvd.hr.toFixed(2)} times.`;
  }

  function update() {
    const marginal = engine.evaluate(model, state);
    const headline = joint.evaluate(model, state, jointOptions());
    lastHeadline = headline;

    updateInputReadouts(marginal);
    updateChips(marginal);
    updateLifeExpectancy(headline);
    updateMortality(headline);
    updateCancer(headline);
    updateCvd(headline);
    updateMetricContrib(marginal);
    updateBand('cognition', marginal.scores.cognition);
    updateBand('happiness', marginal.scores.happiness);
    updateContrib('cognition', marginal.contributions.cognition, 'points');
    updateContrib('happiness', marginal.contributions.happiness, 'points');
    updateFindings(marginal.findings);
    updateGates();
    persistState();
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

  function contributionChips(result, inputId) {
    const contribs = result.contributions.mortality
      .concat(result.contributions.cancer, result.contributions.cvd, result.contributions.cognition, result.contributions.happiness)
      .filter((c) => c.inputId === inputId);
    const chips = [];
    const seen = new Map();
    const pushChip = (baseKey, chip) => {
      const n = (seen.get(baseKey) || 0) + 1;
      seen.set(baseKey, n);
      chips.push({ ...chip, key: baseKey + '#' + n });
    };
    const srcKey = (source) => (Array.isArray(source) ? source.join(',') : String(source));
    for (const c of contribs) {
      if (c.hrDelta !== undefined) {
        if (fmtPctFromHr(c.hrDelta) === '±0%') continue;
        const which = result.contributions.cancer.includes(c) ? 'cancer' : result.contributions.cvd.includes(c) ? 'CVD' : 'all-cause';
        const cls = c.hrDelta < 1 ? 'good' : 'bad';
        pushChip(`hr:${which}:${srcKey(c.source)}`, {
          kind: 'hr',
          label: which,
          value: Math.round((1 - c.hrDelta) * 100),
          cls,
          note: c.note,
          source: c.source,
        });
      }
      if (c.pointsDelta !== undefined) {
        if (Math.abs(c.pointsDelta).toFixed(1) === '0.0') continue;
        const out = result.contributions.cognition.includes(c) ? 'cognition' : 'happiness';
        const cls = c.pointsDelta > 0 ? 'good' : 'bad';
        pushChip(`points:${out}:${srcKey(c.source)}`, {
          kind: 'points',
          label: out,
          value: c.pointsDelta,
          cls,
          note: c.note,
          source: c.source,
        });
      }
    }
    return chips;
  }

  function updateInputReadouts(result) {
    for (const input of model.inputs) {
      if (input.kind !== 'slider') continue;
      const out = document.getElementById('val-' + input.id);
      if (out) out.textContent = `${result.values[input.id]} ${input.unit}`;
    }
    const bmi = document.getElementById('bmi-readout');
    if (!bmi) return;
    let label = bmi.querySelector('.bmi-label');
    let host = bmi.querySelector('.bmi-chips');
    if (!label || !host) {
      bmi.textContent = '';
      label = document.createElement('span');
      label.className = 'bmi-label';
      host = document.createElement('span');
      host.className = 'chips bmi-chips';
      bmi.append(label, host);
    }
    if (state.bodyFatOn) {
      label.textContent = `Body fat ${state.bodyFat}% used instead of BMI`;
      renderChipHost(host, []);
    } else if (result.bmi) {
      label.textContent = `BMI ${result.bmi.toFixed(1)} `;
      renderChipHost(host, contributionChips(result, 'bmi'));
    } else {
      label.textContent = '';
      renderChipHost(host, []);
    }
  }

  function updateChips(result) {
    for (const input of model.inputs) {
      const host = document.getElementById('chips-' + input.id);
      if (!host) continue;
      renderChipHost(host, contributionChips(result, input.id));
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

  // Ranked sliders currently affecting each mortality output, matching the
  // per-input chips' default-relative effects. No effect sizes are shown;
  // order carries the magnitude (largest first). Cognition/happiness keep
  // updateContrib's numeric list.
  function updateMetricContrib(marginal) {
    const specs = [
      ['contrib-allcause', marginal.contributions.mortality],
      ['contrib-cancer', marginal.contributions.cancer],
      ['contrib-cvd', marginal.contributions.cvd],
    ];
    for (const [id, contribs] of specs) {
      const host = document.getElementById(id);
      if (!host) continue;
      const rows = contribs
        .filter((c) => fmtPctFromHr(c.hrDelta) !== '±0%')
        .sort((a, b) => Math.abs(Math.log(b.hrDelta)) - Math.abs(Math.log(a.hrDelta)));
      host.innerHTML = rows.length
        ? rows.map((c) => {
          const dir = c.hrDelta < 1 ? 'good' : 'bad';
          return `<li><span class="contrib-arrow ${dir}" aria-hidden="true">${dir === 'good' ? '↑' : '↓'}</span><span class="stat-label">${c.label}</span>${refLink(c.source)}</li>`;
        }).join('')
        : '<li class="contrib-empty">Nothing pushing this yet — move some sliders.</li>';
    }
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
  }

  function updateCvd(result) {
    const c = result.cvd;
    updateHrCard(
      { estimate: 'cvd-estimate', sub: 'cvd-sub', gauge: 'cvd-gauge', marker: 'cvd-marker', band: 'cvd-band' },
      c.hrAvg, c.hrAvgLow, c.hrAvgHigh,
      `${fmtPctFromHr(c.hrAvg)} vs starting profile · range ${c.hrAvgLow.toFixed(2)}–${c.hrAvgHigh.toFixed(2)}`
    );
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
      .filter((c) => field === 'hr'
        ? fmtPctFromHr(c.hrDelta) !== '±0%'
        : Math.abs(c.pointsDelta).toFixed(1) !== '0.0')
      .sort((a, b) => field === 'hr'
        ? Math.abs(Math.log(b.hrDelta)) - Math.abs(Math.log(a.hrDelta))
        : Math.abs(b.pointsDelta) - Math.abs(a.pointsDelta));
    if (!nonzero.length) {
      host.innerHTML = '<li class="contrib-empty">Nothing pushing this yet — move some sliders.</li>';
      return;
    }
    host.innerHTML = nonzero.map((c) => {
      const value = field === 'hr' ? c.hrDelta : c.pointsDelta;
      const effect = field === 'hr' ? `${label || 'all-cause'} ${fmtPctFromHr(value)}` : fmtSigned(value);
      const dir = value < 1 && field === 'hr' ? 'good' : field === 'hr' ? 'bad' : value > 0 ? 'good' : 'bad';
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

  // Native nested scrolling latches a wheel/trackpad gesture to the output
  // pane and stalls at its edges. Route each wheel event manually instead:
  // consume delta in the pane, then send any remainder to the page in the
  // same event, so reaching an edge continues seamlessly into page scrolling.
  function wireOutputsWheel() {
    const pane = document.getElementById('outputs');
    if (!pane) return;
    pane.addEventListener('wheel', (e) => {
      if (e.defaultPrevented || e.ctrlKey) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      if (getComputedStyle(pane).overflowY !== 'auto') return;
      const maxTop = pane.scrollHeight - pane.clientHeight;
      if (maxTop <= 0) return;

      let dy = e.deltaY;
      if (e.deltaMode === 1) {
        dy *= parseFloat(getComputedStyle(pane).lineHeight) || 16;
      } else if (e.deltaMode === 2) {
        dy *= window.innerHeight;
      }
      if (!dy) return;

      e.preventDefault();
      let remaining = dy;
      if (remaining > 0) {
        const room = Math.max(0, maxTop - pane.scrollTop);
        if (room > 0) {
          const before = pane.scrollTop;
          pane.scrollTop = before + Math.min(remaining, room);
          remaining -= pane.scrollTop - before;
        }
        if (remaining > 0) window.scrollBy(0, remaining);
      } else {
        const room = Math.max(0, pane.scrollTop);
        if (room > 0) {
          const before = pane.scrollTop;
          pane.scrollTop = before + Math.max(remaining, -room);
          remaining -= pane.scrollTop - before;
        }
        if (remaining < 0) window.scrollBy(0, remaining);
      }
    }, { passive: false });
  }

  function wireCombinerPreference() {
    if (!combiner) return;
    const reload = () => {
      const next = combiner.loadSettings(model);
      if (!combinerSettings ||
          next.upper !== combinerSettings.upper ||
          next.lower !== combinerSettings.lower ||
          next.mode !== combinerSettings.mode) {
        combinerSettings = next;
        update();
      }
    };
    window.addEventListener('storage', (e) => {
      if (!e.key || e.key === combiner.STORAGE_KEY) reload();
    });
    window.addEventListener('pageshow', reload);
  }

  // ------------------------------------------------------------- init

  renderInputs();
  renderOutputs();
  wireEvents();
  wireOutputsWheel();
  wireCombinerPreference();
  update();
  announceResult();

  const versionEl = document.getElementById('model-version');
  if (versionEl) versionEl.textContent = model.meta.version;
})();
