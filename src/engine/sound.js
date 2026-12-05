/**
 * Sound effects (Chapter 7). Pure-ish logic: tiny WebAudio synth, no asset
 * files. Safe to import in Node (no AudioContext -> play() is a no-op).
 *
 * The AudioContext is created lazily on the first play() call (which follows
 * a user gesture in the app), so autoplay policies are respected.
 */

export function createSound({ muted = false } = {}) {
  let ctx = null;
  let isMuted = Boolean(muted);

  function ensureCtx() {
    if (ctx) return ctx;
    const AC =
      globalThis.AudioContext ?? globalThis.webkitAudioContext ?? null;
    if (!AC) return null;
    try {
      ctx = new AC();
    } catch {
      return null;
    }
    return ctx;
  }

  function tone({ freq = 440, dur = 0.08, type = 'sine', gain = 0.06, when = 0, slide = 0 }) {
    const c = ensureCtx();
    if (!c) return;
    if (c.state === 'suspended') c.resume().catch(() => {});
    const t0 = c.currentTime + when;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  const RECIPES = {
    chip: () => tone({ freq: 1700, dur: 0.05, type: 'triangle', gain: 0.05 }),
    check: () => tone({ freq: 330, dur: 0.06, type: 'square', gain: 0.03 }),
    deal: () => tone({ freq: 880, dur: 0.05, type: 'triangle', gain: 0.035 }),
    flip: () => tone({ freq: 1100, dur: 0.07, type: 'sine', gain: 0.04, slide: 500 }),
    fold: () => tone({ freq: 240, dur: 0.12, type: 'sine', gain: 0.045, slide: -140 }),
    allin: () => {
      tone({ freq: 520, dur: 0.09, type: 'sawtooth', gain: 0.035 });
      tone({ freq: 784, dur: 0.12, type: 'sawtooth', gain: 0.035, when: 0.09 });
    },
    win: () => {
      [523, 659, 784, 1047].forEach((f, i) =>
        tone({ freq: f, dur: 0.14, type: 'triangle', gain: 0.05, when: i * 0.09 })
      );
    },
    lose: () => {
      [392, 330, 262].forEach((f, i) =>
        tone({ freq: f, dur: 0.16, type: 'sine', gain: 0.05, when: i * 0.12 })
      );
    },
  };

  return {
    /** Play a named effect; unknown names and mute state are no-ops. */
    play(name) {
      if (isMuted) return;
      const recipe = RECIPES[name];
      if (!recipe) return;
      try {
        recipe();
      } catch {
        /* audio unavailable — never break the game for sound */
      }
    },
    setMuted(value) {
      isMuted = Boolean(value);
    },
    toggle() {
      isMuted = !isMuted;
      return isMuted;
    },
    get muted() {
      return isMuted;
    },
  };
}

export default createSound;