/**
 * Tiny pure DSP toolkit for the synthesized sound bank: a mono mix buffer plus a few voices
 * (tones with partials, filtered noise, a formant "voice"). No WebAudio and no Phaser here: it only
 * writes numbers into a Float32Array, so it runs (and is tested) anywhere.
 *
 * Every voice has a smooth attack and ends at exactly zero, so nothing clicks.
 */

/** A seeded random source in [0, 1). */
export type Rng = () => number;

/** mulberry32 (same generator as `state/rng.ts`, kept local so synth/ has no game imports). */
export function seededRng(seed: number): Rng {
  let a = Math.trunc(seed) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stable 32-bit hash of a string (FNV-1a), used to seed each sound from its name. */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h | 0;
}

/** Frequency (Hz) of a MIDI note number (69 = A4 = 440 Hz). */
export const midiHz = (note: number): number => 440 * Math.pow(2, (note - 69) / 12);

/** A frequency that is fixed or changes over the note's own time (seconds since its start). */
export type Freq = number | ((t: number) => number);

/** A partial: [frequency ratio, amplitude, decay multiplier (optional, < 1 dies faster)]. */
export type Partial = readonly [ratio: number, amp: number, decayMul?: number];

export interface EnvOpts {
  /** Start time in seconds. */
  at: number;
  /** Total length in seconds (the voice is silent after it). */
  dur: number;
  amp: number;
  /** Seconds to rise (smooth sine-squared curve). Default 5 ms. */
  attack?: number;
  /** Seconds of smooth fade at the end. Default 30 ms. */
  release?: number;
  /** Exponential decay time constant after the attack (seconds). Default: sustain. */
  decay?: number;
}

export interface ToneOpts extends EnvOpts {
  freq: Freq;
  /** Partials (harmonics or bell-like). Default: a pure sine. */
  partials?: readonly Partial[];
  /** Pitch wobble: rate in Hz, depth as a frequency ratio (0.02 = ±2%). */
  vibrato?: { rate: number; depth: number; delay?: number };
}

export interface NoiseOpts extends EnvOpts {
  /** State-variable filter on the noise. */
  filter?: { type: 'lp' | 'bp' | 'hp'; freq: Freq; q?: number };
  /** Grains per second: turns the noise into a crackly crunch. */
  grains?: number;
}

/** A vowel as formants: [center Hz, bandwidth Hz, gain]. */
export type Vowel = readonly (readonly [freq: number, bw: number, gain: number])[];

/** Childlike / sung vowel formants (raised a little for small, cute voices). */
export const VOWELS = {
  ee: [[340, 80, 1], [2700, 220, 0.45], [3500, 320, 0.2]],
  ih: [[450, 90, 1], [2300, 200, 0.4], [3200, 300, 0.15]],
  eh: [[700, 110, 1], [1950, 160, 0.45], [2900, 300, 0.18]],
  ah: [[900, 130, 1], [1450, 150, 0.55], [3000, 320, 0.12]],
  oh: [[520, 90, 1], [950, 110, 0.4], [2700, 300, 0.06]],
  oo: [[380, 80, 1], [900, 100, 0.3], [2600, 300, 0.05]],
  mm: [[280, 70, 1], [1100, 220, 0.04], [2500, 320, 0.02]],
} as const satisfies Record<string, Vowel>;

export interface VoiceOpts extends EnvOpts {
  /** Fundamental (the sung pitch). */
  f0: Freq;
  /** Vowels morphed evenly over the note (one vowel = steady). */
  vowels: readonly Vowel[];
  vibrato?: { rate: number; depth: number; delay?: number };
}

/** Classic instrument partial sets. */
export const TIMBRE = {
  sine: [[1, 1]],
  soft: [[1, 1], [2, 0.16, 0.8], [3, 0.05, 0.6]],
  marimba: [[1, 1], [3.93, 0.22, 0.22], [9.2, 0.05, 0.08]],
  kalimba: [[1, 1], [5.95, 0.14, 0.15], [2, 0.08, 0.5]],
  musicBox: [[1, 1], [2, 0.3, 0.45], [3.01, 0.12, 0.3], [5.4, 0.05, 0.15]],
  bell: [[1, 1], [2.76, 0.35, 0.55], [5.4, 0.16, 0.35], [8.93, 0.06, 0.2]],
  metal: [[1, 1], [2.32, 0.7, 0.8], [4.25, 0.5, 0.6], [6.63, 0.3, 0.4]],
} as const satisfies Record<string, readonly Partial[]>;

const TAU = Math.PI * 2;

const freqAt = (f: Freq, t: number): number => (typeof f === 'number' ? f : f(t));

/** A sine lookup table (one cycle, linear interpolation): far cheaper than Math.sin per sample. */
const TABLE_SIZE = 4096;
const SINE = new Float32Array(TABLE_SIZE + 1);
for (let i = 0; i <= TABLE_SIZE; i++) SINE[i] = Math.sin((TAU * i) / TABLE_SIZE);

/** sin(2π·x), x in cycles. */
function sinCycles(x: number): number {
  const p = (x - Math.floor(x)) * TABLE_SIZE;
  const i = p | 0;
  const a = SINE[i]!;
  return a + (SINE[i + 1]! - a) * (p - i);
}

/** Envelope, advanced one sample at a time (smooth attack, exponential decay, smooth release). */
class Envelope {
  private readonly attackN: number;
  private readonly releaseStart: number;
  private readonly releaseN: number;
  private readonly decayStep: number;
  private decayed = 1;
  private n = 0;

  constructor(o: EnvOpts, sr: number, total: number) {
    this.attackN = Math.max(1, Math.round(Math.max(1e-4, o.attack ?? 0.005) * sr));
    this.releaseN = Math.max(1, Math.round(Math.max(1e-4, Math.min(o.release ?? 0.03, o.dur)) * sr));
    this.releaseStart = total - this.releaseN;
    this.decayStep = o.decay !== undefined ? Math.exp(-1 / (o.decay * sr)) : 1;
  }

  /** The level of the decay stage alone (for early stopping). */
  get decayLevel(): number {
    return this.decayed;
  }

  get pastAttack(): boolean {
    return this.n > this.attackN;
  }

  next(): number {
    const n = this.n++;
    let a: number;
    if (n < this.attackN) {
      const s = sinCycles(0.25 * (n / this.attackN));
      a = s * s;
    } else {
      a = this.decayed;
      this.decayed *= this.decayStep;
    }
    if (n >= this.releaseStart) {
      const c = sinCycles(0.25 + 0.25 * Math.min(1, (n - this.releaseStart) / this.releaseN));
      a *= c * c;
    }
    return a;
  }
}

/** Below this, a decaying voice is inaudible and stops early. */
const SILENT = 2e-4;

/** A mono mix buffer. Voices add into it; writes past the end are dropped. */
export class Mix {
  readonly out: Float32Array;
  /** Latest end time (seconds) of anything written, so effects can be trimmed. */
  end = 0;

  constructor(
    readonly sr: number,
    seconds: number,
  ) {
    this.out = new Float32Array(Math.max(1, Math.ceil(seconds * sr)));
  }

  private span(at: number, dur: number): [number, number] {
    this.end = Math.max(this.end, at + dur);
    const i0 = Math.max(0, Math.round(at * this.sr));
    const i1 = Math.min(this.out.length, Math.round((at + dur) * this.sr));
    return [i0, i1];
  }

  /** An oscillator voice (sine, harmonics or bell partials). */
  tone(o: ToneOpts): this {
    const [i0, i1] = this.span(o.at, o.dur);
    const partials = o.partials ?? TIMBRE.sine;
    const count = partials.length;
    const phases = new Float64Array(count);
    const ratios = new Float64Array(count);
    const gains = new Float64Array(count);
    const steps = new Float64Array(count);
    let total = 0;
    for (const [p, [ratio, amp, decayMul]] of partials.entries()) {
      ratios[p] = ratio;
      gains[p] = amp;
      total += amp;
      // Partials with a decay multiplier fade faster than the voice's own decay.
      steps[p] = decayMul !== undefined && o.decay !== undefined ? Math.exp(-(1 / decayMul - 1) / (o.decay * this.sr)) : 1;
    }
    const nyquist = this.sr * 0.45;
    const start = Math.round(o.at * this.sr);
    const env = new Envelope(o, this.sr, Math.round(o.dur * this.sr));
    for (let i = start; i < i0; i++) env.next();
    if (typeof o.freq === 'number' && !o.vibrato) {
      // Steady pitch: each partial is a rotating phasor (no sin calls per sample).
      const re = new Float64Array(count).fill(1);
      const im = new Float64Array(count);
      const cos = new Float64Array(count);
      const sin = new Float64Array(count);
      for (let p = 0; p < count; p++) {
        const pf = o.freq * ratios[p]!;
        if (pf >= nyquist) gains[p] = 0;
        cos[p] = Math.cos((TAU * pf) / this.sr);
        sin[p] = Math.sin((TAU * pf) / this.sr);
      }
      for (let i = i0; i < i1; i++) {
        const e = env.next();
        if (env.pastAttack && env.decayLevel * total < SILENT) break;
        let s = 0;
        for (let p = 0; p < count; p++) {
          const r = re[p]!;
          const m = im[p]!;
          const nr = r * cos[p]! - m * sin[p]!;
          const nm = r * sin[p]! + m * cos[p]!;
          re[p] = nr;
          im[p] = nm;
          const gain = gains[p]! * steps[p]!;
          gains[p] = gain;
          s += gain * nm;
        }
        this.out[i] = this.out[i]! + o.amp * e * s;
      }
      return this;
    }
    const fixed = typeof o.freq === 'number';
    for (let i = i0; i < i1; i++) {
      const t = (i - start) / this.sr;
      let f = fixed ? (o.freq as number) : freqAt(o.freq, t);
      if (o.vibrato) {
        const d = o.vibrato.delay ?? 0;
        const depth = t < d ? 0 : o.vibrato.depth * Math.min(1, (t - d) / 0.1);
        f *= 1 + depth * sinCycles(o.vibrato.rate * t);
      }
      const e = env.next();
      if (env.pastAttack && env.decayLevel * total < SILENT) break;
      let s = 0;
      for (let p = 0; p < count; p++) {
        const pf = f * ratios[p]!;
        const ph = phases[p]! + pf / this.sr;
        const gain = gains[p]! * steps[p]!;
        phases[p] = ph;
        gains[p] = gain;
        if (pf < nyquist) s += gain * sinCycles(ph);
      }
      this.out[i] = this.out[i]! + o.amp * e * s;
    }
    return this;
  }

  /** White noise, optionally filtered and/or grainy. */
  noise(o: NoiseOpts, rng: Rng): this {
    const [i0, i1] = this.span(o.at, o.dur);
    const start = Math.round(o.at * this.sr);
    let ic1 = 0;
    let ic2 = 0;
    let grain = 0;
    const grainFall = Math.exp(-1 / (0.004 * this.sr));
    const k = 1 / Math.max(0.3, o.filter?.q ?? 0.707);
    const env = new Envelope(o, this.sr, Math.round(o.dur * this.sr));
    for (let i = start; i < i0; i++) env.next();
    let a1 = 0;
    let a2 = 0;
    let a3 = 0;
    for (let i = i0; i < i1; i++) {
      const t = (i - start) / this.sr;
      let v = rng() * 2 - 1;
      if (o.grains) {
        if (rng() < o.grains / this.sr) grain = 0.5 + 0.5 * rng();
        grain *= grainFall;
        v *= 0.15 + 2.2 * grain;
      }
      if (o.filter) {
        if (i === i0 || (typeof o.filter.freq !== 'number' && (i - i0) % 16 === 0)) {
          const fc = Math.min(this.sr * 0.45, Math.max(20, freqAt(o.filter.freq, t)));
          const g = Math.tan((Math.PI * fc) / this.sr);
          a1 = 1 / (1 + g * (g + k));
          a2 = g * a1;
          a3 = g * a2;
        }
        const v3 = v - ic2;
        const v1 = a1 * ic1 + a2 * v3;
        const v2 = ic2 + a2 * ic1 + a3 * v3;
        ic1 = 2 * v1 - ic1;
        ic2 = 2 * v2 - ic2;
        v = o.filter.type === 'lp' ? v2 : o.filter.type === 'bp' ? v1 * k : v - k * v1 - v2;
      }
      this.out[i] = this.out[i]! + o.amp * env.next() * v;
    }
    return this;
  }

  /**
   * A sung formant voice (additive: each harmonic of f0 is weighted by the vowel's formants), so it
   * reads as a cute "hee" / "oo" / "mm" without any recorded speech.
   */
  voice(o: VoiceOpts): this {
    const [i0, i1] = this.span(o.at, o.dur);
    const start = Math.round(o.at * this.sr);
    const maxHarm = 24;
    const amps = new Float64Array(maxHarm + 1);
    const block = 32;
    const nyquist = Math.min(7000, this.sr * 0.45);
    let phase = 0;
    let harmonics = 0;
    const env = new Envelope(o, this.sr, Math.round(o.dur * this.sr));
    for (let i = start; i < i0; i++) env.next();
    for (let i = i0; i < i1; i++) {
      const t = (i - start) / this.sr;
      let f = freqAt(o.f0, t);
      if (o.vibrato) {
        const d = o.vibrato.delay ?? 0;
        const depth = t < d ? 0 : o.vibrato.depth * Math.min(1, (t - d) / 0.12);
        f *= 1 + depth * sinCycles(o.vibrato.rate * t);
      }
      if ((i - i0) % block === 0) {
        const u = Math.min(1, Math.max(0, t / o.dur)) * (o.vowels.length - 1);
        const a = Math.floor(u);
        const b = Math.min(o.vowels.length - 1, a + 1);
        const w = u - a;
        harmonics = Math.min(maxHarm, Math.floor(nyquist / f));
        let total = 0;
        for (let h = 1; h <= harmonics; h++) {
          const hf = h * f;
          let g = 0;
          const va = o.vowels[a]!;
          const vb = o.vowels[b]!;
          for (let j = 0; j < va.length; j++) {
            const fa = va[j]!;
            const fb = vb[j] ?? fa;
            const fc = fa[0] * (1 - w) + fb[0] * w;
            const bw = fa[1] * (1 - w) + fb[1] * w;
            const gain = fa[2] * (1 - w) + fb[2] * w;
            const x = (hf - fc) / (bw / 2);
            g += gain / (1 + x * x);
          }
          // A gentle spectral tilt, plus a little of every harmonic so the voice is never thin.
          const amp = (g + 0.02) * Math.pow(h, -0.5);
          amps[h] = amp;
          total += amp;
        }
        for (let h = 1; h <= harmonics; h++) amps[h] = amps[h]! / (total || 1);
      }
      phase += f / this.sr;
      if (phase >= 1) phase -= 1;
      // sin(h·θ) for every harmonic from one sin and one cos (Chebyshev recurrence).
      const s1 = sinCycles(phase);
      const c2 = 2 * sinCycles(phase + 0.25);
      let prev = 0;
      let cur = s1;
      let s = 0;
      for (let h = 1; h <= harmonics; h++) {
        s += amps[h]! * cur;
        const next = c2 * cur - prev;
        prev = cur;
        cur = next;
      }
      this.out[i] = this.out[i]! + o.amp * env.next() * s;
    }
    return this;
  }

  /** Trims an effect to what was written (plus a hair of silence). */
  trimmed(): Float32Array {
    const n = Math.min(this.out.length, Math.ceil((this.end + 0.01) * this.sr));
    return this.out.slice(0, n);
  }

  /**
   * Folds everything past `loopSeconds` back onto the start (as a looping player would hear it)
   * and returns exactly one loop, so the end flows into the beginning without a seam.
   */
  wrapped(loopSeconds: number): Float32Array {
    const n = Math.round(loopSeconds * this.sr);
    const loop = this.out.slice(0, n);
    for (let i = n; i < this.out.length; i++) loop[i % n] = loop[i % n]! + this.out[i]!;
    return loop;
  }
}

/** Scales a buffer so its peak is exactly `peak` (in place). */
export function normalize(buf: Float32Array, peak: number): Float32Array {
  const max = peakOf(buf);
  if (max > 0) {
    const g = peak / max;
    for (let i = 0; i < buf.length; i++) buf[i] = buf[i]! * g;
  }
  return buf;
}

/** Peak absolute value. */
export function peakOf(buf: Float32Array): number {
  let max = 0;
  for (const v of buf) max = Math.max(max, Math.abs(v));
  return max;
}
