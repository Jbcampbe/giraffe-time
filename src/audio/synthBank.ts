/**
 * Turns the synthesized sound bank (`synth/`) into WebAudio buffers in Phaser's audio cache, under
 * the same keys recorded files would use (`soundKey`), so `sfx.play` / `playMusic` just work.
 *
 * - A sound that already has a loaded file keeps it: the file wins over the synth (and a file that
 *   failed to load falls back to the synth).
 * - Short effects render during Preload, within a time budget; any left over go first in the
 *   background queue.
 * - The long loops (day / night music, the merry-go-round) render in the background: in a Web
 *   Worker when there is one, otherwise in small time slices on the main thread, so they never
 *   block startup. A sound that is asked for jumps the queue.
 * - Only Phaser's WebAudio sound manager is supported; with HTML5 / no audio this does nothing.
 */
import type Phaser from 'phaser';
import { SOUNDS, soundKey, type SoundName } from './sounds';
import { startRender, SYNTH_SAMPLE_RATE } from './synth';
import type { SynthRequest, SynthResponse } from './synthWorker';

/** Rendered in the background instead of during Preload (each takes far longer than an effect). */
const DEFERRED: readonly SoundName[] = ['music.day', 'merry.loop', 'music.night'];
/** Rendered first in Preload: the sounds a toddler hears in the first seconds. */
const FIRST: readonly SoundName[] = ['ui.tap', 'giraffe.pickup', 'giraffe.drop', 'need.met', 'eat.leaf', 'eat.apple', 'eat.carrot'];
/** Most time Preload spends on effects (ms) before handing the rest to the background. */
const PRELOAD_BUDGET_MS = 40;
/** Main-thread fallback: work per slice (ms) and the pause between slices, so frames keep flowing. */
const SLICE_MS = 6;
const SLICE_GAP_MS = 20;

export interface SynthBankStatus {
  /** Sounds available in the audio cache (synthesized or loaded from files). */
  registered: SoundName[];
  /** Sounds still waiting to be rendered in the background. */
  pending: SoundName[];
  /** How long the Preload effect render took (ms). */
  effectsRenderMs: number;
  /** Whether background rendering runs in a Web Worker. */
  worker: boolean;
}

export interface SynthBank {
  /** Asks for a sound as soon as possible (a queued sound moves to the front). */
  request(name: SoundName): void;
  status(): SynthBankStatus;
}

type Renderer = (name: SoundName) => Promise<Float32Array>;

let installed: SynthBank | null = null;

/** Status of the installed bank (null before Preload, or without WebAudio). For tests/debugging. */
export function synthBankStatus(): SynthBankStatus | null {
  return installed?.status() ?? null;
}

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Renders on the main thread a few ms at a time. */
const sliceRenderer: Renderer = (name) =>
  new Promise((resolve) => {
    const task = startRender(name);
    const slice = (): void => {
      const deadline = now() + SLICE_MS;
      if (task.stepUntil(() => now() >= deadline)) resolve(task.result());
      else setTimeout(slice, SLICE_GAP_MS);
    };
    setTimeout(slice, 0);
  });

/** Renders in a Web Worker, one sound at a time; null when workers aren't available. */
function workerRenderer(): Renderer | null {
  if (typeof Worker === 'undefined') return null;
  let worker: Worker;
  try {
    worker = new Worker(new URL('./synthWorker.ts', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
  let waiting: { name: SoundName; resolve: (s: Float32Array) => void; reject: (e: unknown) => void } | null = null;
  let failed: Error | null = null;
  worker.onmessage = (event: MessageEvent<SynthResponse>) => {
    const w = waiting;
    waiting = null;
    if (w && w.name === event.data.name) w.resolve(event.data.samples);
  };
  worker.onerror = (event) => {
    event.preventDefault();
    // A worker that fails (even before its first job, e.g. it couldn't load) stays failed.
    failed = new Error(event.message || 'synth worker failed');
    worker.terminate();
    const w = waiting;
    waiting = null;
    w?.reject(failed);
  };
  return (name) =>
    new Promise((resolve, reject) => {
      if (failed) {
        reject(failed);
        return;
      }
      waiting = { name, resolve, reject };
      const request: SynthRequest = { name };
      worker.postMessage(request);
    });
}

/**
 * Registers every sound that has no loaded file. `onReady` fires for each background sound once
 * it is in the cache. Returns null when the sound manager can't take AudioBuffers.
 */
export function installSynthBank(
  sound: Phaser.Sound.BaseSoundManager,
  cache: Phaser.Cache.BaseCache,
  onReady: (name: SoundName) => void,
): SynthBank | null {
  const context = (sound as unknown as { context?: BaseAudioContext }).context;
  if (!context || typeof context.createBuffer !== 'function') return null;

  const names = Object.keys(SOUNDS) as SoundName[];
  const has = (name: SoundName): boolean => cache.exists(soundKey(name));

  const register = (name: SoundName, samples: Float32Array): boolean => {
    if (has(name)) return true;
    try {
      const buffer = context.createBuffer(1, samples.length, SYNTH_SAMPLE_RATE);
      buffer.getChannelData(0).set(samples);
      cache.add(soundKey(name), buffer);
      return true;
    } catch (err) {
      console.warn(`[giraffe-time] could not create sound ${name}`, err);
      return false;
    }
  };

  const queue: SoundName[] = [];
  const started = now();
  for (const name of [...FIRST, ...names.filter((n) => !FIRST.includes(n))]) {
    if (has(name) || DEFERRED.includes(name)) continue;
    if (now() - started < PRELOAD_BUDGET_MS) register(name, startRender(name).result());
    else queue.push(name);
  }
  const effectsRenderMs = now() - started;
  queue.push(...DEFERRED.filter((n) => !has(n)));

  let render: Renderer = workerRenderer() ?? sliceRenderer;
  let busy = false;

  const pump = async (): Promise<void> => {
    if (busy) return;
    busy = true;
    while (queue.length > 0) {
      const name = queue[0]!;
      if (!has(name)) {
        let samples: Float32Array;
        try {
          samples = await render(name);
        } catch (err) {
          console.warn('[giraffe-time] synth worker failed; rendering on the main thread', err);
          render = sliceRenderer;
          samples = await render(name);
        }
        register(name, samples);
      }
      queue.splice(queue.indexOf(name), 1);
      if (has(name)) onReady(name);
    }
    busy = false;
  };
  void pump();

  installed = {
    request(name) {
      const i = queue.indexOf(name);
      // The sound at the front is already rendering.
      if (i > 1) {
        queue.splice(i, 1);
        queue.splice(1, 0, name);
      }
    },
    status() {
      return { registered: names.filter(has), pending: [...queue], effectsRenderMs, worker: render !== sliceRenderer };
    },
  };
  return installed;
}
