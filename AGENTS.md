# Health checker — health.humankit.org

## What this is / the goal

An interactive **HumanKit** tool: **"sliders in, metrics out."** The visitor
sets lifestyle inputs — exercise, weight, sleep, smoking, alcohol, diet, stress —
and gets back concrete, cited estimates: all-cause mortality hazard, cancer and
CVD mortality hazard, life expectancy, and qualitative cognition/wellbeing.

The appeal is playfulness and tangibility: it makes population-level health
research feel personal. The danger is pseudoscience. The rules below keep it
honest.

## The hard rules (non-negotiable)

1. **Privacy by design: all inputs stay in the browser.** Never transmit or
   log health inputs — not even "anonymously." Calculator inputs may live only
   in tab-scoped `sessionStorage` (`health.state`) so navigation between the
   calculator and About/Sources preserves them; they clear when the tab closes.
   Model preferences may live in `localStorage` (`health.combiner`) and must
   contain no health inputs. The privacy statement lives on `sources.html`.
2. **Every estimate cites its source** — published epidemiological studies,
   actuarial life tables, WHO/World Bank statistics. No invented coefficients.
3. **Mandatory disclaimer:** these are rough population-level associations for
   education — not medical advice, and not predictions about any individual.
   It lives on `sources.html` (linked from the calculator).
4. **Humility in presentation:** show ranges, not false precision. Cognition
   and happiness rest on weak, correlational research; the design must
   communicate that uncertainty instead of faking exactness.
5. **The product is concrete attribution.** The old UI was better than the
   score-first redesign because every slider showed a sourced risk change. Keep
   that. Do not replace it with an abstract score, checklist, or "levers" that
   do not name a risk value.

GENERALLY: Remember, crucial pillars of the site: 
* each slider says it's medicinal research numbers below it, so each slider acts as a small summary of research paper(s), and you can see the effect of the slider on the output numbers (to the right, doesn't have to match exactly, but you should see a positive effect for a positively effecting slider). 
* Simplicity in using the site is important. Not too many words or explicitly marking or saying a bunch of stuff. User-facing frame is ONLY sliders with % chips underneath them, and the stats to the right with dropdown menus that let you see what contributes to each stat, ideally by how much quantitatively. Any more is complicated. If you want to add more, run it thoroughly by me.

## Current status

**v1.1.0 (continuous joint model + combiner rails — branch `main`).**
Plain HTML/CSS/JS, zero build step, zero runtime dependencies.

The headline model is Li 2018's joint model for the five core factors, multiplied
by the sourced marginal effects of every other applicable input, then passed
through configurable diminishing-returns rails outside the realistic envelope:

- **All-cause / life expectancy:** Li 2018 two-axis table (smoking status ×
  0–4 non-smoking factors), applied to UN WPP 2024 `ex(age)` curves for the
  selected country/sex. BMI, activity, diet, and alcohol are graded
  continuously between Li's published band anchors (low-risk thresholds
  unchanged); smoking stays discrete. Non-core extras multiply their own
  relative hazard on top; expected age is derived from the combined all-cause
  hazard and bounds.
- **Cancer / CVD:** Li 2018 Table 2 joint count-specific HRs (0–5 low-risk
  factors), multiplied by matching non-core extras. The count model stays
  discrete.
- **Diminishing returns:** in log space, identity inside the realistic
  envelope (all-cause `0.688×–4.42×`, cancer `0.51×–1.47×`, CVD
  `0.33×–1.85×`); beyond the edges the configured tail function compresses the
  excess. Function choice (`none`/`smooth`/`logistic`/`bracket`) and an
  optional domain-grouping mode are preferences selectable on `sources.html`
  (only those preferences are stored in `localStorage`). Calculator inputs are
  kept only in the current tab's `sessionStorage` (`health.state`) so navigation
  to About/Sources and back preserves them; they clear when the tab closes.
  Parameters live in `js/factors.js` (`combiner`).
- **Measured inputs:** when enabled, VO₂ max maps to activity-equivalent
  minutes (Kodama 2009 × Arem 2015, anchored at 33 = 60 min/week) and body fat
  maps to a BMI-equivalent (Deurenberg 1991). They supersede cardio and
  height/weight respectively — never stack; they are part of the core, not
  re-multiplied as extras.
- **Per-input chips:** the old marginal `engine.evaluateRaw` contributions,
  rebased to each input's default value (`hrDelta`/`pointsDelta`). Chips are
  only rendered when the displayed effect is non-zero, so the starting profile
  shows no chips (e.g. BMI 29.8 shows just `BMI 29.8`; BMI 24 shows all stored
  BMI chips: all-cause `−17%` and CVD `−20%`; BMI has no cancer marginal effect
  in the model). They are summaries of each slider's own research, not
  decompositions of the joint headline totals on the right. Step-based chips
  keep exact published band values and visually ease between them (~180 ms)
  instead of interpolating synthetic values inside study bands; reduced-motion
  users get immediate updates.
- **Page frame:** inputs with `%` chips on the left; all-cause (+ expected
  age), cancer, CVD with one “What affects this” dropdown each on the right —
  the mortality dropdowns list the sliders currently affecting that metric,
  largest effect first, with source links, the numeric % effect, a green
  smiley / red frowning face per entry, and an open-only note "From biggest to
  smallest impacting factors"; the dropdown also shows small yellow pills when
  a diminishing-returns bound or a null-including CI applies; cognition/happiness keep the numeric
  contribution list. Small
  cognition/happiness cards; findings. No percentile card, no band lines, no
  notes on the calculator page. Each “What affects this” dropdown also has a
  small “how is the number calculated” link to the highlighted joint-study
  paragraph on `sources.html`. All method/limitations live on `sources.html`.
  The combiner controls sit in a rounded box on `sources.html`; their custom
  dropdowns show a formula + small graph infobox when an option is hovered or
  focused, and the current profile's outputs preview is always visible beside
  them (no toggle button). The population baseline dropdown is sorted
  alphabetically and defaults to the European Union.

See `MODEL.md` for the full history, the rejected approaches, and the
implementation plan.

```
index.html          main page: old dashboard layout (inputs + concrete outputs)
sources.html        method, limitations, full disclaimer, reference list
MODEL.md            branch history, joint-model decisions, merge plan
PLAN.md             staged migration plan and remaining data blockers
README.md           short project intro and run/test instructions
AGENTS.md           this file
css/style.css       all styling
js/factors.js       THE MODEL — marginal effects, score metadata, joint tables,
                    sources, defaults audit. Every number + citation.
js/engine.js        marginal math: values -> isolated effects, contributions,
                    findings, mind bands. No DOM. Also runs in node.
js/score.js         joint score/percentile/two-axis LE math, continuous anchors,
                    measured-input conversions. No DOM.
js/combiner.js      non-core marginal aggregation (multiply or domain-mean),
                    diminishing-returns rails, model preference storage. No DOM.
js/state.js         tab-scoped sessionStorage persistence for calculator inputs. No DOM.
js/life.js          Gompertz relative shape + real ex(age) helpers. No DOM.
js/life-tables.js   UN WPP 2024 age-specific ex tables (data).
js/baselines.js     selectable populations + WPP attachment (data).
js/joint.js         joint all-cause/cancer/CVD/LE facade. No DOM.
js/app.js           main-page DOM rendering/wiring only; no numbers in this file
js/sources.js       renders the reference list on sources.html
tests/engine.test.js  marginal/data-integrity tests
tests/score.test.js   score/baseline/life tests
tests/joint.test.js   joint cause-specific/LE tests
tests/combiner.test.js combiner rails/domain/settings tests
tests/state.test.js     session state sanitize/persistence tests
scripts/check-sources.js manual PubMed/Crossref metadata check (needs network)
AUDIT-2026-12-22.md     audit findings, owner decisions, implementation status
```

Cloudflare Pages deployment planned, not confirmed. Site is fully static; serve
the repo root and it's deployed.

## The golden rule of the data model

**Every number lives in a data file, next to the study it came from.**
Marginal effects, score metadata, the two-axis table, the cause-specific joint
tables, and their sources live in `js/factors.js`. Selectable populations and
WPP attachment live in `js/baselines.js`. Never put a health coefficient in
`engine.js`, `score.js`, `joint.js`, `life.js`, or `app.js`.

Each marginal effect has `source` (key into the `sources` map with DOI/PMID),
`note` (what the study found + any approximation), `evidence`
(high|moderate|low), and CI bounds where published.

Citation numbers come from `engine.sourceIndex(model)`; both pages use it, and
every `[n]` on the main page deep-links to `sources.html#ref-n`. To change a
number: edit it + its note/source in the same commit, then run both test suites
(the tests audit sorted steps, bracketing CIs, existing sources, joint-table
monotonicity, and profile ranges).

## Model rules (read before changing the math)

1. **Li 2018's joint model is the core; non-core extras multiply on top.**
   Never multiply everything naively as the old clamp total did. Core factors
   (BMI, smoking, activity, diet, alcohol, measured supersession inputs) come
   only from Li; other inputs with sourced effects multiply their current/reference
   HR ratio per matching output, with diminishing-returns rails outside the
   realistic envelope. No hard clamp.
2. **No hard clamp in the headline.** The `[0.45, 4.0]` clamp may remain only
   inside the legacy marginal engine and any explicitly labelled naive-stack
   toy. Diminishing returns are configurable rails in `factors.js`.
3. **Smoking is a separate axis for all-cause/LE.** Do not let the other four
   factors cancel smoking.
4. **Only sourced effects move an output.** Extras with a mortality/cancer/CVD
   effect multiply that output (or average within a domain when domain mode is
   on); mind-only or other non-applicable inputs never touch mortality totals.
   Core inputs are excluded from the extras product so nothing is counted twice.
5. **Every total says what `1.0×` means.** The current default is the model's
   starting profile; it is healthier than the population average. Do not call
   it "average" without fixing the profile.
6. **Do not add a BMI multiplier to the joint model.** Two quick fixes were
   tested and rejected (see `MODEL.md`). The clean fix is a calibrated
   adiposity×PA axis.
7. **No invented absolute risks.** An HR is a relative hazard. Show 10-year
   risk only when baseline `qx`/cause-specific rates are sourced.

## Design decisions (all reversible)

- **Old UI is the base.** Inputs are sliders/segmented controls/toggles;
  outputs are cards with a big number, range, and contribution list. The
  redesign's score-first layout, checklist, myth cards, Explore mode, and
  naive stack are not the product.
- **Per-input chips stay.** Every input shows its `%` association relative to
  the starting profile (e.g. `all-cause −17% [73]`); zero-effect chips
  (`±0%`/`±0.0`) are hidden, so the default profile has none. Chips overlap
  and are not additive.
- **All-cause, cancer, CVD, and LE use joint models.** The old marginal cards
  are for attribution; the headline numbers come from `joint.js`.
- **Percentile is secondary.** Small "better than ~X% of US adults" card; label
  it US-only, NHANES 2013–2014, five core factors.
- **Age and country baselines.** Age input (no marginal effect) + WPP `ex(age)`
  + World Bank LE at birth. The old US-at-birth baseline is retired; the
  population dropdown is alphabetical and defaults to the European Union.
- **Smoking dose.** Current smokers get a cigarettes/day slider; Li 2018
  1–14/15–24/≥25/day categories scale the smoking axis. Cancer/CVD separate
  smoking from the Li count and multiply the smoking marginal (relative to
  never) by the same dose ratio.
- **Defaults audit.** Every input has a status/note in `factors.js`; the audit
  table is not currently rendered. 7 high-impact anchors are sourced; 21 remain
  illustrative. Country default profiles exist in `baselines.js` but are not
  auto-applied; selecting a population baseline changes only the life table.
- **Mind outputs** remain qualitative bands with fuzz and low-evidence badges.
  They are not part of the joint total.
- **Findings** are sourced facts attached to matching inputs, not a substitute
  for the output cards.
- **Supersession:** measured VO2 max replaces cardio; measured body fat
  replaces BMI. Never stack them.

## Known limitations (keep visible)

- **BMI within-category compression:** all-cause/LE now grade BMI continuously
  between Li 2018's band anchors; cancer/CVD still use Li's 0–5 count table, so
  within-band moves change all-cause/expected age first. The PA×adiposity
  interaction is not modelled yet (`AUDIT.md` §7).
- **Cause-specific smoking:** Li's count table includes smoking as one of five
  factors; it is not a smoking-separate axis for cancer/CVD.
- **Reference:** the starting profile is not the population median/average.
- **Country diets** are regional proxies; the internal score distribution is
  US-only (no longer shown on the calculator page).
- **Cause-specific baseline rates** for absolute cancer/CVD risk are missing.
- **Step functions:** cancer/CVD and smoking use Li's discrete bands; the
  all-cause core factors are graded continuously. Do not pretend the count
  model is smooth.
- **Two-axis table** is an approximate read from Li 2018 eFigure 4.

## Architecture constraints

- Static, fully client-side. No backend, and **no database — ever, by design.**
- No dependencies required to start. Native `<input type="range">` goes a long
  way; justify any library added later.
- Model the estimates as a small, readable, cited data structure rather than
  burying magic numbers in code.
- `factors.js`, `engine.js`, `score.js`, `life.js`, `baselines.js`, and
  `joint.js` use a dual-export pattern (browser global + CommonJS) so tests can
  require them without a bundler.

## Local development

- Serve: `python3 -m http.server 8000` (or any static server) →
  http://localhost:8000. Opening `index.html` directly also works (no modules,
  no fetch).
- Test: `node tests/engine.test.js`, `node tests/score.test.js`,
  `node tests/joint.test.js`, `node tests/combiner.test.js`, and
  `node tests/state.test.js` — run all five after any change to the model,
  data, or state files.
- Quick syntax check: `node --check js/app.js` etc.

## Related

Umbrella project context: `../AGENTS.md` (local-only file). The landing page
links here as `health.humankit.org`.
