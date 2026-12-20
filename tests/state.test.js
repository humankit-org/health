/*
 * state.test.js — tests for session-scoped calculator input persistence.
 * Run: node tests/state.test.js
 */

const model = require('../js/factors.js');
const engine = require('../js/engine.js');
const stateStore = require('../js/state.js');

let failures = 0;
function ok(cond, msg) {
  if (cond) console.log('  ok  ' + msg);
  else { failures++; console.error('FAIL  ' + msg); }
}

const defaults = engine.defaults(model);
const baselineIds = ['eu', 'us', 'dk', 'jp'];
const opts = { baselineIds, defaultBaseline: 'eu' };

function mockStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

console.log('\n[1] Defaults and sanitization');
{
  ok(stateStore.STORAGE_KEY === 'health.state', 'storage key is health.state');
  ok(stateStore.defaultState(model).baselineId === 'eu', 'module default baseline is European Union');
  const d = stateStore.loadState(model, mockStorage(), opts);
  ok(d.age === defaults.age && d.smoking === defaults.smoking && d.baselineId === 'eu',
    'empty storage returns model defaults');

  const savedFull = {
    ...defaults,
    age: 62,
    smoking: 'current',
    cigarettesPerDay: 25,
    creatine: true,
    baselineId: 'dk',
    // Non-model fields must be dropped.
    secret: 'should not persist',
    derivedBmi: 99,
  };
  const clean = stateStore.sanitize(model, savedFull, opts);
  ok(clean.age === 62 && clean.smoking === 'current' && clean.cigarettesPerDay === 25 &&
     clean.creatine === true && clean.baselineId === 'dk',
    'valid input values and baseline round-trip');
  ok(!('secret' in clean) && !('derivedBmi' in clean),
    'unknown fields are dropped from sanitized state');
  const inputIds = new Set(model.inputs.map((i) => i.id));
  const extraKeys = Object.keys(clean).filter((k) => k !== 'baselineId' && !inputIds.has(k));
  ok(extraKeys.length === 0, 'sanitized state contains only model inputs + baselineId');

  const bad = stateStore.sanitize(model, {
    age: 'not-a-number',
    heightCm: 99999,
    weightKg: -40,
    smoking: 'sometimes',
    creatine: 'yes',
    baselineId: 'mars',
  }, opts);
  ok(bad.age === defaults.age, 'non-numeric slider falls back to default');
  ok(bad.heightCm === model.inputs.find((i) => i.id === 'heightCm').max,
    'too-high slider is clamped to its max');
  ok(bad.weightKg === model.inputs.find((i) => i.id === 'weightKg').min,
    'too-low slider is clamped to its min');
  ok(bad.smoking === defaults.smoking, 'invalid segmented option falls back to default');
  ok(bad.creatine === defaults.creatine, 'non-boolean toggle falls back to default');
  ok(bad.baselineId === 'eu', 'unknown baselineId falls back to default');
}

console.log('\n[2] Save/load round-trip and nested shape');
{
  const store = mockStorage();
  const next = { ...defaults, age: 55, sleep: 5, steps: 9000, bodyFatOn: true, bodyFat: 22, baselineId: 'jp' };
  const saved = stateStore.saveState(model, next, store, opts);
  ok(saved.age === 55 && saved.sleep === 5 && saved.steps === 9000 &&
     saved.bodyFatOn === true && saved.bodyFat === 22 && saved.baselineId === 'jp',
    'saveState returns sanitized state');
  const raw = JSON.parse(store.map.get(stateStore.STORAGE_KEY));
  ok(raw.baselineId === 'jp' && raw.age === 55 && !('extra' in raw),
    'stored JSON contains flat sanitized state only');
  const loaded = stateStore.loadState(model, store, opts);
  ok(loaded.age === 55 && loaded.sleep === 5 && loaded.steps === 9000 &&
     loaded.bodyFatOn === true && loaded.bodyFat === 22 && loaded.baselineId === 'jp',
    'loadState restores the saved calculator inputs');

  // Also accept a nested { inputs, baselineId } payload from older/future versions.
  const nested = stateStore.sanitize(model, { inputs: { age: 47, smoking: 'former' }, baselineId: 'dk' }, opts);
  ok(nested.age === 47 && nested.smoking === 'former' && nested.baselineId === 'dk',
    'nested {inputs, baselineId} payload is accepted');
}

console.log('\n[3] Malformed and unavailable storage');
{
  const malformed = mockStorage({ [stateStore.STORAGE_KEY]: '{not valid json' });
  const fallback = stateStore.loadState(model, malformed, opts);
  ok(fallback.age === defaults.age && fallback.baselineId === 'eu',
    'malformed JSON falls back to defaults');

  const broken = {
    getItem: () => { throw new Error('blocked'); },
    setItem: () => { throw new Error('blocked'); },
  };
  const safeLoad = stateStore.loadState(model, broken, opts);
  const safeSave = stateStore.saveState(model, { ...defaults, age: 50 }, broken, opts);
  ok(safeLoad.age === defaults.age && safeSave.age === 50,
    'storage exceptions are swallowed (privacy mode / file:// still works)');
}

if (failures) {
  console.error('\n' + failures + ' state test(s) failed.');
  process.exit(1);
}
console.log('\nAll state tests passed.');
