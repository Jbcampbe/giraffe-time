/**
 * One recipe per sound (build plan §4). `Record<SoundName, Recipe>` makes the compiler insist on
 * full coverage: a new entry in `SOUNDS` needs a recipe here.
 *
 * Toddler rules: soft attacks, nothing harsh or scary, no buzzers. `peak` is the sound's level
 * after normalization (≤ 0.9): short clicky sounds sit lower than long round ones so they feel
 * about equally loud; music sits under the effects.
 */
import type { SoundName } from '../sounds';
import { midiHz, Mix, TIMBRE, VOWELS, type Rng } from './dsp';
import { DAY_TUNE, loopJob, MERRY_TUNE, NIGHT_TUNE, type LoopJob } from './music';

export interface Recipe {
  /** Peak level after normalization (0..0.9). */
  peak: number;
  /** Builds the render: run `steps` in order, then `finish()` returns the samples. */
  job(sr: number, rng: Rng): LoopJob;
}

type Draw = (m: Mix, rng: Rng) => void;

/** A one-shot effect drawn into a buffer of at most `maxSeconds`, trimmed to what was written. */
const fx = (peak: number, draw: Draw, maxSeconds = 2): Recipe => ({
  peak,
  job(sr, rng) {
    const m = new Mix(sr, maxSeconds);
    return { steps: [() => draw(m, rng)], finish: () => m.trimmed() };
  },
});

/** A seamless loop of `seconds`, whose tail folds back onto its start. */
const loopFx = (peak: number, seconds: number, draw: Draw): Recipe => ({
  peak,
  job(sr, rng) {
    const m = new Mix(sr, seconds * 2);
    return { steps: [() => draw(m, rng)], finish: () => m.wrapped(seconds) };
  },
});

const tune = (peak: number, t: typeof DAY_TUNE): Recipe => ({ peak, job: (sr) => loopJob(t, sr) });

/** A gliding frequency from `a` to `b` over `dur` seconds (exponential, so it sounds even). */
const glide = (a: number, b: number, dur: number) => (t: number) => a * Math.pow(b / a, Math.min(1, t / dur));

/** Rises from `a` to `peakF` at fraction `p` of `dur`, then falls to `b`. */
const arc = (a: number, peakF: number, b: number, dur: number, p = 0.4) => (t: number) =>
  t < dur * p ? glide(a, peakF, dur * p)(t) : glide(peakF, b, dur * (1 - p))(t - dur * p);

// --- Building blocks -----------------------------------------------------------------------

/** A soft low thump (feet landing, a pat). */
function thump(m: Mix, rng: Rng, at: number, freq = 110, amp = 1): void {
  m.tone({ at, dur: 0.22, freq: glide(freq * 1.6, freq * 0.7, 0.12), amp, attack: 0.004, decay: 0.06, release: 0.05 });
  m.noise({ at, dur: 0.08, amp: amp * 0.25, attack: 0.002, decay: 0.02, filter: { type: 'lp', freq: 500 } }, rng);
}

/** One bite: a grainy filtered noise burst. */
function crunchBite(
  m: Mix,
  rng: Rng,
  at: number,
  o: { freq: number; q?: number; dur?: number; grains?: number; amp?: number; attack?: number; type?: 'bp' | 'lp' | 'hp' },
): void {
  const dur = o.dur ?? 0.09;
  m.noise(
    {
      at,
      dur,
      amp: o.amp ?? 1,
      attack: o.attack ?? 0.003,
      decay: dur / 3,
      release: 0.02,
      filter: { type: o.type ?? 'bp', freq: o.freq * (0.9 + rng() * 0.2), q: o.q ?? 1.2 },
      grains: o.grains ?? 400,
    },
    rng,
  );
}

/** A little water droplet "plip" (a fast upward sine chirp). */
function droplet(m: Mix, at: number, f: number, amp = 1): void {
  m.tone({ at, dur: 0.06, freq: glide(f, f * 2.2, 0.05), amp, attack: 0.003, decay: 0.02, release: 0.02 });
}

/** A bell ding. */
function bell(m: Mix, at: number, note: number, amp = 1, decay = 0.35): void {
  m.tone({ at, dur: decay * 3, freq: midiHz(note), amp, attack: 0.002, decay, release: 0.1, partials: TIMBRE.bell });
}

/** A soft swish (cloth moving). */
function swish(m: Mix, rng: Rng, at: number, from: number, to: number, dur = 0.25, amp = 1): void {
  m.noise({ at, dur, amp, attack: dur * 0.45, release: dur * 0.4, filter: { type: 'bp', freq: glide(from, to, dur), q: 1.4 } }, rng);
}

/** A sung syllable. */
function sing(
  m: Mix,
  at: number,
  dur: number,
  f0: number | ((t: number) => number),
  vowels: (keyof typeof VOWELS)[],
  amp = 1,
  vibrato?: { rate: number; depth: number; delay?: number },
): void {
  m.voice({ at, dur, f0, vowels: vowels.map((v) => VOWELS[v]), amp, attack: Math.min(0.04, dur / 4), release: Math.min(0.08, dur / 3), vibrato });
}

/** Gentle "uh-uh" (doesn't fit): two hummed notes, the second a little lower. Never a buzzer. */
function nope(m: Mix, hi: number, lo: number): void {
  sing(m, 0, 0.16, glide(hi * 1.03, hi, 0.08), ['mm', 'oh'], 1);
  sing(m, 0.2, 0.24, glide(lo * 1.02, lo * 0.94, 0.24), ['mm', 'oh'], 0.95);
}

// --- The recipes -----------------------------------------------------------------------------

export const RECIPES: Record<SoundName, Recipe> = {
  'music.day': tune(0.55, DAY_TUNE),
  'music.night': tune(0.5, NIGHT_TUNE),

  // Happy hum: a rising "mm-hm!".
  'giraffe.pickup': fx(0.5, (m) => {
    sing(m, 0, 0.14, glide(392, 440, 0.14), ['mm']);
    sing(m, 0.15, 0.24, glide(494, 587, 0.18), ['mm', 'oh'], 1, { rate: 7, depth: 0.015, delay: 0.08 });
  }),
  'giraffe.drop': fx(0.6, (m, rng) => thump(m, rng, 0, 95)),

  // Crunches: each food its own texture.
  'eat.leaf': fx(0.45, (m, rng) => {
    for (let i = 0; i < 3; i++) crunchBite(m, rng, i * 0.11, { freq: 3800, q: 0.9, dur: 0.08, grains: 900, attack: 0.015, type: 'hp' });
  }),
  'eat.apple': fx(0.6, (m, rng) => {
    for (let i = 0; i < 3; i++) crunchBite(m, rng, i * 0.13, { freq: 2200 - i * 200, q: 0.9, dur: 0.1, grains: 600 });
  }),
  'eat.carrot': fx(0.6, (m, rng) => {
    // A crisp snap, then two lower crunches.
    crunchBite(m, rng, 0, { freq: 2600, q: 2, dur: 0.05, grains: 1500, attack: 0.001 });
    m.tone({ at: 0, dur: 0.05, freq: 1400, amp: 0.25, attack: 0.001, decay: 0.012 });
    crunchBite(m, rng, 0.14, { freq: 1500, dur: 0.1, grains: 500 });
    crunchBite(m, rng, 0.28, { freq: 1300, dur: 0.1, grains: 500 });
  }),
  'eat.banana': fx(0.5, (m, rng) => {
    // Soft squishes: low, slow, no crackle.
    for (let i = 0; i < 2; i++) {
      m.noise({ at: i * 0.2, dur: 0.16, amp: 1, attack: 0.04, release: 0.07, filter: { type: 'bp', freq: glide(300, 800, 0.16), q: 2.2 } }, rng);
    }
    sing(m, 0.38, 0.14, glide(330, 392, 0.14), ['mm'], 0.35);
  }),
  'eat.watermelon': fx(0.55, (m, rng) => {
    // Juicy slurp: a resonant upward sweep with drips.
    m.noise({ at: 0, dur: 0.38, amp: 1, attack: 0.06, release: 0.12, filter: { type: 'bp', freq: glide(350, 1800, 0.38), q: 4 } }, rng);
    crunchBite(m, rng, 0.02, { freq: 1800, dur: 0.08, grains: 300, amp: 0.5 });
    droplet(m, 0.3, 700, 0.35);
    droplet(m, 0.42, 900, 0.3);
  }),
  'eat.acacia': fx(0.45, (m, rng) => {
    // Quick little nibbles.
    for (let i = 0; i < 5; i++) crunchBite(m, rng, i * 0.065, { freq: 3200 + i * 150, q: 1.6, dur: 0.035, grains: 1200, amp: 1 - i * 0.1 });
  }),

  // Giggle: a few quick rising "hee"s.
  'need.met': fx(0.55, (m) => {
    const notes = [523, 587, 659, 784];
    notes.forEach((f, i) => sing(m, i * 0.105, 0.085, glide(f * 1.04, f * 0.97, 0.085), ['ih', 'ee'], 1 - i * 0.05));
  }),

  // Bubbly squish: tiny pitched bubbles over a soft wet rub.
  'bath.scrub': fx(0.45, (m, rng) => {
    m.noise({ at: 0, dur: 0.3, amp: 0.4, attack: 0.06, release: 0.1, filter: { type: 'bp', freq: glide(500, 900, 0.3), q: 1.5 } }, rng);
    for (let i = 0; i < 7; i++) droplet(m, 0.02 + rng() * 0.26, 700 + rng() * 800, 0.5 + rng() * 0.3);
  }),
  'bath.splash': fx(0.6, (m, rng) => {
    m.noise({ at: 0, dur: 0.5, amp: 1, attack: 0.01, decay: 0.14, release: 0.15, filter: { type: 'bp', freq: glide(2600, 500, 0.4), q: 1.8 } }, rng);
    m.noise({ at: 0, dur: 0.3, amp: 0.5, attack: 0.005, decay: 0.06, filter: { type: 'hp', freq: 3000 } }, rng);
    for (let i = 0; i < 4; i++) droplet(m, 0.18 + rng() * 0.3, 900 + rng() * 700, 0.3);
  }),
  'bath.fold': fx(0.4, (m, rng) => {
    swish(m, rng, 0, 900, 2000, 0.22);
    thump(m, rng, 0.2, 140, 0.4);
  }),
  'bath.dress': fx(0.45, (m, rng) => {
    swish(m, rng, 0, 1200, 3000, 0.2);
    bell(m, 0.17, 88, 0.45, 0.2);
  }),
  'bath.nope': fx(0.45, (m) => nope(m, 392, 330)),

  // "Wheee!": a voice that swoops up then down, over a whoosh.
  'slide.wheee': fx(0.6, (m, rng) => {
    sing(m, 0, 0.95, arc(520, 880, 620, 0.95, 0.35), ['ih', 'ee', 'ee'], 1, { rate: 6, depth: 0.02, delay: 0.3 });
    m.noise({ at: 0, dur: 0.95, amp: 0.12, attack: 0.3, release: 0.4, filter: { type: 'bp', freq: arc(600, 1800, 700, 0.95), q: 1.2 } }, rng);
  }),
  'slide.land': fx(0.55, (m, rng) => {
    thump(m, rng, 0, 100, 0.8);
    m.tone({ at: 0.02, dur: 0.4, freq: glide(330, 196, 0.35), amp: 0.5, attack: 0.008, decay: 0.15, release: 0.08, vibrato: { rate: 14, depth: 0.05 } });
  }),

  // A soft swing creak, twice per swing (back and forth). 2.4 s matches SWING_PERIOD_MS.
  'swing.squeak': loopFx(0.3, 2.4, (m) => {
    const squeak = (at: number, base: number): void => {
      m.tone({
        at,
        dur: 0.24,
        freq: arc(base, base * 1.22, base * 1.05, 0.24, 0.6),
        amp: 1,
        attack: 0.05,
        release: 0.09,
        partials: [[1, 1], [2, 0.2], [3, 0.08]],
        vibrato: { rate: 26, depth: 0.025 },
      });
    };
    squeak(0.5, 1050);
    squeak(1.7, 980);
  }),
  'merry.loop': tune(0.4, MERRY_TUNE),

  // Boing: a springy pitch drop with a wobble that settles.
  'trampoline.boing': fx(0.55, (m) => {
    m.tone({
      at: 0,
      dur: 0.6,
      freq: glide(260, 130, 0.5),
      amp: 1,
      attack: 0.006,
      decay: 0.25,
      release: 0.12,
      partials: [[1, 1], [2, 0.15, 0.5]],
      vibrato: { rate: 11, depth: 0.08 },
    });
  }),
  'ball.bonk': fx(0.55, (m, rng) => {
    m.tone({ at: 0, dur: 0.2, freq: glide(420, 300, 0.06), amp: 1, attack: 0.002, decay: 0.05, release: 0.05, partials: [[1, 1], [1.5, 0.3, 0.6], [2.1, 0.15, 0.4]] });
    m.noise({ at: 0, dur: 0.03, amp: 0.3, attack: 0.001, decay: 0.008, filter: { type: 'lp', freq: 1500 } }, rng);
  }),
  'ball.roll': fx(0.35, (m, rng) => {
    // A rolling rumble with soft bumps, fading out.
    const dur = 0.9;
    m.noise({ at: 0, dur, amp: 1, attack: 0.05, decay: 0.45, release: 0.2, filter: { type: 'lp', freq: 380 }, grains: 30 }, rng);
  }),

  'doctor.squirt': fx(0.45, (m, rng) => {
    m.noise({ at: 0, dur: 0.22, amp: 1, attack: 0.02, release: 0.08, filter: { type: 'bp', freq: glide(700, 2400, 0.2), q: 3 } }, rng);
    droplet(m, 0.2, 800, 0.4);
  }),
  'doctor.pat': fx(0.5, (m, rng) => {
    thump(m, rng, 0, 170, 0.8);
    thump(m, rng, 0.13, 190, 0.6);
  }),
  // "Mwah": a tiny lip smack, then a soft "mm-wah" that opens up.
  'mommy.kiss': fx(0.5, (m, rng) => {
    m.noise({ at: 0, dur: 0.018, amp: 0.6, attack: 0.001, decay: 0.004, release: 0.006, filter: { type: 'bp', freq: 2500, q: 1.5 } }, rng);
    sing(m, 0.03, 0.34, glide(392, 349, 0.34), ['mm', 'oo', 'ah'], 0.9, { rate: 6, depth: 0.012, delay: 0.15 });
  }),

  // "Thank you!": a sung two-note "than-kyou" (sol, mi) in mommy's voice, then a little chime.
  'present.thanks': fx(0.6, (m) => {
    sing(m, 0, 0.2, glide(560, 523, 0.06), ['eh', 'ah']);
    sing(m, 0.24, 0.42, glide(450, 440, 0.08), ['ee', 'oo', 'oo'], 0.95, { rate: 5.5, depth: 0.018, delay: 0.18 });
    bell(m, 0.62, 84, 0.3, 0.3);
    bell(m, 0.72, 88, 0.3, 0.3);
    bell(m, 0.82, 91, 0.35, 0.3);
  }),
  'present.pop': fx(0.55, (m, rng) => {
    m.tone({ at: 0, dur: 0.12, freq: glide(300, 900, 0.05), amp: 1, attack: 0.002, decay: 0.035, release: 0.04 });
    m.noise({ at: 0, dur: 0.04, amp: 0.4, attack: 0.001, decay: 0.01, filter: { type: 'bp', freq: 1200, q: 1 } }, rng);
  }),
  'present.sparkle': fx(0.4, (m) => {
    // A rising pentatonic twinkle.
    [84, 86, 88, 91, 93, 96].forEach((n, i) => bell(m, i * 0.07, n, 0.85 - i * 0.06, 0.22));
  }),
  'present.land': fx(0.5, (m, rng) => {
    thump(m, rng, 0, 90, 0.9);
    bell(m, 0.03, 93, 0.18, 0.15);
    bell(m, 0.09, 96, 0.14, 0.15);
  }),
  'present.arrive': fx(0.45, (m, rng) => {
    swish(m, rng, 0, 600, 3200, 0.3, 0.8);
    bell(m, 0.27, 88, 0.6, 0.3);
    bell(m, 0.27, 95, 0.2, 0.25);
  }),

  // Light switch: a soft two-part click (not a snap).
  'ui.switch': fx(0.4, (m, rng) => {
    m.noise({ at: 0, dur: 0.012, amp: 1, attack: 0.0005, decay: 0.003, release: 0.004, filter: { type: 'bp', freq: 3000, q: 1.5 } }, rng);
    m.tone({ at: 0, dur: 0.04, freq: 1800, amp: 0.3, attack: 0.0008, decay: 0.008, release: 0.01 });
    m.noise({ at: 0.045, dur: 0.02, amp: 0.6, attack: 0.001, decay: 0.005, release: 0.006, filter: { type: 'bp', freq: 1600, q: 1.5 } }, rng);
  }),
  'ui.tap': fx(0.35, (m) => {
    m.tone({ at: 0, dur: 0.09, freq: glide(620, 800, 0.03), amp: 1, attack: 0.004, decay: 0.03, release: 0.03, partials: [[1, 1], [2, 0.1]] });
  }),

  'play.hatShake': fx(0.45, (m) => {
    // "Boop-boop" as the hat wobbles straight.
    m.tone({ at: 0, dur: 0.11, freq: glide(440, 520, 0.1), amp: 1, attack: 0.008, release: 0.04, partials: TIMBRE.soft });
    m.tone({ at: 0.13, dur: 0.14, freq: glide(560, 660, 0.12), amp: 0.9, attack: 0.008, release: 0.05, partials: TIMBRE.soft });
  }),
  // "Ouchie": a soft descending "oo", more sad-puppy than scary.
  'booboo.ouch': fx(0.45, (m) => {
    sing(m, 0, 0.12, glide(620, 600, 0.12), ['oh']);
    sing(m, 0.12, 0.38, glide(600, 440, 0.38), ['oh', 'oo'], 0.9, { rate: 6, depth: 0.02, delay: 0.1 });
  }),
  'doctor.dip': fx(0.45, (m, rng) => {
    // Brush into water: a plop and a ripple.
    m.tone({ at: 0, dur: 0.1, freq: glide(350, 1100, 0.07), amp: 1, attack: 0.003, decay: 0.03, release: 0.04 });
    m.noise({ at: 0.02, dur: 0.18, amp: 0.25, attack: 0.01, decay: 0.05, filter: { type: 'bp', freq: 1200, q: 2 } }, rng);
    droplet(m, 0.14, 1000, 0.35);
  }),
  'doctor.scrub': fx(0.35, (m, rng) => {
    // Gentle brushing: two soft strokes.
    swish(m, rng, 0, 2500, 4200, 0.14, 1);
    swish(m, rng, 0.15, 4000, 2600, 0.14, 0.8);
  }),
  'doctor.clean': fx(0.45, (m) => {
    bell(m, 0, 88, 0.7, 0.3);
    bell(m, 0.11, 91, 0.8, 0.45);
    bell(m, 0.11, 100, 0.12, 0.3);
  }),

  'dressUp.wear': fx(0.45, (m, rng) => {
    swish(m, rng, 0, 900, 2600, 0.26, 0.9);
    [91, 95, 98].forEach((n, i) => bell(m, 0.18 + i * 0.06, n, 0.35, 0.2));
  }),
  // Hanger clink: a small metallic tink, twice.
  'dressUp.takeOff': fx(0.4, (m) => {
    m.tone({ at: 0, dur: 0.35, freq: 1900, amp: 1, attack: 0.001, decay: 0.07, release: 0.05, partials: TIMBRE.metal });
    m.tone({ at: 0.09, dur: 0.3, freq: 2150, amp: 0.55, attack: 0.001, decay: 0.06, release: 0.05, partials: TIMBRE.metal });
  }),
  'dressUp.nope': fx(0.45, (m) => nope(m, 440, 370)),
};
