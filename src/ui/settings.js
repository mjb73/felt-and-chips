// src/ui/settings.js — settings load/save with localStorage persistence
// (Chapter 8). Pure module: no DOM, safe to import in Node (storage access
// is guarded, so headless runs simply fall back to defaults).

import {
  DEFAULT_SETUP,
  DEFAULT_PREFERENCES,
  DIFFICULTIES,
  SPEEDS,
  THEMES,
  MIN_OPPONENTS,
  MAX_OPPONENTS,
} from '../../config/defaults.js';

const STORAGE_KEY = 'felt-and-chips.settings.v1';

function safeStorage() {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    /* storage blocked (private mode etc.) — defaults only */
  }
  return null;
}

/** Fresh settings object from the compiled-in defaults. */
export function defaultSettings() {
  return {
    setup: { ...DEFAULT_SETUP, difficulties: [...DEFAULT_SETUP.difficulties] },
    prefs: { ...DEFAULT_PREFERENCES },
  };
}

const isInt = (v) => Number.isInteger(v);

/**
 * Load persisted settings, merged field-by-field over the defaults so a
 * corrupted or partial store can never produce an invalid configuration.
 * @returns {{setup: object, prefs: object}}
 */
export function loadSettings() {
  const base = defaultSettings();
  const store = safeStorage();
  if (!store) return base;

  let raw;
  try {
    raw = JSON.parse(store.getItem(STORAGE_KEY) ?? 'null');
  } catch {
    return base;
  }
  if (!raw || typeof raw !== 'object') return base;

  const { setup, prefs } = base;

  if (raw.setup && typeof raw.setup === 'object') {
    const s = raw.setup;
    if (isInt(s.opponents) && s.opponents >= MIN_OPPONENTS && s.opponents <= MAX_OPPONENTS) {
      setup.opponents = s.opponents;
    }
    if (isInt(s.stack) && s.stack >= 1) setup.stack = s.stack;
    if (isInt(s.smallBlind) && s.smallBlind >= 1) setup.smallBlind = s.smallBlind;
    if (isInt(s.bigBlind) && s.bigBlind >= s.smallBlind) setup.bigBlind = s.bigBlind;
    if (Array.isArray(s.difficulties)) {
      setup.difficulties = DEFAULT_SETUP.difficulties.map((fallback, i) =>
        DIFFICULTIES.includes(s.difficulties[i]) ? s.difficulties[i] : fallback
      );
    }
  }

  if (raw.prefs && typeof raw.prefs === 'object') {
    const p = raw.prefs;
    if (typeof p.sound === 'boolean') prefs.sound = p.sound;
    if (SPEEDS.includes(p.speed)) prefs.speed = p.speed;
    if (THEMES.includes(p.theme)) prefs.theme = p.theme;
  }

  return base;
}

/**
 * Persist settings. Never throws (storage may be unavailable or full).
 * @returns {boolean} whether the write succeeded
 */
export function saveSettings(settings) {
  const store = safeStorage();
  if (!store) return false;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}
