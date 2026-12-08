# AUDIT — score-first model

**Branch:** `redesign-score-first`
**Date:** 2026-12-08
**Scope:** the new headline score, the two-axis life-expectancy model, the country baselines/defaults, and the smoking-dose adjustment.
**Out of scope:** a full re-verification of every legacy marginal effect (the old `Advanced` model). That remains a separate pass.

---

## 1. What was audited

1. **Li 2018 expanded score (6–25):** factor mappings, NHANES distribution, median, and the two-axis smoking table.
2. **Smoking dose:** Li 2018 Table 2 current-smoker HRs by cigarettes/day.
3. **Life-expectancy transport:** the median reference, Gompertz age model, country LE-at-birth shift.
4. **Country data:** World Bank 2024 life expectancy, WHO mean BMI, alcohol per capita, insufficient physical activity.
5. **Derived country profile values:** weight from BMI at 170 cm, drinks/week from litres of ethanol, cardio minutes from inactivity prevalence.
6. **Default profiles:** range/option validation for every preset and every country default.
7. **Code invariants:** monotonic two-axis table, never > past > current, score-step coverage, dose-category coverage, distribution sum, profile ranges.

---

## 2. Verification method

- **Primary papers:** read the Li 2018 main text and supplementary appendix (PMC6207481; Cambridge repository PDF). The supplementary figures were extracted as images and the bars read with a colour-mask/PIL script.
- **Country LE:** World Bank WDI API, indicators `SP.DYN.LE00.MA.IN` / `SP.DYN.LE00.FE.IN`, 2024.
- **WHO data:** WHO Global Health Observatory API:
  - `NCD_BMI_MEAN` (mean BMI, adults 18+, 2016),
  - `SA_0000001688` (total alcohol per capita, 15+, 2024),
  - `NCD_PAC` (insufficient physical activity, adults 18+, 2022).
- **Age tables:** UN WPP 2024 abridged life tables, medium variant, 2024 (`WPP2024_Life_Table_Abridged_Medium_2024-2100.csv.gz`), extracted at age-group starts 0, 1, 5, …, 100 for 20 countries + world/regions.
- **Tests:** `node tests/engine.test.js` and `node tests/score.test.js`.
- **UI smoke test:** jsdom load of `index.html` and `sources.html`, including profile/explore interactions.

---

## 3. Source-by-source audit

### 3.1 Li 2018 main Table 2 — low-risk-factor HRs

Published all-cause HRs by number of low-risk factors (reference = zero):

| Factors | HR (95% CI) |
|---:|---|
| 0 | 1.00 |
| 1 | 0.79 (0.77–0.81) |
| 2 | 0.61 (0.59–0.62) |
| 3 | 0.47 (0.45–0.49) |
| 4 | 0.35 (0.33–0.37) |
| 5 | 0.26 (0.22–0.31) |

**Use in the site:** background/calibration evidence and the “healthiest vs least healthy” comparison. The headline score is the expanded 6–25 version, not this binary curve.

### 3.2 Li 2018 expanded 6–25 mapping

Published mapping (supplement, eFigure 8 note):

| Factor | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| BMI | ≥35 | 30–34.9 | 25–29.9 | 23–24.9 | 18.5–22.9 |
| Smoking | current ≥25/day | current 15–24/day | current 1–14/day | past | never |
| Alcohol (g/day) | 0 | ≥30 | 1–4.9 | 15–29.9 | 5–14.9 |
| Activity (h/week) | 0 | 0.1–0.9 | 1.0–3.4 | 3.5–5.9 | ≥6 |
| Diet (AHEI) | Q1 | Q2 | Q3 | Q4 | Q5 |

**Implementation matches:** BMI, smoking, activity.
**Documented deviations:**
- **Alcohol:** the site uses `0–7 drinks/week = 5`, `8–14 = 4`, `>14 = 2`. The published score gives abstainers 1 and light drinkers 5. The deviation avoids a “drink more” recommendation and avoids penalising abstainers; it is more conservative above 14 drinks/week. Mapping: 1 drink/week ≈ 2 g/day.
- **BMI <18.5:** the published score excludes it; the site gives 2 points (U-shaped risk).
- **Diet:** the published score uses AHEI quintiles; the site uses a six-component proxy (fiber, fruit/veg, nuts, fish, processed meat, SSB), averaged and mapped to 1–5.

### 3.3 NHANES distribution

Published shares (NHANES 2013–2014, eFigure 8 note):

| Score | Share |
|---:|---:|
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

Sum = 99.34%; the engine normalises to 100. Score 16 is the median/reference category. The percentile uses the **midpoint of the score's own band**, so score 16 reports ~50.2%, not the full cumulative 56%.

### 3.4 Median reference (five-factor LE at 50)

Published median (score 16) LE at 50: **35.1 female / 30.1 male** (Li 2018 eFigure 8B / Table 2).

**Use in the site:** the single reference that converts the two-axis absolute LE at 50 into an HR relative to the median. The full 20-row five-factor curve was audited and then removed from the code because the headline LE uses the two-axis table; keeping it invited confusion.

### 3.5 Two-axis smoking table (Li 2018 eFigure 4)

The supplement's eFigure 4 gives LE at 50 by 0–4 non-smoking low-risk factors, stratified by never/past/current smoking. Values were read from the published figure with a colour-mask/PIL script; the legend overlaps the male never-smoker zero bar, which was read from the visible bar run below the legend.

| Smoking | 0 | 1 | 2 | 3 | 4 |
|---|---:|---:|---:|---:|---:|
| Never, female | 33.7 | 35.7 | 38.2 | 39.8 | 43.3 |
| Past, female | 30.3 | 32.0 | 34.3 | 37.7 | 40.1 |
| Current, female | 26.7 | 28.3 | 30.7 | 33.2 | 36.2 |
| Never, male | 30.9 | 32.6 | 33.8 | 36.6 | 39.1 |
| Past, male | 27.6 | 28.9 | 31.0 | 33.0 | 37.2 |
| Current, male | 22.9 | 24.3 | 26.2 | 28.2 | 32.6 |

**Audit corrections:**
- Male never-smoker zero factors was initially 32.6 (pooled with one factor because the legend hid the bar). The visible bar run is 30.9; corrected.
- All rows are monotonic after the correction.
- The table is used with linear interpolation over the 0–4 count. The non-smoking count is derived from the site's 4–20 subscore: `(subscore − 4) / 4`.

**Caveat:** the values are approximate figure reads (±0.3–0.5 years). They are not a published table.

### 3.6 Smoking dose (Li 2018 Table 2)

Published current-smoker all-cause HRs vs never:

| Cigarettes/day | HR (95% CI) | Score points |
|---|---:|---:|
| 1–14 | 2.02 (1.93–2.10) | 3 |
| 15–24 | 2.33 (2.21–2.45) | 2 |
| ≥25 | 2.87 (2.70–3.06) | 1 |

Weighted average current-smoker HR using the published person-years (174,422 / 163,678 / 99,716): **2.33**.

**Use in the site:** the dose category sets the habit-score points and scales the current-smoker LE curve by `doseHR / 2.33`. This is a within-smoking-axis adjustment, not an additional marginal multiplier.

### 3.7 Country life expectancy (World Bank 2024)

All 29 populations use World Bank WDI 2024 male/female LE at birth. Spot checks:

| Country | Male | Female | Total |
|---|---:|---:|---:|
| United States | 76.5 | 81.4 | 79.0 |
| Denmark | 80.4 | 84.2 | 82.3 |
| Japan | 81.1 | 87.1 | 84.1 |
| European Union | 79.0 | 84.2 | 81.6 |
| World | 71.1 | 76.0 | 73.5 |

US matches CDC/NCHS 2024; Japan matches MHLW 2024. Eurostat reports Denmark 81.9 total and EU 81.5 total; the World Bank values differ slightly by method.

### 3.8 WHO country data

Used for the country-default profile overrides:

- **Mean BMI, adults 18+, 2016** (`NCD_BMI_MEAN`).
- **Total alcohol per capita, 15+, 2024** (`SA_0000001688`).
- **Insufficient physical activity, adults 18+, 2022** (`NCD_PAC`).

Spot checks:

| Country | Mean BMI | Alcohol (L/year) | Insufficient PA |
|---|---:|---:|---:|
| Denmark | 25.3 | 9.53 | 14.48% |
| United States | 28.9 | 9.56 | 36.41% |
| Japan | 22.7 | 6.26 | 50.57% |
| South Korea | 23.8 | 8.26 | 60.65% |
| Nigeria | 23.2 | 2.04 | 16.18% |

**Derived profile values:**
- Weight at 170 cm: `BMI × 1.7²`.
- Drinks/week: `litres × (1000/14) / 52`.
- Cardio minutes/week: `60 + (100 − %inactive) × 1.5`, rounded to 15 minutes. This is a rough mapping, not a published conversion.

### 3.9 Age-specific life tables (UN WPP 2024)

- **Source:** WPP 2024 abridged life tables, medium variant, 2024 (`WPP2024_Life_Table_Abridged_Medium_2024-2100.csv.gz`).
- **Extraction:** `ex` at age-group starts 0, 1, 5, …, 100 for 20 countries + world/regions.
- **Shift:** each sex-specific curve is shifted by `World Bank LE at birth − WPP ex(0)`, so the displayed birth baseline matches the existing country source.
- **Monotonicity:** `ex(0) → ex(1)` can rise in high-mortality countries because of infant mortality; the table is monotonic from age 1 onward.
- **Use:** the score HR is applied via a Gompertz relative shape calibrated to the real `ex(age)`. The absolute age curve is real WPP data; Gompertz is only the relative HR shape, not the baseline.

**Spot checks at age 40 (baseline expected age, no lifestyle adjustment):**

| Country | Baseline expected age at 40 |
|---|---:|
| Denmark | 83.0 |
| Japan | 84.8 |
| United States | 80.9 |
| World | 78.6 |
| Nigeria | 69.6 |

The old country-shift model gave ~55 for Nigeria and ~74 for the world, which was implausibly low for a 40-year-old survivor. The WPP tables fix that.

---

## 4. Model-construction audit

### 4.1 Score → percentile

- Factor points are clamped to 1–5.
- Total clamped to 6–25.
- Distribution normalised; percentile uses the category midpoint.
- The score is a **habit count**, not a risk percentile. A current smoker can score 20/25 and still be at average mortality risk; the UI warns about this.

### 4.2 Two-axis LE → HR

- The two-axis table gives an absolute LE at 50 for the user's smoking status and non-smoking count.
- The reference median is 35.1 F / 30.1 M.
- A Gompertz model is calibrated to the reference at age 50; `hrForTargetLe` finds the HR that reproduces the two-axis LE at 50.
- The HR is then applied from the user's current age to the country baseline.
- **Caveat:** the two-axis table is a different model from the five-factor median; using the median as the reference is a modelling choice, not a published two-axis reference.

### 4.3 Country/age transport

- The baseline is the country/sex WPP 2024 `ex(age)` curve, shifted so `ex(0)` matches the World Bank 2024 LE at birth.
- The score HR is applied via a Gompertz relative shape calibrated to the real `ex(age)`.
- **Caveat:** the HR still assumes proportional hazards and a Gompertz relative shape within the real baseline. A full `qx` scaling would be the exact version; the current hybrid is much closer than the old constant country shift.

### 4.4 Dose scaling

- For current smokers, `hr *= doseHR / 2.33`.
- The two-axis current-smoker curve is an average across doses; the multiplier adjusts it.
- **Caveat:** this is an approximation. The clean version is a dose-specific LE table, which the paper does not publish.

### 4.5 Uncertainty

- Fixed `uncertaintyLogSe = 0.10` on the HR, applied in log space.
- **Caveat:** placeholder. The published score CIs are narrow; the site's range is meant to cover residual confounding and transport, not just sampling error. The exact eFigure 4 CIs are not extracted.

---

## 5. Defaults audit

### 5.1 Country defaults

Country defaults are **sourced for BMI/alcohol/PA** and **regional for diet**:

| Profile | BMI source | Alcohol source | PA source | Diet |
|---|---|---|---|---|
| Denmark | WHO 25.3 | WHO 9.53 L | WHO 14.48% → 195 min | EU-style |
| United States | WHO 28.9 | WHO 9.56 L | WHO 36.41% → 150 min | US-style |
| Japan | WHO 22.7 | WHO 6.26 L | WHO 50.57% → 135 min | Japan-style |
| EU-style | illustrative 26.0 | illustrative 13 drinks/week | illustrative 180 min | EU-style |
| World-style | illustrative 26.0 | illustrative 7.5 drinks/week | illustrative 150 min | World-style |
| Asia-style | illustrative 23.8 | illustrative 5 drinks/week | illustrative 150 min | Asia-style |

**Diet patterns are regional proxies, not national food surveys.** This is the largest remaining approximation in the country defaults.

### 5.2 Other profile inputs

Sleep is a **reference** level: 7 h/night is the AASM minimum recommendation, not a measured population mean (69.5% of US adults meet it; 30.5% sleep less, NHIS 2024). Stress, social contact, purpose, sleep regularity, sun, coffee, and the supplement/extras defaults remain **illustrative**. They are not used in the headline score (except as score inputs for diet/activity/BMI/alcohol/smoking); they are explore-only.

### 5.3 Legacy engine defaults

The old marginal model's defaults remain in `factors.js`. Some are US averages with notes; some are illustrative guesses. They are used only under **Advanced** and in the Explore cards. The headline score uses only the five core factors, and the country default overrides BMI/alcohol/activity with WHO data.

| Input | Default | Status |
|---|---:|---|
| Cardio | 60 min/wk | Illustrative; US leisure-time average not formally sourced |
| Strength | 1 session/wk | Illustrative |
| Stress | 3.5/10 | Illustrative |
| Social contact | 3 days/wk | Illustrative |
| Purpose | 6/10 | Illustrative |
| Sleep regularity | 6/10 | Illustrative |
| Screen time | 5 h/day | Illustrative |
| Sun exposure | 1.5 h/day | Illustrative |
| PM2.5 | 8 µg/m³ | Sourced: EPA 2023 national median 8.1 |
| Magnesium | 280 mg/day | Typical intake, illustrative |
| Coffee | 2 cups/day | Illustrative |
| Height/weight | 168 cm / 84 kg | Sourced: CDC/NCHS 2021–2023 sex-specific means |
| Fiber | 16 g/day | Sourced: USDA WWEIA 2021–2023 mean 16.3 |
| Fruit/veg | 2.6 servings/day | Sourced: USDA WWEIA 2017–2018, 2.62 cup-eq/day |
| Steps | 5,000/day | Sourced: Bassett 2010 mean 5,117 |
| Sitting | 8 h/day | Sourced: Matthews 2008 measured 7.7 h/day |
| Processed meat | 1.5 servings/wk | Illustrative |
| SSB | 4.9 servings/wk | Illustrative |
| Nuts | 5 g/day | Illustrative |
| Sleep | 7 h/night | Reference: AASM minimum; NHIS 2024 sufficiency data |
| Alcohol | 2.5 drinks/wk | Illustrative US average |

Every input has a `defaults` audit entry in `factors.js` (45/45: **7 sourced, 21 illustrative, 15 reference, 2 user**), and the sources page renders the full table with citations for sourced/reference anchors. The sourced anchors are height/weight (CDC/NCHS), steps (Bassett 2010), sitting (Matthews 2008), fiber (USDA WWEIA 2021–2023), fruit/veg (USDA WWEIA 2017–2018), PM2.5 (EPA 2023), and the 7 h sleep reference (NCHS 2024). Three values changed to match their sources: steps 4,800 → 5,000, sitting 9 → 8, and fiber 15 → 16 g/day; none changes the headline score because the score bands are unchanged. The remaining 21 illustrative defaults are the next data pass. The country-default selector still overrides BMI/alcohol/activity with WHO data.

---

## 6. What the audit changed

1. **Corrected male never-smoker, zero factors:** 32.6 → 30.9, based on the visible bar run below the legend.
2. **Removed the unused 20-row five-factor LE curve and its HR table.** The headline LE uses the two-axis table; keeping the old curve was dead data and invited confusion. Only the median reference (35.1/30.1) remains.
3. **Removed the stale NCHS 2023 source.**
4. **Fixed the “icnreasing” typo and capitalisation in findings.**
5. **Added audit invariants to `tests/score.test.js`:**
   - two-axis rows monotonic; never > past > current at every count;
   - dose categories sorted and end at Infinity;
   - weighted current-smoker HR ≈ 2.33;
   - score-step coverage and final Infinity;
   - every profile/country value within slider range or a valid option;
   - WHO data plausibility ranges.
6. **Replaced the Gompertz + constant country shift with UN WPP 2024 `ex(age)` tables**, shifted to the World Bank LE at birth. The Gompertz model now only supplies the relative HR shape within the real baseline.
7. **Fixed source-list links:** non-DOI sources (World Bank, WHO, WPP, NCHS) are now labelled “Link” instead of “DOI.”
8. **Verified Laukkanen 2015 sauna HRs:** 4–7 vs 1 session/week all-cause 0.60 (0.46–0.80), fatal CVD 0.50 (0.33–0.77), sudden cardiac death 0.37 (0.18–0.75). Updated the model and removed the “verify Table 2” TODO.
9. **Audited indirect mind citations:** purpose/stress/social → happiness are now explicitly marked indirect (the sources are mortality studies). Sleep → happiness is downgraded to low because the meta-analysis is in adolescents, not adults.

---

## 7. Known gaps / TODO

- **Exact eFigure 4/8 extraction:** values are pixel reads, ±0.3–0.5 years. A table or author data would be better.
- **Female/male panel assignment:** assumed from the figure; not explicitly labelled in the extracted image.
- **BMI within-category compression:** the two-axis non-smoking count is 0–4, so BMI 30 vs 35 is compressed. A within-category BMI HR ratio was prototyped and rejected: because the score's BMI points are coarse (25–29.9 vs 30–34.9), the ratio could make BMI 29 look worse than BMI 33. The clean fix is a joint adiposity×PA table (e.g. Mayo 2021), which the conflation branch already extracted; it is a separate modelling layer, not a multiplier on the current table.
- **Alcohol deviation:** documented, but it means the score is not exactly the published expanded score.
- **Diet proxy:** six components, not the 10-component AHEI.
- **Country diet patterns:** regional, not national.
- **Cardio mapping:** inactivity prevalence → minutes is a rough conversion.
- **Age model:** real WPP `ex(age)` baseline + Gompertz relative HR shape; full `qx` scaling is the exact upgrade.
- **Uncertainty:** fixed log-SE, not extracted CIs.
- **Percentile:** US-only; country-specific distributions are not available yet.
- **Legacy marginal sources:** sauna HRs are now verified and the purpose/stress/social/sleep happiness citations are explicitly marked indirect. The remaining 21 illustrative defaults and a dedicated adult sleep→wellbeing source remain.

---

## 8. Re-run

```bash
node tests/engine.test.js
node tests/score.test.js
```

Both should pass. The tests are the audit's regression net: if a country profile, score step, dose category, or two-axis row breaks, they fail.

---

## 9. References

- Li Y, Pan A, Wang DD, et al. Impact of healthy lifestyle factors on life expectancies in the US population. *Circulation* 2018;138:345–355. DOI 10.1161/CIRCULATIONAHA.117.032047. PMID 29712712.
- Li 2018 supplementary appendix (eFigure 4, eFigure 8, expanded score note).
- Laukkanen T, Khan H, Zaccardi F, Laukkanen JA. Association between sauna bathing and fatal cardiovascular and all-cause mortality events. *JAMA Intern Med* 2015;175(4):542–548. DOI 10.1001/jamainternmed.2014.8187. PMID 25705824.
- World Bank WDI 2024, life expectancy at birth, male/female.
- United Nations, World Population Prospects 2024, abridged life tables, medium variant, 2024.
- WHO Global Health Observatory: `NCD_BMI_MEAN`, `SA_0000001688`, `NCD_PAC`.
- CDC/NCHS 2024 life expectancy.
- Eurostat 2024 mortality/life-expectancy statistics.
- MHLW Japan 2024 life tables.
