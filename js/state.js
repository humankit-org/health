/*
 * state.js — session-scoped calculator input persistence.
 *
 * Keeps the calculator's input values across navigation between index.html and
 * sources.html (and reloads) within the same browser tab, using sessionStorage
 * under "health.state". The values never leave the browser, are never sent or
 * logged, and disappear when the tab closes. Only known model input IDs plus
 * baselineId are ever stored; invalid or malformed data falls back to defaults.
 *
 * Pure validation/data helpers, no DOM. Dual export for browser + Node tests.
 */
(function (root, factory) {
  const state = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = state;
  root.HEALTH_STATE = state;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const STORAGE_KEY = 'health.state';

  function getStorage(storage) {
    if (storage) return storage;
    try {
      if (typeof globalThis !== 'undefined' && globalThis.sessionStorage) {
        return globalThis.sessionStorage;
      }
    } catch (e) { /* file:// or privacy mode */ }
    return null;
  }

  function defaultState(model, opts) {
    const o = opts || {};
    const out = {};
    for (const input of ((model && model.inputs) || [])) {
      out[input.id] = input.default;
    }
    out.baselineId = o.defaultBaseline || 'us';
    return out;
  }

  /*
   * Build a clean flat state object from arbitrary saved data. Accepts either
   * a flat state object or { inputs: {...}, baselineId }. Only known input IDs
   * and a valid baselineId survive; slider values are clamped to [min, max],
   * segmented values must be a configured option, toggles must be booleans.
   */
  function sanitize(model, raw, opts) {
    const o = opts || {};
    const defaults = defaultState(model, o);
    const source = raw && typeof raw === 'object' ? raw : {};
    const values = source.inputs && typeof source.inputs === 'object'
      ? source.inputs
      : source;
    const out = {};

    for (const input of ((model && model.inputs) || [])) {
      const fallback = defaults[input.id];
      const value = values[input.id];
      if (input.kind === 'slider') {
        const n = (typeof value === 'number' || (typeof value === 'string' && value.trim() !== ''))
          ? Number(value)
          : NaN;
        out[input.id] = Number.isFinite(n)
          ? Math.min(input.max, Math.max(input.min, n))
          : fallback;
      } else if (input.kind === 'segmented') {
        const allowed = (input.options || []).map((opt) => opt.value);
        out[input.id] = allowed.includes(value) ? value : fallback;
      } else if (input.kind === 'toggle') {
        out[input.id] = typeof value === 'boolean' ? value : fallback;
      } else {
        out[input.id] = value !== undefined ? value : fallback;
      }
    }

    const validBaselines = Array.isArray(o.baselineIds) && o.baselineIds.length
      ? o.baselineIds
      : null;
    const rawBaseline = source.baselineId;
    out.baselineId = (typeof rawBaseline === 'string' &&
        (!validBaselines || validBaselines.includes(rawBaseline)))
      ? rawBaseline
      : defaults.baselineId;
    return out;
  }

  function loadState(model, storage, opts) {
    const store = getStorage(storage);
    const fallback = defaultState(model, opts);
    if (!store) return fallback;
    try {
      const raw = store.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      return sanitize(model, JSON.parse(raw), opts);
    } catch (e) {
      return fallback;
    }
  }

  function saveState(model, state, storage, opts) {
    const clean = sanitize(model, state, opts);
    const store = getStorage(storage);
    if (store) {
      try { store.setItem(STORAGE_KEY, JSON.stringify(clean)); } catch (e) { /* ignore */ }
    }
    return clean;
  }

  return { STORAGE_KEY, defaultState, sanitize, loadState, saveState };
});
