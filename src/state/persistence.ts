/**
 * Load/save the GameState on the device: IndexedDB (idb-keyval) first, localStorage as a fallback.
 * Saves are debounced after each state change. Pure TypeScript, no Phaser.
 */
import { get as idbGet, set as idbSet } from 'idb-keyval';
import { SAVE_DEBOUNCE_MS } from '../tuning';
import { saveEnvFrom, systemClock, type SaveEnv } from './clock';
import { migrate, MIGRATIONS, runMigrations, SAVE_VERSION, type GameState } from './schema';
import type { Store } from './store';

export const SAVE_KEY = 'giraffe-time/save';
/** Where a save this version can't read is copied before anything can overwrite it. */
export const BACKUP_KEY = 'giraffe-time/save-backup';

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
      if (text === null) return undefined;
      try {
        return JSON.parse(text) as unknown;
      } catch {
        // Not JSON: hand back the text, so loading sees an unrecognized save (and backs it up).
        return text;
      }
    },
    async set(key, value) {
      if (!storage) throw new Error('localStorage unavailable');
      storage.setItem(key, JSON.stringify(value));
    },
  };
}

/** The `savedAt` stamp of a stored save (0 for saves written before stamps existed). */
function savedAtOf(value: unknown): number {
  if (typeof value !== 'object' || value === null) return 0;
  const at = (value as { savedAt?: unknown }).savedAt;
  return typeof at === 'number' && Number.isFinite(at) ? at : 0;
}

/**
 * Uses `primary` (IndexedDB), with `secondary` (localStorage) as a fallback.
 *
 * - Reads look in both and return the newer save (by `savedAt`), so a save that went to the
 *   fallback after one failed write is never shadowed by an older one in the primary.
 * - Writes go to the primary, or to the secondary when the primary throws.
 * - If a read of the primary throws, the primary may still hold the real save: this backend then
 *   writes only to the secondary for the rest of the session, so it can never overwrite it.
 * - A read throws only if both stores throw.
 */
export function createFallbackBackend(primary: StorageBackend, secondary: StorageBackend): StorageBackend {
  let primaryOff = false;
  return {
    async get(key) {
      const [p, s] = await Promise.allSettled([primary.get(key), secondary.get(key)]);
      if (p.status === 'rejected') primaryOff = true;
      if (p.status === 'rejected' && s.status === 'rejected') throw p.reason;
      const pv = p.status === 'fulfilled' ? p.value : undefined;
      const sv = s.status === 'fulfilled' ? s.value : undefined;
      if (pv === undefined) return sv;
      if (sv === undefined) return pv;
      return savedAtOf(sv) > savedAtOf(pv) ? sv : pv;
    },
    async set(key, value) {
      if (!primaryOff) {
        try {
          await primary.set(key, value);
          return;
        } catch {
          // fall through to secondary
        }
      }
      await secondary.set(key, value);
    },
  };
}

export function createDefaultBackend(): StorageBackend {
  return createFallbackBackend(createIdbBackend(), createLocalStorageBackend());
}

/**
 * What went wrong loading, if anything:
 * - `'unreadable'`: storage kept failing, so the real save may still be there. Don't autosave
 *   this session (`canSave` is false), or the fresh state would overwrite it.
 * - `'unrecognized'`: something is stored but this version can't read it (corrupt, or written by
 *   a newer version). It was copied to `BACKUP_KEY` first; if that copy failed, `canSave` is false.
 */
export type LoadProblem = 'unreadable' | 'unrecognized';

export interface LoadResult {
  state: GameState;
  problem: LoadProblem | null;
  /** False when saving could destroy a save we couldn't load: run without autosave. */
  canSave: boolean;
}

export interface LoadOptions {
  /** Extra read attempts after a failure (storage hiccups on wake-up are common). Default 2. */
  retries?: number;
  retryDelayMs?: number;
}

/**
 * Loads and migrates the save, and says whether it is safe to autosave over it. Never throws.
 * `env` is the load time + rng for need timers (default: the real clock).
 */
export async function loadSave(
  backend: StorageBackend = createDefaultBackend(),
  env: SaveEnv = saveEnvFrom(systemClock),
  options: LoadOptions = {},
): Promise<LoadResult> {
  const retries = options.retries ?? 2;
  const retryDelayMs = options.retryDelayMs ?? 150;
  const fresh = (problem: LoadProblem | null, canSave: boolean): LoadResult => ({
    state: migrate(undefined, MIGRATIONS, env),
    problem,
    canSave,
  });

  let raw: unknown;
  for (let attempt = 0; ; attempt += 1) {
    try {
      raw = await backend.get(SAVE_KEY);
      break;
    } catch {
      if (attempt >= retries) return fresh('unreadable', false);
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }
  if (raw === undefined) return fresh(null, true);

  try {
    if (runMigrations(raw, MIGRATIONS, SAVE_VERSION, env) !== null) {
      return { state: migrate(raw, MIGRATIONS, env), problem: null, canSave: true };
    }
  } catch {
    // a migration threw: treat as unrecognized below
  }
  try {
    await backend.set(BACKUP_KEY, raw);
  } catch {
    return fresh('unrecognized', false);
  }
  return fresh('unrecognized', true);
}

/** Loads the save; any failure yields the default state. See `loadSave` for whether to autosave. */
export async function loadState(
  backend: StorageBackend = createDefaultBackend(),
  env: SaveEnv = saveEnvFrom(systemClock),
): Promise<GameState> {
  return (await loadSave(backend, env, { retries: 0 })).state;
}

/** Writes the state, stamped with `savedAt` (wall-clock ms) so the newest copy wins on load. */
export async function saveState(
  state: GameState,
  backend: StorageBackend = createDefaultBackend(),
  now: number = Date.now(),
): Promise<void> {
  await backend.set(SAVE_KEY, { ...state, savedAt: now });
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

/** An autosave that never writes: used when `loadSave` says saving could destroy the real save. */
export function disabledAutosave(): Autosave {
  return { flush: () => Promise.resolve(), stop: () => Promise.resolve() };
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

// --- Grown-up corner (M10): the set-aside save, reset ------------------------------

/**
 * What is stored under `BACKUP_KEY` (a save `loadSave` set aside because it couldn't read it, or
 * the save a restore replaced):
 * - `'none'`: nothing set aside (or it was brought back and nothing replaced it).
 * - `'loadable'`: this version can open it now (e.g. the app was updated since it was set aside).
 * - `'newer'`: written by a newer version of the game; only that version (or later) can open it.
 * - `'damaged'`: something is there but it isn't a save any version can read.
 * - `'unreadable'`: storage failed while looking.
 */
export type BackupInfo =
  | { kind: 'none' }
  | { kind: 'loadable'; state: GameState; savedAt: number | null }
  | { kind: 'newer'; version: number; savedAt: number | null }
  | { kind: 'damaged' }
  | { kind: 'unreadable' };

/** Written over the backup once it has been brought back (with nothing worth keeping to swap in). */
interface BackupTombstone {
  cleared: true;
  savedAt: number;
}

function isTombstone(value: unknown): value is BackupTombstone {
  return typeof value === 'object' && value !== null && (value as { cleared?: unknown }).cleared === true;
}

/** Looks at the set-aside save (never throws, never writes). */
export async function readBackup(
  backend: StorageBackend = createDefaultBackend(),
  env: SaveEnv = saveEnvFrom(systemClock),
): Promise<BackupInfo> {
  let raw: unknown;
  try {
    raw = await backend.get(BACKUP_KEY);
  } catch {
    return { kind: 'unreadable' };
  }
  if (raw === undefined || raw === null || isTombstone(raw)) return { kind: 'none' };
  const stamp = savedAtOf(raw);
  const savedAt = stamp > 0 ? stamp : null;
  try {
    if (runMigrations(raw, MIGRATIONS, SAVE_VERSION, env) !== null) {
      return { kind: 'loadable', state: migrate(raw, MIGRATIONS, env), savedAt };
    }
  } catch {
    return { kind: 'damaged' };
  }
  const version = (raw as { version?: unknown }).version;
  if (typeof version === 'number' && Number.isInteger(version) && version > SAVE_VERSION) {
    return { kind: 'newer', version, savedAt };
  }
  return { kind: 'damaged' };
}

/** True when the game has progress worth setting aside (anything but an untouched fresh save). */
export function hasProgress(state: GameState): boolean {
  return state.giraffes.mommy.name !== null || state.giraffes.baby.name !== null;
}

/**
 * Replaces the save with `next`: stops `autosave` first (writing anything pending), so it can never
 * write the old state over `next` afterwards, then writes `next`. The caller reloads the game
 * right after, also when this rejects (the running scenes still show the old state, and autosave
 * has stopped; a failed write leaves the old save, already flushed, in place).
 */
export async function replaceSave(
  next: GameState,
  autosave: Autosave,
  backend: StorageBackend = createDefaultBackend(),
  now: number = Date.now(),
): Promise<void> {
  await autosave.stop();
  await saveState(next, backend, now);
}

/** Reset everything: a fresh save (names unpicked, nothing earned). Keeps the set-aside save. */
export async function resetSave(
  autosave: Autosave,
  backend: StorageBackend = createDefaultBackend(),
  env: SaveEnv = saveEnvFrom(systemClock),
): Promise<GameState> {
  const fresh = migrate(undefined, MIGRATIONS, env);
  await replaceSave(fresh, autosave, backend, env.now);
  return fresh;
}

/**
 * Brings the set-aside save back, if this version can open it. The current game trades places
 * with it (so the restore can be undone the same way); a current game without progress is not
 * worth keeping, so the backup is cleared instead. Returns the restored state, or null (nothing
 * loadable: nothing changes). Rejects if storage fails before the save was replaced.
 */
export async function restoreBackup(
  current: GameState,
  autosave: Autosave,
  backend: StorageBackend = createDefaultBackend(),
  env: SaveEnv = saveEnvFrom(systemClock),
): Promise<GameState | null> {
  const backup = await readBackup(backend, env);
  if (backup.kind !== 'loadable') return null;
  // Set the current game aside first: if that fails, nothing has changed yet.
  const setAside: unknown = hasProgress(current)
    ? { ...current, savedAt: env.now }
    : ({ cleared: true, savedAt: env.now } satisfies BackupTombstone);
  await backend.set(BACKUP_KEY, setAside);
  await replaceSave(backup.state, autosave, backend, env.now);
  return backup.state;
}
