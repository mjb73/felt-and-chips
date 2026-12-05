/**
 * Seeded, deterministic pseudo-random number generator (mulberry32).
 * The engine must never use Math.random(); all randomness flows through an
 * injected RNG so games are reproducible for tests and replays.
 */

/**
 * Create a seeded RNG.
 * @param {number|string} seed Any number or string; a string is hashed to a number.
 * @returns {() => number} Function returning a float in [0, 1).
 */
export function createRng(seed = 12345) {
  let s = typeof seed === 'string' ? hashString(seed) : Math.floor(Math.abs(seed)) || 0;
  // mulberry32 state
  let state = s >>> 0;
  return function rng() {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Hash a string to a 32-bit unsigned integer (FNV-1a style).
 * @param {string} str
 * @returns {number}
 */
function hashString(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Return a random integer in [0, max) using the given RNG.
 * @param {() => number} rng
 * @param {number} max Exclusive upper bound.
 * @returns {number}
 */
export function randInt(rng, max) {
  return Math.floor(rng() * max);
}