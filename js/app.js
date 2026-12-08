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
  const baselines = globalThis.HEALTH_BASELINES;
  const scoreEngine = globalThis.HEALTH_SCORE;
  const life = globalThis.HEALTH_LIFE;
  // Default to Denmark and its country default profile. The score's evidence
  // base and percentile reference are still US; the card says so explicitly.
  const initialBaselineId = 'dk';
  const initialProfile = baselines.profileForPopulation(initialBaselineId);
  const state = {
    ...engine.defaults(model),
    ...initialProfile.values,
    baselineId: initialBaselineId,
    profileId: 'country',
    mode: 'profile',
    exploreInputId: 'cardio',
    stackOn: false,
  };
  const refs = engine.sourceIndex(model); // shared citation numbering (sources.html uses the same)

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

  const FINDING_ICON = { good: '↓', bad: '↑', neutral: '↔' };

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
    if (input.dependsOn) card.classList.add('dependent');
    card.dataset.dependsInput = input.dependsOn ? input.dependsOn.input : '';
    card.dataset.dependsValue = input.dependsOn ? input.dependsOn.value : '';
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
      <p class="input-hint" id="hint-${input.id}">${input.hint || ''}</p>
      <div class="chips" id="chips-${input.id}"></div>`;
    return card;
  }

  function renderOutputs() {
    const host = document.getElementById('marginal-outputs');
    host.innerHTML = `
      <div class="output-tiles">
      <div class="output-card" id="out-lifeExpectancy">
        <h3>Estimated life expectancy</h3>
        <div class="output-main">
          <div class="output-highlight">
            <div class="le-big"><output id="le-estimate">–</output><span class="le-unit">years</span></div>
          </div>
          <div class="output-info">
            <div class="le-delta" id="le-delta"></div>
            <div class="le-range" id="le-range"></div>
          </div>
        </div>
        <details><summary>More</summary><p class="output-blurb"></p><p class="le-method">Legacy marginal model: life expectancy is estimated from a US sex-specific baseline (NCHS 2024) shifted by the product of every marginal hazard ratio. The translation uses a Gompertz approximation in which adult mortality risk doubles every ~7 years: ΔLE ≈ −ln(HR) / (ln2 / 7). This is kept for comparison with the headline score; it overclaims when many overlapping inputs are moved at once.</p></details>
      </div>
      <hr class="output-divider">
      <div class="output-card" id="out-mortality">
        <h3>All-cause mortality risk <!-- <span class="ev" data-ev="high">high</span></h3> --> </h3>
        <div class="mort-top">
          <div class="output-highlight">
            <div class="hr-big"><output id="hr-estimate">–</output><span class="hr-unit">× reference</span></div>
          </div>
          <div class="mort-right">
            <div class="hr-sub" id="hr-sub"></div>
            <div class="gauge" id="hr-gauge" role="img" aria-label="Mortality hazard gauge">
              <div class="gauge-band" id="hr-band"></div>
              <div class="gauge-marker" id="hr-marker"></div>
              <div class="gauge-ref" title="Reference lifestyle = 1.0"></div>
            </div>
            <div class="gauge-scale"><span>0.3×</span><span>1.0×</span><span>3.0×</span></div>
          </div>
        </div>
        <details><summary>More</summary><ul class="contrib" id="contrib-mortality"></ul><p class="ci-note">Ranges combine 95% CI, widened where evidence is thin.</p></details>
      </div>
      <div class="output-row split">
      <div class="output-card" id="out-cancer">
        <h3>Cancer mortality risk <!-- <span class="ev" data-ev="moderate">moderate</span></h3> --> </h3>
        <div class="hr-big"><output id="cancer-estimate">–</output><span class="hr-unit">× reference</span></div>
        <div class="hr-sub" id="cancer-sub"></div>
        <div class="gauge" id="cancer-gauge" role="img" aria-label="Cancer mortality hazard gauge">
          <div class="gauge-band" id="cancer-band"></div>
          <div class="gauge-marker" id="cancer-marker"></div>
          <div class="gauge-ref" title="Average person = 1.0"></div>
        </div>
        <div class="gauge-scale"><span>0.3×</span><span>1.0×</span><span>3.0×</span></div>
        <details><summary>More</summary><ul class="contrib" id="contrib-cancer"></ul><p class="ci-note">Ranges combine 95% CI, widened where evidence is thin.</p><p class="output-blurb"></p><p class="coverage-note" id="cancer-coverage"></p></details>
      </div>
      <div class="output-card" id="out-cvd">
        <h3>Cardiovascular mortality risk <!-- <span class="ev" data-ev="moderate">moderate</span></h3> --> </h3>
        <div class="hr-big"><output id="cvd-estimate">–</output><span class="hr-unit">× reference</span></div>
        <div class="hr-sub" id="cvd-sub"></div>
        <div class="gauge" id="cvd-gauge" role="img" aria-label="Cardiovascular mortality hazard gauge">
          <div class="gauge-band" id="cvd-band"></div>
          <div class="gauge-marker" id="cvd-marker"></div>
          <div class="gauge-ref" title="Average person = 1.0"></div>
        </div>
        <div class="gauge-scale"><span>0.3×</span><span>1.0×</span><span>3.0×</span></div>
        <details><summary>More</summary><ul class="contrib" id="contrib-cvd"></ul><p class="ci-note">Ranges combine 95% CI, widened where evidence is thin.</p><p class="output-blurb"></p><p class="coverage-note" id="cvd-coverage"></p></details>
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

  // ------------------------------------------------------- profile summary

  function esc(value) {
    return String(value).replace(/[&<>"]/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;',
    }[c]));
  }

  function renderStartControls() {
    const host = document.getElementById('start-controls');
    const groups = [...new Set(baselines.populations.map((p) => p.group))];
    const populationOptions = groups.map((group) => {
      const opts = baselines.populations
        .filter((p) => p.group === group)
        .map((p) => `<option value="${p.id}">${esc(p.label)}</option>`)
        .join('');
      return `<optgroup label="${esc(group)}">${opts}</optgroup>`;
    }).join('');
    const profileOptions = '<option value="country">Country default (follows baseline)</option>' +
      Object.entries(baselines.defaultProfiles)
        .map(([id, p]) => `<option value="${id}">${esc(p.label)}</option>`)
        .join('') + '<option value="custom">Custom</option>';
    host.innerHTML = `
      <div class="start-controls">
        <label class="start-field">
          <span>Life-expectancy baseline</span>
          <select id="baseline-select">${populationOptions}</select>
        </label>
        <label class="start-field">
          <span>Start from</span>
          <select id="profile-select">${profileOptions}</select>
        </label>
        <p class="start-note">Country default follows the life-expectancy baseline and uses WHO country data where available. Presets are illustrative averages, not official statistics.</p>
        <p class="start-note" id="country-default-note"></p>
      </div>`;
    document.getElementById('baseline-select').value = state.baselineId;
    document.getElementById('profile-select').value = state.profileId;
  }

  function syncInputs() {
    for (const input of model.inputs) {
      if (input.kind === 'slider') {
        const el = document.getElementById('in-' + input.id);
        if (el) el.value = state[input.id];
      } else if (input.kind === 'segmented') {
        const radio = document.querySelector(`input[name="in-${input.id}"][value="${state[input.id]}"]`);
        if (radio) radio.checked = true;
      } else if (input.kind === 'toggle') {
        const el = document.getElementById('in-' + input.id);
        if (el) el.checked = !!state[input.id];
      }
    }
  }

  function applyProfile(profileId) {
    const p = profileId === 'country'
      ? baselines.profileForPopulation(state.baselineId)
      : baselines.defaultProfiles[profileId];
    if (!p) return;
    const keep = { age: state.age, sex: state.sex };
    const baselineId = state.baselineId;
    Object.assign(state, engine.defaults(model), p.values, keep, { baselineId, profileId });
    syncInputs();
    const select = document.getElementById('profile-select');
    if (select) select.value = profileId;
    update(engine.evaluate(model, state));
  }

  function updateStartNote() {
    const host = document.getElementById('country-default-note');
    if (!host) return;
    const p = baselines.profileForPopulation(state.baselineId);
    const bmi = scoreEngine.computeBmi(p.values);
    host.innerHTML = `${p.label}: BMI ${bmi.toFixed(1)}, ${p.values.alcohol} drinks/week, ${p.values.cardio} min/week. Country data: WHO/World Bank ${refLink(['who2024', 'worldbank2024'])}; diet pattern is regional.`;
  }

  const OUTPUT_LABEL = {
    mortality: 'All-cause mortality',
    cancer: 'Cancer mortality',
    cvd: 'CVD mortality',
    cognition: 'Cognition',
    happiness: 'Happiness',
  };

  const OVERLAP = {
    cardio: 'Steps and sitting overlap with cardio; the headline score uses cardio as the activity anchor.',
    steps: 'Overlaps cardio: both capture the same movement. The true combined effect lies between the two.',
    strength: 'Overlaps cardio and grip; strength is not in the headline score.',
    sitting: 'Overlaps cardio; the sitting effect attenuates in active people.',
    rhr: 'Partly a proxy for cardiorespiratory fitness; not independent of cardio/VO2 max.',
    grip: 'A marker of overall strength, not necessarily an independent lever.',
    sleepRegularity: 'Overlaps sleep duration; the two sleep inputs are not independent.',
    fiber: 'Part of the diet-quality cluster. The score treats the diet inputs together.',
    fruitVeg: 'Part of the diet-quality cluster. The score treats the diet inputs together.',
    nuts: 'Part of the diet-quality cluster. The score treats the diet inputs together.',
    fish: 'Part of the diet-quality cluster. The score treats the diet inputs together.',
    processedMeat: 'Part of the diet-quality cluster. The score treats the diet inputs together.',
    ssb: 'Part of the diet-quality cluster. The score treats the diet inputs together.',
    purpose: 'Overlaps stress and social contact; explore-only.',
    stress: 'Overlaps purpose and social contact; explore-only.',
    social: 'Overlaps purpose and stress; explore-only.',
    sauna: 'One Finnish cohort; speculative and explore-only.',
    coffee: 'Small, mostly observational; explore-only.',
    omega3: 'Null in the VITAL RCT; explore-only.',
    vitaminD: 'Deficiency matters; supplements are null in VITAL; explore-only.',
    pm25: 'Environment exposure, not a personal habit lever.',
    sunExposure: 'Trade-off between vitamin D/circadian benefits and skin cancer; explore-only.',
    occupationalPA: 'Not the same as leisure exercise; the physical-activity paradox.',
    screenTime: 'Affects happiness only; the mortality pathway runs through sitting/fitness.',
    cigarettesPerDay: 'Scales the smoking axis; it is not added as a separate factor.',
  };

  function renderModeNav() {
    return `<div class="mode-nav" role="group" aria-label="View">
      <button type="button" id="mode-profile" data-mode="profile" class="${state.mode === 'profile' ? 'active' : ''}" aria-pressed="${state.mode === 'profile'}">Profile</button>
      <button type="button" id="mode-explore" data-mode="explore" class="${state.mode === 'explore' ? 'active' : ''}" aria-pressed="${state.mode === 'explore'}">Explore a lever</button>
    </div>`;
  }

  function inputValueLabel(input) {
    if (input.kind === 'slider') return `${state[input.id]} ${input.unit || ''}`.trim();
    if (input.kind === 'segmented') {
      const o = (input.options || []).find((x) => x.value === state[input.id]);
      return o ? o.label : String(state[input.id]);
    }
    if (input.kind === 'toggle') return state[input.id] ? 'On' : 'Off';
    return '';
  }

  function headlineScoreFactor(input) {
    if (input.id === 'heightCm' || input.id === 'weightKg') return 'Healthy weight (BMI)';
    if (input.id === 'cigarettesPerDay') return 'Not smoking (dose)';
    const f = model.score.factors.find((x) => x.input === input.id || x.id === input.id);
    if (f) return f.label;
    const c = model.score.diet.components.find((x) => x.input === input.id);
    if (c) return 'Diet quality';
    return null;
  }

  function renderExplorePanel(result, s, baseline) {
    const input = model.inputs.find((i) => i.id === state.exploreInputId) || model.inputs.find((i) => i.id === 'cardio');
    const toggleTarget = { vo2maxOn: 'vo2max', bodyFatOn: 'bodyFat', gripOn: 'grip', rhrOn: 'rhr' };
    const cid = input.id === 'heightCm' || input.id === 'weightKg' ? 'bmi' : (toggleTarget[input.id] || input.id);
    const rows = [];
    for (const out of ['mortality', 'cancer', 'cvd', 'cognition', 'happiness']) {
      const c = result.contributions[out].find((x) => x.inputId === cid);
      if (c) rows.push({ out, c });
    }
    if (input.id === 'cigarettesPerDay' && state.smoking === 'current') {
      const dose = scoreEngine.smokingDoseCategory(model, state.cigarettesPerDay);
      rows.unshift({
        out: 'mortality',
        c: {
          hr: dose.hr, hrLow: dose.hrLow, hrHigh: dose.hrHigh, hrDelta: dose.hr,
          evidence: 'high', source: ['li2018'],
          note: `Current smoker, ${dose.label}: Li 2018 all-cause HR ${dose.hr.toFixed(2)} (${dose.hrLow.toFixed(2)}–${dose.hrHigh.toFixed(2)}) vs never. The headline LE model scales the current-smoker curve by ${(dose.hr / model.score.smokingDose.averageHr).toFixed(2)}.`,
        },
      });
    }
    const effects = rows.map(({ out, c }) => {
      const isHr = c.hrDelta !== undefined;
      const effect = isHr ? fmtPctFromHr(c.hrDelta) : fmtSigned(c.pointsDelta);
      const dir = isHr ? (c.hrDelta < 1 ? 'good' : 'bad') : (c.pointsDelta > 0 ? 'good' : 'bad');
      return `<li class="explore-effect ${dir}">
        <span class="explore-output">${OUTPUT_LABEL[out]}</span>
        <span class="explore-value">${effect}</span>
        <span class="ev small" data-ev="${c.evidence}" title="${EVIDENCE_TITLE[c.evidence]}">${c.evidence}</span>
        <span class="explore-cite">${refLink(c.source)}</span>
      </li>`;
    }).join('');
    const allZero = rows.length && rows.every(({ c }) =>
      (c.hrDelta !== undefined && Math.abs(c.hrDelta - 1) < 0.005) ||
      (c.pointsDelta !== undefined && Math.abs(c.pointsDelta) < 0.001));
    const zeroHint = allZero ? '<p class="explore-hint">This lever is at its no-effect level. Move the slider on the left to see the estimate.</p>' : '';
    let empty = '';
    if (!rows.length) {
      if (input.id === 'age' || input.id === 'sex') {
        empty = 'Used for the life-expectancy baseline and age adjustment, not a lifestyle effect.';
      } else if (input.id === 'cigarettesPerDay') {
        empty = 'Set smoking to Current to use the cigarettes/day input.';
      } else if (toggleTarget[input.id]) {
        empty = 'This toggle enables the measured input below. Turn it on to see its effect.';
      } else {
        empty = 'No direct marginal estimate for this input.';
      }
    }
    const scoreFactor = headlineScoreFactor(input);
    const badge = scoreFactor
      ? `<span class="explore-badge in">In the headline score: ${esc(scoreFactor)}</span>`
      : '<span class="explore-badge out">Explore-only — not in the headline score</span>';
    const note = rows.length ? rows[0].c.note : '';
    const overlap = OVERLAP[input.id];
    const options = GROUPS.map((g) => {
      const items = model.inputs.filter((i) => i.group === g.id);
      if (!items.length) return '';
      return `<optgroup label="${esc(g.title)}">${items.map((i) => `<option value="${i.id}" ${i.id === input.id ? 'selected' : ''}>${esc(i.label)}</option>`).join('')}</optgroup>`;
    }).join('');
    const stackHr = result.mortality.hrAvg;
    const stackRemaining = s.ex ? life.leWithHrFromEx(s.ex, s.age, stackHr) : life.leWithHr(s.baselineLe, s.age, stackHr);
    const baseRemaining = s.ex ? life.interpolateEx(s.ex, s.age) : life.leWithHr(s.baselineLe, s.age, 1);
    const stackDelta = stackRemaining - baseRemaining;
    const stackExpected = s.age + stackRemaining;
    const stackHtml = state.stackOn
      ? `<div class="stack-card">
          <div class="stack-kicker">Naive stack (toy)</div>
          <div class="stack-main">${stackHr.toFixed(2)}× · ${fmtSigned(stackDelta)} years · expected age ${stackExpected.toFixed(1)}</div>
          <p>Product of every marginal effect, clamped at 0.45–4.0. It double counts overlapping factors and is not the headline estimate. Use it to see direction, not size.</p>
        </div>`
      : '';

    return `<section class="profile-card explore-card">
      <div class="explore-head">
        <div>
          <div class="explore-kicker">Explore a lever</div>
          <h3>${esc(input.label)}</h3>
        </div>
        <div class="explore-current">${esc(inputValueLabel(input))}</div>
      </div>
      <label class="explore-picker"><span>Choose a lever</span><select id="explore-input">${options}</select></label>
      ${badge}
      ${effects ? `<ul class="explore-effects">${effects}</ul>` : `<p class="explore-empty">${esc(empty)}</p>`}
      ${zeroHint}
      ${note ? `<p class="explore-note">${esc(note)}</p>` : ''}
      ${overlap ? `<p class="explore-overlap">${esc(overlap)}</p>` : ''}
      <label class="stack-toggle"><input type="checkbox" id="stack-toggle" ${state.stackOn ? 'checked' : ''}> Add all marginal effects to a naive stack</label>
      ${stackHtml}
    </section>`;
  }

  function highlightExploreInput() {
    document.querySelectorAll('.input.explore-selected').forEach((el) => el.classList.remove('explore-selected'));
    if (state.mode !== 'explore') return;
    const card = document.getElementById('card-' + state.exploreInputId);
    if (card) card.classList.add('explore-selected');
  }

  function restoreFocus(id) {
    if (!id) return;
    const el = document.getElementById(id);
    if (el && typeof el.focus === 'function') el.focus();
  }

  function updateProfileSummary(result) {
    const host = document.getElementById('profile-summary');
    if (!host || !scoreEngine || !baselines) return;
    const activeId = document.activeElement && document.activeElement.id;
    if (!result) result = engine.evaluate(model, state);
    updateStartNote();
    const baseline = baselines.populations.find((p) => p.id === state.baselineId) || baselines.populations[0];
    const s = scoreEngine.evaluate(model, state, { baseline });
    if (state.mode === 'explore') {
      host.innerHTML = renderModeNav() + renderExplorePanel(result, s, baseline);
      restoreFocus(activeId);
      return;
    }
    const levers = scoreEngine.topLevers(model, state, { baseline }, 3);
    const pct = Math.max(0, Math.min(100, s.percentile));
    const deltaClass = s.delta > 0.05 ? 'good' : s.delta < -0.05 ? 'bad' : 'neutral';
    const leverHtml = levers.length
      ? levers.map((l) => `<li class="top-lever">
          <span class="top-label">${esc(l.label)}</span>
          <span class="top-from">${l.from} → 5</span>
          <span class="top-gain">+${l.gain.toFixed(1)} y</span>
        </li>`).join('')
      : s.score >= s.maxScore
        ? '<li class="top-empty">You are at the top of the core score. The remaining uncertainty is in the extras we do not add.</li>'
        : '<li class="top-empty">Your score can still rise, but the published life-expectancy table is flat at this level; the difference is within the noise of the estimate.</li>';
    const factorHtml = s.factors.map((f) => `<li class="factor-row">
        <div class="factor-head"><span>${esc(f.label)}</span><span class="factor-score">${f.score}/5</span></div>
        <div class="factor-bar"><div class="factor-fill" style="width:${(f.score / f.max) * 100}%"></div></div>
        <div class="factor-detail" title="${esc(f.detail)}">${esc(f.detail)}</div>
      </li>`).join('');
    const preferredSources = ['manson2019omega3', 'manson2019', 'jha2013', 'lancet2025steps', 'pan2012', 'sherrington2019', 'poole2017', 'laukkanen2015'];
    const sourceKeys = (f) => Array.isArray(f.source) ? f.source : [f.source];
    const findings = (result && result.findings ? [...result.findings] : [])
      .sort((a, b) => {
        const ai = preferredSources.findIndex((s) => sourceKeys(a).includes(s));
        const bi = preferredSources.findIndex((s) => sourceKeys(b).includes(s));
        return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
      })
      .slice(0, 3);
    const mythHtml = findings.length
      ? `<section class="profile-card myth-card">
          <h3>Did you know?</h3>
          <ul class="myth-list">
            ${findings.map((f) => `<li class="myth-item ${f.dir}">
              <span class="myth-icon" aria-hidden="true">${FINDING_ICON[f.dir] || '±'}</span>
              <span class="myth-text">${esc(f.text)}</span>
              <span class="myth-meta">${esc(f.input)} ${refLink(f.source)}</span>
            </li>`).join('')}
          </ul>
        </section>`
      : '';

    host.innerHTML = renderModeNav() + `
      <div class="profile-summary">
        <section class="profile-card score-card">
          <div class="score-kicker">Your core lifestyle score</div>
          <div class="score-main"><span class="score-number">${s.score}</span><span class="score-denom">/ ${s.maxScore}</span></div>
          <div class="score-percentile">Better than ~${Math.round(pct)}% of US adults</div>
          <div class="percentile-track" role="img" aria-label="Percentile ${Math.round(pct)} of 100">
            <div class="percentile-fill" style="width:${pct}%"></div>
          </div>
          <p class="score-note">Median US adult: ${s.medianScore}/25. Percentile reference: US adults (NHANES 2013–2014). Based on smoking, weight, activity, diet and alcohol ${refLink('li2018')}; the extras are not included.</p>
          ${state.smoking === 'current' ? '<p class="score-warning">Smoking is scored separately in the life-expectancy estimate. A high habit score does not cancel it.</p>' : ''}
        </section>

        <section class="profile-card le-card">
          <div class="le-kicker">Expected age at death</div>
          <div class="le-number">${s.expectedAge.toFixed(1)} <span class="le-unit">years</span></div>
          <div class="le-sub">≈ ${s.remaining.toFixed(1)} more years from age ${s.age} · plausible ${s.expectedLow.toFixed(1)}–${s.expectedHigh.toFixed(1)}</div>
          <div class="le-delta ${deltaClass}">${fmtSigned(s.delta)} years vs the baseline life table for your age and sex</div>
          <div class="le-axis-note">Smoking is treated as a separate risk axis, so it cannot be cancelled by the other four factors.</div>
          <div class="le-baseline">Baseline: ${esc(baseline.label)} (${s.baselineLe.toFixed(1)} years at birth) · <a href="sources.html#methodology">how this works</a> · ${refLink(['li2018', 'worldbank2024'])}</div>
        </section>

        <section class="profile-card top-card">
          <h3>What would move the needle</h3>
          <ol class="top-levers">${leverHtml}</ol>
          <p class="top-note">One-factor changes within the joint score. They do not add together.</p>
        </section>

        <section class="profile-card factors-card">
          <h3>Your five factors</h3>
          <ul class="factor-list">${factorHtml}</ul>
          <p class="score-formula">${s.factors.map((f) => `${esc(f.label)} ${f.score}`).join(' + ')} = ${s.score}/25</p>
          <p class="profile-note">Not included in this score: sleep, stress, social contact, purpose, sauna, coffee, supplements, air pollution, sun, strength training, steps, sitting, VO2 max, body fat, grip and resting heart rate. Those are explored separately. The joint LE table uses broad BMI bands; the continuous BMI estimate is in Explore.</p>
        </section>

        ${mythHtml}

        <p class="profile-footnote">Population associations, not a prediction. The score is calibrated to the Li 2018 joint cohort; the life-expectancy number uses UN WPP 2024 age tables and treats smoking separately.</p>
      </div>`;
    restoreFocus(activeId);
  }

  function announceResult() {
    const host = document.getElementById('result-status');
    if (!host || !scoreEngine || !baselines) return;
    const baseline = baselines.populations.find((p) => p.id === state.baselineId) || baselines.populations[0];
    const s = scoreEngine.evaluate(model, state, { baseline });
    host.textContent = `Score ${s.score} of ${s.maxScore}. Expected age at death ${s.expectedAge.toFixed(1)} years, ${fmtSigned(s.delta)} years versus the ${baseline.label} baseline.`;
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

  function refLink(sourceKeys) {
    const keys = Array.isArray(sourceKeys) ? sourceKeys : [sourceKeys];
    return keys.map((key) => {
      const n = refs[key];
      return `<a class="chip-ref" href="sources.html#ref-${n}">[${n}]</a>`;
    }).join(' ');
  }

  // ------------------------------------------------------------- updating

  function update(result) {
    updateProfileSummary(result);
    highlightExploreInput();
    updateInputReadouts(result);
    updateChips(result);
    updateLifeExpectancy(result);
    updateMortality(result);
    updateCancer(result);
    updateCvd(result);
    updateBand('cognition', result.scores.cognition);
    updateBand('happiness', result.scores.happiness);
    updateContrib('mortality', result.contributions.mortality, 'hr');
    updateContrib('cancer', result.contributions.cancer, 'hr');
    updateContrib('cvd', result.contributions.cvd, 'hr');
    updateContrib('cognition', result.contributions.cognition, 'points');
    updateContrib('happiness', result.contributions.happiness, 'points');
    updateFindings(result.findings);
    updateGates();
    updateDependencies();
  }

  // Dim advanced inputs whose enabling toggle is off.
  function updateGates() {
    document.querySelectorAll('.input.gated').forEach((card) => {
      const gate = card.dataset.gate;
      const open = !!state[gate];
      card.classList.toggle('gate-closed', !open);
      const slider = card.querySelector('input[type="range"]');
      if (slider) slider.disabled = !open;
    });
  }

  // Dim conditional inputs (e.g. cigarettes/day unless smoking = Current).
  function updateDependencies() {
    document.querySelectorAll('.input.dependent').forEach((card) => {
      const inputId = card.dataset.dependsInput;
      const expected = card.dataset.dependsValue;
      const open = String(state[inputId]) === String(expected);
      card.classList.toggle('dependency-closed', !open);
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
    host.innerHTML = findings.map((f) => `
      <li class="finding ${f.dir}">
        <span class="finding-icon" aria-hidden="true">${FINDING_ICON[f.dir] || '±'}</span>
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
        ? `→ BMI ${result.bmi.toFixed(1)} (mortality ${fmtPctFromHr(contrib.hrDelta)} ${refLink(contrib.source)})`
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
        if (c.hrDelta !== undefined && Math.abs(c.hrDelta - 1) > 0.005) {
          const which = result.contributions.cancer.includes(c) ? 'cancer' : result.contributions.cvd.includes(c) ? 'cvd' : 'mortality';
          chips.push(`<span class="chip ${c.hrDelta < 1 ? 'good' : 'bad'}" title="${c.note}">${which} ${fmtPctFromHr(c.hrDelta)} ${refLink(c.source)}</span>`);
        }
        if (c.pointsDelta !== undefined && Math.abs(c.pointsDelta) > 0.001) {
          const out = result.contributions.cognition.includes(c) ? 'cognition' : 'happiness';
          chips.push(`<span class="chip ${c.pointsDelta > 0 ? 'good' : 'bad'}" title="${c.note}">${out} ${fmtSigned(c.pointsDelta)} ${refLink(c.source)}</span>`);
        }
      }
      host.innerHTML = chips.join('');
    }
  }

  function updateLifeExpectancy(result) {
    const le = result.lifeExpectancy;
    document.getElementById('le-estimate').textContent = le.estimate.toFixed(1);
    const delta = le.delta;
    document.getElementById('le-delta').innerHTML =
      `${fmtSigned(delta)} years vs. baseline ${le.baseline.toFixed(1)}` +
      (result.mortality.clamped ? ' <span class="clamp-note" title="Combined effects overlap, so the model refuses to overclaim. See methodology.">(capped)</span>' : '');
    document.getElementById('le-range').textContent =
      `plausible range ${le.low.toFixed(1)}–${le.high.toFixed(1)}`;
  }

  // Log-scale gauge updater shared by the mortality and cancer cards.
  function updateHrCard(ids, hrAvg, hrAvgLow, hrAvgHigh, subText) {
    document.getElementById(ids.estimate).textContent = hrAvg.toFixed(2);
    document.getElementById(ids.sub).textContent = subText;
    const lo = Math.log(0.3), hi = Math.log(3.0);
    const pos = (x) => Math.min(100, Math.max(0, ((Math.log(x) - lo) / (hi - lo)) * 100));
    document.querySelector('#' + ids.gauge + ' .gauge-ref').style.left = pos(1) + '%';
    document.getElementById(ids.marker).style.left = pos(hrAvg) + '%';
    const band = document.getElementById(ids.band);
    band.style.left = pos(hrAvgLow) + '%';
    band.style.width = pos(hrAvgHigh) - pos(hrAvgLow) + '%';
    document.getElementById(ids.gauge).setAttribute('aria-label',
      `Hazard ratio ${hrAvg.toFixed(2)} vs average, range ${hrAvgLow.toFixed(2)} to ${hrAvgHigh.toFixed(2)}`);
  }

  function updateMortality(result) {
    const m = result.mortality;
    updateHrCard(
      { estimate: 'hr-estimate', sub: 'hr-sub', gauge: 'hr-gauge', marker: 'hr-marker', band: 'hr-band' },
      m.hrAvg, m.hrAvgLow, m.hrAvgHigh,
      `${fmtPctFromHr(m.hrAvg)} · plausible range ${m.hrAvgLow.toFixed(2)}–${m.hrAvgHigh.toFixed(2)}`
    );
  }

  function updateCancer(result) {
    const c = result.cancer;
    updateHrCard(
      { estimate: 'cancer-estimate', sub: 'cancer-sub', gauge: 'cancer-gauge', marker: 'cancer-marker', band: 'cancer-band' },
      c.hrAvg, c.hrAvgLow, c.hrAvgHigh,
      `${fmtPctFromHr(c.hrAvg)} · plausible range ${c.hrAvgLow.toFixed(2)}–${c.hrAvgHigh.toFixed(2)}`
    );
    const cancerCoverage = document.getElementById('cancer-coverage');
    if (c.noData.length) {
      //cancerCoverage.textContent = 'No cancer-specific data yet for: ' + c.noData.join(', ') + ' — those still count in all-cause mortality above.';
      cancerCoverage.style.display = '';
    } else {
      cancerCoverage.style.display = 'none';
    }
  }

  function updateCvd(result) {
    const c = result.cvd;
    updateHrCard(
      { estimate: 'cvd-estimate', sub: 'cvd-sub', gauge: 'cvd-gauge', marker: 'cvd-marker', band: 'cvd-band' },
      c.hrAvg, c.hrAvgLow, c.hrAvgHigh,
      `${fmtPctFromHr(c.hrAvg)} · plausible range ${c.hrAvgLow.toFixed(2)}–${c.hrAvgHigh.toFixed(2)}`
    );
    const cvdCoverage = document.getElementById('cvd-coverage');
    if (c.noData.length) {
      //cvdCoverage.textContent = 'No CVD-specific data yet for: ' + c.noData.join(', ') + ' — those still count in all-cause mortality above.';
      cvdCoverage.style.display = '';
    } else {
      cvdCoverage.style.display = 'none';
    }
  }

  function updateBand(id, score) {
    // Map points vs the average person (-3..+3) to marker position. Marker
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

  function updateContrib(outputId, contribs, field) {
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
      const effect = field === 'hr' ? `mortality ${fmtPctFromHr(c.hrDelta)}` : fmtSigned(c.pointsDelta);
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
      if (id !== 'age' && id !== 'sex') {
        state.profileId = 'custom';
        const select = document.getElementById('profile-select');
        if (select) select.value = 'custom';
      }
      if (state.mode === 'explore') state.exploreInputId = id;
      update(engine.evaluate(model, state));
    });

    document.getElementById('inputs').addEventListener('click', (e) => {
      if (state.mode !== 'explore') return;
      const card = e.target.closest('.input');
      if (!card) return;
      const id = card.id.replace('card-', '');
      if (id !== state.exploreInputId) {
        state.exploreInputId = id;
        update(engine.evaluate(model, state));
      }
    });

    document.getElementById('inputs').addEventListener('change', () => announceResult());

    document.getElementById('reset').addEventListener('click', () => {
      const baselineId = state.baselineId;
      const p = baselines.profileForPopulation(baselineId);
      Object.assign(state, engine.defaults(model), p.values, { baselineId, profileId: 'country' });
      syncInputs();
      const select = document.getElementById('profile-select');
      if (select) select.value = 'country';
      update(engine.evaluate(model, state));
      announceResult();
    });

    document.getElementById('baseline-select').addEventListener('change', (e) => {
      state.baselineId = e.target.value;
      if (state.profileId === 'country') {
        applyProfile('country');
      } else {
        update(engine.evaluate(model, state));
      }
      announceResult();
    });

    document.getElementById('profile-select').addEventListener('change', (e) => {
      if (e.target.value === 'custom') return;
      applyProfile(e.target.value);
      announceResult();
    });

    document.getElementById('profile-summary').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mode]');
      if (!btn) return;
      state.mode = btn.dataset.mode;
      update(engine.evaluate(model, state));
      announceResult();
    });

    document.getElementById('profile-summary').addEventListener('change', (e) => {
      if (e.target.id === 'explore-input') {
        state.exploreInputId = e.target.value;
        update(engine.evaluate(model, state));
      }
      if (e.target.id === 'stack-toggle') {
        state.stackOn = e.target.checked;
        update(engine.evaluate(model, state));
      }
    });
  }

  // ------------------------------------------------------------- init

  renderInputs();
  renderStartControls();
  renderOutputs();
  wireEvents();
  update(engine.evaluate(model, state));

  const versionEl = document.getElementById('model-version');
  if (versionEl) versionEl.textContent = model.meta.version;
})();
