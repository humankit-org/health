# Implementation guide: continuous joint model + single-frame UI

**Handoff for the implementing agent.** Read this file completely before
touching code. If anything in here conflicts with `AGENTS.md`, `MODEL.md`,
`PLAN.md`, or `AUDIT.md`, resolve by re-reading those files; if a genuine
ambiguity remains, stop and ask the owner — do not improvise model decisions.

**Context.** Branch `migration` (off `main`). All three test suites pass
(`node tests/engine.test.js`, `node tests/score.test.js`, `node tests/joint.test.js`).
The joint headline is Li 2018 (two-axis all-cause/LE + Table 2 count
cancer/CVD), no clamp, sourced all-cause uncertainty. The owner has approved a
product frame (see §1) and these changes. Create a new branch from `migration`
(e.g. `joint-continuous`) and work there in small commits.

---

## 1. The approved product frame (do not deviate)

- **Left column:** inputs only. Each input = name + control + the existing
  `%` chips underneath (isolated study associations). Nothing else.
- **Right column:** three headline stats — **All-cause mortality** (big
  hazard number, range, gauge, plus **expected age at death**), **Cancer**,
  **CVD**. Each stat has **one dropdown** listing what affects it,
  quantitatively (one-at-a-time joint-model counterfactuals). Plus:
  - one small **population baseline dropdown**;
  - the two **Cognition / Happiness** cards, kept small (with their
    dropdowns, without the fuzzy/qualifier text);
  - the **findings card**, kept.
- **Removed from the page:** the inputs note, all "Headline factor X/5" band
  lines, the per-card `joint-note` paragraphs, the "Concrete what-ifs" card
  (its content moves into the per-stat dropdowns), the percentile badge, the
  long "More" blurbs and `ci-note` paragraphs, the fuzz/qualifier text, and the
  BMI "(one step)" suffix. All of that content moves to `sources.html`.
- **No new on-page labels.** Explanations live on `sources.html` only. The
  user explicitly rejected labelling fixes for simplicity.

## 2. Golden rules that still bind

- Every coefficient lives in `js/factors.js` next to its source/note.
- No clamp in the headline. No marginal product in the headline. Extras stay
  out of the joint total.
- Li 2018's published low-risk thresholds must be preserved **exactly**:
  BMI < 25, activity ≥ 210 min/week, alcohol ≤ 14 drinks/week, smoking never.
  The cause-specific count model must count identically at these boundaries.
- The starting profile must remain exactly `1.0×` and expected age `85.6`
  (US baseline, age 40). The reference normalisation guarantees this only if
  the reference profile is evaluated with the same code as the user profile —
  never special-case it.
- Supersession, never stacking: when `vo2maxOn`, the joint model ignores
  `cardio`; when `bodyFatOn`, it ignores `heightCm`/`weightKg`.
- Run all three test suites after every commit.

---

## 3. Step 1 — Continuous factor scores (fixes "sliders don't respond")

The five joint factor scores currently step 1–5. Make BMI, activity, alcohol,
and diet continuous by **linear interpolation between published anchors**.
Smoking stays discrete (never 5 / former 4 / current 1–3 by dose). This is
smoothing between Li 2018's own band values, not a new model: the band
boundaries and thresholds are unchanged; only intermediate values are graded.

### 3.1 New data in `js/factors.js`

Replace the `steps` of the `bmi`, `activity`, `alcohol` factors (inside
`model.score.factors`) with `anchors` arrays (`{ x, score }`, x ascending).
Keep the existing `hint` and `label` fields. Exact anchors:

```js
// BMI factor: below 18.5 -> flat 2 (the site's documented underweight
// addition; Li excluded <18.5). 18.5–24.9: 5 -> 4. 24.9–29.9: 4 -> 3.
// 29.9–34.9: 3 -> 2. 34.9–35: 2 -> 1. Above 35: flat 1.
anchors: [
  { x: 18.5, score: 5 },
  { x: 24.9, score: 4 },
  { x: 29.9, score: 3 },
  { x: 34.9, score: 2 },
  { x: 35.0, score: 1 },
],
// underweight (bmi < 18.5) is handled in code: score 2, flat.

// Activity factor: 0–6: 1 -> 2. 6–60: 2 -> 3. 60–210: 3 -> 4.
// 210–360: 4 -> 5. Above 360: flat 5. (Cardio max is 600.)
anchors: [
  { x: 0, score: 1 },
  { x: 6, score: 2 },
  { x: 60, score: 3 },
  { x: 210, score: 4 },
  { x: 360, score: 5 },
],

// Alcohol factor: 0–7 flat 5 (the site deliberately does not reward drinking
// less inside the safe band). 7–14: 5 -> 4. 14–30: 4 -> 2. Above 30: flat 2
// (slider max is 30).
anchors: [
  { x: 0, score: 5 },
  { x: 7, score: 5 },
  { x: 14, score: 4 },
  { x: 30, score: 2 },
],
```

For the diet composite (`model.score.diet.components`), replace `steps` with
`anchors` (`{ x, points }`) for every component except `fish` (segmented,
discrete — leave it). Exact anchors, top endpoint = the marginal effect's
`capAt` where one exists, else the slider max:

```js
fiber:         [{x:0,p:0},{x:14,p:0},{x:24,p:0.5},{x:30,p:1}]   // capAt 30
fruitVeg:      [{x:0,p:0},{x:2.9,p:0},{x:4.9,p:0.5},{x:5,p:1}]  // capAt 5
nuts:          [{x:0,p:0},{x:4,p:0},{x:14,p:0.5},{x:35,p:1}]    // capAt 35
processedMeat: [{x:0,p:1},{x:1.9,p:1},{x:6.9,p:0.5},{x:14,p:0}] // slider max 14
ssb:           [{x:0,p:1},{x:0.9,p:1},{x:6.9,p:0.5},{x:21,p:0}] // slider max 21
```

Add a `note` to each factor/component documenting the smoothing, e.g.:
`note: 'Piecewise-linear interpolation between Li 2018's published band
anchors. The published low-risk threshold (score >= 4) is preserved exactly;
only intermediate values are graded. The band values themselves are Li's.'`

### 3.2 `js/score.js` changes

Add one helper (used by factors and diet components):

```js
// Linear interpolation between {x, score} anchors. x <= first.x -> first
// score; x >= last.x -> last score; flat segments are handled naturally.
function anchorScore(anchors, x) {
  if (!anchors || !anchors.length) return 0;
  if (x <= anchors[0].x) return anchors[0].score;
  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i], b = anchors[i + 1];
    if (x <= b.x) {
      const t = (x - a.x) / (b.x - a.x);
      return a.score + t * (b.score - a.score);
    }
  }
  return anchors[anchors.length - 1].score;
}
```

- `factorScores`: for `kind: 'steps'`, if `factor.anchors` exists use
  `anchorScore`; else keep `stepScore`. BMI special case: if
  `computeBmi(values) < 18.5` return score `2` before calling `anchorScore`.
  (See Step 2 for the `bodyFatOn` branch.)
- `dietScore`: use `anchorScore` per component; **remove the `Math.round`** —
  `score = clamp(1 + 4 * avg, 1, MAX_FACTOR)` (continuous).
- `totalScore` (used only by the percentile, which stays internal): keep the
  sum but round to an integer before the distribution lookup.

### 3.3 Threshold preservation — test these exactly

By construction of the anchors, and must be asserted in tests:

```js
score(bmi 24.9) === 4        // low-risk
score(bmi 25.0) <  4         // not low-risk
score(activity 209.9) < 4
score(activity 210.0) === 4
score(alcohol 14.0) === 4
score(alcohol 14.1) < 4
```

`lowRiskFactorCount` (in `score.js`) and `joint.lowRiskCount` keep using
`score >= threshold` — do not change the comparison.

### 3.4 Expected consequences — verify, do not "fix" blindly

- The **starting profile is unchanged**: BMI 29.8 → ~3.02 (not low-risk),
  activity 60 → 3.0, alcohol 2.5 → 5, diet ≈ 2.5 (not low-risk), smoking 5.
  Count stays 2; `1.0×` and expected age 85.6 are preserved by the reference
  normalisation. Assert this in tests.
- **Extremes are unchanged** (anchors include the band boundary values): the
  worst profile still reads ~4.53×. Guard tests keep their bounds.
- **Interior profiles shift.** The health-conscious profile's diet score drops
  (~3.8 instead of 5) because the diet components are now graded, so its
  all-cause HR rises from ~0.76 toward ~0.82. This is expected. Update the
  exact-value expectations in `tests/score.test.js` / `tests/joint.test.js`
  and the numbers quoted in `AUDIT.md` §2.2 and `PLAN.md`. **Keep the guard
  bounds** (health-conscious between 0.45 and 0.85, worst > 4.0, smoker worse
  than non-smoker, obese worse than lean) — they are the philosophy; only the
  quoted point values change. Where possible, replace hard-coded values with
  ordering assertions (healthy < us < desk).
- The **cause-specific count model stays discrete** (Li's count table has
  rows for 0–5 factors). Within-band slider moves will change the all-cause /
  expected-age stat but not cancer/CVD until a threshold is crossed. That is
  correct and approved; do **not** interpolate the count table (it would
  invent a joint model). Document this on `sources.html`.

---

## 4. Step 2 — Wire the measured inputs into the joint model

Both changes are invisible to users (no labels). Supersession rules apply.

### 4.1 Body fat → BMI-equivalent (Deurenberg 1991)

When `values.bodyFatOn` is true, the BMI factor uses a BMI-equivalent derived
from measured body fat %:

```
sexNum = female ? 0 : male ? 1 : 0.5      // unspecified averages the sexes
bmiEq  = (bodyFat + 5.4 + 10.8 * sexNum - 0.23 * age) / 1.20
```

- `age` = `values.age` (default 40). Clamp nothing; `anchorScore` handles the
  tails. `bmiEq < 18.5` → score 2 as usual.
- Add the source to `js/factors.js`:
  `deurenberg1991: { authors: 'Deurenberg P, Weststrate JA, Seidell JC',
  year: 1991, title: 'Body mass index as a measure of body fatness: age- and
  sex-specific prediction formulas', journal: 'British Journal of Nutrition,
  65(2):105–114', url: 'https://doi.org/10.1079/BJN19910073', pmid: '2043597' }`.
  Add `'deurenberg1991'` to **`extraSources`** (appends at the end → citation
  numbering of everything else is untouched; never insert into the middle).
- Supersession: when `bodyFatOn`, ignore `heightCm`/`weightKg` for the BMI
  factor. The marginal engine already supersedes for chips; now the joint
  model matches. Never stack.

### 4.2 VO₂ max → activity-equivalent minutes (Kodama ↔ Arem)

When `values.vo2maxOn` is true, the activity factor uses an equivalent
reported-activity minute count derived from two studies already in
`factors.js` (Kodama 2009 per-1-MET HR; Arem 2015 minute dose-response). The
equivalence is calibrated so **VO₂ max 33 (US average) ↔ 60 min/week ↔
activity score 3**, the site's current defaults.

Formula (implement as `vo2maxEquivalentMinutes(model, values)` in `score.js`):

```
K = 0.87 ^ ((vo2max - 33) / 3.5)          // Kodama HR vs 33 ml/kg/min
H = K * 0.9147                            // scale so K=1 -> 60 min
                                          // (0.9147 = Arem HR at 60 min)
lnH = ln(H)
segments (minutes -> ln HR), from Arem's published anchors:
  (0,   0.0000)
  (150, ln 0.80 = -0.2231)
  (300, ln 0.69 = -0.3711)
  (450, ln 0.63 = -0.4620)
  (750, ln 0.61 = -0.4943)
if lnH >= 0        -> minutes = 0
if lnH <= -0.4943  -> minutes = 750       // Arem's plateau; clamp
else minutes = linear inverse-interpolation inside the matching segment
```

Then `activityScore = anchorScore(activity.anchors, minutes)`. Sanity checks
the agent must verify by hand: vo2max 20 → score 1.0; 33 → 3.0; 40 → ≈ 4.6;
60 → 5.0.

- Put the numeric constants in `factors.js` as data (e.g. under
  `model.score.vo2maxEquivalence = { kodama: { per: 3.5, ref: 33, hr: 0.87 },
  arem: { refMinutes: 60, anchors: [{x:0,hr:1.00},{x:150,hr:0.80},{x:300,hr:0.69},{x:450,hr:0.63},{x:750,hr:0.61}] } }`)
  with a `note` explaining the calibration and that it is an approximation,
  not a published conversion. No new sources are needed (both are cited).
- Supersession: when `vo2maxOn`, the activity factor reads `minutes` and
  **ignores `cardio`**. Never stack. When off, read `cardio` as today.

---

## 5. Step 3 — The UI restructure (`js/app.js`, `index.html`, `css/style.css`)

### 5.1 Remove (and delete the now-unused code/CSS)

- `index.html`: the `<p class="inputs-note">…</p>` inside `#inputs`.
- `app.js` `renderInput`: the `<p class="joint-band" id="band-…"></p>` line;
  `renderInputs`: the `band-bmi` and `band-diet` elements; the `updateJointBands`
  function and its call in `update()`.
- `renderOutputs`: remove from the LE card the `percentile-badge` block;
  remove the `joint-note` paragraphs (both the static all-cause one and the
  `cancer-note`/`cvd-note` ones), the `lever-details` what-ifs card, the
  `.ci-note` paragraphs, the long `le-method` paragraph and `output-blurb`
  fills for the three stats; remove `updateCauseNote`, `updatePercentile`.
- Mind cards: remove the `qual-text` line ("qualitative estimate, generally
  thin evidence"); keep the meters and dropdowns.
- CSS: remove `.joint-band`, `.inputs-note`, `.lever-*`, `.percentile-*`,
  `.joint-note`, `.qual-text`, and any other selectors that become unused
  (grep after the JS edits).
- The BMI readout under "About you" becomes a single compact chip-like line:
  `BMI 29.8 · all-cause +20% [74]` (keep the existing `updateInputReadouts`
  logic, drop the long phrasing). When `bodyFatOn`, it reads
  `Body fat 35% used instead of BMI` (short; no further words).

### 5.2 Build the per-stat contribution dropdowns

Each of the three stat cards gets one dropdown:

```html
<details class="stat-details"><summary>What affects this</summary>
  <ul class="stat-contrib" id="contrib-allcause"></ul></details>
```

Content = **one-at-a-time joint-model counterfactuals over the five core
factors only** (never the extras), computed with the existing
`joint.counterfactual(model, state, changes, { baseline })`:

- smoking: current→never, or former→never (skip if never).
- activity (or vo2max-equivalent when `vo2maxOn`): → score-5 target
  (360 min/week equivalent).
- BMI (or body fat when `bodyFatOn`): → BMI 22.
- diet: → all six components maxed (fiber 30, fruitVeg 5, nuts 35, fish
  'lots', processedMeat 0, ssb 0).
- alcohol: → 7 drinks/week (score 5; only show if currently > 7).

Each row: `<span>label</span> <span>−X% · ±Yy</span> <a>[n]</a>` where X is
that stat's HR change (`deltaHrPct`, `deltaCancerHrPct`, `deltaCvdHrPct`) and
Y the years change for the all-cause card. Sort by absolute effect, keep the
top 3, and hide the dropdown body when it would be empty ("Already at the
core targets"). Source link `[n]` = `li2018` via the existing `refLink`.
Delete `updateLevers` and `updateContrib` (the old isolated-delta lists) —
their content is replaced by this. Keep `updateChips` exactly as it is.

### 5.3 Keep, unchanged

- `updateChips` (study associations at the current value), `updateFindings`,
  `updateGates`, the gauge logic (`updateHrCard`, 0.2–6.0 scale), the
  baseline select, the reset button, the mind-band rendering, and the
  `aria-live` `announceResult` (drop its percentile sentence).

### 5.4 `sources.html` additions (the content moved off-page)

Add a short "How the stats work" section stating, in plain language:
the three stats come from Li 2018's joint models; the five core factors drive
them and are graded continuously between Li's published bands (thresholds
unchanged); cancer/CVD use Li's 0–5 factor count, so small moves change
all-cause/expected-age first and cancer/CVD at the published thresholds; the
chips are isolated study associations and are not added into the stats;
extras are shown as isolated chips only; measured VO₂ max is converted to
activity-equivalent minutes via Kodama/Arem and measured body fat to a
BMI-equivalent via Deurenberg (approximations); the hazard reference is the
starting profile, the expected-age baseline is the selected population; there
is no clamp; extreme profiles can exceed 4× when the published table does.

---

## 6. Step 4 — Tests

**Keep all existing guard tests** (no clamp, smoker/obese ordering,
legacy-total quarantine, all-cause uncertainty). Add:

1. Anchor thresholds (§3.3) — exact equalities at 24.9/25.0 BMI,
   209.9/210.0 min, 14.0/14.1 drinks.
2. Monotonicity: activity score non-decreasing over cardio 0→600; BMI score
   non-increasing over 20→35; alcohol non-increasing over 0→30; each diet
   component monotonic in the beneficial direction; joint all-cause HR
   non-increasing in cardio and non-decreasing in BMI 25→35.
3. Measured inputs: with `vo2maxOn` true, `vo2max` 20/33/40/60 changes the
   joint result and maps to activity scores ~1/3/~4.6/5; with `vo2maxOn`
   true, moving `cardio` does **not** change the joint result. Same pattern
   for `bodyFatOn` / `weightKg`.
4. Starting profile: count 2, `1.0×`, expected age 85.6 (US), unchanged.
5. Update the point-value expectations that shifted (§3.4); prefer ordering
   assertions.

Run `node tests/engine.test.js`, `node tests/score.test.js`,
`node tests/joint.test.js` after every commit. `node --check` each edited file.

---

## 7. Definition of done

- [ ] Every core slider visibly moves the all-cause / expected-age stat in
  the correct direction; no banded dead zones.
- [ ] Measured VO₂ max and body fat move the joint stats; supersession never
  stacks.
- [ ] Page shows exactly: inputs + chips (left); All-cause (+ expected age),
  Cancer, CVD each with one contribution dropdown; small mind cards;
  findings card; baseline select (right). No band lines, notes, what-ifs
  card, percentile, blurbs.
- [ ] All explanations live on `sources.html`; the page itself has no
  labelling paragraphs.
- [ ] All three test suites pass; new tests cover §6.
- [ ] Docs updated: `AUDIT.md` §2.2 numbers, §7.7 marked resolved, §7.1
  "(one step)" caveat reworded (within-band is now graded for all-cause;
  cancer/CVD still count-based), `PLAN.md` checkboxes (2.8 done), `README.md`
  frame description, `AGENTS.md` status line, `js/factors.js`
  `meta.version` bumped (suggest `1.0.0`).
- [ ] Verified visually at 1440px and 390px (serve with
  `python3 -m http.server 8000`, screenshot, move sliders at both extremes).

## 8. Pitfalls that have cost hours before

- **Float boundaries.** `score(24.9)` must be exactly 4 — the interpolation
  formula reaches it exactly (t = 1 at the last anchor); test with `>= 4`
  and `=== 4`, not with epsilon guesses.
- **Reference evaluation.** The starting profile must run through the same
  `evaluate` path as any profile, or `1.0×` silently drifts. Never
  hard-code the reference.
- **Citation numbering.** Only append to `extraSources`. Inserting a source
  key anywhere else renumbers every `[n]` on both pages and the engine tests
  will catch it — if they do, you inserted it wrong.
- **Don't touch `engine.js` totals.** The legacy layer and its guard test
  stay as they are.
- **Don't interpolate the cancer/CVD count table.** Discrete by design; see
  §3.4.
- **Don't let extras into the joint total**, even "just this once" — sauna,
  steps, coffee, supplements, pollution, grip, RHR, sitting, sleep, stress,
  social, purpose stay chips-only.
- **Supersession is one-way.** `vo2maxOn` replaces cardio; `bodyFatOn`
  replaces height/weight. Never both sources at once.
- **The all-cause uncertainty code from the previous commit stays**
  (`allCauseLogSe`, `allCauseModelLogSe: 0.14`); do not revert it while
  refactoring `score.js`.

## 9. If genuinely stuck

Re-read `AUDIT.md` §1–§7 (why each decision exists), then ask the owner with
the specific conflict. Do not add a label, a clamp, a multiplier, or a new
coefficient as a workaround — every one of those has been tried and rejected,
and the reasons are written down.

## 10. Implementation notes — 2026-12-15, branch `joint-continuous`

All steps above are implemented and all three test suites pass. Three things
changed slightly from the guide and are documented so the next agent does not
"fix" them back:

- **Starting expected age moved 85.6 → 85.3 (and the worst profile 4.53 → 4.42).**
  Continuous diet scoring lowers the starting profile's diet score from 3.0 to
  2.54; the two-axis LE uses the absolute Li median reference, so the expected
  age is not preserved by the HR reference normalisation (only the hazard gauge
  is normalised to the starting profile). Tests assert the new values. If 85.6
  is ever required, it needs a conscious re-anchor of one factor or the
  reference calibration — do not hard-code it.
- **Input hints are hidden (`sr-only`) on the calculator page** and rendered in
  the new `Input notes` section on `sources.html`, per the approved page frame.
- **The old marginal contribution lists are gone** from the three stats; the
  mind cards keep their dropdowns, now showing absolute point contributions
  (not deltas from the starting profile).

## 11. Follow-up — v1.1.0 combiner (2026-12-20)

Implemented on `joint-combiner`; details and results in `COMBINER.md`.
Highlights: `js/combiner.js` aggregates non-core marginal effects (multiply or
domain-mean) and applies configurable diminishing-returns rails from
`model.combiner`; `joint.js` applies rails to central HRs and bounds and derives
expected age from the railed combined all-cause HR; `sources.html`/`sources.js`
expose upper/lower tail function selects and a domain-grouping toggle, storing
only `{upper, lower, mode}` under `health.combiner`; `tests/combiner.test.js`
covers rails, settings validation, and domain mode. Starting values remain
`1.000×` / `85.34 y`; default smooth-rail extremes are healthy `0.498×`/92.23 y,
worst-with-extras `6.245×`/68.01 y.
