/**
 * App-wide services shared by all scenes, set once in main.ts before the game starts.
 * Scenes call `app()` instead of reaching for globals.
 */
import type { Sfx } from './audio/sfx';
import type { Autosave } from './state/persistence';
import type { Store } from './state/store';

export interface AppContext {
  store: Store;
  sfx: Sfx;
  autosave: Autosave;
}

let context: AppContext | null = null;

export function setAppContext(next: AppContext): void {
  context = next;
}

export function app(): AppContext {
  if (!context) throw new Error('App context not set; main.ts must call setAppContext() first.');
  return context;
}
