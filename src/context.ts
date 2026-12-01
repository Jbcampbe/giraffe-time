/**
 * App-wide services shared by all scenes, set once in main.ts before the game starts.
 * Scenes call `app()` instead of reaching for globals.
 */
import type { Sfx } from './audio/sfx';
import type { SaveEnv } from './state/clock';
import type { Autosave, StorageBackend } from './state/persistence';
import type { Store } from './state/store';

export interface AppContext {
  store: Store;
  sfx: Sfx;
  autosave: Autosave;
  /** The storage the save was loaded from and is written to (M10: the grown-up corner's reset/restore). */
  backend?: StorageBackend;
  /** Load-time env for a fresh or restored save: real clock + the device's reduced-motion preference (M10). */
  saveEnv?: () => SaveEnv;
}

let context: AppContext | null = null;

export function setAppContext(next: AppContext): void {
  context = next;
}

export function app(): AppContext {
  if (!context) throw new Error('App context not set; main.ts must call setAppContext() first.');
  return context;
}

/** True once main.ts has set the context (false in isolated scene tests). */
export function hasAppContext(): boolean {
  return context !== null;
}
