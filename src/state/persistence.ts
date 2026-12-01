/**
 * Load/save the GameState on the device: IndexedDB (idb-keyval) first, localStorage as a fallback.
 * Saves are debounced after each state change. Pure TypeScript, no Phaser.
 */
import { get as idbGet, set as idbSet } from 'idb-keyval';
import { SAVE_DEBOUNCE_MS } from '../tuning';
import { saveEnvFrom, systemClock, type SaveEnv } from './clock';
import { migrate, MIGRATIONS, type GameState } from './schema';
import type { Store } from './store';

export const SAVE_KEY = 'giraffe-time/save';

export interface StorageBackend {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
}

export function createIdbBackend(): StorageBackend {
  return {
    get: (key) => {
      if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB unavailable'));
      return idbGet(key);
    },
    set: (key, value) => {
      if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB unavailable'));
      return idbSet(key, value);
    },
  };
}

/** `storage` is injectable for tests; defaults to window.localStorage when present. */
export function createLocalStorageBackend(
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = globalThis.localStorage,
): StorageBackend {
  return {
    async get(key) {
      if (!storage) throw new Error('localStorage unavailable');
      const text = storage.getItem(key);
      return text === null ? undefined : (JSON.parse(text) as unknown);
    },
    async set(key, value) {
      if (!storage) throw new Error('localStorage unavailable');
      storage.setItem(key, JSON.stringify(value));
    },
  };
}

/**
 * Uses `primary`, falling back to `secondary` when the primary throws
 * (e.g. IndexedDB blocked in private mode) or has no save yet.
 */
export function createFallbackBackend(primary: StorageBackend, secondary: StorageBackend): StorageBackend {
  return {
    async get(key) {
      try {
        const value = await primary.get(key);
        if (value !== undefined) return value;
      } catch {
        // fall through to secondary
      }
      return secondary.get(key);
    },
    async set(key, value) {
      try {
        await primary.set(key, value);
      } catch {
        await secondary.set(key, value);
      }
    },
  };
}

export function createDefaultBackend(): StorageBackend {
  return createFallbackBackend(createIdbBackend(), createLocalStorageBackend());
}

/**
 * Loads and migrates the save. Never throws: any failure yields the default state.
 * `env` is the load time + rng for need timers (default: the real clock).
 */
export async function loadState(
  backend: StorageBackend = createDefaultBackend(),
  env: SaveEnv = saveEnvFrom(systemClock),
): Promise<GameState> {
  try {
    return migrate(await backend.get(SAVE_KEY), MIGRATIONS, env);
  } catch {
    return migrate(undefined, MIGRATIONS, env);
  }
}

export async function saveState(
  state: GameState,
  backend: StorageBackend = createDefaultBackend(),
): Promise<void> {
  await backend.set(SAVE_KEY, state);
}

export interface Autosave {
  /** Writes any pending change now. */
  flush(): Promise<void>;
  /** Stops listening to the store (pending changes are flushed). */
  stop(): Promise<void>;
}

export interface AutosaveOptions {
  backend?: StorageBackend;
  delayMs?: number;
  onError?: (error: unknown) => void;
}

/** Saves the store's state `delayMs` after the last change. */
export function startAutosave(store: Store, options: AutosaveOptions = {}): Autosave {
  const backend = options.backend ?? createDefaultBackend();
  const delayMs = options.delayMs ?? SAVE_DEBOUNCE_MS;
  const onError = options.onError ?? ((error: unknown) => console.warn('[giraffe-time] save failed', error));

  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<void> = Promise.resolve();

  const write = (): Promise<void> => {
    timer = null;
    const state = store.getState();
    inFlight = inFlight.then(() => saveState(state, backend)).catch(onError);
    return inFlight;
  };

  const unsubscribe = store.subscribe(() => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(write, delayMs);
  });

  const flush = (): Promise<void> => {
    if (timer === null) return inFlight;
    clearTimeout(timer);
    return write();
  };

  return {
    flush,
    stop() {
      unsubscribe();
      return flush();
    },
  };
}
