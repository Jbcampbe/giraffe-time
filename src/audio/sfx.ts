/**
 * Named sound map (build plan §4) with music and sound-effect buses.
 * One call site per effect: `sfx.play('eat.apple')`. Missing assets are silently skipped,
 * so code can call sounds before they exist. Sounds come from recorded files when a SOUNDS entry
 * lists any, otherwise from the synthesized bank (`synthBank.ts`, recipes in `synth/`).
 */
import type Phaser from 'phaser';
import type { Settings } from '../state/schema';
import type { Store } from '../state/store';
import { SOUNDS, soundKey, type Bus, type SoundDef, type SoundName } from './sounds';

export { SOUNDS, soundKey, type Bus, type SoundDef, type SoundName } from './sounds';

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
  /**
   * Switches the background music (only one music track plays at a time). Music that isn't
   * ready yet (still being synthesized) starts as soon as it is.
   */
  playMusic(name: SoundName | null): void;
  /** Hooks up the synthesized sound bank, which renders sounds that are not in the cache yet. */
  useBank(bank: SoundBank): void;
  /** The bank calls this when a sound becomes available (starts music that was waiting for it). */
  soundReady(name: SoundName): void;
  /** For tests and debugging: the music asked for, and whether it is playing or still waiting. */
  musicStatus(): { name: SoundName | null; playing: boolean; waiting: boolean };
}

/** Something that can make a missing sound available later (see `synthBank.ts`). */
export interface SoundBank {
  request(name: SoundName): void;
}

export function createSfx(store: Store): Sfx {
  let manager: Phaser.Sound.BaseSoundManager | null = null;
  let audioCache: Phaser.Cache.BaseCache | null = null;
  let music: { name: SoundName; sound: Phaser.Sound.BaseSound } | null = null;
  /** Music asked for before its buffer existed. */
  let waitingMusic: SoundName | null = null;
  let bank: SoundBank | null = null;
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
    if (!manager) return null;
    if (!audioCache?.exists(key)) {
      bank?.request(name);
      return null;
    }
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
      waitingMusic = null;
      if (name === null) return;
      const sound = create(name);
      if (!sound) {
        waitingMusic = name;
        return;
      }
      music = { name, sound };
      sound.play();
    },
    useBank(b) {
      bank = b;
      if (waitingMusic) bank.request(waitingMusic);
    },
    soundReady(name) {
      if (waitingMusic === name && !music) this.playMusic(name);
    },
    musicStatus() {
      return {
        name: music?.name ?? waitingMusic,
        playing: music?.sound.isPlaying ?? false,
        waiting: waitingMusic !== null,
      };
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
