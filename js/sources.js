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
    const optionNames = Object.keys(functions);

    function fmt(x) {
      if (x === Infinity) return '∞';
      return Number.isInteger(x) ? String(x) : String(Number(x.toFixed(4)));
    }

    function fmtPct(keep) {
      return Number((Number(keep) * 100).toFixed(1)) + '%';
    }

    function describe(name) {
      const p = functions[name] || {};
      if (name === 'none') return 'raw product beyond the edge (identity)';
      if (name === 'smooth') return `L = ${fmt(p.tailLog)} log units; asymptote ${(Math.exp(p.tailLog)).toFixed(2)}× of the edge gap`;
      if (name === 'logistic') {
        const k = p.k !== undefined ? p.k : p.tailLog / 2;
        return `L = ${fmt(p.tailLog)} log units, k = ${fmt(k)}; slope 1 at the edge`;
      }
      if (name === 'bracket') {
        const parts = (p.brackets || []).map((b) =>
          `${b.width === Infinity ? 'beyond' : fmt(b.width) + ' log'} at ${fmtPct(b.keep)}`
        );
        return `keeps ${parts.join(' · ')}`;
      }
      return '';
    }

    function tailInfo(name) {
      const p = functions[name] || {};
      if (name === 'none') {
        return {
          formula: 'tail(d) = d',
          params: '',
          text: 'No compression: the full log-distance beyond the rail edge passes through unchanged.',
        };
      }
      if (name === 'smooth') {
        const L = Number(p.tailLog);
        return {
          formula: 'tail(d) = L · (1 − e<sup>−d / L</sup>)',
          params: `L = ${fmt(L)} log units`,
          text: `Exponential tail with slope 1 at the edge: compression grows quickly, then flattens toward an asymptote of ${fmt(L)} log units (≈ ${(Math.exp(L)).toFixed(2)}× the edge gap).`,
        };
      }
      if (name === 'logistic') {
        const L = Number(p.tailLog);
        const k = p.k !== undefined ? Number(p.k) : L / 2;
        return {
          formula: 'tail(d) = L · (2 / (1 + e<sup>−d / k</sup>) − 1)',
          params: `L = ${fmt(L)}, k = ${fmt(k)} log units`,
          text: `S-shaped tail with slope 1 at the edge: it bends over smoothly and flattens toward the same asymptote of ${fmt(L)} log units (≈ ${(Math.exp(L)).toFixed(2)}×).`,
        };
      }
      if (name === 'bracket') {
        const brackets = Array.isArray(p.brackets) ? p.brackets : [];
        const parts = brackets.map((b, i) => {
          const width = Number(b.width);
          const pct = fmtPct(b.keep);
          return {
            param: Number.isFinite(width)
              ? `keep ${i + 1} = ${pct} for ${fmt(width)} log`
              : `keep ${i + 1} = ${pct} thereafter`,
            text: Number.isFinite(width)
              ? `the next ${fmt(width)} log keeps ${pct}`
              : `beyond that keeps ${pct}`,
          };
        });
        return {
          formula: 'tail(d) = Σ keepᵢ · overlapᵢ(d)',
          params: parts.map((part) => part.param).join(' · '),
          text: `Piecewise-linear concave tail: integrates the bracket keep rates — ${parts.map((part) => part.text).join('; ')}.`,
        };
      }
      return { formula: '', params: '', text: describe(name) };
    }

    function graphSvg(name) {
      const p = functions[name] || {};
      const label = LABELS[name] || name;
      const xMax = name === 'none' ? 1.1 : 1.25;
      const L = Number(p.tailLog);
      const vMax = name === 'none' ? xMax : combiner.tail(model, name, xMax);
      const yMax = name === 'none'
        ? xMax
        : Math.max((Number.isFinite(L) && L > 0 ? L * 1.5 : 0), (vMax || 0.5) * 1.25);
      const W = 252, H = 118, ml = 34, mr = 8, mt = 8, mb = 22;
      const pw = W - ml - mr, ph = H - mt - mb;
      const X = (d) => ml + (d / xMax) * pw;
      const Y = (v) => mt + ph - (Math.min(v, yMax) / yMax) * ph;
      const pts = [];
      const steps = 64;
      for (let i = 0; i <= steps; i++) {
        const d = (xMax * i) / steps;
        const v = combiner.tail(model, name, d);
        pts.push(`${X(d).toFixed(1)},${Y(v).toFixed(1)}`);
      }
      const curve = `M${pts.join(' L')}`;
      const diagEnd = Math.min(xMax, yMax);
      const diagonal = `M${X(0).toFixed(1)},${Y(0).toFixed(1)} L${X(diagEnd).toFixed(1)},${Y(diagEnd).toFixed(1)}`;
      let extras = '';
      if (name === 'smooth' || name === 'logistic') {
        if (Number.isFinite(L) && L > 0 && L <= yMax) {
          const y = Y(L).toFixed(1);
          extras += `<line x1="${ml}" y1="${y}" x2="${ml + pw}" y2="${y}" class="graph-asymptote"/>`;
          extras += `<text x="${ml + pw - 2}" y="${(Number(y) - 3).toFixed(1)}" text-anchor="end" class="graph-label">L</text>`;
        }
      }
      if (name === 'bracket') {
        const brackets = Array.isArray(p.brackets) ? p.brackets : [];
        let acc = 0;
        for (let i = 0; i < brackets.length - 1; i++) {
          acc += Number(brackets[i].width);
          if (acc > 0 && acc < xMax) {
            const x = X(acc).toFixed(1);
            extras += `<line x1="${x}" y1="${mt}" x2="${x}" y2="${mt + ph}" class="graph-break"/>`;
          }
        }
      }
      return `<svg class="info-graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}: counted log-distance versus raw distance beyond the rail edge">
        <title>${label}: counted log-distance (solid curve) versus raw log-distance beyond the rail edge (dashed line)</title>
        <line x1="${ml}" y1="${mt + ph}" x2="${ml + pw}" y2="${mt + ph}" class="graph-axis"/>
        <line x1="${ml}" y1="${mt}" x2="${ml}" y2="${mt + ph}" class="graph-axis"/>
        <path d="${diagonal}" class="graph-ideal"/>
        ${extras}
        <path d="${curve}" class="graph-curve"/>
        <text x="${ml + pw}" y="${H - 5}" text-anchor="end" class="graph-label">raw distance d →</text>
        <text x="${ml - 4}" y="${mt + 2}" text-anchor="end" class="graph-label">counted</text>
      </svg>`;
    }

    function renderInfo(host, name, side) {
      if (!host) return;
      const info = tailInfo(name);
      const sideText = side === 'lower' ? 'lower (benefit) rail' : 'upper (harm) rail';
      host.innerHTML = `
        <div class="info-head"><strong>${LABELS[name] || name}</strong><span>${sideText}</span></div>
        ${info.formula ? `<div class="info-formula">${info.formula}</div>` : ''}
        ${info.params ? `<div class="info-params">${info.params}</div>` : ''}
        <p class="info-text">${info.text}</p>
        ${graphSvg(name)}
        <p class="info-caption">Solid: counted tail(d) · dashed: no compression.</p>`;
      host.hidden = false;
    }

    let activeClose = null;

    function setupCombobox(side, onChange) {
      const input = document.getElementById('combiner-' + side);
      const button = document.getElementById('combiner-' + side + '-button');
      const valueEl = document.getElementById('combiner-' + side + '-value');
      const popup = document.getElementById('combiner-' + side + '-popup');
      const list = document.getElementById('combiner-' + side + '-list');
      const info = document.getElementById('combiner-' + side + '-info');
      const wrapper = document.querySelector('[data-combiner-side="' + side + '"] .combiner-select');
      if (!input || !button || !valueEl || !popup || !list || !info || !wrapper) {
        return { setSelected() {}, close() {} };
      }
      list.innerHTML = optionNames.map((name) =>
        `<li class="combiner-option" role="option" tabindex="-1" data-value="${name}"
             id="combiner-${side}-opt-${name}" aria-selected="false">${LABELS[name] || name}</li>`
      ).join('');
      const items = Array.from(list.querySelectorAll('[role="option"]'));
      let open = false;

      function setSelected(name) {
        const valid = optionNames.includes(name) ? name : optionNames[0];
        input.value = valid;
        valueEl.textContent = LABELS[valid] || valid;
        items.forEach((item) => {
          item.setAttribute('aria-selected', item.dataset.value === valid ? 'true' : 'false');
        });
      }

      function showInfo(name) {
        renderInfo(info, name, side);
      }

      function closeMenu(returnFocus) {
        if (!open) return;
        open = false;
        popup.hidden = true;
        info.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        if (activeClose === closeMenu) activeClose = null;
        if (returnFocus) button.focus();
      }

      function openMenu() {
        if (activeClose && activeClose !== closeMenu) activeClose();
        activeClose = closeMenu;
        open = true;
        popup.hidden = false;
        button.setAttribute('aria-expanded', 'true');
        const selectedName = optionNames.includes(input.value) ? input.value : optionNames[0];
        const selectedItem = items.find((item) => item.dataset.value === selectedName) || items[0];
        showInfo(selectedName);
        if (selectedItem) selectedItem.focus();
      }

      function choose(name) {
        setSelected(name);
        closeMenu(true);
        if (onChange) onChange(name);
      }

      button.addEventListener('click', () => {
        if (open) closeMenu(false);
        else openMenu();
      });
      button.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (!open) openMenu();
        } else if (e.key === 'Escape' && open) {
          e.preventDefault();
          closeMenu(true);
        }
      });
      items.forEach((item) => {
        item.addEventListener('mouseenter', () => showInfo(item.dataset.value));
        item.addEventListener('focus', () => showInfo(item.dataset.value));
        item.addEventListener('click', (e) => {
          e.preventDefault();
          choose(item.dataset.value);
        });
        item.addEventListener('keydown', (e) => {
          const idx = items.indexOf(item);
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            items[(idx + 1) % items.length].focus();
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            items[(idx - 1 + items.length) % items.length].focus();
          } else if (e.key === 'Home') {
            e.preventDefault();
            items[0].focus();
          } else if (e.key === 'End') {
            e.preventDefault();
            items[items.length - 1].focus();
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            choose(item.dataset.value);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            closeMenu(true);
          } else if (e.key === 'Tab') {
            closeMenu(false);
          }
        });
      });
      wrapper.addEventListener('focusout', (e) => {
        if (open && !wrapper.contains(e.relatedTarget)) closeMenu(false);
      });
      document.addEventListener('click', (e) => {
        if (open && !wrapper.contains(e.target)) closeMenu(false);
      });

      return { setSelected, close: () => closeMenu(false) };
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

    let upperBox = null;
    let lowerBox = null;

    function syncControls(settings) {
      if (upperBox) upperBox.setSelected(settings.upper);
      else if (upperSelect) upperSelect.value = settings.upper;
      if (lowerBox) lowerBox.setSelected(settings.lower);
      else if (lowerSelect) lowerSelect.value = settings.lower;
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

    upperBox = setupCombobox('upper', onSelect);
    lowerBox = setupCombobox('lower', onSelect);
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

    if (domainsToggle) domainsToggle.addEventListener('change', onSelect);

    const reload = () => {
      current = combiner.loadSettings(model);
      if (upperBox) upperBox.close();
      if (lowerBox) lowerBox.close();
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
