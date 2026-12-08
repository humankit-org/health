# Health checker — health.humankit.org

## What this is / the goal

An interactive **HumanKit** tool: **"sliders in, metrics out."** The visitor
sets sliders for lifestyle inputs — how much they exercise, what they weigh,
sleep, smoking, alcohol, diet, stress — and gets back estimated metrics such
as **life expectancy, cognitive function, happiness, and disease risk**.

The appeal is playfulness and tangibility: it makes population-level health
research feel personal. The danger is pseudoscience — the rules below are what
keep it honest.

## The hard rules (non-negotiable)

1. **Privacy by design: all inputs stay in the browser.** Never store,
   transmit, or log health inputs — not even "anonymously." Say this on the
   page; it's a selling point.
2. **Every estimate cites its source** — published epidemiological studies,
   actuarial life tables, WHO/Our World in Data statistics. No invented
   coefficients.
3. **Mandatory disclaimer:** these are rough population-level associations for
   education — not medical advice, and not predictions about any individual.
4. **Humility in presentation:** show ranges, not false precision. "Happiness"
   and "cognitive function" rest on weak, correlational research — the design
   must communicate that uncertainty instead of faking exactness.

## Current status

Working v0.3-redesign (branch `redesign-score-first`): plain HTML/CSS/JS, zero
build step, zero runtime dependencies. The headline is now a joint 6–25
lifestyle score (Li 2018 expanded score); the old marginal model is retained
under "Advanced" for comparison. See `REDESIGN.md`.

```
index.html          main page: profile score/LE summary + inputs + Advanced
sources.html        method, limitations, full disclaimer, reference list
REDESIGN.md         full diagnosis + score-first implementation plan
AUDIT.md            source/defaults audit + verification notes
PLAN.md             roadmap + candidate-factor backlog (when present)
css/style.css       all styling
js/factors.js       marginal effects + score metadata + defaults audit; every number + citation
js/life-tables.js   UN WPP 2024 age-specific ex tables (data)
js/baselines.js     selectable populations + starting profiles (data)
js/life.js          Gompertz life-table math (no DOM; also runs in node)
js/score.js         headline score/percentile/LE math (no DOM; also runs in node)
js/engine.js        legacy marginal math: values -> estimates (no DOM)
js/app.js           main-page DOM rendering/wiring only; no numbers in this file
js/sources.js       renders the reference list on sources.html
tests/engine.test.js  legacy marginal smoke tests
tests/score.test.js   score/baseline/life tests
```

Cloudflare Pages deployment planned, not confirmed. Site is fully static; serve
the repo root and it's deployed.

## The golden rule of the data model

**Every number lives in a data file, right next to the study it came from.**
Marginal effects and headline score metadata live in `js/factors.js`;
selectable populations and starting profiles live in `js/baselines.js`. Never
put a health coefficient in `engine.js`, `score.js`, `life.js` or `app.js`.
Each marginal effect has:
`source` (key into the `sources` map with DOI/PMID), `note` (what the study
actually found + any approximation we made), `evidence` (high|moderate|low),
and CI bounds where published. The reference list on sources.html and the
per-estimate citations on index.html are generated from this file, so sources
can never drift away from the numbers. Citation numbers come from
`engine.sourceIndex(model)` — both pages use it, and every `[n]` on the main
page deep-links to `sources.html#ref-n`. To change a number: edit it + its
note/source in the same commit, then run the tests (they audit data
integrity: sorted steps, bracketing CIs, existing sources). Every input also
has a `defaults` entry (status + note + optional source); a `sourced` default
must cite a source key, and the tests fail if either is missing.

## Design decisions (v0.1, all reversible)

- **Inputs are sliders** (continuous quantities: min/week, g/day, hours,
  drinks…), **segmented controls** (categorical: sex, smoking status), and
  **toggles** (binary: creatine). Weight+height are two sliders feeding a
  derived BMI effect (HR steps from Di Angelantonio 2016).
- **Outputs are NOT sliders** (sliders imply control): life expectancy (big
  number + delta + range), mortality risk (log-scale HR gauge with CI band),
  cognition & happiness (qualitative 5-band meters with deliberately fuzzy
  markers + low-evidence badges). Honest uncertainty > fake precision.
- **Mortality model:** each input contributes a hazard ratio; HRs combine
  multiplicatively (independence assumption, stated on the page), then are
  **clamped to [0.45, 4.0]** because lifestyle effects overlap and naive
  multiplication overclaims. HR → years of life via a Gompertz approximation
  (mortality doubles every 7 y), calibrated so exercise reproduces Moore
  2012's +4.5 y and smoking reproduces Jha 2013's −10 y.
- **Anchoring:** baseline = US life expectancy at birth 2023 (NCHS) by sex;
  personal deltas shift it. Known approximation, stated on the page.
- **Mind outputs** accumulate unitless "points" per input → mapped to bands.
  Near everything here is correlational; badges and copy say so.
- **Average-person anchoring** (v0.3): defaults = population averages (US,
  noted per input). `engine.evaluate` normalizes by the average profile
  (`averageEval` cache): **1.0× = the average person**, reset ⇒ exactly
  baseline LE, and all chips/contributions show `hrDelta`/`pointsDelta` vs
  the input's average value. The studies' reference strata ("monk profile")
  are an internal detail (`evaluateRaw`) — never displayed. (US LE is ~4–6 y
  BELOW other high-income countries; non-US baselines are a roadmap item.)
- **Uncertainty scales with (un)certainty** (v0.2/v0.3): each effect's CI is
  widened in log space by `uncertaintyWiden` (high ×1 / moderate ×1.5 / low
  ×2.25), then combined **in quadrature** (independence assumption) and
  applied around the clamped central estimate [0.45, 4.0]. Mind-output marker
  fuzz grows per active low-evidence contributor.
- **Advanced gated inputs** (v0.2): `vo2maxOn`/`bodyFatOn` toggles unlock
  measured VO2 max (per-MET HR 0.87, Kodama 2009) and body-fat % (J-shaped,
  Jayedi 2022). When enabled they **replace** — never stack with — the cardio
  and BMI estimates (`supersededBy` in the data; engine enforces it).
- **Findings card** (v0.2): `findings` in factors.js holds sourced facts that
  don't fit sliders (disease-specific outcomes, honest nulls like the VITAL
  vitamin-D RCT, caveats); each shows only when its `when(values)` matches.
- **Cancer output** (v0.4): a second HR card combining ONLY inputs with
  cancer-specific effect sizes (`output: 'cancer'` in factors.js); all others
  are listed on the card as "no data yet" (`result.cancer.noData`). Same
  normalization/clamp/quadrature path as mortality, no years translation.
  Overlap with all-cause mortality is stated on the card. Functional outcomes
  (osteoporosis, falls, injury nulls) are findings, not an output — sourced
  from Howe 2011, Sherrington 2019, Rong 2016, Leong 2015.
- **CVD output** (v0.5/v0.6): a 6th HR card following the cancer pattern
  exactly. CVD-specific effect sizes extracted from the same primary sources
  (~24 inputs with CVD data from Arem 2015, Momma 2022, Biswas 2015, Wood 2018,
  Jha 2013, et al.). BMI CVD data stored in `model.bmi.cvd` (separate steps
  array from the all-cause BMI data). Same quadrature/widening/clamp/noData
  path. Supersession works (VO2max replaces cardio, body fat replaces BMI).
- **Overlap rule** (v0.5): when two candidate factors share the same causal
  pathway, keep the one with the cleaner dose-response and credit the other
  in a finding — never multiply both. Applied to whole grains (cut, overlaps
  fiber). Similar partial overlaps are noted in `note` fields: resting heart
  rate ↔ cardio/VO2max; grip ↔ strength training; sleep regularity ↔ sleep
  duration.
- **Screen time is a mind-only input** (v0.7): recreational screen time
  (slider, h/day) affects ONLY happiness (Hunt 2018 RCT, Allcott 2020 RCT,
  Zhai 2015 meta — direction consistent, magnitude genuinely contested, so
  points are small and evidence is `low`). Its mortality/CVD pathway is
  sedentary behaviour, so the overlap rule applies: counted by `sitting` +
  fitness inputs, credited in findings (Stamatakis 2011; Celis-Morales 2018,
  incl. the fitness-attenuation nuance), never multiplied. Sleep displacement
  is a finding (Hale 2015), not an effect — the sleep sliders already count
  it. No credible cancer/cognition data, so it shows as no-data on those
  cards. A separate "doomscrolling" input was rejected (only correlational
  scale-development studies exist).
- **Every verified number was checked against the primary source** (PubMed
  abstracts) on 2026-07-24. Items still needing a second look are marked in
  their `note`: sauna all-cause HRs (verify vs paper Table 2), NCHS baseline
  figures (CDC blocked automated fetch), and a few mind-output effects that
  currently reuse a mortality-focused citation (marked "indirect citation —
  replace with a dedicated source").

## Architecture constraints

- Static, fully client-side. No backend, and **no database — ever, by design.**
- No dependencies required to start. Native `<input type="range">` goes a long
  way; justify any library added later.
- Model the estimates as a small, readable, cited data structure (e.g. a JSON
  of factors with study references) rather than burying magic numbers in code.
- `factors.js`/`engine.js` use a dual-export pattern (browser global +
  CommonJS) so the tests can require them without a bundler.

## Local development

- Serve: `python3 -m http.server 8000` (or any static server) →
  http://localhost:8000. Opening `index.html` directly also works (no modules,
  no fetch).
- Test: `node tests/engine.test.js` and `node tests/score.test.js` - run both
  after any change to `js/factors.js`, `js/baselines.js`, `js/life.js`,
  `js/score.js` or `js/engine.js`.

## Related

Umbrella project context: `../AGENTS.md` (local-only file). The landing page
links here as `health.humankit.org`.
