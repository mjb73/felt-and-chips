// config/defaults.js — tunable defaults (design doc §7).
// Chapter 8: these seed the settings UI. User changes are persisted via
// src/ui/settings.js (localStorage) and override these on load.

/** New-game setup defaults. Engine supports 2–9 total seats; seat 0 is the
 *  human, so opponents range 1–8. */
export const DEFAULT_SETUP = {
  opponents: 3,
  stack: 1000,
  smallBlind: 5,
  bigBlind: 10,
  // Per-seat AI difficulty (index 0 = first opponent). Cycled when a saved
  // list is shorter than the seat count.
  difficulties: ['easy', 'medium', 'hard', 'easy', 'medium', 'hard', 'easy', 'medium'],
};

/** In-game preferences. */
export const DEFAULT_PREFERENCES = {
  sound: true, // master sound on/off
  speed: 'normal', // 'slow' | 'normal' | 'fast' | 'off' — AI pace + animations
  theme: 'classic', // 'classic' | 'tournament' | 'midnight' — card style / felt
};

export const DIFFICULTIES = ['easy', 'medium', 'hard'];
export const SPEEDS = ['slow', 'normal', 'fast', 'off'];
export const THEMES = ['classic', 'tournament', 'midnight'];

/** Multiplier applied to AI decision delays (animations scale via CSS). */
export const SPEED_SCALES = { slow: 1.8, normal: 1, fast: 0.45, off: 0.05 };

/** Names for AI seats 1..8 (hero is seat 0, "You"). */
export const OPPONENT_NAMES = ['Ada', 'Bo', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal'];

export const MIN_OPPONENTS = 1;
export const MAX_OPPONENTS = 8; // engine caps total seats at 9