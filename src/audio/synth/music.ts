/**
 * The looping tunes: day music, the night lullaby and the merry-go-round's music box.
 * All melodies are original. Each tune is a list of notes on a beat grid; a loop renders as many
 * small steps (one note each) so the runtime can spread the work over several frames.
 */
import { midiHz, Mix, TIMBRE, type Partial } from './dsp';

/** A note: start beat, length in beats, MIDI note, loudness. */
export type Note = readonly [beat: number, beats: number, midi: number, amp?: number];

export interface Part {
  notes: readonly Note[];
  partials: readonly Partial[];
  amp: number;
  attack: number;
  /** Decay time constant (seconds); undefined = sustained (pads). */
  decay?: number;
  /** Extra ring after the written length (seconds). */
  ring: number;
  release: number;
  vibrato?: { rate: number; depth: number; delay?: number };
}

export interface Tune {
  bpm: number;
  /** Loop length in beats (a whole number of bars). */
  beats: number;
  parts: readonly Part[];
}

/** Seconds of tail rendered past the loop end (folded back onto the start). */
const TAIL_SECONDS = 4;

/** A loop as render steps: run every step in order, then call `finish()` for one seamless loop. */
export interface LoopJob {
  steps: (() => void)[];
  finish(): Float32Array;
}

export function loopJob(tune: Tune, sr: number): LoopJob {
  const spb = 60 / tune.bpm;
  const loopSeconds = tune.beats * spb;
  const mix = new Mix(sr, loopSeconds + TAIL_SECONDS);
  const steps: (() => void)[] = [];
  for (const part of tune.parts) {
    for (const [beat, beats, note, amp = 1] of part.notes) {
      steps.push(() => {
        mix.tone({
          at: beat * spb,
          dur: beats * spb + Math.min(part.ring, TAIL_SECONDS - 0.5),
          freq: midiHz(note),
          amp: part.amp * amp,
          attack: part.attack,
          release: part.release,
          decay: part.decay,
          partials: part.partials,
          vibrato: part.vibrato,
        });
      });
    }
  }
  return { steps, finish: () => mix.wrapped(loopSeconds) };
}

/** Repeats a one-bar pattern of chord tones: `pattern` = [beat in bar, beats, chord index, amp]. */
function arpeggio(
  chords: readonly (readonly number[])[],
  beatsPerBar: number,
  pattern: readonly (readonly [number, number, number, number])[],
): Note[] {
  const notes: Note[] = [];
  chords.forEach((chord, bar) => {
    for (const [b, len, idx, amp] of pattern) notes.push([bar * beatsPerBar + b, len, chord[idx % chord.length]!, amp]);
  });
  return notes;
}

// --- Day: F major, 4/4, 80 bpm, 8 bars (24 s). Marimba melody over a soft pad and kalimba bass. ---

const DAY_CHORDS = [
  [53, 57, 60], // F
  [53, 57, 62], // Dm
  [53, 58, 62], // Bb
  [52, 55, 60], // C
  [53, 57, 60], // F
  [53, 57, 62], // Dm
  [53, 58, 62], // Bb
  [52, 55, 60], // C
] as const;
const DAY_ROOTS = [41, 38, 46, 36, 41, 38, 46, 36];

const DAY_MELODY: Note[] = [
  [0, 1, 69], [1, 1, 72], [2, 1.5, 77], [3.5, 0.5, 76],
  [4, 1, 74], [5, 1, 72], [6, 2, 69],
  [8, 1, 70], [9, 1, 74], [10, 1, 77], [11, 1, 74],
  [12, 1.5, 72], [13.5, 0.5, 70], [14, 1, 69], [15, 1, 67],
  [16, 1, 69], [17, 1, 72], [18, 1, 77], [19, 1, 79],
  [20, 1.5, 81], [21.5, 0.5, 79], [22, 1, 77], [23, 1, 74],
  [24, 1, 74], [25, 1, 77], [26, 1, 74], [27, 1, 70],
  [28, 2, 72], [30, 1, 67], [31, 1, 70, 0.8],
];

export const DAY_TUNE: Tune = {
  bpm: 80,
  beats: 32,
  parts: [
    {
      notes: DAY_MELODY,
      partials: TIMBRE.marimba,
      amp: 0.32,
      attack: 0.006,
      decay: 0.45,
      ring: 1.2,
      release: 0.3,
    },
    {
      // Pad: each chord held for its bar, swelling in and fading under the next.
      notes: DAY_CHORDS.flatMap((chord, bar) => chord.map((n): Note => [bar * 4, 4, n, 1])),
      partials: TIMBRE.soft,
      amp: 0.07,
      attack: 0.7,
      ring: 0.9,
      release: 1.0,
      vibrato: { rate: 4.5, depth: 0.002 },
    },
    {
      notes: DAY_ROOTS.flatMap((n, bar): Note[] => [
        [bar * 4, 2, n, 1],
        [bar * 4 + 2, 2, n + 7, 0.6],
      ]),
      partials: TIMBRE.kalimba,
      amp: 0.22,
      attack: 0.01,
      decay: 0.7,
      ring: 0.6,
      release: 0.25,
    },
    {
      // A light kalimba sparkle on the off-beats.
      notes: arpeggio(
        DAY_CHORDS.map((c) => c.map((n) => n + 12)),
        4,
        [
          [1.5, 0.5, 1, 0.7],
          [2.5, 0.5, 2, 0.6],
          [3.5, 0.5, 1, 0.5],
        ],
      ),
      partials: TIMBRE.kalimba,
      amp: 0.08,
      attack: 0.005,
      decay: 0.3,
      ring: 0.6,
      release: 0.2,
    },
  ],
};

// --- Night: C major lullaby, 3/4, 60 bpm, 8 bars (24 s). Music box over a hushed pad. ---

const NIGHT_CHORDS = [
  [48, 55, 64], // C
  [45, 57, 64], // Am
  [41, 57, 65], // F
  [48, 55, 64], // C
  [41, 57, 65], // F
  [48, 55, 64], // C
  [43, 55, 62], // G
  [43, 55, 65], // G7
] as const;

const NIGHT_MELODY: Note[] = [
  [0, 2, 76], [2, 1, 79],
  [3, 2, 81], [5, 1, 79],
  [6, 1, 77], [7, 1, 81], [8, 1, 77],
  [9, 3, 76],
  [12, 2, 77], [14, 1, 81],
  [15, 1, 79], [16, 1, 76], [17, 1, 72],
  [18, 2, 74], [20, 1, 71],
  [21, 1, 72, 0.8], [22, 2, 74, 0.9],
];

export const NIGHT_TUNE: Tune = {
  bpm: 60,
  beats: 24,
  parts: [
    {
      notes: NIGHT_MELODY,
      partials: TIMBRE.musicBox,
      amp: 0.3,
      attack: 0.004,
      decay: 0.9,
      ring: 1.8,
      release: 0.5,
    },
    {
      // Rocking "low-high-high" under the tune, like a cradle.
      notes: NIGHT_CHORDS.flatMap((c, bar): Note[] => [
        [bar * 3, 1, c[0], 1],
        [bar * 3 + 1, 1, c[1], 0.55],
        [bar * 3 + 2, 1, c[2], 0.5],
      ]),
      partials: TIMBRE.musicBox,
      amp: 0.14,
      attack: 0.006,
      decay: 0.8,
      ring: 1.2,
      release: 0.4,
    },
    {
      notes: NIGHT_CHORDS.flatMap((c, bar) => [c[1], c[2]].map((n): Note => [bar * 3, 3, n, 1])),
      partials: TIMBRE.soft,
      amp: 0.05,
      attack: 1.0,
      ring: 1.2,
      release: 1.2,
      vibrato: { rate: 4, depth: 0.002 },
    },
  ],
};

// --- Merry-go-round: a quick waltz on a music box, G major, 3/4, 132 bpm, 4 bars. ---

export const MERRY_TUNE: Tune = {
  bpm: 132,
  beats: 12,
  parts: [
    {
      notes: [
        [0, 1, 79], [1, 1, 83], [2, 1, 86],
        [3, 1, 81], [4, 1, 84], [5, 1, 88],
        [6, 1, 86], [7, 1, 83], [8, 1, 79],
        [9, 1, 81], [10, 1, 78], [11, 1, 74, 0.8],
      ],
      partials: TIMBRE.musicBox,
      amp: 0.3,
      attack: 0.003,
      decay: 0.4,
      ring: 0.7,
      release: 0.2,
    },
    {
      notes: [
        [0, 1, 55], [1, 1, 62, 0.5], [2, 1, 62, 0.5],
        [3, 1, 57], [4, 1, 64, 0.5], [5, 1, 64, 0.5],
        [6, 1, 55], [7, 1, 62, 0.5], [8, 1, 62, 0.5],
        [9, 1, 50], [10, 1, 62, 0.5], [11, 1, 60, 0.5],
      ],
      partials: TIMBRE.musicBox,
      amp: 0.14,
      attack: 0.004,
      decay: 0.4,
      ring: 0.6,
      release: 0.2,
    },
  ],
};
