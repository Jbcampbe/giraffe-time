/**
 * Named sound map (build plan §4) with music and sound-effect buses.
 * One call site per effect: `sfx.play('eat.apple')`. Missing assets are silently skipped,
 * so code can call sounds before the audio files exist.
 */
import type Phaser from 'phaser';
import type { Settings } from '../state/schema';
import type { Store } from '../state/store';

export type Bus = 'music' | 'sfx';

export interface SoundDef {
  bus: Bus;
  /** Files relative to the site root (e.g. 'audio/crunch.ogg'). Empty until assets exist. */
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

/** Volume for a bus given the settings (mute is applied globally on the sound manager). */
export function busVolume(settings: Settings, bus: Bus): number {
  return bus === 'music' ? settings.musicVolume : settings.sfxVolume;
}

/** Queues every sound that has files. Call from a scene's preload(). */
export function preloadSounds(load: Phaser.Loader.LoaderPlugin): void {
  for (const [name, def] of Object.entries(SOUNDS) as [SoundName, SoundDef][]) {
    if (def.files.length > 0) load.audio(soundKey(name), [...def.files]);
  }
}

export interface Sfx {
  /** Binds to the game's sound manager and keeps it in sync with settings. */
  attach(sound: Phaser.Sound.BaseSoundManager, cache: Phaser.Cache.BaseCache): void;
  /** Plays a one-shot or looping effect. No-op if the asset is missing. */
  play(name: SoundName): Phaser.Sound.BaseSound | null;
  /** Switches the background music (only one music track plays at a time). */
  playMusic(name: SoundName | null): void;
}

export function createSfx(store: Store): Sfx {
  let manager: Phaser.Sound.BaseSoundManager | null = null;
  let audioCache: Phaser.Cache.BaseCache | null = null;
  let music: { name: SoundName; sound: Phaser.Sound.BaseSound } | null = null;
  const playing = new Set<{ bus: Bus; sound: Phaser.Sound.BaseSound }>();

  const setVolume = (sound: Phaser.Sound.BaseSound, volume: number): void => {
    // WebAudio and HTML5 sounds both expose setVolume; NoAudio sounds don't need it.
    (sound as Phaser.Sound.BaseSound & { setVolume?: (v: number) => unknown }).setVolume?.(volume);
  };

  const apply = (settings: Settings): void => {
    if (!manager) return;
    manager.mute = settings.muted;
    if (music) setVolume(music.sound, busVolume(settings, 'music'));
    for (const entry of playing) setVolume(entry.sound, busVolume(settings, entry.bus));
  };

  const create = (name: SoundName): Phaser.Sound.BaseSound | null => {
    const key = soundKey(name);
    if (!manager || !audioCache?.exists(key)) return null;
    const def: SoundDef = SOUNDS[name];
    try {
      return manager.add(key, {
        loop: def.loop ?? false,
        volume: busVolume(store.getState().settings, def.bus),
      });
    } catch {
      return null;
    }
  };

  store.subscribe((state, prev) => {
    if (state.settings !== prev.settings) apply(state.settings);
  });

  return {
    attach(sound, cache) {
      manager = sound;
      audioCache = cache;
      apply(store.getState().settings);
      // WebAudio schedules gain changes on the audio clock, which doesn't run until the
      // context is unlocked; re-apply so mute definitely holds once sound can play.
      sound.on('unlocked', () => apply(store.getState().settings));
    },
    play(name) {
      const sound = create(name);
      if (!sound) return null;
      const entry = { bus: SOUNDS[name].bus as Bus, sound };
      playing.add(entry);
      sound.once('complete', () => {
        playing.delete(entry);
        sound.destroy();
      });
      sound.once('destroy', () => playing.delete(entry));
      sound.play();
      return sound;
    },
    playMusic(name) {
      if (music?.name === name) return;
      music?.sound.stop();
      music?.sound.destroy();
      music = null;
      if (name === null) return;
      const sound = create(name);
      if (!sound) return;
      music = { name, sound };
      sound.play();
    },
  };
}

/**
 * iOS only starts WebAudio inside a user gesture. Phaser tries to unlock on its own; this also
 * resumes the context on the first pointer/touch end, then removes itself.
 */
export function installAudioUnlock(sound: Phaser.Sound.BaseSoundManager): void {
  const context = (sound as unknown as { context?: AudioContext }).context;
  if (!context || typeof document === 'undefined') return;
  const events = ['pointerup', 'touchend', 'mouseup', 'keydown'] as const;
  const unlock = (): void => {
    if (context.state === 'running') {
      for (const e of events) document.removeEventListener(e, unlock, true);
      return;
    }
    void context.resume().then(() => {
      if (context.state === 'running') {
        for (const e of events) document.removeEventListener(e, unlock, true);
      }
    });
  };
  for (const e of events) document.addEventListener(e, unlock, true);
}
