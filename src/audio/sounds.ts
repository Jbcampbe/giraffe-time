/**
 * The named sound map (build plan §4): every sound the game can play, its bus, and optional
 * recorded files. Pure data (no Phaser, no WebAudio), so the synth recipes (`synth/`) and tests can
 * import it. `sfx.ts` re-exports everything here.
 */
export type Bus = 'music' | 'sfx';

export interface SoundDef {
  bus: Bus;
  /**
   * Recorded files relative to the site root (e.g. 'audio/crunch.ogg'). When empty, the sound is
   * synthesized at startup (`synth/recipes.ts`); a loaded file always wins over the synth.
   */
  files: readonly string[];
  loop?: boolean;
}

export const SOUNDS = {
  'music.day': { bus: 'music', files: [], loop: true },
  /** The lullaby loop (bedtime, M4). */
  'music.night': { bus: 'music', files: [], loop: true },
  'giraffe.pickup': { bus: 'sfx', files: [] },
  'giraffe.drop': { bus: 'sfx', files: [] },
  'eat.leaf': { bus: 'sfx', files: [] },
  'eat.apple': { bus: 'sfx', files: [] },
  'eat.carrot': { bus: 'sfx', files: [] },
  /** Crunch variants for the earned foods (M8): a soft squish, a juicy slurp, a leafy nibble. */
  'eat.banana': { bus: 'sfx', files: [] },
  'eat.watermelon': { bus: 'sfx', files: [] },
  'eat.acacia': { bus: 'sfx', files: [] },
  'need.met': { bus: 'sfx', files: [] },
  'bath.scrub': { bus: 'sfx', files: [] },
  'bath.splash': { bus: 'sfx', files: [] },
  /** An undressed item folds and lands on the pile. */
  'bath.fold': { bus: 'sfx', files: [] },
  /** A pile item goes back on. */
  'bath.dress': { bus: 'sfx', files: [] },
  /** Gentle "doesn't fit" (wrong-size clothes). */
  'bath.nope': { bus: 'sfx', files: [] },
  'slide.wheee': { bus: 'sfx', files: [] },
  'slide.land': { bus: 'sfx', files: [] },
  'swing.squeak': { bus: 'sfx', files: [], loop: true },
  'merry.loop': { bus: 'sfx', files: [], loop: true },
  'trampoline.boing': { bus: 'sfx', files: [] },
  'ball.bonk': { bus: 'sfx', files: [] },
  /** Ointment squeezed onto a boo-boo. */
  'doctor.squirt': { bus: 'sfx', files: [] },
  'doctor.pat': { bus: 'sfx', files: [] },
  'mommy.kiss': { bus: 'sfx', files: [] },
  /** Presents (M8): mommy's "Thank you!" voice sting, the lid popping off, and the sparkle. */
  'present.thanks': { bus: 'sfx', files: [] },
  'present.pop': { bus: 'sfx', files: [] },
  'present.sparkle': { bus: 'sfx', files: [] },
  /** Presents (M8): the box lands in front of the player (a soft thump-jingle). */
  'present.land': { bus: 'sfx', files: [] },
  /** Presents (M8): the new item lands in the basket / on its rack (a little "whoosh-ding"). */
  'present.arrive': { bus: 'sfx', files: [] },
  'ui.switch': { bus: 'sfx', files: [] },
  'ui.tap': { bus: 'sfx', files: [] },
  /** The ball rolling away after a flick (M5). */
  'ball.roll': { bus: 'sfx', files: [] },
  /** The hat-tilt gag: a little "boop" as the giraffe shakes its hat straight (M5). */
  'play.hatShake': { bus: 'sfx', files: [] },
  /** A soft little "ouchie" when a boo-boo happens (M6). */
  'booboo.ouch': { bus: 'sfx', files: [] },
  /** The soft brush dips into the bucket of warm water (picked up / put back) (M6). */
  'doctor.dip': { bus: 'sfx', files: [] },
  /** Gentle brushing over the boo-boo (M6). */
  'doctor.scrub': { bus: 'sfx', files: [] },
  /** A little chime: the boo-boo is washed clean (M6). */
  'doctor.clean': { bus: 'sfx', files: [] },
  /** Dress-up (M7): an item from the rack goes on (a soft swish + sparkle). */
  'dressUp.wear': { bus: 'sfx', files: [] },
  /** Dress-up (M7): an item goes back on its hook (a little hanger clink). */
  'dressUp.takeOff': { bus: 'sfx', files: [] },
  /** Dress-up (M7): gentle "doesn't fit" for a wrong-size item (never a harsh buzzer). */
  'dressUp.nope': { bus: 'sfx', files: [] },
} as const satisfies Record<string, SoundDef>;

export type SoundName = keyof typeof SOUNDS;

/** The Phaser cache/audio key for a sound name. */
export const soundKey = (name: SoundName): string => `snd:${name}`;
