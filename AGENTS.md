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

1. **Privacy by design: all inputs stay in the browser.** Never store,
   transmit, or log health inputs — not even "anonymously." Say this on the
   page; it's a selling point.
2. **Every estimate cites its source** — published epidemiological studies,
   actuarial life tables, WHO/World Bank statistics. No invented coefficients.
3. **Mandatory disclaimer:** these are rough population-level associations for
   education — not medical advice, and not predictions about any individual.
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

**v1.0.0 (continuous joint model + simplified frame).** Plain HTML/CSS/JS,
zero build step, zero runtime dependencies.

The headline model is published joint models:

- **All-cause / life expectancy:** Li 2018 two-axis table (smoking status ×
  0–4 non-smoking factors), applied to UN WPP 2024 `ex(age)` curves for the
  selected country/sex. No clamp. BMI, activity, diet, and alcohol are graded
  continuously between Li's published band anchors (low-risk thresholds
  unchanged); smoking stays discrete.
- **Cancer / CVD:** Li 2018 Table 2 joint count-specific HRs (0–5 low-risk
  factors). No clamp. The count model stays discrete.
- **Measured inputs:** when enabled, VO₂ max maps to activity-equivalent
  minutes (Kodama 2009 × Arem 2015, anchored at 33 = 60 min/week) and body fat
  maps to a BMI-equivalent (Deurenberg 1991). They supersede cardio and
  height/weight respectively — never stack.
- **Per-input chips:** the old marginal `engine.evaluate` contributions,
  labelled "isolated association — not additive." They show the current study
  association (not a delta from the default) and are for attribution, not for
  producing the total.
- **Page frame:** inputs with `%` chips on the left; all-cause (+ expected
  age), cancer, CVD with one quantitative “What affects this” dropdown each on
  the right; small cognition/happiness cards; findings. No percentile card, no
  band lines, no notes on the calculator page. All method/limitations live on
  `sources.html`.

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
js/life.js          Gompertz relative shape + real ex(age) helpers. No DOM.
js/life-tables.js   UN WPP 2024 age-specific ex tables (data).
js/baselines.js     selectable populations + WPP attachment (data).
js/joint.js         joint all-cause/cancer/CVD/LE facade. No DOM.
js/app.js           main-page DOM rendering/wiring only; no numbers in this file
js/sources.js       renders the reference list on sources.html
tests/engine.test.js  marginal/data-integrity tests
tests/score.test.js   score/baseline/life tests
tests/joint.test.js   joint cause-specific/LE tests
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

1. **Never multiply the marginals into the headline total.** The old product
   overclaims, double counts, and then saturates against the clamp. The total
   must come from a published joint model.
2. **No clamp in the headline.** The joint tables are already calibrated. The
   old `[0.45, 4.0]` clamp may remain only inside the legacy marginal engine
   and any explicitly labelled naive-stack toy.
3. **Smoking is a separate axis for all-cause/LE.** Do not let the other four
   factors cancel smoking.
4. **Extras stay out of the joint total.** Sleep, stress, social, purpose,
   sauna, coffee, supplements, pollution, sun, strength, steps, sitting, VO2
   max, body fat, grip, and RHR can be shown as isolated chips, but they do not
   enter the headline. This prevents sauna/purpose from cancelling obesity or
   smoking.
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
- **Per-input chips stay.** Every input shows `mortality −31% [12]`,
  `cancer −8% [19]`, etc. These are isolated associations. A short note says
  they overlap and are not additive.
- **All-cause, cancer, CVD, and LE use joint models.** The old marginal cards
  are for attribution; the headline numbers come from `joint.js`.
- **Percentile is secondary.** Small "better than ~X% of US adults" card; label
  it US-only, NHANES 2013–2014, five core factors.
- **Age and country baselines.** Age input (no marginal effect) + WPP `ex(age)`
  + World Bank LE at birth. The old US-at-birth baseline is retired.
- **Smoking dose.** Current smokers get a cigarettes/day slider; Li 2018
  1–14/15–24/≥25/day categories scale the smoking axis.
- **Defaults audit.** Every input has a status/note in `factors.js`; the
  sources page renders the table. 7 high-impact anchors are sourced; 21 remain
  illustrative. Country defaults override BMI/alcohol/activity with WHO data.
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
- Test: `node tests/engine.test.js`, `node tests/score.test.js`, and
  `node tests/joint.test.js` — run all three after any change to the model or
  data files.
- Quick syntax check: `node --check js/app.js` etc.

## Related

Umbrella project context: `../AGENTS.md` (local-only file). The landing page
links here as `health.humankit.org`.
