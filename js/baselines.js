/*
 * baselines.js — selectable populations and starting profiles.
 *
 * Every number here is data, not UI logic. Add a country by adding one entry;
 * add a preset by adding one profile. The score and life-table math live in
 * score.js / life.js and do not change when this file grows.
 *
 * Life expectancy at birth, 2024, by sex. Source: World Bank WDI
 * (SP.DYN.LE00.MA.IN / SP.DYN.LE00.FE.IN). Total is the mid-point of male and
 * female unless a published total is supplied; period life expectancy is a
 * synthetic-cohort measure, not a prediction for an individual.
 */
(function (root, factory) {
  const data = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = data;
  root.HEALTH_BASELINES = data;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const populations = [
    // ---------------------------------------------------------------- World
    {
      id: 'world', label: 'World', group: 'World',
      le: { male: 71.1, female: 76.0, total: 73.5 },
      source: 'worldbank2024',
      note: 'Global average; the underlying lifestyle studies are mostly from high-income cohorts.',
    },

    // --------------------------------------------------------------- Regions
    {
      id: 'east-asia-pacific', label: 'East Asia & Pacific', group: 'Regions',
      le: { male: 73.9, female: 79.7, total: 76.8 }, source: 'worldbank2024',
    },
    {
      id: 'europe-central-asia', label: 'Europe & Central Asia', group: 'Regions',
      le: { male: 75.6, female: 81.8, total: 78.7 }, source: 'worldbank2024',
    },
    {
      id: 'eu', label: 'European Union', group: 'Regions',
      le: { male: 79.0, female: 84.2, total: 81.6 }, source: 'worldbank2024',
      note: 'World Bank aggregate; Eurostat 2024 reports 81.5 total (78.9 male, 84.1 female).',
    },
    {
      id: 'latin-america', label: 'Latin America & Caribbean', group: 'Regions',
      le: { male: 72.9, female: 78.7, total: 75.8 }, source: 'worldbank2024',
    },
    {
      id: 'mena', label: 'Middle East & North Africa', group: 'Regions',
      le: { male: 70.4, female: 74.3, total: 72.4 }, source: 'worldbank2024',
    },
    {
      id: 'north-america', label: 'North America', group: 'Regions',
      le: { male: 76.9, female: 81.7, total: 79.3 }, source: 'worldbank2024',
    },
    {
      id: 'south-asia', label: 'South Asia', group: 'Regions',
      le: { male: 71.0, female: 74.2, total: 72.6 }, source: 'worldbank2024',
    },
    {
      id: 'sub-saharan-africa', label: 'Sub-Saharan Africa', group: 'Regions',
      le: { male: 60.7, female: 65.0, total: 62.8 }, source: 'worldbank2024',
    },

    // -------------------------------------------------------------- Countries
    {
      id: 'us', label: 'United States', group: 'Countries',
      le: { male: 76.5, female: 81.4, total: 79.0 }, source: 'worldbank2024',
      note: 'Matches CDC/NCHS 2024: 79.0 total, 76.5 male, 81.4 female.',
    },
    {
      id: 'dk', label: 'Denmark', group: 'Countries',
      le: { male: 80.4, female: 84.2, total: 82.3 }, source: 'worldbank2024',
      note: 'Eurostat 2024 reports 81.9 total; the small gap is a source/method difference.',
    },
    {
      id: 'uk', label: 'United Kingdom', group: 'Countries',
      le: { male: 79.5, female: 83.3, total: 81.4 }, source: 'worldbank2024',
    },
    {
      id: 'de', label: 'Germany', group: 'Countries',
      le: { male: 78.5, female: 83.2, total: 80.9 }, source: 'worldbank2024',
    },
    {
      id: 'fr', label: 'France', group: 'Countries',
      le: { male: 80.2, female: 85.9, total: 83.1 }, source: 'worldbank2024',
    },
    {
      id: 'es', label: 'Spain', group: 'Countries',
      le: { male: 81.4, female: 86.5, total: 84.0 }, source: 'worldbank2024',
    },
    {
      id: 'it', label: 'Italy', group: 'Countries',
      le: { male: 82.0, female: 86.0, total: 84.0 }, source: 'worldbank2024',
    },
    {
      id: 'jp', label: 'Japan', group: 'Countries',
      le: { male: 81.1, female: 87.1, total: 84.1 }, source: 'worldbank2024',
      note: 'Matches MHLW 2024: 84.0 total, 81.1 male, 87.1 female.',
    },
    {
      id: 'kr', label: 'South Korea', group: 'Countries',
      le: { male: 80.8, female: 86.6, total: 83.7 }, source: 'worldbank2024',
    },
    {
      id: 'cn', label: 'China', group: 'Countries',
      le: { male: 75.2, female: 81.0, total: 78.1 }, source: 'worldbank2024',
    },
    {
      id: 'in', label: 'India', group: 'Countries',
      le: { male: 70.7, female: 73.9, total: 72.3 }, source: 'worldbank2024',
    },
    {
      id: 'id', label: 'Indonesia', group: 'Countries',
      le: { male: 69.2, female: 73.4, total: 71.3 }, source: 'worldbank2024',
    },
    {
      id: 'br', label: 'Brazil', group: 'Countries',
      le: { male: 73.0, female: 79.1, total: 76.0 }, source: 'worldbank2024',
    },
    {
      id: 'mx', label: 'Mexico', group: 'Countries',
      le: { male: 72.4, female: 78.0, total: 75.2 }, source: 'worldbank2024',
    },
    {
      id: 'ng', label: 'Nigeria', group: 'Countries',
      le: { male: 54.3, female: 54.9, total: 54.6 }, source: 'worldbank2024',
    },
    {
      id: 'za', label: 'South Africa', group: 'Countries',
      le: { male: 62.8, female: 69.8, total: 66.3 }, source: 'worldbank2024',
    },
    {
      id: 'au', label: 'Australia', group: 'Countries',
      le: { male: 81.1, female: 85.1, total: 83.1 }, source: 'worldbank2024',
    },
    {
      id: 'ca', label: 'Canada', group: 'Countries',
      le: { male: 80.0, female: 84.3, total: 82.2 }, source: 'worldbank2024',
    },
    {
      id: 'ru', label: 'Russia', group: 'Countries',
      le: { male: 68.3, female: 78.9, total: 73.6 }, source: 'worldbank2024',
    },
    {
      id: 'eg', label: 'Egypt', group: 'Countries',
      le: { male: 69.7, female: 74.0, total: 71.8 }, source: 'worldbank2024',
    },
  ];

  /*
   * Starting profiles. These are illustrative averages, not formal national
   * statistics — each one is a plausible mix of the site's inputs. The US
   * profile is simply the model defaults. Add a preset by adding an entry;
   * the UI reads the list automatically.
   */
  const defaultProfiles = {
    world: {
      label: 'World-style profile',
      note: 'Illustrative global-average profile; the evidence base is mostly high-income cohorts.',
      values: {
        heightCm: 165, weightKg: 70,
        cardio: 60, strength: 1, steps: 5000, sitting: 7,
        fiber: 15, fruitVeg: 2.5, processedMeat: 1, ssb: 3, nuts: 5, fish: 'some',
        alcohol: 2, coffee: 2, sleep: 7, stress: 4, social: 3, purpose: 5,
        sleepRegularity: 5, sunExposure: 2, pm25: 20,
      },
    },
    us: {
      label: 'US model defaults',
      note: 'The current model defaults (mostly US averages). This is a mix of averages, not a median person.',
      values: {},
    },
    eu: {
      label: 'EU-style profile',
      note: 'Illustrative EU-average profile, not a formal Eurostat average.',
      values: {
        heightCm: 174, weightKg: 78,
        cardio: 90, steps: 6500, sitting: 7,
        fiber: 20, fruitVeg: 3.5, processedMeat: 1, ssb: 2, nuts: 8, fish: 'some',
        alcohol: 4, coffee: 3, sleep: 7.5, stress: 3.5, social: 3, purpose: 6,
        sleepRegularity: 6, sunExposure: 1.5, pm25: 10,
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
      label: 'Average US + smoker',
      note: 'US defaults with current smoking.',
      values: { smoking: 'current' },
    },
  };

  return {
    meta: { version: '0.1.0', updated: '2026-12-07' },
    populations,
    defaultProfiles,
  };
});
