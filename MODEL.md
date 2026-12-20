# Model notes: what we learned, and the joint model we are moving to

**Status:** main-branch integration plan, started 2026-12-08.
**Scope:** the mortality/life-expectancy model, the relationship between the
total and the per-input numbers, and the UI consequences. This file is the
memory of the `conflation-problem` and `redesign-score-first` branches so the
same work is not repeated sideways.

---

## 0. The product rule

The old calculator was better than the redesign because it answered a concrete
question:

> "If I move this slider, what happens to my risk?"

It showed a number on the input itself (`mortality −31% [12]`), a total hazard
ratio, separate cancer/CVD cards, life expectancy, and a contribution list with
citations. That is the product. It is what people associate with.

The redesign replaced that with a 6–25 score, a percentile, a five-factor
checklist, "top levers," and "did you know" cards. The score is not a risk
number. The checklist describes the model's structure. The levers describe
score headroom. None of them tells the user what happens to their mortality or
cancer risk when they change a slider.

**Decision:** the old UI is the base. The percentile is the only redesign UI
piece worth keeping, and only as a small secondary card. Everything else in the
score-first UI is dropped.

The model rule that follows:

> **Totals come from published joint models. Marginals are for attribution only.
> Never multiply the marginals into the total.**

---

## 1. What was wrong with `main`

The old engine multiplied every marginal hazard ratio (HR), normalised by the
default profile, clamped the product to `[0.45, 4.0]`, and translated it to
years with a Gompertz approximation. It also multiplied separate products for
cancer and CVD.

That produced four different failures:

### 1.1 Overclaim

A realistic health-conscious profile produced a raw all-cause HR of `0.167`
versus the default profile. Li 2018's healthiest-vs-least-healthy contrast is
`0.26`, and that is versus the least healthy, not versus average. The model was
claiming a stronger effect than the joint literature.

The movement bundle alone multiplied to HR `0.618` (+4.85 y), diet to `0.566`
(+5.75 y), and mind to `0.565` (+5.76 y). Their product was `0.198` — an 80%
reduction from overlapping associations.

### 1.2 Saturation

The clamp made different profiles display the same result:

| Profile | Raw HR vs defaults | Displayed HR | Displayed LE delta |
|---|---:|---:|---:|
| Health-conscious | 0.167 | 0.45 | +8.0 y |
| Health-conscious + current smoker | 0.149 | 0.45 | +8.0 y |
| Obese but otherwise healthy | 0.323 | 0.45 | +8.0 y |

The internal ranking knew the smoker was worse; the display erased it.

### 1.3 Wrong cancellation

Healthy habits could cancel smoking, while overlapping exercise and diet
effects were not cancelled. A treadmill could not cancel cigarettes in the
copy, but it could in the math. That is backwards.

### 1.4 Wrong baseline

The old model used US life expectancy at birth, not the user's remaining years
or country. A 50-year-old saw life expectancy at birth. A Danish user started
~3.5 years below their actual population baseline. A 40-year-old in Nigeria was
badly mis-anchored.

### 1.5 The clamp was not a safety feature

The clamp overstates moderate risk and understates extreme benefit. For a
healthy profile it displayed cancer/CVD `0.45`, while Li 2018's 5-vs-0 joint
contrasts are cancer `0.35` and CVD `0.18`. It is a blunt instrument, not a
calibrated one.

---

## 2. What the joint-model branch tried (`origin/conflation-problem`)

The `conflation-problem` branch attacked the right problem: marginal HRs are
not independent, and multiplying them double counts shared pathways. It built
joint tables, overlap correlations, per-lever exclusions, and blend rules.

It did not solve the problem cleanly:

- It became a second model architecture (44 inputs, 5 joint models, 8 overlap
  pairs, a large plan and a dedicated conflation page).
- It still missed its own pre-registered calibration: the Li 2018 anchor ratio
  was `0.112` against a target of `0.26` — still about 2.3× too strong.
- The complexity made it hard to explain and hard to keep in sync with the
  sliders.

**Lesson:** do not reconstruct a joint total from 30 marginals with pairwise
patches. Use a published joint model for the total, and keep the marginals for
attribution. The branch's extracted Mayo 2021 BMI×PA table is still useful as a
future adiposity layer, but it is not a plug-in multiplier.

---

## 3. What `redesign-score-first` tried

The branch name is `redesign-score-first` (commits `10f59f6` through
`08a24cf`). Its diagnosis of `main` was largely correct. Its product conclusion
was not.

### 3.1 What it built

- Li 2018 expanded 6–25 lifestyle score (five factors, 1–5 each).
- NHANES 2013–2014 score distribution and percentile.
- Li 2018 eFigure 4 two-axis life-expectancy table: smoking status × 0–4
  non-smoking low-risk factors.
- Cigarettes/day dose scaling for current smokers.
- UN WPP 2024 `ex(age)` tables for 20 countries + world/regions, shifted to
  World Bank 2024 life expectancy at birth.
- 29 selectable populations and WHO-backed country default profiles.
- Scoring defaults audit (45 inputs: 7 sourced, 21 illustrative, 15 reference,
  2 user).
- Lifespan/percentile profile page, top levers, five-factor checklist, myth
  cards, Explore mode, naive stack.
- Accessibility pass and tests.

### 3.2 What worked

**The joint all-cause/life-expectancy model.** It removed the clamp from the
headline and fixed the smoker/obese misranking. On the Denmark baseline at age
40:

| Profile | LE | Delta vs baseline |
|---|---:|---:|
| Health-conscious | 90.4 | +7.4 y |
| Health-conscious, 3/day | 84.4 | +1.4 y |
| Health-conscious, 20/day | 83.0 | 0.0 y |
| Health-conscious, 30/day | 81.0 | −2.1 y |

The smoking axis does real work. A current smoker cannot cancel it with the
other four factors.

**Smoking dose.** Li 2018's 1–14 / 15–24 / ≥25/day categories are a clear,
concrete improvement over binary smoking.

**Age/country baselines.** WPP `ex(age)` plus World Bank LE at birth is a real
fix. A 40-year-old world baseline moved from ~74 to 78.6 expected age; Nigeria
from ~55 to 69.6.

**Percentile.** A percentile is intuitive in a way the 0–25 score is not. Keep
it as a small card, not the headline.

**The one-at-a-time counterfactual idea.** `topLevers` recomputes the joint
model with one factor maxed. That is the right computational pattern for
"what would moving this slider do?" The output was wrong — score points and LE
instead of HR/absolute risk/years — but the idea is reusable.

**Source/default audit and tests.** Useful supporting infrastructure. Keep it
out of the calculator UI.

### 3.3 What did not work

- The 6–25 score as the headline. It is vague and not associated with a
  concrete risk.
- "Your five factors" checklist. It describes the model, not the user's risk.
- "What would move the needle" as score-point gains. Not concrete.
- Myth / "did you know" cards. Noise relative to the risk numbers.
- Profile/Explore mode switch. The old input chips already provide attribution.
- Naive stack as a visible feature. The old product is exactly the thing we are
  trying to stop showing as a total.
- The score-first layout. The old dashboard was clearer.

### 3.4 What it did not fix

- **Cancer and CVD still used the old marginal products and clamp.** The
  branch's cancer/CVD cards still hit `0.45`. The cause-specific saturation
  problem remains.
- **BMI within-category compression.** The two-axis model treats BMI 25–29.9 as
  one step. Two quick fixes were tried and rejected:
  - A within-category BMI ratio made BMI 29 look worse than BMI 33 (HR 0.74 vs
    0.69) because the coarse score bands inverted the intended ordering.
  - A Mayo 2021 joint BMI×PA replacement left the obese profile essentially
    unchanged (86.6 → 86.5 y) while lowering the health-conscious profile by
    1.9 y (90.4 → 88.5 y), shrinking the gap it was meant to widen.
  - The clean fix is a calibrated adiposity×PA axis, not a multiplier.
- **Reference inconsistency.** The old UI says `1.0× = average person`, but its
  defaults are non-smokers and light drinkers — healthier than the population
  average. The branch uses a median-score reference, but the UI labels are not
  always clear about it.
- **Country-specific diets and score distributions.** Regional diet proxies;
  percentile is US-only.
- **Step-function cliffs.** A small slider move can cross a threshold and apply
  the full published contrast.
- **Mind-output precision.** Cognition/happiness remain qualitative and fuzzy.

---

## 4. The core tension, stated plainly

The product wants both:

1. **Concrete, exact per-slider numbers** — "this slider does −10% HR."
2. **A total that is not nonsense** — not 30 marginals multiplied, not clamped
   into everyone getting the same result.

These cannot both come from one multiplication. The resolution is to stop
asking the marginals to produce the total:

- **Per-slider numbers** are isolated associations. They are real, sourced, and
  useful for attribution. They are not additive.
- **The total** comes from a published joint model. It is not the product of
  the chips.
- **"What if I move this slider?"** is a one-at-a-time counterfactual through
  the joint model. It gives a concrete HR/absolute-risk/year change without
  double counting.

This is the architecture the rest of this file implements.

---

## 5. The merged model

### 5.1 All-cause mortality and life expectancy

Use the Li 2018 two-axis table:

- Axis 1: smoking status (never / past / current).
- Axis 2: 0–4 non-smoking low-risk factors (BMI, activity, diet, alcohol).
- Output: life expectancy at 50.
- Apply to the selected country's real WPP `ex(age)` curve.
- No clamp.

The 6–25 score remains an internal/percentile construct. It is not the
headline.

### 5.2 Cancer and CVD

Use Li 2018 Table 2's joint count-specific HRs. These are published,
cause-specific, and non-additive:

| Low-risk factors | All-cause | Cancer | CVD |
|---:|---:|---:|---:|
| 0 | 1.00 | 1.00 | 1.00 |
| 1 | 0.79 | 0.83 | 0.75 |
| 2 | 0.61 | 0.68 | 0.54 |
| 3 | 0.47 | 0.53 | 0.40 |
| 4 | 0.35 | 0.44 | 0.28 |
| 5 | 0.26 | 0.35 | 0.18 |

This gives concrete statements such as "5 vs 0 low-risk factors: 65% lower
cancer mortality hazard" and "82% lower CVD mortality hazard."

**Caveat:** the count table includes smoking as one of the five factors. It is
not a smoking-separate axis, so it can understate smoking's cause-specific
effect. Keep the per-input smoking chip visible and label the cause-specific
card as a 5-factor joint estimate until a smoking-stratified cause-specific
table is available.

### 5.3 Definition of a low-risk factor

Use the site's existing factor scores:

- BMI: score ≥ 4 (BMI 18.5–24.9).
- Activity: score ≥ 4 (≥210 moderate-equivalent min/week).
- Diet: score ≥ 4 (top two quintiles of the simplified AHEI proxy).
- Alcohol: score ≥ 4 (site's 0–14 drinks/week band; a documented deviation
  from Li's 5–30 g/day definition).
- Smoking: score 5 only (never). Past/current do not count.

This is documented as an approximation, not a re-derivation of Li's categories.

### 5.4 Reference point

Every card must say what `1.0×` means. For the first integration slice:

- **All-cause/life expectancy:** `1.0×` is the model's starting profile. The
  starting profile is healthier than the population average; it is not the
  median adult.
- **Cancer/CVD:** `1.0×` is the starting profile's low-risk count.
- **Percentile:** explicitly US adults, NHANES 2013–2014, five core factors.

This preserves the old UI's reset-to-1.0 behaviour. It is not the final answer.
A later data pass should either use a true population-average profile or label
the reference as "starting profile" everywhere and stop calling it "average."

### 5.5 What stays marginal

Keep `engine.evaluate` and its contributions for:

- input chips,
- contribution lists,
- source/evidence/note metadata,
- BMI/CVD/cancer per-input associations,
- findings,
- mind bands.

Render the chips with a clear label:

> "Isolated association. These overlap; they are not multiplied into the
> headline."

Do not use `engine.evaluate`'s total or clamp for the headline.

### 5.6 What stays out of the total

Extras remain isolated: sleep, stress, social, purpose, sauna, coffee,
supplements, pollution, sun, strength, steps, sitting, VO2 max, body fat, grip,
RHR. They can be shown as chips, but they do not enter the joint total. This
prevents sauna or purpose from cancelling obesity or smoking.

### 5.7 One-at-a-time counterfactuals

For a future "what would move the needle" list, re-run the joint model with one
input changed. Report:

- Δ all-cause HR,
- Δ 10-year absolute mortality risk (once `qx` data exists),
- Δ life expectancy,
- source.

Each is a separate what-if. They are not additive. This is the concrete
replacement for the vague score-lever list.

---

## 6. Implementation plan

### Phase 0 — Documentation (this file)

- [x] Write down the history, failures, decisions, and open questions.
- [x] Update `AGENTS.md` and `README.md`.
- [x] Update the method page to describe the joint model and the marginal
  attribution layer.

### Phase 1 — Reusable model/data files from `redesign-score-first`

- [x] Copy `js/life-tables.js` (WPP 2024 `ex(age)`).
- [x] Copy `js/life.js` (Gompertz relative shape, real `ex(age)` helpers).
- [x] Copy `js/baselines.js` (populations, sources, WPP attachment).
- [x] Copy `js/score.js` (factor scores, percentile, two-axis LE/HR).
- [x] Copy the score/two-axis/smoking-dose metadata and the expanded source map
  from `js/factors.js`.
- [x] Add the age input (no marginal effects).
- [x] Copy `tests/score.test.js`.

### Phase 2 — Cause-specific joint model

- [x] Add Li 2018 Table 2 cause-specific count HRs and CIs to `factors.js`.
- [x] Add `js/joint.js`:
  - low-risk count,
  - all-cause/LE via `score.evaluate`,
  - cancer/CVD via the count table,
  - reference normalisation,
  - percentile pass-through.
- [x] Add `tests/joint.test.js` for table integrity and ranking.

### Phase 3 — Main UI integration

- [x] Restore the `main` layout as the base.
- [x] Keep the old input cards and chips.
- [x] Replace the all-cause, cancer, CVD, and LE totals with `joint.evaluate`.
- [x] Keep `engine.evaluate` for chips, contributions, findings, and mind bands.
- [x] Add the "isolated association, not additive" note.
- [x] Add a small percentile card.
- [x] Add a population baseline selector.
- [x] Add the one-at-a-time "what would move the needle" list with concrete
  HR/LE changes.
- [ ] Add absolute 10-year risk (needs `qx`/cause-specific baseline rates).

### Phase 4 — Audit and cleanup

- [x] Update the sources page and reference list.
- [x] Add joint-model tests to the test command.
- [x] Decide whether to keep the old naive-stack total under Advanced — not
  kept; the legacy engine remains for attribution/chips only.
- [x] Remove any score-first UI that is still reachable — verified absent from
  `app.js` and `css/style.css`.
- [ ] Re-check default sources and country diet proxies (tracked in
  `PLAN.md` §3, items 2.5–2.6; needs sourced data).
- [x] Quarantine the legacy totals and add a migration guard test (2026-12-14).

---

## 7. Acceptance criteria

- Moving a slider changes the input chip with a concrete, sourced HR delta.
- The all-cause/cancer/CVD/LE cards use the joint model and have no clamp.
- A healthy smoker is worse than a healthy non-smoker on the all-cause/LE card.
- An obese non-smoker is worse than a lean non-smoker on the all-cause/LE card.
- The cancer/CVD cards do not hit `0.45` for every healthy profile.
- The percentile is clearly labelled as US-only and secondary.
- Every total says what `1.0×` means.
- The old UI remains recognisable: inputs + concrete chips + HR cards + LE +
  contributions + citations.
- No extra factor can cancel smoking or obesity in the headline.

---

## 8. Open questions and pitfalls

1. **BMI compression.** The joint model's BMI bands are coarse. Do not add a
   quick multiplier. The proper fix is a calibrated adiposity×PA axis.
2. **Cause-specific smoking.** Li's count table includes smoking as one factor;
   it is not smoking-separated. A smoking-stratified cause-specific source is
   needed for a full fix.
3. **Reference consistency.** The starting profile is not the population
   average. Either change the profile or change the label.
4. **Absolute risk.** HR is a relative hazard, not "your chance of dying."
   Add 10-year risk only when the baseline rates are sourced.
5. **Step functions.** The sliders look continuous but many effects are steps.
   Show the next threshold or interpolate where a published dose-response
   exists. Do not pretend the step is a smooth effect.
6. **Country data.** Country diets are regional proxies; percentiles are
   US-only; cause-specific baseline rates are missing.
7. **Figure-read uncertainty.** The two-axis table is an approximate read from
   Li 2018 eFigure 4. Exact author data would be better.
8. **Do not rebuild the score-first UI.** The score is a comparison tool, not a
   risk estimate.

---

## 9. Branch/commit map

- `main` (`3e8cd6c`): old dashboard layout with the joint headline integrated;
  the clamp is gone from the headline.
- `migration` (2026-12-14): close-out branch. Quarantines the legacy totals,
  fixes the reference vocabulary, exposes joint-factor bands, and adds
  calibration guard tests. See `PLAN.md` for the remaining stages.
- `origin/conflation-problem`: joint-table/overlap attempt; overengineered and
  missed its calibration target. Useful Mayo 2021 extraction for a future
  adiposity axis. Preserved locally, not merged.
- `redesign-score-first` (`10f59f6`..`08a24cf`): no longer exists locally or on
  the remote. Its model/data work was cherry-picked into `main`; its UI was
  deliberately dropped.

---

## 10. Sources for the joint layer

- Li Y, Pan A, Wang DD, et al. **Impact of Healthy Lifestyle Factors on Life
  Expectancies in the US Population.** Circulation. 2018;138:345–355.
  DOI 10.1161/CIRCULATIONAHA.117.032047. PMID 29712712.
  - Table 2: count-specific all-cause/cancer/CVD HRs.
  - eFigure 4: smoking-stratified LE at 50.
  - eFigure 8: expanded 6–25 score distribution and median LE.
- Zhang YB, Pan XF, Chen J, et al. **Combined lifestyle factors, incident
  cancer, and cancer mortality: a systematic review and meta-analysis.**
  Br J Cancer. 2020;122:1085–1093. DOI 10.1038/s41416-020-0741-x.
  PMID 32037402. (Cross-check for cancer: healthiest vs least healthy HR 0.48
  for cancer mortality, 0.71 for incident cancer.)
- World Bank WDI 2024: life expectancy at birth, male/female.
- UN WPP 2024: abridged life tables, medium variant, 2024.
- CDC/NCHS 2024: US life expectancy at birth.

---

## 11. v1.1.0 — Li core × marginal extras, diminishing returns, domains

Branch `joint-combiner` (`COMBINER.md`). The v1.0 joint model remains the core
for the five factors Li 2018 covers. Non-core inputs with a sourced effect for
an output multiply their current/reference HR ratio into that output; inputs
without a sourced effect stay out of it. Expected age is derived from the
combined all-cause hazard and bounds. To control double counting among
overlapping extras, the combined HR passes through rails that are identity
inside the realistic envelope and compress tails with a configurable function
(`none`, `smooth`, `logistic`, `bracket`); an optional domain mode averages log
effects within activity/diet/tobacco/sleep/mind/environment/other domains before
multiplying across. Starting profile stays `1.000×` / ~85.3 years. Function
and mode preferences are stored in `localStorage` (`health.combiner`) and never
include health inputs.
