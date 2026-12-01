/**
 * Renders the synthesized sound bank: `renderSound(name, sampleRate)` gives mono samples for any
 * SoundName. Pure (no WebAudio): `synthBank.ts` turns the samples into AudioBuffers at runtime.
 * Every render is deterministic: each sound draws its randomness from a seed made of its name.
 */
import type { SoundName } from '../sounds';
import { hashString, normalize, seededRng } from './dsp';
import { RECIPES } from './recipes';

export { RECIPES } from './recipes';

/** The sample rate the bank renders at (modest, to keep memory and render time down). */
export const SYNTH_SAMPLE_RATE = 22050;

/** An in-progress render that can be advanced a little at a time. */
export interface RenderTask {
  readonly name: SoundName;
  /** Runs one step; returns true when there is nothing left to run. */
  step(): boolean;
  /** Runs steps until done or until `deadline()` says to stop. Returns true when done. */
  stepUntil(deadline: () => boolean): boolean;
  /** The finished samples (runs any remaining steps first). */
  result(): Float32Array;
}

export function startRender(name: SoundName, sampleRate = SYNTH_SAMPLE_RATE): RenderTask {
  const recipe = RECIPES[name];
  const job = recipe.job(sampleRate, seededRng(hashString(name)));
  let next = 0;
  let out: Float32Array | null = null;
  const task: RenderTask = {
    name,
    step() {
      if (next < job.steps.length) job.steps[next++]!();
      return next >= job.steps.length;
    },
    stepUntil(deadline) {
      while (next < job.steps.length) {
        job.steps[next++]!();
        if (deadline()) break;
      }
      return next >= job.steps.length;
    },
    result() {
      if (!out) {
        while (next < job.steps.length) job.steps[next++]!();
        out = normalize(job.finish(), recipe.peak);
      }
      return out;
    },
  };
  return task;
}

/** Renders a sound in one go. */
export function renderSound(name: SoundName, sampleRate = SYNTH_SAMPLE_RATE): Float32Array {
  return startRender(name, sampleRate).result();
}
