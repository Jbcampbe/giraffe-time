/**
 * Web Worker that renders synthesized sounds off the main thread (the long music loops take a
 * few hundred ms each). Message in: `{ name }`; message out: `{ name, samples }` (transferred).
 */
import type { SoundName } from './sounds';
import { renderSound } from './synth';

export interface SynthRequest {
  name: SoundName;
}

export interface SynthResponse {
  name: SoundName;
  samples: Float32Array;
}

self.onmessage = (event: MessageEvent<SynthRequest>) => {
  const { name } = event.data;
  const samples = renderSound(name);
  const response: SynthResponse = { name, samples };
  self.postMessage(response, { transfer: [samples.buffer] });
};
