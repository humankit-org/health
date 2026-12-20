/*
 * sources.js — renders the reference list on sources.html.
 *
 * Citation numbers come from engine.sourceIndex, the same function the main
 * page uses, so a "[7]" link on index.html always lands on the same source
 * here (index.html links to sources.html#ref-7).
 */

(function () {
  'use strict';

  const model = globalThis.HEALTH_MODEL;
  const refs = globalThis.HEALTH_ENGINE.sourceIndex(model);

  const items = Object.entries(refs)
    .sort((a, b) => a[1] - b[1])
    .map(([key, n]) => {
      const s = model.sources[key];
      const pmid = s.pmid ? ` · <a href="https://pubmed.ncbi.nlm.nih.gov/${s.pmid}/">PubMed</a>` : '';
      const linkLabel = /doi\.org/i.test(s.url) ? 'DOI' : 'Link';
      return `<li id="ref-${n}" value="${n}">${s.authors} (${s.year}). <em>${s.title}</em>. ${s.journal}.
        <a href="${s.url}">${linkLabel}</a>${pmid}</li>`;
    });
  document.getElementById('ref-list').innerHTML = items.join('');

  function defaultValue(input) {
    if (input.kind === 'slider') return `${input.default} ${input.unit || ''}`.trim();
    if (input.kind === 'segmented') {
      const o = (input.options || []).find((x) => x.value === input.default);
      return o ? o.label : String(input.default);
    }
    if (input.kind === 'toggle') return input.default ? 'On' : 'Off';
    return String(input.default);
  }

  function defaultSourceLinks(d) {
    const keys = d.source ? (Array.isArray(d.source) ? d.source : [d.source]) : [];
    return keys.map((key) => {
      const n = refs[key];
      return n ? `<a href="#ref-${n}">[${n}]</a>` : '';
    }).filter(Boolean).join(' ') || '—';
  }

  const defaultsHost = document.getElementById('defaults-list');
  if (defaultsHost) {
    defaultsHost.innerHTML = model.inputs.map((input) => {
      const d = (model.defaults && model.defaults[input.id]) || { status: 'illustrative', note: 'No audit entry yet.' };
      return `<tr><td>${input.label}</td><td>${defaultValue(input)}</td><td><span class="default-status ${d.status}">${d.status}</span></td><td>${d.note}</td><td class="default-source">${defaultSourceLinks(d)}</td></tr>`;
    }).join('');
  }

  const notesHost = document.getElementById('input-notes-list');
  if (notesHost) {
    notesHost.innerHTML = model.inputs
      .filter((input) => input.hint)
      .map((input) => `<p><strong>${input.label}:</strong> ${input.hint}</p>`)
      .join('');
  }

  const combiner = globalThis.HEALTH_COMBINER;

  const versionEl = document.getElementById('model-version');
  if (versionEl) versionEl.textContent = model.meta.version;

  // ------------------------------------------- combiner / diminishing-returns

  const upperSelect = document.getElementById('combiner-upper');
  const lowerSelect = document.getElementById('combiner-lower');
  const domainsToggle = document.getElementById('combiner-domains');
  const paramsHost = document.getElementById('combiner-params');
  const peekButton = document.getElementById('peek-outputs');
  const peekPanel = document.getElementById('peek-outputs-panel');

  if (combiner && (upperSelect || lowerSelect || domainsToggle)) {
    const engine = globalThis.HEALTH_ENGINE;
    const joint = globalThis.HEALTH_JOINT;
    const calcState = globalThis.HEALTH_STATE;
    const baselines = globalThis.HEALTH_BASELINES;
    const baselineIds = baselines ? baselines.populations.map((p) => p.id) : ['us'];
    const cfg = model.combiner || {};
    const functions = cfg.functions || {};
    const LABELS = {
      none: 'None — no compression',
      smooth: 'Smooth exponential tail',
      logistic: 'Logistic tail',
      bracket: 'Piecewise brackets',
    };
    const optionsHtml = Object.keys(functions).map((name) =>
      `<option value="${name}">${LABELS[name] || name}</option>`
    ).join('');
    if (upperSelect) upperSelect.innerHTML = optionsHtml;
    if (lowerSelect) lowerSelect.innerHTML = optionsHtml;

    function fmt(x) {
      if (x === Infinity) return '∞';
      return Number.isInteger(x) ? String(x) : String(Number(x.toFixed(4)));
    }

    function describe(name) {
      const p = functions[name] || {};
      if (name === 'none') return 'raw product beyond the edge (identity)';
      if (name === 'smooth') return `L = ${fmt(p.tailLog)} log units; asymptote ${fmt(Math.exp(p.tailLog))}× of the edge gap`;
      if (name === 'logistic') {
        const k = p.k !== undefined ? p.k : p.tailLog / 2;
        return `L = ${fmt(p.tailLog)} log units, k = ${fmt(k)}; slope 1 at the edge`;
      }
      if (name === 'bracket') {
        const parts = (p.brackets || []).map((b) =>
          `${b.width === Infinity ? 'beyond' : fmt(b.width) + ' log'} at ${Math.round(b.keep * 100)}%`
        );
        return `keeps ${parts.join(' · ')}`;
      }
      return '';
    }

    function renderParams(settings) {
      if (!paramsHost) return;
      const rails = cfg.rails || {};
      const railText = Object.entries(rails).map(([key, r]) =>
        `${key === 'allCause' ? 'all-cause' : key} ${fmt(r.lowHr)}×–${fmt(r.highHr)}×`
      ).join(' · ');
      const modeText = settings.mode === 'domains'
        ? 'grouped by domain (geometric mean within domain, then multiplied across)'
        : 'plain multiplication';
      const domainText = Object.keys(cfg.domains || {}).join(', ');
      paramsHost.innerHTML = `
        <p><strong>Current settings (from <code>js/factors.js</code>):</strong>
        rails ${railText}. Upper: <strong>${settings.upper}</strong> — ${describe(settings.upper)}.
        Lower: <strong>${settings.lower}</strong> — ${describe(settings.lower)}.
        Mode: <strong>${modeText}</strong>${settings.mode === 'domains' ? ` (${domainText})` : ''}.</p>`;
    }

    function syncControls(settings) {
      if (upperSelect) upperSelect.value = settings.upper;
      if (lowerSelect) lowerSelect.value = settings.lower;
      if (domainsToggle) domainsToggle.checked = settings.mode === 'domains';
    }

    function pctFromHr(hr) {
      const pct = Math.round((1 - hr) * 100);
      if (pct > 0) return '−' + pct + '%';
      if (pct < 0) return '+' + Math.abs(pct) + '%';
      return '±0%';
    }

    function peekState() {
      const values = engine.defaults(model);
      values.baselineId = 'us';
      if (calcState) {
        Object.assign(values, calcState.loadState(model, null, {
          baselineIds,
          defaultBaseline: 'us',
        }));
      }
      return values;
    }

    function renderPeek(settings) {
      if (!peekPanel || !engine || !joint) return;
      const values = peekState();
      const population = baselines
        ? (baselines.populations.find((p) => p.id === values.baselineId) || baselines.populations[0])
        : null;
      let headline;
      let marginal;
      try {
        headline = joint.evaluate(model, values, {
          baseline: population || undefined,
          combiner: settings,
        });
        marginal = engine.evaluate(model, values);
      } catch (e) {
        peekPanel.innerHTML = '<p class="peek-foot">Could not compute outputs for the saved profile.</p>';
        return;
      }
      const le = headline.lifeExpectancy;
      const baselineLabel = population ? population.label : 'default baseline';
      const stat = (label, value, unit, sub) => `
        <div class="peek-stat">
          <span class="peek-stat-label">${label}</span>
          <span class="peek-stat-value">${value}<span class="peek-stat-unit"> ${unit}</span></span>
          <span class="peek-stat-sub">${sub}</span>
        </div>`;
      peekPanel.innerHTML = `
        <div class="peek-head">
          <h3>Current outputs</h3>
          <span>${baselineLabel}</span>
        </div>
        <div class="peek-grid">
          ${stat('Expected age at death', le.estimate.toFixed(1), 'years',
            `range ${le.low.toFixed(1)}–${le.high.toFixed(1)}`)}
          ${stat('All-cause mortality', headline.allCause.hr.toFixed(2), '×',
            `${pctFromHr(headline.allCause.hr)} vs starting · ${headline.allCause.hrLow.toFixed(2)}–${headline.allCause.hrHigh.toFixed(2)}`)}
          ${stat('Cancer mortality', headline.cancer.hr.toFixed(2), '×',
            `${pctFromHr(headline.cancer.hr)} · ${headline.cancer.hrLow.toFixed(2)}–${headline.cancer.hrHigh.toFixed(2)}`)}
          ${stat('CVD mortality', headline.cvd.hr.toFixed(2), '×',
            `${pctFromHr(headline.cvd.hr)} · ${headline.cvd.hrLow.toFixed(2)}–${headline.cvd.hrHigh.toFixed(2)}`)}
        </div>
        <div class="peek-mind">
          <span>Cognition: <strong>${marginal.scores.cognition.label}</strong></span>
          <span>Happiness: <strong>${marginal.scores.happiness.label}</strong></span>
        </div>
        <p class="peek-foot">Using this tab's current calculator inputs and the settings above.
          <a href="index.html">Open calculator →</a></p>`;
    }

    let current = combiner.loadSettings(model);
    let peekOpen = false;
    syncControls(current);
    renderParams(current);
    renderPeek(current);

    const syncPeek = () => {
      if (!peekButton || !peekPanel) return;
      peekPanel.hidden = !peekOpen;
      peekButton.setAttribute('aria-expanded', peekOpen ? 'true' : 'false');
      peekButton.title = peekOpen ? 'Hide current calculator outputs' : 'Show current calculator outputs';
      if (peekOpen) renderPeek(current);
    };
    if (peekButton && peekPanel) {
      peekButton.addEventListener('click', () => {
        peekOpen = !peekOpen;
        syncPeek();
      });
      syncPeek();
    }

    const onSelect = () => {
      current = combiner.saveSettings(model, {
        ...current,
        upper: upperSelect ? upperSelect.value : current.upper,
        lower: lowerSelect ? lowerSelect.value : current.lower,
        mode: domainsToggle ? (domainsToggle.checked ? 'domains' : 'multiply') : current.mode,
      });
      syncControls(current);
      renderParams(current);
      renderPeek(current);
    };
    if (upperSelect) upperSelect.addEventListener('change', onSelect);
    if (lowerSelect) lowerSelect.addEventListener('change', onSelect);
    if (domainsToggle) domainsToggle.addEventListener('change', onSelect);

    const reload = () => {
      current = combiner.loadSettings(model);
      syncControls(current);
      renderParams(current);
      renderPeek(current);
    };
    window.addEventListener('storage', (e) => {
      if (!e.key || e.key === combiner.STORAGE_KEY) reload();
    });
    window.addEventListener('pageshow', reload);
  }
})();
