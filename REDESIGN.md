# HumanKit Health — score-first redesign

**Branch:** `redesign-score-first`
**Status:** plan + Phases 1–3 implemented; Phase 4 audit next
**Goal:** turn the site from a clamped marginal-HR calculator into a clear, honest, satisfying explorer of what lifestyle factors do — with a headline score that does not max out for a merely healthy person.

---

## 0. Why this branch exists

The current site is good at collecting inputs and citing sources. It is bad at the one thing a visitor wants: a headline that means something, moves sensibly, and does not collapse at the top.

The core problem is not a missing factor or a wrong citation. It is the combination rule:

> The model multiplies ~30 marginal hazard ratios, assumes independence, then clamps the product to `[0.45, 4.0]`.

That produces three failures:

1. **Overclaim.** A realistic healthy profile's raw HR vs the average person is `0.165` — stronger than the best published joint contrast (Li 2018: `0.26` for healthiest vs least healthy, and that is vs the least healthy, not vs average).
2. **Saturation.** The clamp makes a healthy non-smoker, a healthy smoker, and an obese healthy person all display `+8.0` years.
3. **Wrong cancellation.** The model lets healthy habits cancel smoking, while failing to cancel overlapping exercise/diet effects. The site's own message ("a treadmill does not cancel cigarettes") is contradicted by its math.

The `origin/conflation-problem` branch attacked the right problem but at the wrong level of abstraction. It is well researched (joint tables, overlap ρ, per-lever exclusions), yet it still missed its own pre-registered calibration: the Li 2018 anchor ratio was `0.112` against a target of `0.26` — still ~2.3× too strong. The lesson is not "give up on accuracy." It is:

> **Do not reconstruct a joint total from 30 marginals with pairwise patches. Use a published joint score for the total, and keep the marginals for exploration.**

This branch implements that.

### Shipped so far

- **Score model:** Li 2018 expanded 6–25 habit score, NHANES percentile, per-factor breakdown.
- **Life-expectancy model:** smoking-stratified two-axis table (smoking separate + 0–4 non-smoking factors), country/age transport, plausible range.
- **Baselines:** 29 populations (world, regions, countries), 2024 life expectancy by sex.
- **Age tables:** UN WPP 2024 abridged `ex(age)` curves for 20 countries + world/regions, shifted to the World Bank LE at birth.
- **Country defaults:** WHO mean BMI (2016), alcohol per capita (2024), insufficient physical activity (2022), regional diet pattern.
- **Smoking dose:** conditional cigarettes/day slider (1–40), Li 2018 dose categories (1–14 / 15–24 / ≥25) for both habit points and the LE dose scaling.
- **Profile page:** score/percentile, expected age at death, delta vs baseline, top 3 levers, five-factor checklist, myth cards, smoker warning.
- **Explore mode:** per-input isolated effects, source/evidence, overlap notes, “in the headline score?” badges, input highlighting, optional naive stack.
- **Defaults audit:** every input has a status/note; 7 high-impact anchors are sourced to CDC/NCHS, USDA, EPA, Bassett 2010 and Matthews 2008, and the sources page renders the full table with citations.
- **Audit:** `AUDIT.md` records the source-by-source verification, the male never-smoker 0 correction (30.9), the removed unused five-factor curve, and the remaining approximations.
- **Docs/tests:** `REDESIGN.md`, `AUDIT.md`, updated `AGENTS.md`, `tests/score.test.js`, existing `tests/engine.test.js`.

---

## 1. What is currently going wrong — full diagnosis

### 1.1 The current model, in one paragraph

Every input maps to a hazard ratio from a study. The engine multiplies all mortality HRs, normalizes by the average profile's product, clamps to `[0.45, 4.0]`, and translates the result to years with a Gompertz approximation (`MRRT = 7`). Cancer and CVD are separate products of the same marginal effects. Cognition and happiness are sums of arbitrary "points."

### 1.2 The evidence

I ran the current engine in Node against realistic profiles. The results:

| Profile | Raw HR vs average | Displayed HR | LE delta | Clamped? |
|---|---:|---:|---:|---|
| Average (defaults) | 1.00 | 1.00 | 0.0 | no |
| Health-conscious, core inputs | **0.165** | **0.45** | **+8.0** | **yes** |
| Health-conscious + extras | 0.052 | 0.45 | +8.0 | yes |
| Health-conscious + current smoker | 0.149 | 0.45 | +8.0 | yes |
| Obese but otherwise healthy | 0.320 | 0.45 | +8.0 | yes |
| Average EU-ish core vs US | 0.690 | 0.690 | +3.7 | no |
| All-bad profile | ≥4.0 | 4.0 | −14.0 | yes |

The health-conscious profile is not extreme: BMI 22.7, 240 min/week cardio, 2 strength sessions, 10k steps, 30 g fiber, 5 servings fruit/veg, 2 drinks/week, never smoker, 8 h sleep. It still hits the ceiling.

The joint literature:

| Source | Contrast | HR (95% CI) | LE difference |
|---|---|---:|---|
| Li 2018 (NHS/HPFS, 123k) | 5 vs 0 low-risk factors | **0.26 (0.22–0.31)** | +14.0 F / +12.2 M at age 50 |
| Li 2018 | 4 vs 0 | 0.35 (0.33–0.37) | — |
| Li 2018 | 3 vs 0 | 0.47 (0.45–0.49) | — |
| Li 2018 | 2 vs 0 | 0.61 (0.59–0.62) | — |
| Zhang 2021 (74 studies, 2.58M) | healthiest vs least healthy | **0.45 (0.41–0.48)** | — |
| Loef 2012 (15 studies, 532k) | ≥4 factors vs least | 0.34 (0.27–0.42) | — |
| Sun 2022 (China, 487k) | 5 vs 0–1 | 0.38 (0.34–0.43) | +8.8 M / +8.1 F at age 30 |

The current model's healthy-vs-average raw HR (`0.165`) is lower than Li's healthiest-vs-least-healthy HR (`0.26`). The comparison is even worse than it looks because the model compares to the average, not the least healthy.

### 1.3 Nine problems

#### P1 — Multiplying marginal associations overclaims
Each HR is a marginal association from a study that adjusts for some confounders, not a partial effect. Multiplying them assumes independence and no shared pathways. The model's own notes admit overlaps:
- steps vs cardio ("NOT additive");
- sitting vs cardio ("interaction we do not model");
- RHR vs fitness ("partly a proxy");
- grip vs strength ("marker of overall strength");
- sleep regularity vs duration;
- diet factors (fiber, fruit/veg, nuts, fish, processed meat, SSB);
- psychosocial factors (purpose, stress, social).

The movement bundle alone gives HR `0.618` (+4.85 y); diet alone `0.566` (+5.75 y); mind alone `0.565` (+5.76 y). Their product is `0.198` (80% lower). The clamp shows `0.45`. The joint literature says healthiest-vs-least-healthy is `0.26–0.45`. The model is claiming more than the joint literature and hiding it.

#### P2 — The clamp cancels the wrong things
A perfect-lifestyle smoker's raw HR is `0.149`; a perfect-lifestyle non-smoker's is `0.052`. Both are far below `0.45`, so both display `+8.0` years. The model's internal ranking knows the smoker is worse, but the display erases it.

At the same time, the model does not cancel overlapping exercise/diet benefits. So it cancels smoking with healthy habits while double-counting exercise. That is backwards.

#### P3 — Step functions create cliffs
The sliders look continuous, but most effects are step functions. Small moves near a threshold apply the full published contrast:

| Change | That input's HR vs average | Mortality change |
|---|---:|---:|
| Stress 3.5 → 3 | 0.833 | −17% |
| Sleep 7.0 → 6.5 | 1.12 | +12% |
| Sun 1.5 → 1.0 | 1.11 | +11% |
| Strength 1 → 0 | 1.087 | +8% |

A health-conscious person crosses several of these with small slider movements, and the effects multiply.

#### P4 — The baseline is not the user
The site uses US life expectancy at birth, 2023: 78.4 total (75.8 M, 81.1 F). Current data:

| Population | 2024 LE (total) | Male | Female | Source |
|---|---:|---:|---:|---|
| United States | 79.0 | 76.5 | 81.4 | CDC/NCHS |
| European Union | 81.5 | 78.9 | 84.1 | Eurostat |
| Denmark | 81.9 | — | — | Eurostat |
| Japan | 84.0 | 81.1 | 87.1 | MHLW |
| World | 73.5 | 71.1 | 76.0 | World Bank |

A Danish user starts ~3.5 years below their actual population baseline. A 50-year-old sees life expectancy at birth, not remaining years.

#### P5 — "Average person" defaults are a mix of sourced and guessed values
Some defaults are labeled US averages with sources. Others (stress 3.5, social 3, purpose 6, sleep regularity 6, sun 1.5) are not. If the site says "1.0× = the average person," every default needs a source or an "illustrative" label.

**Status:** every input now has a status/note; height/weight, steps, sitting, fiber, fruit/veg, PM2.5 and the 7 h sleep reference are sourced. The remaining 21 defaults are explicitly `illustrative` (`AUDIT.md` §5).

#### P6 — Extras can compensate for core risks
Because all effects multiply, sauna, purpose, social contact, meditation, and other extras can offset obesity or smoking. The extras also have the weakest evidence (sauna: one Finnish cohort; purpose: observational; social: meta-analytic but confounded). Letting them cancel strong factors is scientifically backwards.

#### P7 — The mind outputs fake precision
Cognition and happiness use arbitrary points, five bands, and a marker fuzz of 0.5–1.25 points on a −3…+3 scale. A 0.3-point change moves the marker visibly. The site says "qualitative," but the visual is quantitative.

#### P8 — The UI is a dashboard, not a story
Six equal cards, no hierarchy, no "top 3 levers," no comparison, no narrative. The findings card is at the bottom. The gauge scale is 0.3–3.0 but the clamp allows 4.0, so a 4.0× HR pegs at 100%. The "(capped)" note is a tiny tooltip, and the range is truncated at the cap.

#### P9 — The conflation branch is a cautionary tale
It is well researched but overengineered: 44 inputs, 5 joint models, 8 overlap pairs, per-lever exclusions, blend rules, a 1,300-line plan, a 580-line conflation page. It still missed its own calibration target. The problem is the architecture, not the evidence.

---

## 2. The decision: use the Li 2018 expanded score (6–25)

The binary 5-factor score (0–5) is simple, but still coarse: a health-conscious person can hit 5/5 easily. The Li 2018 **expanded low-risk score** is better for this site:

- **20 levels (6–25)** instead of 5, so there is headroom.
- **Real NHANES 2013–2014 distribution**, so percentiles are meaningful.
- **Published life expectancy at age 50 by score** (female and male), so the LE number is anchored to a joint model, not a product of marginals.
- **Transparent factor scoring** (1–5 points per factor), using the site's existing sliders.
- **The top category is rare** (score 25 is 0.29% of US adults), so being at 22–24 is excellent without being "maxed."

### 2.1 Factor scoring

Each of the five factors scores 1–5. Total 5–25; clamp the lowest to 6 because the paper combines scores 5–6.

| Factor | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| **BMI** (kg/m²) | ≥35 | 30–34.9 | 25–29.9 | 23–24.9 | 18.5–22.9 |
| **Smoking** | current ≥25/day | current 15–24/day | current 1–14/day | past | never |
| **Alcohol** (g/day) | — | ≥30 | 0 (published; see note) | 15–29.9 | 5–14.9 |
| **Activity** (h/week) | 0 | 0.1–0.9 | 1.0–3.4 | 3.5–5.9 | ≥6 |
| **Diet** (AHEI quintile) | Q1 | Q2 | Q3 | Q4 | Q5 |

Notes:
- **Alcohol implementation differs from the published score.** The published expanded score is `0 g/day = 1`, `1–4.9 = 3`, `5–14.9 = 5`, `15–29.9 = 4`, `≥30 = 2`. That gives abstainers the worst score and light drinkers the best, which would produce a "drink more" top lever. The site uses `0–7 drinks/week = 5`, `8–14 = 4`, `>14 = 2`. This avoids penalizing abstainers and avoids a harmful recommendation. It is a documented deviation, not the published mapping.
- Underweight BMI (<18.5) is excluded from Li 2018. We give it **2** (U-shaped risk), flagged as our addition.
- The activity mapping uses the site's moderate-equivalent cardio minutes: `<6 min/wk = 1`, `6–59 = 2`, `60–209 = 3`, `210–359 = 4`, `≥360 = 5`. The published category boundaries are 0, 0.1–0.9, 1.0–3.4, 3.5–5.9, ≥6 h/week.
- The smoking mapping needs a cigarettes/day value. Phase 1 uses `current = 2` (mid category); Phase 2 adds a conditional cigarettes/day slider.
- The diet score is a simplified AHEI proxy, not the full AHEI. Components: fiber, fruit/veg, nuts, fish, processed meat, SSB. Each 0/0.5/1; average maps to 1–5. This is documented as an approximation.
- The US model-default profile scores **18/25**, not 16. The population median is 16; the default profile is a mix of US averages and lands above the median because it is a non-smoker and light drinker. The UI says "median US adult: 16/25" rather than pretending the preset is the median.

### 2.2 NHANES distribution (US adults, 2013–2014)

From Li 2018 supplementary eFigure 8:

| Score | Share |
|---|---:|
| 5–6 | 0.14% |
| 7 | 0.47% |
| 8 | 1.30% |
| 9 | 2.21% |
| 10 | 2.30% |
| 11 | 5.67% |
| 12 | 6.51% |
| 13 | 6.61% |
| 14 | 9.56% |
| 15 | 8.96% |
| 16 | 12.29% |
| 17 | 10.84% |
| 18 | 8.41% |
| 19 | 7.84% |
| 20 | 6.06% |
| 21 | 4.23% |
| 22 | 2.65% |
| 23 | 1.58% |
| 24 | 1.42% |
| 25 | 0.29% |

The shares sum to 99.34%; normalize to 100% in code. Score 16 is the median/reference group.

### 2.3 Published life expectancy at age 50

From Li 2018 supplementary eFigure 8B (US, 2014):

| Score | Female LE at 50 | Male LE at 50 |
|---:|---:|---:|
| 6 | 23.6 | 23.7 |
| 7 | 23.8 | 18.6 |
| 8 | 25.5 | 20.8 |
| 9 | 27.6 | 22.6 |
| 10 | 28.8 | 25.3 |
| 11 | 29.9 | 25.7 |
| 12 | 31.1 | 26.7 |
| 13 | 31.9 | 27.1 |
| 14 | 32.8 | 28.3 |
| 15 | 34.3 | 29.2 |
| 16 | 35.1 | 30.1 |
| 17 | 35.9 | 31.1 |
| 18 | 36.9 | 31.9 |
| 19 | 38.5 | 32.6 |
| 20 | 38.7 | 33.6 |
| 21 | 40.0 | 35.7 |
| 22 | 41.1 | 35.6 |
| 23 | 42.9 | 37.7 |
| 24 | 42.2 | 37.5 |
| 25 | 44.1 | 43.3 |

The male low-score and top-score labels are non-monotonic (likely small-sample noise/typos in the figure). Store the raw values for audit, apply a monotonic smoother (PAVA) before deriving HRs, and document it.

**Audit note (2026-12-08):** this full 20-row table was used during model development but is **not** used by the headline LE (which uses the two-axis table below). The code keeps only the median reference values 35.1 F / 30.1 M. The full table remains here as evidence/background; the audit removed the unused curve from the code.

### 2.4 How the score becomes a life-expectancy estimate

1. Compute the 6–25 score from the five factors.
2. Convert the score to a hazard ratio relative to the median score (16):
   - Calibrate a Gompertz life model to the published median LE at 50 (`35.1` female, `30.1` male).
   - For each score, find the HR that reproduces the published LE at 50.
   - Apply a monotonic smoother to the LE table first, so the HR curve is monotonic.
3. Apply that HR to the selected country's age-specific baseline:
   - Use the UN WPP 2024 abridged life table `ex(age)` for the country/sex (20 countries + world/regions).
   - Shift the WPP curve so `ex(0)` matches the app's World Bank 2024 LE at birth.
   - Calibrate a Gompertz relative shape to the real `ex(age)`, apply the score HR, and compute remaining LE/expected age.
   - This replaced the old "US age curve + constant country LE shift" model, which was badly pessimistic for high-mortality countries (e.g. a 40-year-old Nigerian baseline moved from ~55 to ~70 expected age).
4. Show a range, not a point: widen the HR by a fixed uncertainty factor (start with ±15%, label it; refine later with published CIs and cross-country transport uncertainty).

This is a proportional-hazards transport assumption: the score's relative effect is assumed similar across populations. State it.

**Implementation note (updated 2026-12-08):** the baseline is now the real UN WPP 2024 `ex(age)` curve for the selected country/sex, shifted so `ex(0)` matches the World Bank 2024 LE at birth. The Gompertz model is only used for the relative HR shape within that real baseline, not for the absolute age curve. This replaces the old US-curve-plus-country-shift approximation.

### 2.4b Two-axis smoking model (implemented after the calibration examples)

The single 6–25 score treats smoking as one of five equal factors. In the calibration examples, a smoker with otherwise average inputs (16/25) landed at HR 1.00, while an obese non-smoker (18/25) landed at 0.82 — the wrong ranking. The LE estimate therefore uses the Li 2018 eFigure 4 table: LE at 50 by 0–4 non-smoking low-risk factors and smoking status (never / past / current). The non-smoking axis is the site's BMI + activity + diet + alcohol subscore (4–20) mapped linearly to 0–4. The 6–25 score remains the habit/percentile score.

Approximate eFigure 4 values used (female / male), LE at 50:

| Smoking | 0 | 1 | 2 | 3 | 4 |
|---|---:|---:|---:|---:|---:|
| Never, female | 33.7 | 35.7 | 38.2 | 39.8 | 43.3 |
| Past, female | 30.3 | 32.0 | 34.3 | 37.7 | 40.1 |
| Current, female | 26.7 | 28.3 | 30.7 | 33.2 | 36.2 |
| Never, male | 30.9 | 32.6 | 33.8 | 36.6 | 39.1 |
| Past, male | 27.6 | 28.9 | 31.0 | 33.0 | 37.2 |
| Current, male | 22.9 | 24.3 | 26.2 | 28.2 | 32.6 |

The table preserves the key message: a never-smoker with all four non-smoking factors is at 43.3 (female) / 39.1 (male), while a current smoker with the same four factors is at 36.2 / 32.6. Quitting is worth ~7 years even at the same other habits. The male never-smoker 0 bar (30.9) is partly overlapped by the figure legend; it was read from the visible bar run below the legend.

**Smoking dose:** current smokers also get a conditional cigarettes/day slider (1–40). The habit score uses Li 2018's 3 / 2 / 1 points for 1–14 / 15–24 / ≥25 per day. The LE model scales the current-smoker curve by the ratio of the dose HR (2.02 / 2.33 / 2.87) to the weighted-average current-smoker HR (~2.33). This is a within-smoking-axis adjustment, not an extra marginal multiplier.

**Caveats:** the values are approximate reads from the published figure; exact extraction is a TODO. The non-smoking axis is a coarse 0–4 count (via the expanded subscore), so within-category gradients (e.g. BMI 30 vs 35) are compressed. This is the price of using a published joint table instead of multiplying marginals.

### 2.5 What the score does *not* include

The headline score includes only the five factors with joint evidence: smoking, BMI, activity, diet, alcohol. Everything else is **explore-only** by default:

- sleep, sleep regularity, stress, social contact, purpose;
- sauna, coffee, meditation, creatine, omega-3, vitamin D, iron;
- air pollution, sun exposure, occupational activity;
- strength training, steps, sitting, VO2 max, body fat, grip, resting heart rate (these are alternative/advanced measures of the same core domains).

This is deliberate. The extras are interesting, but they overlap and/or have thinner evidence. They can be added to an optional "stack" total with a warning, never to the headline score.

---

## 3. Product design: score-first, explore-second, stack-third

### 3.1 Profile mode (default)

The visitor sets age, sex, and the core inputs. The output is:

1. **Score card** — `22 / 25`, a percentile bar, "better than ~96% of US adults", and a one-line explanation: "The median US adult scores 16/25." The score is a habit count; the life-expectancy estimate treats smoking separately, so a 16/25 smoker can still be below median risk.
2. **Life-expectancy card** — the satisfying number: `Expected age at death: 84.6` (big), plus `≈ 44.6 more years from age 40` and a plausible range. The number moves as sliders move; no clamp cliff. Smoking is shown as a separate axis, so it cannot be cancelled by the other four factors.
3. **Top 3 levers** — the three score factors where the user has the most headroom, each with the LE gain if that factor were maxed. This is computed within the joint score, so it does not double count.
4. **Factor checklist** — five rows with score/5, a small bar, and a short "what would move it" note.
5. **What this includes** — a clear note that the five core factors are included and the extras are not.
6. **Details** — the old cancer/CVD/cognition/happiness cards, collapsed, labeled "secondary, not additive with the headline."

### 3.2 Explore mode

A list of every input, with its **isolated** effect, source, evidence, and notes. No total. This is where every slider remains useful, including the extras and the overlapping factors. For overlapping factors, show "this overlaps with X; don't add them."

### 3.3 Stack mode (optional, explicit toy)

A toggle: "Add these up anyway (may double count)." Show the naive product of selected effects, a big warning, and a waterfall/overlap visual. This satisfies the desire to add things up without letting the toy drive the headline.

### 3.4 Presets and baseline

- **Start from:** Average world, Average US, Average EU, Health-conscious, Desk worker, Runner, Smoker, Custom.
- **Baseline:** World, regions (World Bank), and countries (US, Denmark, UK, Germany, France, Spain, Italy, Japan, South Korea, China, India, Indonesia, Brazil, Mexico, Nigeria, South Africa, Australia, Canada, etc.).
- Changing a slider switches the preset label to "Custom."
- The score percentile is US-referenced until country-specific score distributions exist. Label it clearly: "Percentile: US adults (NHANES 2013–2014)." Add country-specific distributions later.

### 3.4b Country defaults (implemented)

The "Country default" profile follows the selected life-expectancy baseline. It merges a regional base pattern (EU / US / Asia / Japan / World) with WHO country data where available:

- **BMI** (WHO mean BMI, adults 18+, 2016) → weight at 170 cm.
- **Alcohol** (WHO total alcohol per capita, 15+, 2024) → drinks/week.
- **Insufficient physical activity** (WHO, adults 18+, 2022) → moderate-equivalent minutes/week via a rough mapping: `60 + (100 − %inactive) × 1.5`, rounded to the slider step.
- **Diet pattern** comes from the regional base, not a national food survey. This is the main approximation; a future data pass can use FAO/OECD food-supply data.

Examples: Denmark default = BMI 25.3 (73 kg at 170 cm), 13 drinks/week, 195 min/week, EU-style diet. Japan default = BMI 22.7 (66 kg), 8.5 drinks/week, 135 min/week, Japan-style diet (fish lots). The profile is a starting point, not a claim about the user; changing any slider switches to "Custom" and stops following the baseline.

### 3.5 Fun, without head-to-head

The user does not want a "versus" mode. The fun comes from:

- the score going up and the percentile moving;
- the life-expectancy number visibly rising;
- top 3 levers that tell you what to do next;
- myth cards ("fish oil: null in a 26k RCT", "sauna: promising but one Finnish cohort", "coffee: 3–4 cups, don't start for health");
- presets that let you compare archetypes in one click;
- a waterfall/stack visual for the curious;
- small animations and clear copy instead of a wall of numbers.

---

## 4. Architecture and file map

```
js/factors.js       existing inputs/effects/sources + score metadata (five factors, mappings)
js/baselines.js     populations (LE by sex), score distribution, default profiles, sources
js/life.js          Gompertz life-table math (calibrate, remaining LE, HR transport)
js/score.js         score computation, percentile, HR/LE mapping, top-3 levers
js/engine.js        existing marginal engine (kept for Explore/Stack)
js/app.js           state, wiring, rendering
css/style.css       new profile cards, percentile bar, checklist, top-3, responsive
tests/engine.test.js existing marginal tests
tests/score.test.js  new score/baseline/life tests
```

Why this split:
- `factors.js` stays the evidence base for every marginal effect.
- `baselines.js` is pure data, easy to extend with countries/profiles.
- `life.js` and `score.js` are pure math, node-testable.
- `engine.js` remains the marginal explorer; no need to rewrite it.
- `app.js` can later be split into `ui/profile.js`, `ui/explore.js` if it grows.

Dual-export pattern stays: browser global + CommonJS.

### 4.1 Score metadata in `factors.js`

```js
score: {
  source: ['li2018'],
  minScore: 6,
  maxScore: 25,
  medianScore: 16,
  factors: [
    { id:'bmi', label:'Healthy weight', kind:'steps', input:'bmi', ... },
    { id:'smoking', label:'Not smoking', kind:'option', input:'smoking', ... },
    { id:'activity', label:'Active enough', kind:'steps', input:'cardio', ... },
    { id:'diet', label:'Diet quality', kind:'composite', ... },
    { id:'alcohol', label:'Alcohol', kind:'steps', input:'alcohol', ... },
  ],
  leAt50: {
    female: [ ... ],
    male: [ ... ],
  },
  distribution: [ ... ],
}
```

The exact shape can be adjusted; the key is declarative, auditable, and not buried in `app.js`.

### 4.2 `baselines.js`

```js
HEALTH_BASELINES = {
  meta: { version, updated },
  populations: [
    { id:'world', label:'World', group:'World', le:{male:71.1, female:76.0, total:73.5}, source:'worldbank2024' },
    { id:'us', label:'United States', group:'Countries', le:{male:76.5, female:81.4, total:79.0}, source:'worldbank2024' },
    ...
  ],
  defaultProfiles: {
    world: { label:'Average world', values:{...}, note:'Illustrative regional profile' },
    us: { label:'Average US', values:{...}, note:'Current model defaults' },
    eu: { label:'Average EU', values:{...}, note:'Illustrative regional profile' },
    healthy: { label:'Health-conscious', values:{...}, note:'Not an extreme athlete' },
    ...
  },
  sources: { worldbank2024: {...} }
};
```

### 4.3 `life.js`

Pure functions:
- `calibrateMu0(targetLe, age)` — binary search.
- `survival(mu0, age)`.
- `remainingLe(mu0, age)`.
- `leWithHr(baselineLe, age, hr)`.
- `expectedAge(baselineLe, age, hr)`.

No DOM, no model data. Node-testable.

### 4.4 `score.js`

Pure functions:
- `factorScores(model, values)`.
- `totalScore(model, values)`.
- `hrForScore(model, score)`.
- `percentile(model, score)`.
- `evaluate(model, values, options)` → `{score, factors, hr, hrLow, hrHigh, le, expectedAge, percentile}`.
- `topLevers(model, values, options, n=3)`.

No DOM.

---

## 5. Implementation phases

### Phase 1 — Foundation (this branch, first slice)
- [x] `js/baselines.js` with 29 populations/regions, default profiles, sources.
- [x] `js/life.js` with Gompertz math and tests.
- [x] `js/score.js` with expanded score, distribution, LE-at-50 table, HR derivation, percentile, top levers.
- [x] Two-axis LE model: smoking-stratified eFigure 4 table + non-smoking subscore (fixes smoker/obese misranking).
- [x] Add `age` input to `factors.js` (no marginal effects).
- [x] `tests/score.test.js` with data integrity + scenario tests.
- [x] Minimal profile summary in `index.html`/`app.js`: score, percentile, LE, top 3, factor checklist.
- [x] Baseline selector + start-from selector.
- [x] Keep old outputs below in a `<details>` "Advanced: marginal model" for now.
- [x] Run all tests; `node --check` all edited JS.
- [ ] Commit the plan and the foundation separately.

**Acceptance:** a health-conscious profile scores ~22/25 and gains ~5–7 years vs median, not +8 and not clamped; a smoker/obese profile scores lower than a lean non-smoker; the LE number moves with age and baseline.

### Phase 2 — Profile page polish
- [x] Move old outputs into the "Advanced" details.
- [x] Country default profile follows the selected baseline (WHO BMI/alcohol/PA + regional diet pattern).
- [x] Add cigarettes/day conditional slider for current smokers.
- [ ] Country-specific diet patterns from FAO/OECD (replace regional proxies).
- [x] Add score/LE animations, clearer copy, and the score-vs-risk warning for smokers.
- [x] Add myth cards / "did you know" based on inputs.
- [x] Add presets UI and a clearer "Custom" state.
- [x] Update `sources.html` method section with the score model and sources.

### Phase 3 — Explore + Stack
- [x] Mode toggle: Profile / Explore.
- [x] Explore cards for every input: isolated effect, source, evidence, overlap note.
- [x] "Included in score?" badge for each input.
- [x] Stack toggle with warning + naive country-specific LE.
- [x] Keep extras out of the headline by default.
- [x] Highlight the selected input card in the left column.

### Phase 4 — Audit + scale
- [x] Audit the new score, two-axis table, smoking dose, and country data (`AUDIT.md`).
- [x] Audit the new profile defaults and derived country values; range/option tests added.
- [x] Audit sauna HRs against Laukkanen 2015 and mark the purpose/stress/social happiness citations as indirect; sleep→happiness is now low evidence (adolescent samples).
- [x] Defaults audit coverage: every input has a status/note (45/45); sources page table added.
- [x] Source the high-impact default anchors (BMI/height/weight, steps, sitting, fiber, fruit/veg, PM2.5, sleep); 7/45 sourced, with citations in the table.
- [ ] Add default-specific sources for the remaining 21 illustrative defaults (cardio, strength, alcohol, processed meat, SSB, nuts, and the mind/environment extras).
- [ ] Add a separate adiposity axis using a joint BMI×PA table (Mayo 2021). The within-category BMI ratio was prototyped and rejected because the coarse BMI score points can invert BMI 29 vs 33.
- [ ] Add country-specific score distributions where available (percentile is still US-only).
- [x] Add WPP age-specific `ex(age)` tables; Gompertz is now only the relative HR shape within the real baseline.
- [x] Update `AGENTS.md` and `REDESIGN.md` to match the new architecture; `README.md`/`PLAN.md` are still minimal/absent.
- [ ] Accessibility, performance, print/share (optional).

---

## 6. Tests and acceptance criteria

### Data integrity
- Every score factor references an existing input and source.
- Score mappings cover the full input range; no gaps.
- Distribution shares sum to 100% (±0.1).
- LE-at-50 table has entries for 6–25, both sexes, monotonic after smoothing.
- Every baseline has male/female LE and a source.
- Every default profile references only existing input ids.

### Scenarios
- Health-conscious profile → score ~22, not 25; LE gain vs median ~5–7 years.
- Runner profile → score ~24–25; LE gain larger but not absurd.
- Smoker with four good factors → lower score than non-smoker with the same four.
- Obese with four good factors → lower score than lean with the same four.
- Median profile (score 16) → HR 1.0 vs median; LE equals baseline.
- Score 25 → HR < 1, no clamp; score 6 → HR > 1, no clamp.
- Age 40 vs 70 → older age has fewer remaining years; score gain still positive.
- Baselines: Japan > EU > US > world for LE; score unchanged.

### UI acceptance
- The headline score, percentile, LE number, and top 3 update on every input.
- The LE number is not clipped by an arbitrary cap.
- The old outputs are still reachable but clearly secondary.
- The page works without JS? It shows a noscript message; the inputs are not interactive. Keep that.
- No runtime dependencies.

---

## 7. Scaling notes

- Add a country by adding one entry to `baselines.js`; no engine changes.
- Add a default profile by adding one entry; no UI changes beyond the select.
- Add a score factor by adding one declarative entry; `score.js` reads it.
- Keep all numbers in data files with sources; `app.js` stays number-free.
- Keep the marginal engine separate; Explore/Stack use it, Profile uses the score.
- If the UI grows, split `app.js` into `ui/profile.js`, `ui/explore.js`, `ui/shared.js`.
- If country-specific score distributions arrive, add `distribution` to the baseline entry and let `score.js` choose it; fall back to US.

---

## 8. Sources

- **Li Y, et al. 2018.** Impact of Healthy Lifestyle Factors on Life Expectancies in the US Population. *Circulation* 138:345–355. DOI 10.1161/CIRCULATIONAHA.117.032047. PMID 29712712. Includes the 5-factor score, expanded 6–25 score, NHANES distribution, and LE-at-50 tables.
- **Zhang YB, et al. 2021.** Combined lifestyle factors, all-cause mortality and cardiovascular disease: systematic review and meta-analysis. *J Epidemiol Community Health* 75:92–99. DOI 10.1136/jech-2020-214050. PMID 32892156.
- **Loef M, Walach H. 2012.** The combined effects of healthy lifestyle behaviors on all cause mortality. *Prev Med* 55:163–170. DOI 10.1016/j.ypmed.2012.06.017. PMID 22735042.
- **Sun Q, et al. 2022.** Healthy lifestyle and life expectancy at age 30 in Chinese adults. *Lancet Public Health* 7:e994–e1004. DOI 10.1016/S2468-2667(22)00110-4. PMID 35926549.
- **World Bank WDI 2024.** Life expectancy at birth, male/female. Indicator SP.DYN.LE00.MA.IN / SP.DYN.LE00.FE.IN. Accessed 2026-12-07.
- **CDC/NCHS 2024.** Life expectancy at birth: 79.0 total, 76.5 male, 81.4 female. https://www.cdc.gov/nchs/fastats/life-expectancy.htm
- **Eurostat 2024.** EU life expectancy: 81.5 total, 78.9 male, 84.1 female. https://ec.europa.eu/eurostat/statistics-explained/index.php?title=Mortality_and_life_expectancy_statistics
- **MHLW Japan 2024.** 84.0 total, 81.1 male, 87.1 female. https://www.mhlw.go.jp/toukei/saikin/hw/life/life24/
- **Spiegelhalter D. 2012.** Microlives. *BMJ* 345:e8223. Optional fun layer.
- **Li Y, et al. 2020.** Healthy lifestyle and life expectancy free of cancer, cardiovascular disease, and type 2 diabetes. *BMJ* 368:l6669. PMID 31915124. Optional healthspan extension.

---

## 9. Decision log

- **Global baselines:** yes, selectable populations (World, regions, countries) with LE by sex. Country-specific score distributions later; US percentile labelled until then.
- **Default population:** Denmark + "Country default" profile. The country default follows the selected baseline using WHO BMI/alcohol/PA data and a regional diet pattern.
- **Headline:** score/percentile first, life-expectancy number second (the satisfying number).
- **Cancer/CVD/cognition/happiness:** collapsed into the "Advanced" details; they do not compete with the headline.
- **Sliders in the headline:** only the five core factors. Extras stay in Explore/Stack.
- **No head-to-head mode.** Fun comes from score movement, percentile, top 3, myths, presets, and clear copy.
- **No clamp in the headline.** The score model uses published joint LE/HR anchors; the old clamp stays only in the marginal stack toy.
- **Two-axis LE model:** the 6–25 score is the habit/percentile score; the LE estimate uses the smoking-stratified Li 2018 eFigure 4 table (smoking separate + 0–4 non-smoking factors). This fixes the smoker/obese misranking.
- **Alcohol:** flattened 0–7 drinks/week = 5, 8–14 = 4, >14 = 2. The published J-shape is documented but not used, to avoid penalizing abstainers or recommending drinking.
- **Age model:** UN WPP 2024 age-specific `ex(age)` tables (shifted to the World Bank LE at birth) + Gompertz relative HR shape. The old country-shift model is retired.
- **Branch:** `redesign-score-first`; keep `main` intact.

---

## 10. Open questions for the next check-in

1. Denmark + "Country default" is now the first experience. Does the initial score/LE feel right? (Current: Denmark default scores 18/25, ~72nd percentile, LE ~87 at age 40.)
2. Country defaults use a regional diet pattern, not a national food survey. How much do you want to invest in FAO/OECD diet data?
3. Smoking dose is implemented with a within-axis scaling. Do we later replace it with dose-specific LE curves, or keep the current approximation?
4. Diet: use the 6-component simplified score, or add more AHEI components (whole grains, sodium, trans fat)? (Current plan: simplified, documented.)
5. The WPP `ex(age)` + Gompertz relative-shape hybrid is implemented. Do we need full `qx` scaling for the HR, or is the hybrid enough?
6. The two-axis table compresses within-category gradients (e.g. BMI 30 vs 35). Do we add a separate adiposity axis, or accept the compression? (Current plan: accept for now, revisit after the profile page is polished.)
