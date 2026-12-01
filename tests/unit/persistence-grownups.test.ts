import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BACKUP_KEY,
  createFallbackBackend,
  createLocalStorageBackend,
  hasProgress,
  loadSave,
  readBackup,
  replaceSave,
  resetSave,
  restoreBackup,
  SAVE_KEY,
  saveState,
  startAutosave,
  type StorageBackend,
} from '../../src/state/persistence';
import { EPOCH_ENV, type SaveEnv } from '../../src/state/clock';
import { createDefaultState, SAVE_VERSION, type GameState } from '../../src/state/schema';
import { createStore } from '../../src/state/store';

function memoryBackend(): StorageBackend & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async (key) => structuredClone(data.get(key)),
    set: async (key, value) => {
      data.set(key, structuredClone(value));
    },
  };
}

function fakeLocalStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const items = new Map<string, string>();
  return { getItem: (k) => items.get(k) ?? null, setItem: (k, v) => void items.set(k, v) };
}

const env = (now: number): SaveEnv => ({ now, rng: () => 0.5 });

function named(mommy: string, baby: string): GameState {
  const s = createDefaultState();
  s.giraffes.mommy.name = mommy;
  s.giraffes.baby.name = baby;
  return s;
}

describe('readBackup', () => {
  it('nothing set aside', async () => {
    expect(await readBackup(memoryBackend(), EPOCH_ENV)).toEqual({ kind: 'none' });
  });

  it('a save this version can open (with its savedAt)', async () => {
    const backend = memoryBackend();
    backend.data.set(BACKUP_KEY, { ...named('Rosie', 'Dot'), savedAt: 1234 });
    const info = await readBackup(backend, EPOCH_ENV);
    expect(info.kind).toBe('loadable');
    if (info.kind !== 'loadable') return;
    expect(info.savedAt).toBe(1234);
    expect(info.state.giraffes.mommy.name).toBe('Rosie');
    expect(info.state.version).toBe(SAVE_VERSION);
  });

  it('an older save is migrated (loadable)', async () => {
    const backend = memoryBackend();
    backend.data.set(BACKUP_KEY, { version: 1, giraffes: { mommy: { name: 'Old' } } });
    const info = await readBackup(backend, EPOCH_ENV);
    expect(info.kind).toBe('loadable');
  });

  it('a save from a newer version is there but not openable', async () => {
    const backend = memoryBackend();
    backend.data.set(BACKUP_KEY, { version: SAVE_VERSION + 3, savedAt: 99 });
    expect(await readBackup(backend, EPOCH_ENV)).toEqual({ kind: 'newer', version: SAVE_VERSION + 3, savedAt: 99 });
  });

  it('corrupt text or a junk object is damaged', async () => {
    const backend = memoryBackend();
    backend.data.set(BACKUP_KEY, '{not json');
    expect(await readBackup(backend, EPOCH_ENV)).toEqual({ kind: 'damaged' });
    backend.data.set(BACKUP_KEY, { version: 'x' });
    expect(await readBackup(backend, EPOCH_ENV)).toEqual({ kind: 'damaged' });
  });

  it('storage failing reads as unreadable', async () => {
    const backend: StorageBackend = { get: () => Promise.reject(new Error('x')), set: async () => {} };
    expect(await readBackup(backend, EPOCH_ENV)).toEqual({ kind: 'unreadable' });
  });

  it('sees the backup loadSave set aside, through the localStorage + fallback backends', async () => {
    const storage = fakeLocalStorage();
    const secondary = createLocalStorageBackend(storage);
    const failingPrimary: StorageBackend = { get: () => Promise.reject(new Error('x')), set: () => Promise.reject(new Error('x')) };
    const backend = createFallbackBackend(failingPrimary, secondary);
    await secondary.set(SAVE_KEY, { version: SAVE_VERSION + 1, savedAt: 5 });
    const loaded = await loadSave(backend, EPOCH_ENV, { retries: 0 });
    expect(loaded.problem).toBe('unrecognized');
    expect(await readBackup(backend, EPOCH_ENV)).toEqual({ kind: 'newer', version: SAVE_VERSION + 1, savedAt: 5 });
  });
});

describe('reset and replace', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('resetSave writes a fresh save and autosave can no longer write the old game back', async () => {
    const backend = memoryBackend();
    const store = createStore(named('Rosie', 'Dot'));
    const autosave = startAutosave(store, { backend, delayMs: 100 });
    store.dispatch({ type: 'settings/toggleMute' }); // a pending autosave of the old game

    const fresh = await resetSave(autosave, backend, env(5_000));
    expect(fresh.giraffes.mommy.name).toBeNull();
    expect(backend.data.get(SAVE_KEY)).toMatchObject({ giraffes: { mommy: { name: null } }, savedAt: 5_000 });

    // The old game keeps changing until the reload: none of it is written.
    store.dispatch({ type: 'settings/toggleMute' });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(backend.data.get(SAVE_KEY)).toMatchObject({ giraffes: { mommy: { name: null } } });
    // And a fresh load gives the name picker's fresh game.
    expect((await loadSave(backend, EPOCH_ENV)).state.giraffes.baby.name).toBeNull();
  });

  it('resetSave keeps the set-aside save', async () => {
    const backend = memoryBackend();
    backend.data.set(BACKUP_KEY, { version: SAVE_VERSION + 1 });
    await resetSave(startAutosave(createStore(), { backend }), backend, env(1));
    expect(backend.data.get(BACKUP_KEY)).toEqual({ version: SAVE_VERSION + 1 });
  });

  it('a fresh reset follows the device reduce-motion preference', async () => {
    const backend = memoryBackend();
    const fresh = await resetSave(startAutosave(createStore(), { backend }), backend, { ...env(1), prefersReducedMotion: true });
    expect(fresh.settings.reduceMotion).toBe(true);
  });

  it('replaceSave rejects when the write fails (after autosave flushed the old game)', async () => {
    const data = new Map<string, unknown>();
    let fail = false;
    const backend: StorageBackend = {
      get: async (k) => data.get(k),
      set: async (k, v) => {
        if (fail) throw new Error('full');
        data.set(k, structuredClone(v));
      },
    };
    const store = createStore(named('A', 'B'));
    const autosave = startAutosave(store, { backend, delayMs: 100 });
    store.dispatch({ type: 'settings/toggleMute' });
    const flushed = autosave.flush();
    await flushed;
    fail = true;
    await expect(replaceSave(createDefaultState(), autosave, backend, 1)).rejects.toThrow('full');
    expect(data.get(SAVE_KEY)).toMatchObject({ giraffes: { mommy: { name: 'A' } }, settings: { muted: true } });
  });
});

describe('restoreBackup', () => {
  it('brings a loadable backup back and sets the current game aside in its place', async () => {
    const backend = memoryBackend();
    backend.data.set(BACKUP_KEY, { ...named('Old', 'Timer'), savedAt: 10 });
    const current = named('New', 'Kid');
    await saveState(current, backend, 20);
    const store = createStore(current);
    const autosave = startAutosave(store, { backend, delayMs: 10_000 });

    const restored = await restoreBackup(current, autosave, backend, env(30));
    expect(restored?.giraffes.mommy.name).toBe('Old');
    expect(backend.data.get(SAVE_KEY)).toMatchObject({ giraffes: { mommy: { name: 'Old' } }, savedAt: 30 });
    expect(backend.data.get(BACKUP_KEY)).toMatchObject({ giraffes: { mommy: { name: 'New' } }, savedAt: 30 });
    // Swapping back works the same way.
    const info = await readBackup(backend, EPOCH_ENV);
    expect(info.kind === 'loadable' && info.state.giraffes.mommy.name).toBe('New');
  });

  it('clears the backup when the current game has no progress', async () => {
    const backend = memoryBackend();
    backend.data.set(BACKUP_KEY, named('Old', 'Timer'));
    const current = createDefaultState();
    expect(hasProgress(current)).toBe(false);
    await restoreBackup(current, startAutosave(createStore(current), { backend }), backend, env(30));
    expect((await loadSave(backend, EPOCH_ENV)).state.giraffes.mommy.name).toBe('Old');
    expect(await readBackup(backend, EPOCH_ENV)).toEqual({ kind: 'none' });
  });

  it('the cleared marker wins over an older backup left in the other store', async () => {
    const primary = memoryBackend();
    const secondary = memoryBackend();
    secondary.data.set(BACKUP_KEY, { ...named('Stale', 'Copy'), savedAt: 5 });
    primary.data.set(BACKUP_KEY, { ...named('Old', 'Timer'), savedAt: 10 });
    const backend = createFallbackBackend(primary, secondary);
    await restoreBackup(createDefaultState(), startAutosave(createStore(), { backend }), backend, env(30));
    expect(await readBackup(backend, EPOCH_ENV)).toEqual({ kind: 'none' });
  });

  it('does nothing for a backup this version cannot open', async () => {
    for (const raw of [{ version: SAVE_VERSION + 1 }, 'junk', undefined]) {
      const backend = memoryBackend();
      if (raw !== undefined) backend.data.set(BACKUP_KEY, raw);
      const current = named('Keep', 'Me');
      await saveState(current, backend, 1);
      const before = structuredClone(backend.data);
      expect(await restoreBackup(current, startAutosave(createStore(current), { backend }), backend, env(2))).toBeNull();
      expect(backend.data).toEqual(before);
    }
  });
});
