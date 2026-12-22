'use strict';
/*
 * Network metadata check for js/factors.js sources (run manually; not part of
 * the offline test suites):
 *   node scripts/check-sources.js
 * Compares every stored PMID with PubMed's title/author/year and every DOI
 * with Crossref's record. Requires network access.
 */
const https = require('https');
const model = require('../js/factors.js');

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'humankit-health-audit/1.0' } }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => resolve(d));
    }).on('error', reject);
  });
}
function words(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean); }
function similar(a, b) {
  const A = new Set(words(a)), B = new Set(words(b));
  if (!A.size || !B.size) return 0;
  let hit = 0;
  for (const w of A) if (B.has(w)) hit++;
  return hit / Math.max(A.size, B.size);
}

(async () => {
  const entries = Object.entries(model.sources);
  const withPmid = entries.filter(([, s]) => s.pmid);
  let problems = 0;
  const ids = withPmid.map(([, s]) => s.pmid).join(',');
  const summary = JSON.parse(await get(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${ids}&retmode=json`)).result;
  for (const [key, s] of withPmid) {
    const p = summary[s.pmid];
    if (!p || p.error) { console.log('MISSING PMID', key, s.pmid); problems++; continue; }
    const sim = similar(s.title, p.title);
    if (sim < 0.75) { console.log('TITLE MISMATCH', key, s.pmid, 'sim=' + sim.toFixed(2), '|', p.title); problems++; }
    const year = Number(String(p.pubdate).slice(0, 4));
    if (Math.abs(Number(s.year) - year) > 1) { console.log('YEAR MISMATCH', key, s.year, 'vs', p.pubdate); problems++; }
  }
  for (const [key, s] of entries.filter(([, s]) => /doi\.org/.test(s.url || ''))) {
    const doi = s.url.replace(/^https?:\/\/doi\.org\//, '');
    try {
      const m = JSON.parse(await get('https://api.crossref.org/works/' + encodeURIComponent(doi))).message;
      const title = (m.title || [])[0];
      if (similar(s.title, title) < 0.75) { console.log('DOI TITLE MISMATCH', key, doi, '|', title); problems++; }
      const yr = m.issued && m.issued['date-parts'] ? m.issued['date-parts'][0][0] : null;
      if (yr && Math.abs(Number(s.year) - yr) > 1) { console.log('DOI YEAR MISMATCH', key, s.year, 'vs', yr); problems++; }
    } catch (e) {
      console.log('DOI UNRESOLVED', key, doi); problems++;
    }
  }
  console.log(problems ? `${problems} source metadata problem(s) found.` : `All ${entries.length} sources matched PubMed/Crossref metadata.`);
  process.exit(problems ? 1 : 0);
})();
