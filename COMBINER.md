# Combiner — Li core + marginal extras, diminishing returns, optional domains

Branch: `joint-combiner` (off `main`).
Status: **Tasks 1–5 done** — see checkboxes and results below.

This file is the handoff checklist. Each task is finished, tested, and committed
before the next one starts. If someone else takes over, start at the first
unchecked box.

## Goal

1. Make every slider that has a sourced effect for an output move that output
   (not just its chip), while only inputs with a mortality/cancer/CVD effect
   touch mortality/cancer/CVD.
2. Keep Li 2018's joint model for the five core factors it covers, and multiply
   the remaining inputs' sourced marginal effects on top ("Li core + marginal
   extras"). Derive expected age from that combined all-cause hazard, not from
   the Li-only hazard.
3. Replace hard clamping / unbounded stacking at the extremes with configurable
   diminishing returns that:
   - are identity inside the current realistic envelope (all-cause
     `0.688×`–`4.42×`),
   - compress only beyond it,
   - let the user choose the upper (harm) and lower (benefit) tail function
     from `sources.html`,
   - keep all parameters in `js/factors.js`.
4. Optional (toggle on `sources.html`): domain grouping — average the
   log-effects of overlapping extras within a domain (activity, diet, tobacco,
   sleep, mind, environment) instead of multiplying them, so six activity
   proxies cannot compound. Toggle off returns to plain multiplication.

## Hard constraints

- No backend, no database, no dependencies, static files only.
- Health inputs are never sent or logged. Calculator inputs may be kept only in
  tab-scoped `sessionStorage` (`health.state`) so navigating between the
  calculator and About/Sources preserves them (cleared on tab close). Model
  preferences (`upper`, `lower`, `mode`) live in `localStorage` (`health.combiner`),
  clearly documented on `sources.html` as a model preference, not health data.
- Every coefficient lives in `js/factors.js` next to its source. Do not put
  health coefficients in `combiner.js`, `joint.js`, `score.js`, `app.js`.
- Do not add new health coefficients. The extras' existing sourced marginals
  are reused.
- Keep the calculator frame: sliders + chips left; stats with one dropdown each
  right. Do not add explanatory text to `index.html`.
- `joint.evaluate` remains the only headline source.

## Architecture

- `js/factors.js`: new `combiner` config block (core input IDs, mode, tail
  function parameters, rail edges, domains). All numbers here.
- `js/combiner.js` (new, pure UMD): `extraModifiers` (multiply or domain-mean),
  `applyRail`, `settings`/`loadSettings`/`saveSettings` (localStorage only for
  the three preferences), `STORAGE_KEY`.
- `js/score.js`: expose `expectedFromHr(model, values, hr, hrLow, hrHigh,
  options)` so `joint.js` can derive LE from the combined (and railed) HR.
  `evaluateFactors` calls the same helper.
- `js/engine.js`: no math changes; `evaluateRaw` already returns per-output
  `contributions` with `hrDelta` (current vs default), `hr`/CI, evidence, and
  source. Supersession and gating are already handled there.
- `js/joint.js`: combine Li core HR with extras, apply rails, derive LE from the
  combined HR. Requires `engine`, `life`, `combiner` (update `index.html` script
  order so engine/combiner/life load before joint).
- `js/app.js`: pass combiner settings into every `joint.evaluate` /
  `joint.counterfactual` call; extend "What affects this" candidates to include
  active extras (target = starting-profile default), linking each row to the
  input's source.
- `js/sources.js` + `sources.html`: new "How the totals combine" section with
  the overcounting explanation, upper/lower function selects, and domain
  toggle.
- `tests/joint.test.js`: extra multiplication, core exclusion, supersession,
  expected age; rails; domains.

## Task 1 — Option A: multiply non-core extras into the headline

Description: Keep Li 2018 for the 5 core factors. For every other input with a
sourced effect for an output, multiply its `hrDelta` (current value vs default)
into the Li HR for that output. Exclude every input already consumed by Li:
height/weight/body fat (BMI), cardio/VO₂ max (activity), the six diet
components, alcohol, smoking/cigarettes, and the derived `bmi` record. Inputs
without an effect for an output do not touch it. Starting profile stays 1.00×
because every extra's `hrDelta` is 1 at its default. Derive `lifeExpectancy`
from the combined all-cause HR (and combined bounds), not from the Li-only HR.

Steps:
- [x] Write this checklist and commit it.
- [x] Add `combiner.coreInputs` to `factors.js`.
- [x] Create `js/combiner.js` with `extraModifiers(model, contributions,
      referenceContributions, opts)` returning `{ mortality, cancer, cvd }`
      with `{ hr, logSe, rows }`; multiply mode uses the current/reference HR
      ratio, log-SE from the effect CIs widened by
      `constants.uncertaintyWiden`. Matching reference rows cancel to 0 SE at
      the starting profile; otherwise CIs combine in quadrature.
- [x] Refactor `score.js`: extract `expectedFromHr` from `evaluateFactors`, keep
      existing outputs identical, export it.
- [x] Update `joint.js`: require `engine`, `life`, `combiner`; compute
      `extra` via combiner; multiply per output; combine CIs in quadrature;
      derive LE via `score.expectedFromHr` from the combined HRs scaled back to
      the absolute Li scale (`* ref.hr`, preserving the 85.3-year starting
      age). Add `extrasHr` / `extrasHrLow` / `extrasHrHigh` to the result for
      inspection/tests. Update labels to "Li 2018 core × marginal extras".
- [x] Update `index.html` script order (`life`, `score`, `combiner`, `engine`,
      `joint`, `app`).
- [x] Extend `app.js` "What affects this" candidates to include active extras
      (currently worse than default, moving back to default), carrying the
      input's source key into the row and filtering to improving moves.
- [x] Tests in `tests/joint.test.js`:
  - default profile still 1.00× and ~85.3 expected years;
  - sleep 5 h raises all-cause and CVD and lowers expected age, but leaves
    cancer unchanged (no cancer effect for sleep);
  - coffee 0 moves all-cause, cancer, CVD;
  - core-only changes leave `extrasHr` = 1 (no double count);
  - VO₂ max/body fat supersession is not re-multiplied as an extra;
  - expected age equals `score.expectedFromHr` on the combined HR and differs
    from the Li-only `score.evaluate` expected age when extras move;
  - every non-core effectful input moves its matching headline output and
    leaves unrelated outputs unchanged; mind-only extras move none.
- [x] Run all three suites; verify desktop screenshot; commit.
- [x] Mark Task 1 boxes done and record any decisions.

### Task 1 results / decisions

- `combiner.extraModifiers` takes current and reference contributions so the
  extra HR is a true current/reference ratio; default profile has
  `extrasHr = 1`, `logSe = 0`, and the Li-only bounds unchanged.
- Combined expected age is mapped through `score.expectedFromHr` using
  `normalizedHr * ref.hr` (the Li absolute scale), so the starting profile
  stays 85.3 and population baselines are untouched.
- Before rails (Task 2), combined values are intentionally more extreme:
  healthy 0.279× all-cause / 0.268× cancer / 0.132× CVD; runner 0.172×
  all-cause; worst core-only 4.416×. Sleep 5 h: 1.120× all-cause, 1.000×
  cancer, 1.070× CVD, expected age 84.2. Coffee 0: 1.111× / 1.087× / 1.136×.
- `tests/engine.test.js` still has the 6 pre-existing failures from `e06521b`;
  score and joint suites pass.

## Task 2 — Configurable diminishing-returns rails + sources dropdowns

Description: Add a soft rail around the realistic envelope per output. In log
HR space, the result is identity between `lowHr` and `highHr`. Above `highHr`
(harm side, "upper") and below `lowHr` (benefit side, "lower"), the selected
tail function adds a diminishing amount. Default edges: all-cause
`0.688`–`4.42`, cancer `0.51`–`1.47`, CVD `0.33`–`1.85`. Apply rails to the
central combined HR and both CI bounds (monotone, so ordering is preserved).
Expected age uses the railed all-cause HR/bounds.

Config in `factors.js` (all parameters here, easy to edit):
```js
combiner: {
  coreInputs: [...],
  mode: 'multiply',
  upperFunction: 'smooth',
  lowerFunction: 'smooth',
  rails: {
    allCause: { lowHr: 0.688, highHr: 4.42 },
    cancer:   { lowHr: 0.51,  highHr: 1.47 },
    cvd:      { lowHr: 0.33,  highHr: 1.85 },
  },
  functions: {
    none: {},
    smooth:   { tailLog: 0.35 },
    logistic: { tailLog: 0.35 },
    bracket:  { brackets: [{ width: 0.35, keep: 0.5 },
                           { width: 0.35, keep: 0.25 },
                           { width: Infinity, keep: 0.125 }] },
  },
}
```
Tail math (d = distance in log units beyond the edge):
- `none`: 0.
- `smooth`: `L * (1 - exp(-d/L))`, L = `tailLog`; slope 1 at edge, asymptote L.
- `logistic`: `L * (2/(1 + exp(-d/k)) - 1)` with `k = L/2` (slope 1 at edge,
  asymptote L).
- `bracket`: integrate the stepwise marginal keep rates; first `width` log
  units at `keep`, then next, etc.; final bracket extends indefinitely.
- Upper: `y = edge + tail(d)`; lower: `y = edge - tail(d)`.

Steps:
- [x] Extend `factors.js` combiner config with rails/functions/defaults.
- [x] Extend `js/combiner.js` with `settings`, `applyRail`, and
      `loadSettings`/`saveSettings`/`sanitize` (localStorage key
      `health.combiner`; Node/tests fall back to defaults). Only store
      `{upper, lower, mode}`; validate against configured function names and
      modes.
- [x] Apply rails in `joint.js` to all-cause, cancer, CVD central and bounds
      before computing LE; keep `clamped: false`.
- [x] Add the visible "How the totals combine" section on `sources.html`:
  - explain core + extras multiplication;
  - explain the overcounting clusters and that diminishing returns only kick
    in outside the realistic envelope;
  - "Upper diminishing-returns function" select (harm side) and "Lower
    diminishing-returns function" select (benefit side) with options
    none/smooth/logistic/bracket;
  - note that the choice is saved in this browser only and is not health data;
  - show current parameter values read-only (from `factors.js`).
- [x] Wire `sources.js` selects to `combiner.loadSettings/saveSettings`.
- [x] Wire `app.js` to pass `combiner: combiner.loadSettings(model)` into every
      `joint.evaluate` / `joint.counterfactual` call; re-read on storage/pageshow
      events.
- [x] Tests in new `tests/combiner.test.js`:
  - identity inside `[lowHr, highHr]` for every function;
  - upper/lower rail monotone, continuous at edge for smooth/logistic;
  - smooth/logistic approach their asymptote; bracket matches hand-computed
    piecewise linear values; `none` is identity (uncompressed) everywhere;
  - changing selected function changes the result beyond the edge and not
    inside it;
  - LE uses railed HR (including bounds ordering);
  - settings validation rejects invalid names and round-trips via
    `sanitize`/settings; storage exceptions fall back safely.
- [x] Run suites; screenshots of sources section; commit.
- [x] Mark Task 2 boxes done; update checklist with new extreme numbers.

### Task 2 results / decisions

- `none` means **no diminishing returns** (identity/unbounded) rather than a
  hard clamp; the three compressive tails are `smooth`, `logistic`, and
  `bracket`, all identity inside `[lowHr, highHr]`.
- Rails are applied in log space to the normalized combined HR and both CI
  bounds (nondecreasing tails preserve ordering); expected age is computed
  from the railed all-cause HR and bounds, scaled back to the absolute Li scale.
- Default smooth tail (`tailLog 0.35`) gives all-cause asymptotes
  `0.688·e^-0.35 = 0.485×` and `4.42·e^0.35 = 6.27×`.
- Resulting default extreme values (smooth rails): healthy 0.498× all-cause /
  0.380× cancer / 0.238× CVD, expected age 92.2; runner 0.488× / 0.370× /
  0.235×, age 92.4; worst (core + all extras at extremes) 6.245× all-cause /
  1.927× cancer / 2.610× CVD, age 68.0. With `none`: healthy 0.279×, worst
  20.49×. Interior profiles are unchanged from Task 1 (e.g. starting 1.000× /
  85.34; desk 1.623× / 80.62; sleep 5 h 1.120× / 84.23).
- Added `tests/combiner.test.js`; now four suites (`node tests/combiner.test.js`).

## Task 3 — Option B: domain grouping toggle

Description: Add a second way to combine extras, selectable by a checkbox on
`sources.html`. When on, extras that measure the same domain are combined by
averaging their log-effects within the domain (geometric mean), then domains
are multiplied across. This stops activity proxies (strength, steps, sitting,
occupational PA, grip, RHR), diet extras (coffee, magnesium, omega-3, vitamin
D), tobacco extras (snus, cannabis), sleep inputs, mind inputs, and environment
inputs from compounding. Within a domain, the arithmetic mean of log `hrDelta`
is used; log-SE of a domain is `sqrt(sum(se²))/n` (approximation). Inputs not
listed in a domain fall back to their own single-input domain. Core inputs stay
excluded. Every slider still moves its domain's average.

Suggested domains (add to `combiner.domains`):
- activity: strength, occupationalPA, steps, sitting, grip, rhr
- diet: coffee, magnesium, omega3, vitaminD
- tobacco: snus, cannabis
- sleep: sleep, sleepRegularity
- mind: purpose, stress, social (plus mind-only screenTime, meditation,
  cognitiveTraining for completeness)
- environment: pm25, sunExposure
- other: sauna (plus diet-only creatine/ironDeficiency if listed)

Steps:
- [x] Add `combiner.domains` and `mode` handling to `js/combiner.js`.
- [x] Implement domain-mean branch in `extraModifiers`; return `byDomain` for
      tests/debug.
- [x] Joint automatically consumes it via `extraModifiers`.
- [x] Add the "Group overlapping inputs by domain" checkbox to the sources
      section, wired through `loadSettings/saveSettings` (`mode: 'domains'` vs
      `'multiply'`).
- [x] Add explanation to the sources text (what it does, why, that all sliders
      still move).
- [x] Tests:
  - with two activity extras worsened, multiply mode compounds, domains mode
    equals their geometric mean (strictly less extreme);
  - every extra still moves the domain result;
  - core inputs excluded in both modes;
  - toggle setting round-trips and defaults to multiply;
  - default profiles' numbers update in docs.
- [x] Run suites; screenshots; commit.
- [x] Mark Task 3 boxes done; update README/AGENTS/PLAN/AUDIT status and
      `meta.version` (suggest 1.1.0); update `MODEL.md`/`IMPLEMENTATION.md` notes
      if needed.

### Task 3 results / decisions

- `combiner.domains` in `factors.js`: activity (`strength`, `occupationalPA`,
  `steps`, `sitting`, `grip`, `rhr`), diet (`coffee`, `magnesium`, `omega3`,
  `vitaminD`), tobacco (`snus`, `cannabis`), sleep (`sleep`,
  `sleepRegularity`), mind (`purpose`, `stress`, `social`, `screenTime`,
  `meditation`, `cognitiveTraining`), environment (`pm25`, `sunExposure`),
  other (`sauna`, `creatine`, `ironDeficiency`).
- Domain mode averages log-effects with denominator = configured members that
  have a sourced effect for that output (defaults and gated-off inputs count as
  neutral 1). Domain log-SE = `sqrt(sum(se²))/n`; unlisted active extras fall
  back to a single-input domain. Core inputs remain excluded in both modes.
- Added `tests/combiner.test.js` §6 covering domain defaults, geometric-mean
  math, SE formula, core exclusion, gating, and every non-core effectful input
  moving its matching output in domains mode. All four suites pass except the
  6 pre-existing stale `engine.test.js` assertions.
- Default-profile values under smooth rails (`multiply` → `domains`):
  start `1.000× / 85.34 y` both; healthy `0.498× → 0.582×` all-cause,
  expected age `92.23 → 90.67`; runner `0.488× → 0.541×`, `92.42 → 91.40`;
  desk `1.623× → 1.190×`, `80.62 → 83.64`; worst-with-extras
  `6.245× → 5.709×`, `68.01 → 68.81`.
- UI: sources toggle persists `mode` alongside `upper`/`lower` under
  `health.combiner`; verified round-trip, calculator response, and no mobile
  horizontal overflow at 390px.

## Verification commands

```bash
node --check js/combiner.js js/score.js js/joint.js js/engine.js js/app.js js/sources.js
node tests/engine.test.js
node tests/score.test.js
node tests/joint.test.js
# optional new suite if added:
node tests/combiner.test.js
```

Note: `tests/engine.test.js` has 6 pre-existing failures on `main` caused by
earlier edits in `e06521b` (commented-out vitamin D finding, changed omega-3
and steps/sun/fiber finding conditions). Do not silently rewrite those tests;
record the status in the final report. New work must not add failures.

## Open decisions / notes

- Rails are a combination/display policy, not published values. Document that
  on `sources.html`.
- The `0.688`/`4.42` edges are the current all-cause core-only realistic
  extremes; cancer/CVD edges use the current core envelopes. Extras can push
  beyond them, which is what the rails compress.
- Residual overlap remains even in domain mode (activity/diet/tobacco extras
  overlap the Li core factor for that domain). Domain mode only reduces overlap
  among extras. Document it.
- `localStorage` stores only `{upper, lower, mode}` under `health.combiner`; no
  health inputs. Clear it by resetting the dropdowns.

## Task 4 — session persistence + sources "Peek outputs" preview

Description: (1) keep the calculator inputs when navigating to About/Sources
and back (and across page reloads in the same tab), and (2) put the combiner
controls in a small rounded box with a "Peek outputs" arrow to the right that
reveals the current outputs beside the controls on `sources.html`.

Steps:
- [x] Add session-scoped calculator state persistence (`js/state.js`, dual
      export; `sessionStorage` key `health.state`). Store only values for known
      model inputs plus `baselineId`; clamp/validate on load; fall back to
      defaults when storage is unavailable or malformed. Never send/log it.
- [x] Load saved state in `js/app.js` before rendering, render controls from
      `state`, and save on every input/baseline change and reset. Keep model
      preferences in `localStorage` as before.
- [x] Update privacy wording on `sources.html` and docs: health inputs stay in
      this browser tab's session storage only, never sent or logged; they clear
      when the tab closes.
- [x] Place the diminishing-returns dropdowns + domain toggle in a rounded
      controls box on `sources.html`, with a "Peek outputs" arrow/button to its
      right. Clicking reveals current outputs to the right (expected age,
      all-cause, cancer, CVD, plus cognition/happiness bands), computed from
      the saved calculator state and the active combiner settings.
- [x] Wire the preview in `js/sources.js` (update live on control changes,
      `pageshow`, and storage changes; toggle `hidden`/`aria-expanded`).
- [x] Add `tests/state.test.js` for sanitize/round-trip/malformed/broken
      storage and default fallback. Run all suites.
- [x] Browser-verify: change sliders → sources → change model settings →
      back to calculator preserves values and updates outputs; preview opens to
      the right and reflects current settings; mobile 390px layout has no
      horizontal overflow. Screenshots.
- [x] Commit Task 4; update status/docs.

### Task 4 results / decisions

- Added `js/state.js` (`sessionStorage`, key `health.state`): sanitizes flat or
  nested saved state against `model.inputs`, clamps sliders, validates
  segmented/toggle/baseline values, drops unknown keys, and falls back to
  defaults on malformed JSON or blocked storage. `js/app.js` loads it before
  rendering controls and saves on every update (including reset/baseline).
- Sources page privacy text now says inputs stay in this tab's session storage
  and clear on tab close; model preferences remain in `localStorage`.
- Sources combiner controls now sit in a rounded `.combiner-box`; a
  `Peek outputs →` button sits to the right and toggles an inline output panel
  further right on desktop (stacks on mobile), showing expected age, all-cause,
  cancer, CVD, ranges, cognition and happiness bands for the saved calculator
  profile with the active combiner settings. The preview updates live when
  settings change and on `pageshow`/preference storage events.
- Verified in headless Chromium: age/smoking/cigarettes/baseline survive
  index → sources → index; preview matches calculator outputs, updates when
  switching upper tail/domain mode, and calculator reflects those preferences
  on return; no horizontal overflow at 390px; `tests/state.test.js` passes and
  all other suites retain their status (6 pre-existing `engine.test.js`
  failures only).

## Task 5 — hover/focus infobox with formula + graph for each tail function

Description: Replace the native upper/lower `<select>` controls on
`sources.html` with accessible custom listboxes so hovering or keyboard-focusing
an option shows a small related infobox. Each info box explains how that
diminishing-returns function works (formula/parameters or simple explanation)
and shows a small graph generated from the configured function in
`js/factors.js` (`tail(d)` vs raw distance beyond the rail edge).

Steps:
- [x] Add custom dropdown markup for upper/lower controls (button + listbox +
      popup containing option list and infobox), keeping hidden inputs with the
      existing IDs for preference sync.
- [x] Implement accessible dropdown behavior in `js/sources.js`: click/Enter/
      Space/Arrow keys open/select; hover/focus updates infobox; Escape/Tab/
      outside click closes; only one open at a time; selection still saves to
      `localStorage` and updates the peek preview/params.
- [x] Build per-function infobox content: formula (or clear explanation for
      none/bracket), current parameter values, short description, and inline
      SVG graph computed from `combiner.tail` + configured parameters.
- [x] Add CSS for the popup, options, hover/selected states, infobox, formula,
      graph and responsive stacking; no horizontal overflow at 390px.
- [x] Browser-verify hover/focus info updates, keyboard selection, persistence,
      peek preview sync, and screenshots at desktop/mobile. Run all suites.
- [x] Update checklist/results and commit.

### Task 5 results / decisions

- Replaced the native `<select>` elements on `sources.html` with custom
  button + `role="listbox"` popups (hidden inputs `combiner-upper` /
  `combiner-lower` keep the existing IDs for preference sync). Each option is
  `role="option"` with `aria-selected`; the button exposes `aria-haspopup`,
  `aria-expanded`, and `aria-controls`.
- Hovering or focusing an option shows an infobox tied to that function:
  formula (`tail(d) = d`; `L · (1 − e^−d/L)`; `L · (2/(1 + e^−d/k) − 1)`;
  `Σ keepᵢ · overlapᵢ(d)`), current configured parameters, plain-language
  description, and an inline SVG graph plotted from `combiner.tail(model, …)`
  (counted tail vs raw log-distance, dashed no-compression diagonal, asymptote
  line for smooth/logistic, bracket boundaries for piecewise).
- Keyboard: native button click semantics open with Enter/Space, arrow keys
  open the menu and rove through options, Home/End jump, Enter/Space selects,
  Escape closes and returns focus, Tab/outside click/focus leaving closes; only
  one menu is open at a time. Selection saves to `health.combiner` and refreshes
  the params summary and Peek outputs preview. Bracket percentages now render
  with one decimal (12.5% rather than rounded 13%).
- Verified with headless Chromium: 26/26 checks passed — real mouse hover over
  all four options updates formula/params/graph (distinct curves; asymptote or
  bracket markers as appropriate) without changing selection; keyboard
  navigation/selection; persistence across reload; calculator preserves inputs
  and reflects the selected functions; Peek preview changes for the upper rail
  and for the lower rail on a healthy profile; no horizontal overflow with the
  popup open at 1440px, 390px, and 320px. Screenshots captured for desktop and
  mobile.
- Suites: `state`, `score`, `joint`, `combiner` pass; `engine.test.js` retains
  only the 6 pre-existing stale finding failures.

## Task 6 — UI refinements (scrollbars, preview, chips, baseline, scroll chaining)

Steps:
- [x] Hide the scrollbar on the calculator output metrics pane (`#outputs`) while
      keeping it scrollable (Firefox + WebKit/Blink).
- [x] On `sources.html`, remove the "Peek outputs" button and always show the
      current outputs preview beside the combiner controls; update sync logic
      and CSS.
- [x] Rebase every per-input chip to the starting profile/default value so all
      inputs show `±0%` at default (e.g. BMI 29.8 → ±0%, BMI 24 → −17%) using
      `hrDelta`/`pointsDelta`; neutral styling for zero; update BMI readout chip.
- [x] Sort the population baseline dropdown alphabetically by label and make
      the European Union (`eu`) the default baseline (state, app, sources
      preview, tests).
- [x] Let wheel/trackpad scrolling on the calculator outputs pane chain to the
      page at its top/bottom edges (remove `overscroll-behavior: contain`).
- [x] Browser-verify all five, run all suites (no new failures), update docs,
      check off results, and commit.

### Task 6 results / decisions

- **Output scrollbar:** `#outputs` keeps `overflow-y: auto` but hides the
  scrollbar (`scrollbar-width: none`, `-ms-overflow-style: none`,
  `::-webkit-scrollbar { display: none }`); pane still scrolls.
- **Always-visible sources preview:** removed the `Peek outputs` button,
  `peekOpen` toggle, and `.peek-button`/`.peek-arrow`/hidden-panel CSS. The
  `#peek-outputs-panel` aside is always rendered beside the combiner box and
  re-renders whenever settings or baseline change. No `#peek-outputs` markup
  or JS references remain.
- **Default-relative chips:** `updateChips()` and the BMI readout now display
  `hrDelta`/`pointsDelta` (vs the input's default) instead of the raw study
  `hr`/`points`; all chips render at zero with a new `.chip.neutral` style.
  `updateContrib()` also filters/sorts/renders `pointsDelta`. At defaults all
  103 chips show `±0%`/`±0.0` in neutral styling; BMI 24.1 shows
  `all-cause −17% [73]` in good styling.
- **Baseline order/default:** population options sort alphabetically by label
  (`localeCompare(..., { sensitivity: 'base' })`); default baseline is `eu`
  (European Union) in `app.js`, `state.js`, `sources.js` preview, and
  `tests/state.test.js`. Full order starts Australia and ends World.
- **Scroll chaining:** removed `overscroll-behavior: contain` from `#outputs`;
  wheel down at pane bottom and wheel up at pane top chain to the page.
- **Verification:** headless Chromium 17/17 checks passed (sort/default,
  neutral default chips, hidden scrollbar + scrollability, scroll chaining both
  directions, BMI −17% + good styling, moving steps chips, sources preview
  always visible/matching/live-updating, infobox regression, input/baseline
  preservation across navigation, mobile no overflow at 390px). Syntax checks
  pass. Suites `state`, `score`, `joint`, `combiner` pass; `engine.test.js`
  retains only the 6 pre-existing stale finding failures.
- `index.html` and the privacy-copy hunk in `sources.html` were pre-existing
  uncommitted user edits and were preserved (not included in the Task 6
  commit).

## Task 7 — follow-up fixes (one at a time)

Steps:
- [x] Make wheel/trackpad scrolling over `#outputs` flow continuously into
      page scrolling within the same gesture: pane first, then any leftover
      delta immediately to the page (both directions), with no edge stall,
      latching, or bounce.
- [x] Do not show per-input chips whose displayed effect is zero
      (`±0%`/`±0.0`); remove the gray neutral-chip styling; BMI readout shows
      plain `BMI x.x` at zero effect.
- [x] Confirm and state whether chips/outputs still use the exact same engine
      model as before.

### Task 7 results / decisions

- **Continuous wheel chaining (item 1):** added `wireOutputsWheel()` in
  `js/app.js`. On desktop when `#outputs` overflows, a non-passive `wheel`
  handler ignores pinch/horizontal gestures, normalizes pixel/line/page delta
  modes, scrolls the pane up to its edge, and applies the exact leftover delta
  to `window` in the same wheel event, both directions. Mobile (`overflow-y:
  visible`) and non-overflowing panes keep native scrolling; wheel outside the
  pane is untouched. Verified with headless Chromium (10/10 checks): a rapid
  10px-event stream hits pane bottom and immediately continues at 10px/event on
  the page with zero stalled events; one 600px event splits 217px pane + 383px
  page in the same event; upward flows pane → page with no stall; line-mode
  scaling, ignored horizontal/pinch, tall viewport, outside-pane and mobile
  native scrolling all pass.
- **Zero-effect chips hidden (item 2):** `updateChips()` skips chips whose
  displayed effect is `±0%` or `±0.0`; the BMI readout renders plain
  `BMI 29.8` when its delta rounds to zero and only shows a good/bad chip
  otherwise. `updateContrib()` uses the same displayed-nonzero filter. Removed
  `.chip.neutral` CSS. Verified 7/7 headless checks: default profile has zero
  chips, all empty chip hosts hidden, plain BMI readout; BMI 24.1 shows good
  `−17% [73]`; moved profile shows only good/bad chips and no zero-effect rows;
  tiny BMI change rounding to ±0% shows none; reset restores no chips.
- **Same engine model (item 2b):** yes. Since `028a794`, `js/factors.js`,
  `js/engine.js`, `js/score.js`, `js/joint.js`, `js/combiner.js`, `js/life.js`,
  `js/life-tables.js`, and `js/baselines.js` are unchanged. Chips still use
  `engine.evaluateRaw()`'s existing `hrDelta`/`pointsDelta`; only display
  filtering and the earlier requested default baseline switch to `eu` changed
  in state/UI.
- Suites: `state`, `score`, `joint`, `combiner` pass; `engine.test.js` retains
  only the 6 pre-existing stale finding failures. Syntax checks pass.

## Task 8 — "What affects this" for mortality metrics

Steps:
- [x] Replace the all-cause, cancer, and CVD "What affects this" lists with
      the sliders currently affecting that metric, sorted largest to smallest
      effect, each with its source link and no numeric effect size.
- [x] Keep the cognition and happiness/wellbeing "What affects this" lists
      unchanged.
- [x] Update docs/CSS dead code, browser-verify all five lists, run suites, and
      commit.

### Task 8 results / decisions

- **Mortality "What affects this" lists:** replaced the counterfactual
  suggestion renderer (`updateStatContrib` / `renderStat` / `joint.counterfactual`
  usage in `app.js`) with `updateMetricContrib()`. It reads the same
  `marginal.contributions` arrays as the per-input chips, keeps rows whose
  displayed effect is non-zero, sorts by `|log(hrDelta)|` largest first, and
  renders label + source `[n]` link only (no percent, years, arrows, evidence
  badge, or candidate move text). Empty state: "Nothing pushing this yet — move
  some sliders." Removed unused `fmtPctValue`, `fmtInputValue`, `renderStat`,
  and `.stat-effect` CSS.
- **Cognition/happiness unchanged:** still rendered by `updateContrib()` with
  signed effect values, labels, source links, and evidence badges.
- **Verified:** 7/7 headless Chromium checks — default shows empty states (no
  suggestions); a moved profile's all-cause/cancer/CVD lists exactly match the
  engine's active contributions ranked descending with matching source links
  and no effect numbers; cognition/happiness keep numeric contributions;
  mortality lists live-update and dropdowns open. Syntax checks pass; `state`,
  `score`, `joint`, `combiner` suites pass; `engine.test.js` retains only the 6
  pre-existing stale finding failures.

## Task 9 — good/bad arrows and order note in mortality lists

Steps:
- [x] Add a green up arrow for good and red down arrow for bad to every entry
      in the all-cause, cancer, and CVD "What affects this" lists.
- [x] Add a small open-only note "From biggest to smallest impacting factors"
      inside those dropdowns.
- [x] Browser-verify, run syntax checks/suites, update docs, and commit.

### Task 9 results / decisions

- **Arrows:** each mortality list row renders `<span class="contrib-arrow
  good|bad">↑|↓</span>` based on `hrDelta < 1` (good, `--good` green) vs
  `hrDelta > 1` (bad, `--bad` red); zero-effect entries remain hidden.
  Source links and no-numeric rule unchanged.
- **Order note:** added `<p class="stat-hint">From biggest to smallest
  impacting factors</p>` inside the all-cause, cancer, and CVD `<details>`, so
  it appears only when opened. Cognition/happiness keep no hint, no arrows, and
  their existing numeric contribution list.
- **Verified:** 14/14 headless Playwright checks — closed hint hidden, opened
  hint exact text visible on all three mortality dropdowns only, entries match
  engine ranking with both green `↑` and red `↓` computed colors, no effect
  numbers, source links intact, cognition/happiness unchanged. Syntax checks
  pass; `state`, `score`, `joint`, `combiner` suites pass; `engine.test.js`
  retains only the 6 pre-existing stale finding failures.

## Task 10 — Link Li 2018 in sources page prose

- Replaced `[Li 2018]` in `sources.html` with `<a href="#ref-75">[Li 2018]</a>`,
  linking to the rendered Li 2018 entry (`#ref-75`) on the same sources page.
- Browser-verified the link resolves to `#ref-75` and scrolls to the Li Y et al.
  (2018) reference entry.

## Task 11 — Standalone research chips (Option A)

Decision: keep chips as summaries of each slider's own research articles, not
as exact decompositions of the joint outputs on the right. One task at a time.

TODO:
- [x] 1. Fix the derived BMI readout to render every BMI contribution (not only
      all-cause) across outputs (all-cause, cancer, CVD, etc.); audit every
      slider for similar missing/partial chip rendering.
- [x] 2. Add a small "how is the number calculated" link inside each "What
      affects this" dropdown, linking to the Li 2018 paragraph on the
      about/sources page (highlighted target), and append the supplied
      explanation to that paragraph.
- [x] 3. Investigate whether step-based chips (e.g. cardio 285 → 300 min/week)
      can update smoothly instead of jumping between intervals; implement if
      feasible without inventing data.
- [x] 4. Make the chips larger.

### Task 11 results

#### 1. BMI readout / all-slider chip audit

- Extracted `contributionChips(result, inputId)` in `js/app.js` and reused it
  for both normal slider chips and the derived BMI readout. BMI now renders
  every stored BMI contribution across all five output arrays: at BMI 24.1 it
  shows `all-cause −17% [73]` and `CVD −20% [73]` (previously only all-cause).
- Under Option A, no BMI cancer chip is invented: `model.bmi` has no
  cancer-specific marginal steps (its source, Di Angelantonio 2016, supplies
  all-cause and CVD steps only). The renderer will automatically include a
  cancer chip if sourced BMI-cancer marginal data is added.
- Audited all 45 inputs in headless Chromium: each moved/activated input's DOM
  chips exactly match all engine contributions for that input; no other
  orphan/derived contribution inputIds exist beyond `bmi`; `bodyFatOn`
  supersession still shows `Body fat X% used instead of BMI` and bodyFat's own
  all-cause/CVD chips. 6/6 checks passed.

#### 2. "how is the number calculated" link + sources paragraph note

- Added a small `how is the number calculated` link inside all five "What
  affects this" dropdowns (`sources.html#how-is-the-number-calculated`),
  visible only when the dropdown is open.
- Anchored the Li 2018 paragraph in `sources.html` with
  `id="how-is-the-number-calculated"`, added `:target` highlight styling for
  paragraphs (matching the reference highlight), and appended the supplied
  two-sentence explanation verbatim.
- Browser-verified 4/4 checks: links on all five dropdowns, hidden when closed,
  small font, click navigates and scrolls to highlighted paragraph, Li 2018 ref
  link still works, appended copy exact.

#### 3. Smooth step-chip updates without inventing dose-response data

- **Finding:** true continuous chip values inside a published step band would
  require a dose-response curve the cited studies do not publish. Interpolating
  one would invent intermediate risk numbers, conflicting with the Option A
  rule that chips summarize each paper's own reported bands. For example,
  Arem 2015 reports HR 0.69 for the 150–299 min/week band and 0.63 for
  300–449; there is no published 285-min value.
- **Implemented:** chips now keep their exact published band values and ease
  numerically between them (180 ms cubic ease-out) when a slider crosses a
  band boundary. Chip DOM nodes, tooltips, and source links are preserved
  during the transition; same-target updates do not restart motion. Points
  chips (cognition/happiness) ease the same way. `prefers-reduced-motion:
  reduce` skips the tween and sets the exact value immediately.
- **No model/data changes:** `factors.js`, `engine.js`, `joint.js`, and all
  model numbers are untouched; right-side headline outputs are unchanged.
- **Verified:** 9/9 Playwright checks (exact −14% at 285 → intermediate −19%
  mid-transition → exact −21% at 300; DOM identity/tooltips/citations kept;
  all five cardio chips, BMI two-chip readout, body-fat supersession, reduced
  motion). Item 1 (6/6), item 2 (4/4), and task 9 (14/14) checks still pass;
  syntax and all suites pass except the 6 pre-existing stale engine finding
  failures.

#### 4. Larger impact chips

- Increased `.chip` from 0.72rem to 0.86rem, padding from 0.12×0.5rem to
  0.22×0.68rem with line-height 1.3, and chip row gap to 0.4rem so the
  research-summary chips are easier to read and scan.
- Browser-verified computed size/padding, wrapping, and no horizontal overflow
  on desktop and mobile; chip text, links, tween, and dropdown checks unchanged.
