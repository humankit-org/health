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

  const versionEl = document.getElementById('model-version');
  if (versionEl) versionEl.textContent = model.meta.version;
})();
