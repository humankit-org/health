/*
 * baselines.js — selectable populations and starting profiles.
 *
 * Every number here is data, not UI logic. Add a country by adding one entry
 * with its life expectancy and (optionally) WHO mean BMI / alcohol / physical
 * inactivity data. The "country default" profile follows the selected
 * baseline; explicit presets (healthy, runner, desk, smoker) stay independent.
 *
 * Sources:
 * - Life expectancy at birth, 2024, by sex: World Bank WDI
 *   (SP.DYN.LE00.MA.IN / SP.DYN.LE00.FE.IN).
 * - Mean BMI, adults 18+, 2016: WHO Global Health Observatory NCD_BMI_MEAN.
 * - Total alcohol per capita, 15+, 2024: WHO GHO SA_0000001688.
 * - Insufficient physical activity, adults 18+, 2022: WHO GHO NCD_PAC.
 * The country profile values are approximations: population averages include
 * abstainers, and the physical-activity mapping is a rough conversion to
 * moderate-equivalent minutes/week.
 */
(function (root, factory) {
  const tables = typeof module !== 'undefined' && module.exports
    ? require('./life-tables.js')
    : root.HEALTH_LIFE_TABLES;
  const data = factory(tables);
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
  root.HEALTH_BASELINES = data;
})(typeof self !== 'undefined' ? self : globalThis, function (lifeTables) {
  'use strict';

  const HEIGHT_CM = 170;

  function weightForBmi(bmi) {
    return Math.round(bmi * Math.pow(HEIGHT_CM / 100, 2));
  }

  // Rough conversion: the insufficient-activity group is assumed to average
  // ~60 min/week; the sufficiently-active group ~300 min/week. Rounded to the
  // site's 15-minute slider step.
  function cardioForInsufficient(pct) {
    const raw = 60 + (100 - pct) * 1.5;
    return Math.round(raw / 15) * 15;
  }

  // WHO alcohol is litres of pure ethanol per capita per year. One standard
  // drink = 14 g; 1 L ethanol = ~71.4 drinks; per week = /52.
  function drinksForLitres(litres) {
    const drinks = litres * (1000 / 14) / 52;
    return Math.round(drinks * 2) / 2;
  }

  function overridesFor(pop) {
    if (!pop.data) return {};
    const d = pop.data;
    return {
      heightCm: HEIGHT_CM,
      weightKg: weightForBmi(d.bmi),
      cardio: cardioForInsufficient(d.insufficientPA),
      alcohol: drinksForLitres(d.alcoholLitres),
    };
  }

  const populations = [
    // ---------------------------------------------------------------- World
    {
      id: 'world', label: 'World', group: 'World', defaultProfile: 'world',
      le: { male: 71.1, female: 76.0, total: 73.5 },
      source: 'worldbank2024',
      note: 'Global average; the underlying lifestyle studies are mostly from high-income cohorts.',
    },

    // --------------------------------------------------------------- Regions
    {
      id: 'east-asia-pacific', label: 'East Asia & Pacific', group: 'Regions', defaultProfile: 'asia',
      le: { male: 73.9, female: 79.7, total: 76.8 }, source: 'worldbank2024',
    },
    {
      id: 'europe-central-asia', label: 'Europe & Central Asia', group: 'Regions', defaultProfile: 'eu',
      le: { male: 75.6, female: 81.8, total: 78.7 }, source: 'worldbank2024',
    },
    {
      id: 'eu', label: 'European Union', group: 'Regions', defaultProfile: 'eu',
      le: { male: 79.0, female: 84.2, total: 81.6 }, source: 'worldbank2024',
      note: 'World Bank aggregate; Eurostat 2024 reports 81.5 total (78.9 male, 84.1 female).',
    },
    {
      id: 'latin-america', label: 'Latin America & Caribbean', group: 'Regions', defaultProfile: 'world',
      le: { male: 72.9, female: 78.7, total: 75.8 }, source: 'worldbank2024',
    },
    {
      id: 'mena', label: 'Middle East & North Africa', group: 'Regions', defaultProfile: 'world',
      le: { male: 70.4, female: 74.3, total: 72.4 }, source: 'worldbank2024',
    },
    {
      id: 'north-america', label: 'North America', group: 'Regions', defaultProfile: 'us',
      le: { male: 76.9, female: 81.7, total: 79.3 }, source: 'worldbank2024',
    },
    {
      id: 'south-asia', label: 'South Asia', group: 'Regions', defaultProfile: 'asia',
      le: { male: 71.0, female: 74.2, total: 72.6 }, source: 'worldbank2024',
    },
    {
      id: 'sub-saharan-africa', label: 'Sub-Saharan Africa', group: 'Regions', defaultProfile: 'world',
      le: { male: 60.7, female: 65.0, total: 62.8 }, source: 'worldbank2024',
    },

    // -------------------------------------------------------------- Countries
    {
      id: 'us', label: 'United States', group: 'Countries', defaultProfile: 'us',
      le: { male: 76.5, female: 81.4, total: 79.0 }, source: 'worldbank2024',
      note: 'Matches CDC/NCHS 2024: 79.0 total, 76.5 male, 81.4 female.',
      data: { bmi: 28.9, alcoholLitres: 9.56, insufficientPA: 36.41 },
    },
    {
      id: 'dk', label: 'Denmark', group: 'Countries', defaultProfile: 'eu',
      le: { male: 80.4, female: 84.2, total: 82.3 }, source: 'worldbank2024',
      note: 'Eurostat 2024 reports 81.9 total; the small gap is a source/method difference.',
      data: { bmi: 25.3, alcoholLitres: 9.53, insufficientPA: 14.48 },
    },
    {
      id: 'uk', label: 'United Kingdom', group: 'Countries', defaultProfile: 'eu',
      le: { male: 79.5, female: 83.3, total: 81.4 }, source: 'worldbank2024',
      data: { bmi: 27.1, alcoholLitres: 10.44, insufficientPA: 21.90 },
    },
    {
      id: 'de', label: 'Germany', group: 'Countries', defaultProfile: 'eu',
      le: { male: 78.5, female: 83.2, total: 80.9 }, source: 'worldbank2024',
      data: { bmi: 26.6, alcoholLitres: 10.93, insufficientPA: 15.02 },
    },
    {
      id: 'fr', label: 'France', group: 'Countries', defaultProfile: 'eu',
      le: { male: 80.2, female: 85.9, total: 83.1 }, source: 'worldbank2024',
      data: { bmi: 25.0, alcoholLitres: 11.19, insufficientPA: 27.10 },
    },
    {
      id: 'es', label: 'Spain', group: 'Countries', defaultProfile: 'eu',
      le: { male: 81.4, female: 86.5, total: 84.0 }, source: 'worldbank2024',
      data: { bmi: 25.9, alcoholLitres: 12.07, insufficientPA: 25.31 },
    },
    {
      id: 'it', label: 'Italy', group: 'Countries', defaultProfile: 'eu',
      le: { male: 82.0, female: 86.0, total: 84.0 }, source: 'worldbank2024',
      data: { bmi: 25.6, alcoholLitres: 8.44, insufficientPA: 45.17 },
    },
    {
      id: 'jp', label: 'Japan', group: 'Countries', defaultProfile: 'jp',
      le: { male: 81.1, female: 87.1, total: 84.1 }, source: 'worldbank2024',
      note: 'Matches MHLW 2024: 84.0 total, 81.1 male, 87.1 female.',
      data: { bmi: 22.7, alcoholLitres: 6.26, insufficientPA: 50.57 },
    },
    {
      id: 'kr', label: 'South Korea', group: 'Countries', defaultProfile: 'asia',
      le: { male: 80.8, female: 86.6, total: 83.7 }, source: 'worldbank2024',
      data: { bmi: 23.8, alcoholLitres: 8.26, insufficientPA: 60.65 },
    },
    {
      id: 'cn', label: 'China', group: 'Countries', defaultProfile: 'asia',
      le: { male: 75.2, female: 81.0, total: 78.1 }, source: 'worldbank2024',
      data: { bmi: 23.8, alcoholLitres: 3.69, insufficientPA: 23.30 },
    },
    {
      id: 'in', label: 'India', group: 'Countries', defaultProfile: 'asia',
      le: { male: 70.7, female: 73.9, total: 72.3 }, source: 'worldbank2024',
      data: { bmi: 21.8, alcoholLitres: 5.24, insufficientPA: 48.70 },
    },
    {
      id: 'id', label: 'Indonesia', group: 'Countries', defaultProfile: 'asia',
      le: { male: 69.2, female: 73.4, total: 71.3 }, source: 'worldbank2024',
      data: { bmi: 23.1, alcoholLitres: 0.10, insufficientPA: 18.27 },
    },
    {
      id: 'br', label: 'Brazil', group: 'Countries', defaultProfile: 'world',
      le: { male: 73.0, female: 79.1, total: 76.0 }, source: 'worldbank2024',
      data: { bmi: 26.6, alcoholLitres: 10.37, insufficientPA: 40.91 },
    },
    {
      id: 'mx', label: 'Mexico', group: 'Countries', defaultProfile: 'world',
      le: { male: 72.4, female: 78.0, total: 75.2 }, source: 'worldbank2024',
      data: { bmi: 28.0, alcoholLitres: 6.69, insufficientPA: 28.02 },
    },
    {
      id: 'ng', label: 'Nigeria', group: 'Countries', defaultProfile: 'world',
      le: { male: 54.3, female: 54.9, total: 54.6 }, source: 'worldbank2024',
      data: { bmi: 23.2, alcoholLitres: 2.04, insufficientPA: 16.18 },
    },
    {
      id: 'za', label: 'South Africa', group: 'Countries', defaultProfile: 'world',
      le: { male: 62.8, female: 69.8, total: 66.3 }, source: 'worldbank2024',
      data: { bmi: 27.3, alcoholLitres: 8.63, insufficientPA: 43.60 },
    },
    {
      id: 'au', label: 'Australia', group: 'Countries', defaultProfile: 'us',
      le: { male: 81.1, female: 85.1, total: 83.1 }, source: 'worldbank2024',
      data: { bmi: 27.1, alcoholLitres: 10.51, insufficientPA: 27.96 },
    },
    {
      id: 'ca', label: 'Canada', group: 'Countries', defaultProfile: 'us',
      le: { male: 80.0, female: 84.3, total: 82.2 }, source: 'worldbank2024',
      data: { bmi: 26.9, alcoholLitres: 9.24, insufficientPA: 40.37 },
    },
    {
      id: 'ru', label: 'Russia', group: 'Countries', defaultProfile: 'eu',
      le: { male: 68.3, female: 78.9, total: 73.6 }, source: 'worldbank2024',
      data: { bmi: 26.2, alcoholLitres: 10.41, insufficientPA: 20.28 },
    },
    {
      id: 'eg', label: 'Egypt', group: 'Countries', defaultProfile: 'world',
      le: { male: 69.7, female: 74.0, total: 71.8 }, source: 'worldbank2024',
      data: { bmi: 29.6, alcoholLitres: 0.10, insufficientPA: 32.35 },
    },
  ];

  /*
   * Attach the WPP age-specific ex curves, shifted so ex(0) matches the
   * app's World Bank LE at birth. The shift preserves the WPP age pattern
   * while keeping the national/World Bank birth baseline shown in the UI.
   */
  if (lifeTables && lifeTables.tables) {
    for (const p of populations) {
      const t = lifeTables.tables[p.id];
      if (!t) continue;
      p.ex = {
        male: t.male.map((v) => v + (p.le.male - t.male[0])),
        female: t.female.map((v) => v + (p.le.female - t.female[0])),
      };
      p.exSource = lifeTables.source;
    }
  }

  /*
   * Starting profiles. The country default is built from one of these base
   * patterns plus the WHO overrides above. The archetypes are illustrative,
   * not national averages.
   */
  const defaultProfiles = {
    world: {
      label: 'World-style profile',
      note: 'Illustrative global-average profile; the evidence base is mostly high-income cohorts.',
      values: {
        heightCm: 170, weightKg: 75,
        cardio: 150, strength: 1, steps: 5000, sitting: 7,
        fiber: 15, fruitVeg: 2.5, processedMeat: 1, ssb: 3, nuts: 5, fish: 'some',
        alcohol: 7.5, coffee: 2, sleep: 7, stress: 4, social: 3, purpose: 5,
        sleepRegularity: 5, sunExposure: 2, pm25: 20,
      },
    },
    us: {
      label: 'US-style profile',
      note: 'Illustrative US-average profile, built from the model defaults and WHO data.',
      values: {
        heightCm: 170, weightKg: 84,
        cardio: 150, strength: 1, steps: 4800, sitting: 9,
        fiber: 15, fruitVeg: 2.6, processedMeat: 1.5, ssb: 4.9, nuts: 5, fish: 'some',
        alcohol: 13, coffee: 2, sleep: 7, stress: 3.5, social: 3, purpose: 6,
        sleepRegularity: 6, sunExposure: 1.5, pm25: 8,
      },
    },
    eu: {
      label: 'EU-style profile',
      note: 'Illustrative EU-average profile, built from the model defaults and WHO data.',
      values: {
        heightCm: 170, weightKg: 75,
        cardio: 180, strength: 1, steps: 6500, sitting: 7,
        fiber: 20, fruitVeg: 3.5, processedMeat: 1, ssb: 2, nuts: 8, fish: 'some',
        alcohol: 13, coffee: 3, sleep: 7.5, stress: 3.5, social: 3, purpose: 6,
        sleepRegularity: 6, sunExposure: 1.5, pm25: 10,
      },
    },
    jp: {
      label: 'Japan-style profile',
      note: 'Illustrative Japanese-average profile; diet pattern is approximate.',
      values: {
        heightCm: 170, weightKg: 66,
        cardio: 135, strength: 1, steps: 7000, sitting: 7,
        fiber: 20, fruitVeg: 4, processedMeat: 0.5, ssb: 1, nuts: 5, fish: 'lots',
        alcohol: 8.5, coffee: 2, sleep: 7, stress: 4, social: 3, purpose: 5,
        sleepRegularity: 5, sunExposure: 2, pm25: 12,
      },
    },
    asia: {
      label: 'Asia-style profile',
      note: 'Illustrative Asian-average profile; diet pattern is approximate.',
      values: {
        heightCm: 170, weightKg: 69,
        cardio: 150, strength: 1, steps: 6000, sitting: 7,
        fiber: 20, fruitVeg: 3.5, processedMeat: 0.5, ssb: 1, nuts: 5, fish: 'some',
        alcohol: 5, coffee: 2, sleep: 7, stress: 4, social: 3, purpose: 5,
        sleepRegularity: 5, sunExposure: 2, pm25: 25,
      },
    },
    healthy: {
      label: 'Health-conscious',
      note: 'A realistic health-conscious adult, not an extreme athlete.',
      values: {
        heightCm: 178, weightKg: 72,
        cardio: 240, strength: 2, steps: 10000, sitting: 7,
        fiber: 30, fruitVeg: 5, processedMeat: 0.5, ssb: 1, nuts: 20, fish: 'some',
        alcohol: 2, coffee: 3, sleep: 8, stress: 3, social: 4, purpose: 7,
        sleepRegularity: 8, sunExposure: 2, pm25: 8,
      },
    },
    desk: {
      label: 'Desk worker',
      note: 'Illustrative sedentary office profile.',
      values: {
        heightCm: 175, weightKg: 82,
        cardio: 30, strength: 0, steps: 4000, sitting: 10,
        fiber: 12, fruitVeg: 2, processedMeat: 2, ssb: 5, nuts: 5, fish: 'none',
        alcohol: 4, coffee: 3, sleep: 6.5, stress: 6, social: 2, purpose: 5,
        sleepRegularity: 4, sunExposure: 0.5, pm25: 12,
      },
    },
    runner: {
      label: 'Runner',
      note: 'Illustrative high-activity profile.',
      values: {
        heightCm: 178, weightKg: 67,
        cardio: 360, strength: 2, steps: 12000, sitting: 6,
        fiber: 30, fruitVeg: 5, processedMeat: 0.5, ssb: 1, nuts: 20, fish: 'some',
        alcohol: 2, coffee: 3, sleep: 8, stress: 3, social: 5, purpose: 8,
        sleepRegularity: 8, sunExposure: 2, pm25: 8,
      },
    },
    smoker: {
      label: 'US defaults + smoker',
      note: 'US-style defaults with current smoking.',
      values: { smoking: 'current' },
    },
  };

  function profileForPopulation(populationId) {
    const pop = populations.find((p) => p.id === populationId) || populations[0];
    const base = defaultProfiles[pop.defaultProfile || 'world'] || defaultProfiles.world;
    return {
      id: 'country',
      label: pop.label + ' default',
      note: base.note,
      values: { ...base.values, ...overridesFor(pop) },
    };
  }

  return {
    meta: { version: '0.3.0', updated: '2026-12-08' },
    populations,
    defaultProfiles,
    profileForPopulation,
    overridesFor,
    weightForBmi,
    cardioForInsufficient,
    drinksForLitres,
    lifeTableAges: lifeTables ? lifeTables.ages : null,
    lifeTableSource: lifeTables ? lifeTables.source : null,
  };
});
