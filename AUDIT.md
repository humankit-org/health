# Migration audit & the "soft clamp" question — research report

**Branch audited:** `migration` (off `main` `3e8cd6c`).
**Date:** 2026-12-14.
**Status:** implementation continued 2026-12-15 on `joint-continuous`.
Recommendation 1 (all-cause uncertainty) and recommendation 4 (extreme
documented) are done; continuous core-factor scoring, measured-input
supersession, and the simplified page frame are implemented (`IMPLEMENTATION.md`).
§7 scopes the PA×adiposity axis and recommends deferring it. The rest remain
open.
**Scope:** audit the joint-model migration against the problems it set out to
solve, assess the research backing of each component, and answer a specific
proposal: replace the old hard clamp with a smooth "diminishing-returns" curve
(e.g. "the first 30% of a benefit passes through straight, the next 30% counts
half, the last 40% counts ~1/6").

All model numbers below are reproducible by running the repo:

```bash
node -e "const m=require('./js/factors.js'),j=require('./js/joint.js'),b=require('./js/baselines.js'); ..."
```

---

## 1. What we have been struggling with (the through-line)

Reading `MODEL.md`, `PLAN.md`, and the three branches (`main`,
`conflation-problem`, `migration`), the recurring problem is a single idea with
five symptoms:

> **The headline was the product of ~30 marginal hazard ratios.**

Because every input's HR was multiplied as if independent, overlapping
associations double-counted, and the result was then flattened by a hard clamp.
The symptoms:

1. **Overclaim.** A realistic health-conscious profile produced a raw all-cause
   HR of **0.167**, while Li 2018's healthiest-vs-least-healthy contrast is
   **0.26**. The movement bundle alone reached `0.618` (+4.85 y), diet `0.566`
   (+5.75 y), mind `0.565` (+5.76 y). Re-run today, the legacy engine still
   produces a raw product of **0.178** for a "perfect" profile — an 82%
   mortality reduction, versus the 74% Li 2018 actually reports.
2. **Saturation.** The clamp made different profiles look identical (healthy,
   healthy + smoker, obese all → `0.45×`, `+8.0 y`).
3. **Wrong cancellation.** A treadmill could cancel cigarettes in the math.
4. **Wrong baseline.** US life expectancy at birth, for every age and country.
5. **The clamp was not calibrated.** It capped the benefit at 55% (floor
   `0.45`), which is *below* the published 66–74% combined benefit (Loef 2012,
   Li 2018).

Two branches attacked this and failed for instructive reasons:

- **`conflation-problem`** tried to de-duplicate overlap with pairwise ρ
  corrections and five hand-built joint models. It became a second model
  architecture (44 inputs, 8 overlap pairs) and still missed its own
  calibration target (anchor `0.112` vs `0.26`). Lesson: you cannot reconstruct
  a joint total from 30 marginals with patches.
- **`redesign-score-first`** (now gone) built the right *model* (Li 2018
  two-axis LE, WPP life tables, smoking dose, percentile) but the wrong
  *product* (a 6–25 score, checklist, and "levers" instead of concrete risk
  numbers).

The resolution, now on `main` and tightened on `migration`: **totals come from
published joint models; marginals are attribution only; no clamp.**

---

## 2. Audit of the `migration` branch

### 2.1 Does it satisfy the core problem? — Yes, structurally.

The clamp and the marginal product are no longer reachable from the headline:

- `app.js` computes `headline = joint.evaluate(...)` for every total and only
  reads `engine.evaluate(...)` for chips, contribution lists, findings, and the
  qualitative mind bands.
- `joint.evaluate` returns `clamped: false` on every total. There is no clamp on
  any headline hazard ratio: `score.js`'s `clamp()` helper only bounds the 1–5
  factor scores and the 0–4 two-axis count (correct behaviour), never an HR.
- A static guard test fails the suite if `app.js` ever reads a legacy total
  (`marginal.mortality.hr`, `.years`, etc.).
- The legacy engine's totals are marked `legacyTotals: true` and its comments
  no longer call the defaults "population averages."

Verified behaviour (US baseline, age 40):

| Profile | All-cause | Cancer | CVD | Expected age |
|---|---:|---:|---:|---:|
| Starting profile | 1.00 | 1.00 | 1.00 | 85.3 |
| Health-conscious | 0.75 | 0.51 | 0.33 | 88.2 |
| Health-conscious + smoker | 1.38 | 0.65 | 0.52 | 82.2 |
| Obese (BMI ~31), otherwise healthy | 0.85 | 0.65 | 0.52 | 86.9 |
| Worst realistic profile | 4.42 | 1.47 | 1.85 | 71.2 |

The health-conscious profile no longer collapses to `0.167`, the smoker can no
longer be cancelled, and the cancer/CVD cards are no longer pinned at `0.45`.
This directly resolves symptoms 1–3 and 5.

### 2.2 What is working

- **Joint all-cause/LE model** (Li 2018 two-axis table × smoking dose × WPP
  `ex(age)`). Correctly separates smoking onto its own axis.
- **Joint cancer/CVD model** (Li 2018 Table 2 count HRs). Exact published
  numbers, with a disclosed caveat that smoking is one of five factors.
- **Country/age baselines** (WPP 2024 + World Bank LE), fixing symptom 4.
- **Chips now show research numbers at rest.** This was a real regression: the
  chips used to show the *delta from the default*, so the default page was
  almost chip-free. They now show each study's association at the current
  value, with a note that they are not added into the headline.
- **Reference vocabulary** is consistent ("starting profile", not "average").
- **Gauge range widened** to `0.2×–6.0×` so unclamped extremes are visible
  rather than visually pinned at the edge.
- **Test coverage** is meaningful: table integrity, monotonicity, ranking,
  no-clamp extremes, and the `app.js` legacy guard.

### 2.3 What is not yet right (research-backing gaps)

These are the honest holes. None is a blocker to shipping the migration, but
each is a place where the model overstates its own certainty.

1. **The all-cause extreme sits at the upper edge of the literature, and its
   range was a placeholder until 2026-12-14.** The model's best-vs-worst
   all-cause contrast is **0.144** (86% reduction), versus Li 2018's count-table
   `0.26` (74%) and Loef & Walach 2012's `0.34` (66%). The wider spread comes
   from the two-axis figure (its own never-4 vs current-0 gap is ~16.6 years ≈
   `0.17`) plus the heavy-smoking dose multiplier (`2.87 / 2.33 = 1.23`). So
   `0.144` is *defensible but at the extreme*, and it is reached through two
   approximate steps: a figure read (eFigure 4) and a dose multiplier. The
   confidence range now combines the Table 2 row CI, the smoking-dose CI, and a
   measured model-form term; see §6. The two-axis LE table still does not publish
   per-cell CIs, so the model-form term remains an approximation.
2. **Reference profile is still not the population.** `1.0×` = the starting
   profile, which is healthier than average. The LE baseline is the population.
   This is now *labelled* honestly, but it means the headline "−X%" is relative
   to a reference most users won't intuit. `PLAN.md` §2.1b is the real fix
   (source the six defaults that feed the joint count and re-anchor).
3. **BMI within-band compression — resolved for all-cause; still discrete for
   cancer/CVD.** As of 2026-12-15, BMI, activity, diet, and alcohol are graded
   continuously between Li 2018's published band anchors; BMI 30 and BMI 33 now
   differ. Cancer/CVD still use Li's 0–5 count table, so a within-band move
   changes all-cause/expected age before it changes cancer/CVD. The
   PA×adiposity interaction remains unmodelled (see §7).
4. **Step-function cliffs.** Sliders apply a full published contrast at a
   threshold. The new "headline factor" bands *surface* this, but the underlying
   discontinuity remains (e.g. cardio 149 → 150 min jumps a full band).
5. **21 of 45 defaults are illustrative**, including several that feed the joint
   count (activity, alcohol, diet components).
6. **Cause-specific smoking is folded** into the count table (disclosed, not
   modelled as a separate axis for cancer/CVD).
7. **Absolute risk is absent** (no `qx`/cause-specific baseline rates).
8. **Percentile is US-only** (NHANES 2013–2014); country diets are regional
   proxies.

### 2.4 Verdict

The migration **satisfies the problem it was built to solve**: the marginal
product and the clamp are gone from the headline, and the smoker/obese misranking
is fixed. What remains is (a) tightening the all-cause extreme and its
placeholder CI, (b) the reference-profile decision, and (c) the adiposity axis.
All three are documented in `PLAN.md` and are data/calibration tasks, not
architecture questions.

---

## 3. The "soft clamp / diminishing returns" proposal

**Proposal, restated precisely:** instead of a hard clamp, apply a concave
transform to the combined benefit, so the first ~30% passes through at full
value, the next ~30% at 50% value, and the remainder at ~17% value. For a
nominal −90% mortality benefit this yields:

```
30% × 1.00  =  30.0%
30% × 0.50  =  15.0%
30% × 0.167 =   5.0%
             --------
                50.0% effective benefit
```

This is a *smooth step-down* — a "soft clamp." The question is whether it is
realistic, and if so where and how much to flatten.

### 3.1 Is diminishing returns real in this domain? Yes — but it lives in the
dose-response, not in the combination.

There are two different curves, and they must not be conflated:

**(A) The combination curve — "how much does each additional healthy factor
help?"** The answer is: **roughly the same amount, not less.** Li 2018 Table 2's
marginal HR per added low-risk factor is essentially constant:

| Cause | 0→1 | 1→2 | 2→3 | 3→4 | 4→5 | 5 vs 0 |
|---|---:|---:|---:|---:|---:|---:|
| All-cause | 0.79 | 0.77 | 0.77 | 0.75 | 0.74 | 0.26 |
| Cancer | 0.83 | 0.82 | 0.78 | 0.83 | 0.80 | 0.35 |
| CVD | 0.75 | 0.72 | 0.74 | 0.70 | 0.64 | 0.18 |

Each additional factor multiplies risk by ~0.70–0.80, and the total is the
*compound* of five such steps. There is **no flattening** — the curve is
log-linear in the number of factors. This is consistent with the wider
literature: Loef & Walach 2012 report a 66% reduction for ≥4 of 5 factors;
Zhang 2021 (74 studies, 2.58 M people) reports healthiest-lifestyle HR 0.45
all-cause / 0.42 CVD; several large cohorts (Li 2018, Pan 2019, the China
Kadoorie Biobank) report 5-factor all-cause reductions of 60–74% and describe
the factor count as close to an inverse-linear relationship. The benefit stops
growing **because there are only five factors**, not because the curve bends.

**(B) The dose-response curve — "how much does one more unit of this input
help?"** Here flattening is real, and the site already encodes it:

- **Physical activity** (Arem 2015, pooled 661k): HR 0.80 at 150 min/week,
  0.69 at 300, 0.63 at 450, 0.61 at 750 — and 0.69 at 10× the guideline, a
  possible *reversal* at the extreme. The per-minute benefit drops after ~150
  and is nearly exhausted by ~300–450 min/week. **This is where the curve
  genuinely flattens.**
- **BMI** (Di Angelantonio 2016): J-shaped; near-flat nadir ~22–27, steepening
  above 30.
- **Alcohol** (Wood 2018): J-shaped; near-flat 0–14 g/day, steepening above.
- **Smoking** (Li 2018 Table 2): monotonic dose grades (1–14 / 15–24 / ≥25
  cig/day); no flattening.

### 3.2 So should the combined total flatten at all? No.

The specific proposal — a global "3% for each %" transform on the *combined*
benefit — would re-introduce, in smooth form, the exact error the migration
removed:

- The old hard clamp capped the benefit at 55% (floor `0.45`), which was
  **already below** the published 66–74%.
- The proposed soft clamp caps a 74% benefit (Li 2018's own 5-vs-0) at
  **47.3%**, and a 90% nominal benefit at 50%. It would tell a person who
  achieves the documented best-case lifestyle that they are getting only
  two-thirds of the benefit the literature reports.
- It is still **not smooth**: it has kinks at 30% and 60%.
- Its parameters (30/30/40, 1.0/0.5/0.167) are arbitrary; nothing in the
  literature suggests those breakpoints. Any single set of numbers would be an
  invented coefficient, which violates the project's own rule ("no invented
  coefficients").

The correct ceiling already exists, and it is data-derived: **0.26** for the
count model, **~0.17** for the smoking-separated two-axis model. The flattening
you are intuiting is real, but it is already implemented in two correct places:

1. **The joint model is sub-additive by construction.** Five factors multiply to
   0.26, not to the product of thirty chips. That *is* the flattening of the
   combined total.
2. **The extras are flattened to zero in the headline.** Sleep, stress, sauna,
   steps, purpose, coffee, supplements, pollution, etc. are shown as isolated
   chips but do not enter the total. This is exactly "the 6th–30th factor
   contributes nothing extra," which is the correct, honest version of
   diminishing returns — it avoids the double-counting that produced the old
   extreme benefits.

### 3.3 Where, exactly, does the curve start flattening?

For the components where flattening is real:

| Input | Flattening starts | Effectively flat / nadir |
|---|---|---|
| Cardio | ~150 min/wk | ~300–450 min/wk; possible reversal past ~750 |
| BMI | nadir ~22–27 | steepening >30 and <18.5 |
| Alcohol | ~0–14 g/day near-flat | steepening >14 (esp. >25) drinks/wk |
| Smoking | — | monotonic dose grades, no flattening |
| Multi-factor total | — | ~equal step per factor, no flattening |

### 3.4 How to implement it best

Ranked:

1. **Do nothing to the joint total.** It is already bounded by the published
   tables. Adding any global transform is double-flattening.
2. **If the goal is smoothness (no step cliffs), interpolate published
   dose-response anchors in log-HR space** — e.g. cardio's Arem 2015 anchors
   (0.80 / 0.69 / 0.63 / 0.61) between 150/300/450/750 min/week. This is a
   per-input, data-derived smoothness, not an invented global curve. The two-axis
   LE already does a linear interpolation of the 0–4 factor axis; the same idea
   can be extended to the marginal steps where a published dose-response exists.
3. **If a ceiling is ever needed for the *legacy marginal toy only*, anchor it
   to the published maximum contrast (0.26 all-cause) with a soft asymptote**
   rather than a piecewise "30/30/40" schedule. But the headline must not use it.
4. **The honest "diminishing returns" is already the extras rule.** Keep sleep,
   sauna, steps, purpose, etc. out of the total — that is the correct place for
   the "the 6th factor matters less" intuition, because their overlap with the
   five core factors cannot be estimated from the available joint models.

**Bottom line on the proposal:** the instinct ("big benefits should be harder to
reach") is correct, but the mechanism (a global soft clamp on the combined
total) is wrong. The real-world flattening is (a) sub-additivity of the five
core factors — already captured by the joint tables — and (b) per-input
dose-response plateaus — already captured in the step data for cardio, BMI, and
alcohol. The "first 30% / next 30% / last 30%" schedule would misrepresent
published data and reintroduce an invented, non-smooth cap.

---

## 4. Recommendations (priority order)

1. **Replace the placeholder `uncertaintyLogSe: 0.10`** on the all-cause range
   with a sourced range. **Implemented** (2026-12-14): the range now combines
   the Li 2018 Table 2 all-cause count-row CI, the published smoking-dose CI
   when relevant, and a model-form term (SD 0.14 of the log-ratio between the
   Table 2 count model and the eFigure 4 two-axis model across the never/past
   5-factor grid). See §6.
2. **Decide the reference profile (PLAN.md §2.1b).** **Decision taken
   (2026-12-14):** keep the clearly labelled starting-profile reference for
   now; re-anchoring `1.0×` to a population median is deferred until the six
   defaults that feed the joint count are sourced. Swapping in another
   approximation and calling it "population" would repeat the old mistake.
3. **Fix the BMI compression (adiposity×PA axis).** **Partially resolved
   (2026-12-15):** within-band BMI is now graded continuously for all-cause/LE
   (see `IMPLEMENTATION.md`), which fixes BMI 30 vs 33 without a multiplier.
   The PA×adiposity interaction remains scoped and deferred (§7) because the
   proposed Sanchez-Lastra table has the same coarse bands and the
   overweight-paradox artifact.
4. **Document the all-cause extreme explicitly.** State on the card or the
   method page that the model's theoretical best-vs-worst is ~86% (vs Li 2018's
   74% count / ~83% two-axis figure), and that the extra comes from the heavy-
   smoking dose. **Implemented** on the sources page (2026-12-14).
5. **Smooth only the attribution chip where a published dose-response exists**
   (cardio first). Do not smooth the joint activity band: Li 2018 defines the
   low-risk factor as a band, and interpolating it would invent a new joint
   model. The band readout already discloses the step. **Deferred** pending a
   decision on whether the chip and the headline should disagree.
6. **Then**, and only then, consider absolute risk (needs `qx` + cause-specific
   baseline rates) and country-specific diets.
7. **Measured-input supersession — resolved (2026-12-15).** VO₂ max and body
   fat now feed the joint factor scores via documented conversions and
   supersede cardio / height-weight; they are no longer attribution-only. See
   §7.7.
8. **Do not ship the adiposity×PA axis with the current table.** See §7: the
   Sanchez-Lastra bands are too coarse to fix BMI 30 vs 33 and carry the
   overweight-paradox artifact. The current disclosure is the honest state.

---

## 5. Sources (already in `js/factors.js`)

- Li Y et al. **Impact of healthy lifestyle factors on life expectancies in the
  US population.** *Circulation* 2018;138:345–355. DOI
  10.1161/CIRCULATIONAHA.117.032047. (Table 2 count HRs; eFigure 4 two-axis LE;
  eFigure 8 score distribution.)
- Loef M, Walach H. **The combined effects of healthy lifestyle behaviors on all
  cause mortality.** *Prev Med* 2012;55:163–170. DOI
  10.1016/j.ypmed.2012.06.017. (≥4 of 5 factors → 66% lower all-cause mortality.)
- Zhang YB et al. **Combined lifestyle factors, all-cause mortality and
  cardiovascular disease.** *J Epidemiol Community Health* 2021;75:92–99. DOI
  10.1136/jech-2020-214050. (Healthiest lifestyle HR 0.45 all-cause / 0.42 CVD.)
- Arem H et al. **Leisure time physical activity and mortality.** *JAMA Intern
  Med* 2015;175:959–967. (Dose-response plateau and possible reversal.)
- Moore SC et al. **Leisure time physical activity and longevity.** (HR 0.61 →
  ~+4.5 y; cross-check for the Gompertz MRRT.)
- Wood AM et al. **Risk thresholds for alcohol consumption.** *Lancet*
  2018;391:1513–1523. (J-shaped dose-response.)
- Di Angelantonio E et al. **Body-mass index and all-cause mortality.** *Lancet*
  2016;388:776–786. (BMI J-curve.)
- UN WPP 2024 (life tables); World Bank WDI 2024 (LE at birth); NHANES 2013–2014
  (Li 2018 supplement, score distribution).

---

## 6. Implementation log — all-cause uncertainty (2026-12-14)

Recommendation 1 is implemented on `migration`.

**Before:** `score.js` used `uncertaintyLogSe: 0.10`, a documented placeholder.
At the starting profile the card showed `1.00×`, range `0.82–1.22`.

**After:** `score.allCauseLogSe()` combines, in log space:

1. **Li 2018 Table 2 all-cause count-row CI** for the user's low-risk count.
   Example: count 2 row `0.61 (0.59–0.62)` → log-SE `0.013`.
2. **Li 2018 smoking-dose CI** when the user is a current smoker. Example:
   ≥25/day `2.87 (2.70–3.06)` → log-SE `0.032`.
3. **A model-form term, `allCauseModelLogSe: 0.14`**, defined as the SD of the
   log-ratio between the Table 2 count model and the eFigure 4 two-axis model
   across the never/past 5-factor score grid (625 + 625 profiles). This is the
   measured disagreement between the two published all-cause implementations,
   not a guess.

The components add in quadrature. Ranges after the uncertainty fix and the
2026-12-15 continuous scoring (US baseline, age 40):

| Profile | Central | Range before | Range now |
|---|---:|---:|---:|
| Starting profile | 1.00 | 0.82–1.22 | 0.76–1.32 |
| Health-conscious | 0.75 | 0.63–0.93 | 0.54–1.03 |
| Health-conscious + smoker | 1.38 | 1.15–1.72 | 1.04–1.83 |
| Worst realistic | 4.42 | 3.72–5.51 | 3.33–5.85 |

The wider range is deliberate: the old 0.10 was narrower than the measured
disagreement between the two published models. The healthy-smoker range is
`1.04–1.83`, entirely above 1.0; the health-conscious range is `0.54–1.03`,
which still includes 1.0 — correct, because the evidence for that profile is not
certain.

**Guard tests added** (`tests/joint.test.js` §9): range brackets the central
estimate; the default log-width exceeds the narrow Table 2 CI alone; heavy
smoking widens the range; the placeholder field is gone.

**Still open:** the two-axis LE table itself does not publish per-cell CIs, so
the model-form term remains an approximation derived from model disagreement.
If the Li 2018 supplement contains two-axis CIs, replace `allCauseModelLogSe`
with them.

---

## 7. Scoping the BMI/adiposity × PA axis — and why it is deferred

**Decision (2026-12-14): do not ship the axis.** The available table cannot fix
the PA×adiposity interaction cleanly because its cells carry a known artifact
that would penalise lean users. The within-band BMI compression was instead
resolved for all-cause/LE by continuous scoring on 2026-12-15 (see
`IMPLEMENTATION.md`); cancer/CVD remain count-based.

### 7.1 The proposed basis

**Sanchez-Lastra MA, Ding D, Dalene KE, Ekelund U, Tarp J. “Physical activity
and mortality across levels of adiposity: a prospective cohort study from the
UK Biobank.”** *Mayo Clin Proc* 2021;96(1):105–119. DOI
10.1016/j.mayocp.2020.06.049, PMID 33309181.

- UK Biobank, n=295,917, 6,684 deaths, median follow-up 8.9 years.
- Model 3 adjusts for diet pattern, salt, alcohol, smoking, screen time,
  depression, diabetes, hypertension, and statins.
- All-cause: Cox (Table 3). CVD/cancer: Fine–Gray competing-risk
  subdistribution HRs (supplementary Tables 9/10).
- PA: self-reported MET-min/week, collapsed to G1 ≈2,800–3,700, G2
  ≈925–2,230, G3 ≈340–490.
- Adiposity: four BMI groups (18.5–24.9, 25–29.9, 30–34.9, ≥35), plus a
  separate sex-specific body-fat quartile table.
- No significant multiplicative interaction (P>0.18); cells used directly, no
  interpolation.

All-cause grid extracted on `conflation-problem` (`js/joint/joint-models.js`,
`mayoCells`; rows PA, columns adiposity; referent = G1 × normal weight):

| PA group | Normal | Overweight | Obese I (30–34.9) | BMI ≥35 |
|---|---:|---:|---:|---:|
| G3 (low) | 1.22 | 1.12 | 1.38 | 1.52 |
| G2 (mid) | 1.07 | 1.02 | 1.09 | 1.43 |
| G1 (high) | 1.00 | 1.00 | 1.15 | 1.45 |

The published message is real and relevant: high PA attenuates adiposity risk
but does not eliminate it (at BMI ≥35, G1 1.45 vs G3 1.52). The table is
verified against the supplement, and the extraction is careful.

### 7.2 The decisive limitation: it does not fix within-band BMI

The audit’s recommendation assumed this table would restore a BMI gradient
inside the Li bands. It cannot. **Sanchez-Lastra’s adiposity axis has the same
four coarse BMI groups as Li’s score** (18.5–24.9 / 25–29.9 / 30–34.9 / ≥35).
BMI 30 and BMI 33 land in the *same cell*. A BMI 30 vs 34.9 test would still
fail after the axis is added.

So the axis adds a PA interaction, not a within-band adiposity gradient. Those
are different problems. Fixing “BMI 30 vs 33 barely moves” needs a published
model with finer, ideally continuous, BMI — not this one.

### 7.3 The cells also carry the overweight paradox

The normal-weight cells are elevated: G3 1.22, G2 1.07, versus G1 1.00. At
fixed PA, the table often ranks normal weight *worse* than overweight (G2:
1.07 vs 1.02; G3: 1.22 vs 1.12). In the paper’s never-smoker restriction
(n=168,654), most cells attenuate to non-significance (0.75–1.11). The authors
themselves treat this as reverse causation/residual smoking, not a protective
effect of overweight.

Using the cells as-is would penalise a lean sedentary user relative to an
overweight active user. That is not a presentational edge case; it is the
central column of the grid.

Other disclosed limitations:

- One cohort (UK Biobank), not a meta-analysis; healthy-volunteer, mostly white.
- Self-reported PA; the extraction remaps rank-preservingly onto the Ekelund
  cutoffs because UK Biobank overreports MET-minutes.
- No published body-fat % cutoffs; the body-fat rows require a Deurenberg 1991
  translation (our approximation, not the paper’s).
- BMI <18.5 excluded; underweight maps into the normal column.
- The site’s PA slider compresses most users into G2/G3.

### 7.4 Why the old multiplier attempt failed

`MODEL.md` §3.4 records the prior attempt: the Mayo table applied as a
multiplier left the obese profile essentially unchanged (86.6 → 86.5 y) while
lowering the health-conscious profile by 1.9 y (90.4 → 88.5 y), shrinking the
gap it was meant to widen. That is exactly what the elevated normal-weight
cells predict: a healthy normal-weight profile is compared against a
normal-weight cell that is already inflated, so it is penalised, while the
obese profile’s ratio is similar.

The lesson is not “try the same table another way.” The table’s artifact, not
just the multiplication, caused the failure.

### 7.5 Candidate architectures (for the record)

**A. Factor replacement.** Replace BMI+activity in Li’s 4-factor non-smoking
subscore with a joint 2–10 adiposity×PA score derived from the Mayo cells, then
recalibrate the 0–4 mapping to Li’s LE table.
*Pros:* no outer multiplier.
*Cons:* arbitrary score mapping; changes Li’s factor structure and low-risk
count; still coarse; inherits the normal-weight artifact.

**B. Calibrated interaction layer.** Use the ratio cell(PA, adiposity) /
cell(PA, normal), normalised to the starting profile, as an interaction term on
the joint HR.
*Pros:* small, bounded, preserves Li; uses the published interaction.
*Cons:* it is a multiplier (AGENTS rule 6); double-counts PA; inherits the
artifact; still does not fix BMI 30 vs 33.

**C. Fitness × adiposity via measured VO₂ max.** Use Weeldreyer 2025
(*Br J Sports Med* 59:339–346; 20 studies, 398,716 observations) when the
VO₂ max toggle is on: fit at any BMI ≈ normal-weight fit (0.96–1.11, NS),
unfit ≈2× at any BMI; CVD cells are attenuated but fragile.
*Pros:* meta-analysis, measured fitness, the site already has the input; a
clean supersession story (“measured fitness absorbs the BMI association”).
*Cons:* only applies when VO₂ max is measured; CVD evidence is weaker; still a
model change.
This is the best-supported axis, but it is a separate, opt-in feature — not a
fix for the default BMI slider.

### 7.6 What would make the axis implementable

1. A published joint PA×adiposity model with **finer/continuous BMI** (or a
   continuous BMI dose-response plus a separately validated interaction).
2. A clean never-smoker or otherwise artifact-corrected table, or an explicit
   monotonicity correction that is documented as ours.
3. A validation harness that passes the acceptance tests below **before** any
   UI wiring:
   - starting profile stays exactly `1.0×`;
   - BMI 30 vs 33 differs (the test the Mayo table fails);
   - BMI 35 is worse than BMI 30;
   - obese non-smoker is worse than lean non-smoker;
   - health-conscious profile is not dragged down;
   - smoker is still not cancelled;
   - Li 2018’s `0.26` best-vs-0 anchor is not exceeded;
   - no clamp and no implausible extreme;
   - the PA slider’s effect is monotonic where the source is monotonic.
4. A clear product decision on whether the axis replaces the BMI/activity
   factor scores or is shown as an attribution-only layer.

Until then, the honest product is the current one: Li’s joint model, no clamp,
continuous all-cause grading between Li anchors, and the sources page stating
the limitation. The PA×adiposity interaction is not displayed.

### 7.7 Measured inputs (resolved 2026-12-15)

Before 2026-12-15, testing `joint.evaluate` with `vo2maxOn` true at VO₂ max
20 / 45 / 60, and with `bodyFatOn` true at body fat 10 / 25 / 50%, left the
all-cause HR and expected age unchanged (`1.00`, `85.6`). The marginal engine
superseded `cardio` and BMI, but `score.factorScores` always read `cardio` and
the derived BMI — a product gap against “you can see the effect of the slider
on the output numbers,” and a blocker for any fitness×BMI axis.

Resolved on `joint-continuous`:

- **Body fat:** `bodyFatOn` converts BF% to a BMI-equivalent via the published
  Deurenberg 1991 equation and supersedes height/weight.
- **VO₂ max:** `vo2maxOn` maps measured VO₂ max to equivalent activity minutes
  via Kodama 2009 × Arem 2015 (anchored at 33 = 60 min/week) and supersedes the
  cardio slider.
- Both are approximations, documented in `factors.js`; neither stacks. Guard
  tests are in `tests/joint.test.js` §10. No on-page labels were added.



## 8. Soft-rail / combiner resolution (2026-12-20)

The soft-clamp proposal in §3 was implemented as configurable diminishing-returns
rails (branch `joint-combiner`, `COMBINER.md`): identity inside the current
realistic core envelope per output, with selectable `none`/`smooth`/`logistic`/
`bracket` tails beyond the edges. Non-core sourced extras multiply into the
headline per matching output; an optional domain-grouping mode averages log
effects within overlapping domains (activity, diet, tobacco, sleep, mind,
environment, other) before multiplying across domains. Core inputs remain
excluded from the extras product. These are combination/display policies, not
published coefficients; parameters live in `js/factors.js`.
