import { describe, expect, it } from 'vitest';
import { SOUNDS, type SoundName } from '../../src/audio/sounds';
import { Mix, peakOf } from '../../src/audio/synth/dsp';
import { RECIPES, renderSound, startRender, SYNTH_SAMPLE_RATE } from '../../src/audio/synth';

const NAMES = Object.keys(SOUNDS) as SoundName[];
const SR = SYNTH_SAMPLE_RATE;
const isLoop = (name: SoundName): boolean => (SOUNDS[name] as { loop?: boolean }).loop === true;

const rendered = new Map<SoundName, Float32Array>(NAMES.map((n) => [n, renderSound(n)]));

/** Largest jump between neighboring samples. */
function maxStep(buf: Float32Array): number {
  let max = 0;
  for (let i = 1; i < buf.length; i++) max = Math.max(max, Math.abs(buf[i]! - buf[i - 1]!));
  return max;
}

describe('synth sound bank', () => {
  it('has a recipe for every sound (and nothing else)', () => {
    expect(Object.keys(RECIPES).sort()).toEqual([...NAMES].sort());
  });

  it.each(NAMES)('%s renders non-empty, finite and not too loud', (name) => {
    const buf = rendered.get(name)!;
    expect(buf.length).toBeGreaterThan(SR * 0.02);
    expect(buf.every(Number.isFinite)).toBe(true);
    const peak = peakOf(buf);
    expect(peak).toBeGreaterThan(0.05);
    expect(peak).toBeLessThanOrEqual(0.95);
  });

  it('short effects are short', () => {
    for (const name of NAMES.filter((n) => !isLoop(n))) {
      expect(rendered.get(name)!.length / SR, name).toBeLessThan(2);
    }
  });

  it('music loops are 20–30 s; the merry-go-round and swing loops are a few seconds', () => {
    for (const name of ['music.day', 'music.night'] as const) {
      const s = rendered.get(name)!.length / SR;
      expect(s, name).toBeGreaterThanOrEqual(20);
      expect(s, name).toBeLessThanOrEqual(30);
    }
    expect(rendered.get('swing.squeak')!.length / SR).toBeCloseTo(2.4, 2);
    expect(rendered.get('merry.loop')!.length / SR).toBeLessThan(8);
  });

  it.each(NAMES.filter(isLoop))('%s loops without a seam', (name) => {
    const buf = rendered.get(name)!;
    // The jump from the last sample back to the first is no bigger than the sound's own steps.
    const seam = Math.abs(buf[0]! - buf[buf.length - 1]!);
    expect(seam).toBeLessThanOrEqual(Math.max(0.01, maxStep(buf)));
    // And the few samples either side of the loop point flow on smoothly (no level jump).
    const tail = buf.slice(-8);
    const head = buf.slice(0, 8);
    const joined = new Float32Array([...tail, ...head]);
    expect(maxStep(joined)).toBeLessThanOrEqual(Math.max(0.01, maxStep(buf)) * 1.01);
  });

  it('one-shot effects start and end near silence (no clicks)', () => {
    for (const name of NAMES.filter((n) => !isLoop(n))) {
      const buf = rendered.get(name)!;
      expect(Math.abs(buf[0]!), name).toBeLessThan(0.05);
      expect(Math.abs(buf[buf.length - 1]!), name).toBeLessThan(0.01);
    }
  });

  it('is deterministic', () => {
    for (const name of ['eat.apple', 'bath.splash', 'need.met', 'music.night'] as const) {
      expect(renderSound(name)).toEqual(rendered.get(name));
    }
  });

  it('a stepped render gives the same samples as a one-go render', () => {
    const task = startRender('music.day');
    let steps = 0;
    while (!task.step()) steps++;
    expect(steps).toBeGreaterThan(10);
    expect(task.result()).toEqual(rendered.get('music.day'));
  });

  it('wrapping folds the tail onto the start', () => {
    const m = new Mix(100, 2);
    m.out[150] = 1;
    const loop = m.wrapped(1);
    expect(loop.length).toBe(100);
    expect(loop[50]).toBe(1);
  });
});
