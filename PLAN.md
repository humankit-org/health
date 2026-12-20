# Migration plan: v0.8-joint → v1.0

**Branch:** `migration`, started 2026-12-14.
**Goal:** finish the move from “multiply the marginals and clamp” to “published
joint models for every total, marginals for attribution only” — without losing
the product.

## 0. Product pillars (do not break these)

1. **Every slider is a research summary.** Below each input, the chips name the
   association and cite the paper (`all-cause −31% [12]`). Sliders without
   evidence show no chip; they are not decorated with invented numbers.
2. **The output is visible from the input.** Changing a slider must change a
   concrete number on the right: hazard, cause-specific hazard, expected age,
   or a qualitative band.
3. **Simplicity.** One page, inputs left, outputs right. No modes, no score
   dashboard, no checklist. The joint model is an explanation, not a second
   interface.
4. **Honesty over precision.** Totals come from published joint models. No
   clamp, no product of marginals, no absolute risk without sourced baseline
   rates. Every total says what `1.0×` means.
5. **All numbers live in data files.** `factors.js` and `baselines.js` own the
   coefficients; `engine.js`, `score.js`, `joint.js`, and `app.js` own the math
   and the DOM.

## 1. Why this migration exists: the clamp problem

The old headline multiplied every marginal hazard ratio, normalized against
the defaults, and clamped the product to `[0.45, 4.0]`. That produced three
symptoms:

- **Extreme benefits from a few factors.** The movement bundle alone multiplied
  to `0.618` (+4.85 y), diet to `0.566` (+5.75 y), and mind to `0.565`
  (+5.76 y). Multiplied together they reached `0.198` — an 80% mortality
  reduction built from overlapping associations. A realistic health-conscious
  profile reached a raw HR of `0.167`, while Li 2018's healthiest-vs-least-
  healthy contrast is `0.26`.
- **The clamp hid real differences.** The health-conscious profile, the same
  profile plus current smoking, and the obese-but-healthy profile all displayed
  `0.45×` and `+8.0 y`. The ranking existed internally; the display erased it.
- **The clamp was not calibrated.** It overstated moderate risk and understated
  extreme benefit. The cancer/CVD cards sat at `0.45` for every healthy
  profile, while Li 2018's 5-vs-0 contrasts are cancer `0.35` and CVD `0.18`.

The joint model fixes this by construction: totals come from published joint
tables, not from the product of the chips, and no clamp is applied. On the
current model (US baseline, age 40, vs the starting profile):

| Profile | All-cause | Cancer | CVD | Expected age |
|---|---:|---:|---:|---:|
| Starting profile | 1.00 | 1.00 | 1.00 | 85.6 |
| Health-conscious | 0.76 | 0.51 | 0.33 | 88.3 |
| Health-conscious + smoker | 1.41 | 0.65 | 0.52 | 82.3 |
| Obese (BMI ~31) but otherwise healthy | 0.94 | 0.65 | 0.52 | 86.1 |
| Worst realistic profile | 4.53 | 1.47 | 1.85 | 71.2 |

The benefits are still large where the literature says they are large. They are
no longer large because thirty overlapping HRs were multiplied together.

*After the 2026-12-15 continuous scoring and measured-input wiring, the current
values are 0.75 (healthy), 1.38 (healthy smoker), 0.85 (obese BMI ~31), 4.42
(worst), and expected age 85.3 at the starting profile. See `AUDIT.md` §2.2.*

## 2. Stage 1 — Close out the transition

Small, mechanical, low risk. This is what makes the new model the only path.

- [x] **Quarantine the legacy totals.** `engine.evaluate` still returns
  normalized, clamped `hr`, `hrCancer`, `hrCvd`, and `years`, and its comments
  call the defaults “averages.” The app does not use them, but a future
  contributor can. Mark the return values as legacy, fix the comments, and add
  a guard test that `app.js` never reads them.
- [x] **One reference vocabulary.** Use “starting profile” everywhere. Remove
  the “known inconsistency / method is being simplified” hedge from the sources
  page; explain the two references deliberately instead.
- [x] **Docs truth pass.** Update `MODEL.md` Phase 4, `AGENTS.md` status, and
  `README.md`. Mark the naive stack as not kept and the score-first UI as
  verified absent.
- [x] **Calibration guardrails.** Add tests for the table above: no clamp at
  either extreme, healthy smoker worse than healthy non-smoker, obese worse
  than lean, and the health-conscious profile stays in a plausible band rather
  than collapsing to the old `0.167`.
- [x] **Issue check.** GitHub #4 (“Add Extra Findings back”) is resolved in the
  code — the findings card is present. #5 (“Scour site for misleading stuff”)
  stays open and becomes the Stage 4 claim audit.

## 3. Stage 2 — Model integrity

Ordered by honesty risk. Items marked *data* cannot be invented; they need a
published source before code.

- [x] **2.1a Reference relabel (this branch).** State that `1.0×` is the
  model's starting profile and that it is healthier than the population
  average. No math change.
- [ ] **2.1b Population-median reference (decision).** If we want `1.0×` to
  mean the population, source the six illustrative defaults that feed the
  joint count (`cardio`, `alcohol`, `processedMeat`, `fish`, `nuts`, `ssb`),
  recompute the reference count, and update every test. This shifts every HR,
  so it ships as its own change. **Decision (2026-12-14):** relabel now;
  re-anchor only after those defaults are sourced.
- [ ] **2.2 Adiposity × activity axis (data).** **Scoped and deferred
  (2026-12-14, `AUDIT.md` §7).** The proposed Sanchez-Lastra 2021 joint table
  uses the same four BMI bands as Li’s score, so it cannot fix within-band BMI
  (30 vs 33); its normal-weight cells also carry the overweight paradox that
  caused the earlier multiplier attempt to penalise the health-conscious
  profile. Do not ship. Revisit only with a finer/continuous published joint
  source, or pursue the better-supported opt-in fitness×BMI path via measured
  VO₂ max (Weeldreyer 2025).
- [x] **2.3 Cause-specific smoking disclosure (this branch).** Li's
  cause-specific count table includes smoking as one of five factors. When the
  user is a current smoker, say on the cancer/CVD cards that the all-cause/LE
  model treats smoking separately and may rank it more strongly. No invented
  adjustment.
- [x] **2.4 Step-band readouts (this branch).** Many sliders are step
  functions. Show the active 1–5 band under the five joint factors so the user
  can see where the next threshold is. This is metadata from `factors.js`, not
  a new estimate.
- [ ] **2.5 Country diets (data).** Regional proxies are documented but still
  proxies. Replace with national survey data where available; otherwise keep
  the proxy label prominent.
- [ ] **2.6 Defaults sourcing (data).** 21 of 45 defaults are illustrative.
  Source the ones that feed the headline first (activity, alcohol, and the
  diet components), then the extras.
- [x] **2.7 All-cause uncertainty (this branch).** Replace the placeholder
  `uncertaintyLogSe: 0.10` with the Li 2018 Table 2 count-row CI, the
  smoking-dose CI, and a measured model-form term (SD 0.14 of the log-ratio
  between the Table 2 and eFigure 4 models). See `AUDIT.md` §6.
- [x] **2.8 Measured-input supersession (decision).** VO₂ max and body fat now
  feed the joint factor scores via documented conversions (Kodama×Arem;
  Deurenberg) and supersede cardio / height-weight respectively. No labels
  added; the sliders now move the headline.
- [x] **2.9 Continuous core factors + simplified frame (2026-12-15).** BMI,
  activity, diet, and alcohol interpolate between Li's band anchors with the
  published low-risk thresholds preserved; cancer/CVD remain count-based.
  Calculator page stripped to sliders + chips (left) and stats with one
  quantitative dropdown each (right); all method/notes moved to `sources.html`.
  Implemented on branch `joint-continuous` per `IMPLEMENTATION.md`.

## 4. Stage 3 — Absolute risk (blocked on data)

Do not ship relative hazards as if they were personal probabilities.

- [ ] Source age/sex/country baseline mortality rates (`qx`) and
  cause-specific fractions for cancer and CVD.
- [ ] Compute 10-year absolute risk as baseline × joint HR, with a range.
- [ ] Present it as a secondary card first; keep the HR headline until the
  absolute numbers are validated.

This is blocked until the baseline data is sourced and checked. No placeholder
coefficients.

## 5. Stage 4 — Trust and polish

- [ ] Claim audit (GitHub issue #5): every sentence with a number is sourced or
  removed.
- [ ] Verify every `[n]` deep-link resolves to the right reference.
- [ ] Mobile and accessibility pass.
- [ ] Confirm Cloudflare Pages deployment and auto-deploy.
- [ ] Performance: keep the static files cacheable; no build step.

## 6. Non-goals

- Reintroducing the score-first UI, checklist, myth cards, or Explore mode.
- A BMI multiplier or any other quick patch to the joint total.
- Multiplying marginals into any headline.
- Letting extras (sleep, stress, sauna, purpose, steps, pollution, …) enter the
  joint total.
- Inventing absolute risks, country diets, or default values.

## 7. Acceptance tests for the transition

- Health-conscious profile all-cause HR stays below 0.85 and above 0.45 (not
  the old `0.167`, not the clamp floor).
- Worst realistic profile exceeds `4.0` (the old clamp ceiling) and stays
  finite.
- Healthy smoker is worse than healthy non-smoker on all-cause/LE.
- Obese non-smoker is worse than lean non-smoker on all-cause/LE.
- Cancer/CVD cards are not pinned at `0.45`.
- `app.js` never reads a legacy total.
- Every joint-factor band readout has a source-backed label in `factors.js`.

## 8. Data blockers and decisions

1. **Reference:** relabel now; population-median profile is a separate,
   source-first change.
2. **Adiposity:** needs the joint table ported and validated; do not reuse the
   rejected multiplier.
3. **Cause-specific smoking:** no smoking-stratified cause-specific joint table
   found yet; disclose rather than adjust.
4. **Absolute risk:** needs `qx` and cause-specific baseline rates.
5. **Percentile:** US-only, NHANES 2013–2014, five core factors. Keep it
   secondary and labelled.

## 9. Implementation log — 2026-12-14

Branch `migration`, created from `main` at `3e8cd6c`.

- **Stage 1 complete.** Legacy totals are marked (`legacyTotals: true`), the
  engine comments no longer call the defaults averages, and `joint.test.js`
  now fails if `app.js` reads a legacy total.
- **Reference vocabulary fixed.** The sources page explains the two references
  deliberately instead of calling it an inconsistency, and the output blurbs in
  `factors.js` no longer say `1.0× = population average`.
- **Calibration guard tests added.** The health-conscious profile stays at
  `0.76×` (above the old `0.45` floor, far from the old `0.167` overclaim); the
  worst realistic profile reaches `4.53×` (above the old `4.0` ceiling); both
  are explicitly unclamped.
- **Joint-factor bands added.** BMI, activity, alcohol, smoking, and the diet
  composite show the active 1–5 “headline factor” score under the input.
  Activity step labels were added to `factors.js` so the band text is
  data-driven.
- **Chips now carry research numbers at rest.** They show the current study
  association (`hr`, not the delta from the site default), so the default view
  is no longer chip-free. Contribution lists still show the delta vs the
  starting profile.
- **Chip semantics clarified.** A short note above the inputs says chips are
  one study's association at the current value and are not added into the
  headline.
- **Cause-specific smoking disclosure added.** A current smoker sees a note on
  the cancer/CVD cards that those count tables fold smoking into the five
  factors and may understate it.
- **All-cause range replaced with sourced uncertainty.** The old placeholder
  `uncertaintyLogSe: 0.10` is gone. The range now combines the Li 2018 Table 2
  count-row CI, the smoking-dose CI, and a measured model-form term (SD 0.14
  from the two published all-cause implementations). Default range widened from
  `0.82–1.22` to `0.76–1.32`; healthy smoker now `1.06–1.87` instead of
  crossing 1.0.
- **All-cause extreme documented.** The sources page now states the ~0.14×
  theoretical best-vs-worst contrast and why it exceeds Li's 0.26× count
  contrast.
- **Adiposity×PA axis scoped and deferred.** `AUDIT.md` §7 records the exact
  Sanchez-Lastra 2021 grid, why it cannot fix BMI 30 vs 33 (same four BMI
  bands), the overweight-paradox artifact, the failed multiplier history, and
  the candidate architectures. No axis code shipped.
- **Measured-input gap found.** VO₂ max and body fat change the chips but not
  the joint headline; tracked as Stage 2.8.
- **2026-12-15 — measured inputs wired, continuous scoring, simplified page.**
  VO₂ max (Kodama×Arem) and body fat (Deurenberg) now feed the joint model and
  supersede cardio / height-weight. BMI/activity/diet/alcohol are continuous
  between Li anchors (thresholds unchanged); starting expected age moves
  85.6 → 85.3 because the default diet score drops from 3.0 to 2.54. The page
  now shows only inputs + chips and three stats with one quantitative
  “What affects this” dropdown each; mind cards and findings remain; all
  explanations moved to `sources.html`.
- **Gauge range widened.** The hazard gauge now runs `0.2×–6.0×` (was
  `0.3×–3.0×`) so the new, unclamped extremes are visible instead of pinned at
  the edge.
- **Docs updated.** `MODEL.md` Phase 4, `AGENTS.md`, and `README.md` point at
  this plan and describe the legacy layer correctly.

Still blocked, as above: population-median reference (2.1b), adiposity axis
(2.2), country diets (2.5), default sourcing (2.6), and absolute risk (Stage 3).


## 10. v1.1.0 addendum — combined headline, rails, domains (2026-12-20)

Branch `joint-combiner` (see `COMBINER.md`) extends the v1.0 headline: Li 2018
remains the model for the five core factors, and every other input with a
sourced mortality/cancer/CVD effect now multiplies its current/reference HR
onto the matching output. Expected age is derived from the combined all-cause
hazard and bounds. Configurable diminishing-returns rails are identity inside
the realistic envelope (all-cause `0.688×–4.42×`, cancer `0.51×–1.47×`, CVD
`0.33×–1.85×`) and compress beyond it; tail function (`none`/`smooth`/
`logistic`/`bracket`) and optional domain grouping are selectable on
`sources.html` and persisted as model preferences only (`health.combiner`,
never health inputs). The remaining data blockers in §8 are unchanged.
