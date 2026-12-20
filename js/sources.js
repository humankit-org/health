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

  if (combiner && (upperSelect || lowerSelect || domainsToggle)) {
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

    let current = combiner.loadSettings(model);
    syncControls(current);
    renderParams(current);

    const onSelect = () => {
      current = combiner.saveSettings(model, {
        ...current,
        upper: upperSelect ? upperSelect.value : current.upper,
        lower: lowerSelect ? lowerSelect.value : current.lower,
        mode: domainsToggle ? (domainsToggle.checked ? 'domains' : 'multiply') : current.mode,
      });
      syncControls(current);
      renderParams(current);
    };
    if (upperSelect) upperSelect.addEventListener('change', onSelect);
    if (lowerSelect) lowerSelect.addEventListener('change', onSelect);
    if (domainsToggle) domainsToggle.addEventListener('change', onSelect);

    const reload = () => {
      current = combiner.loadSettings(model);
      syncControls(current);
      renderParams(current);
    };
    window.addEventListener('storage', (e) => {
      if (!e.key || e.key === combiner.STORAGE_KEY) reload();
    });
    window.addEventListener('pageshow', reload);
  }
})();
