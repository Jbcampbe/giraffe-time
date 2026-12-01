import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BACKUP_KEY,
  createFallbackBackend,
  loadSave,
  createLocalStorageBackend,
  loadState,
  SAVE_KEY,
  saveState,
  startAutosave,
  type StorageBackend,
} from '../../src/state/persistence';
import { EPOCH_ENV } from '../../src/state/clock';
import { createDefaultState } from '../../src/state/schema';
import { NEED_INTERVAL_MAX_MS, NEED_INTERVAL_MIN_MS } from '../../src/tuning';
import { createStore } from '../../src/state/store';

function memoryBackend(): StorageBackend & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: async (key) => data.get(key),
    set: async (key, value) => {
      data.set(key, structuredClone(value));
    },
  };
}

function failingBackend(): StorageBackend {
  return {
    get: () => Promise.reject(new Error('blocked')),
    set: () => Promise.reject(new Error('blocked')),
  };
}

function fakeLocalStorage(): Pick<Storage, 'getItem' | 'setItem'> & { items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (k) => items.get(k) ?? null,
    setItem: (k, v) => {
      items.set(k, v);
    },
  };
}

describe('loadState / saveState', () => {
  it('returns defaults when nothing is saved', async () => {
    expect(await loadState(memoryBackend(), EPOCH_ENV)).toEqual(createDefaultState());
  });

  it('round-trips through a backend', async () => {
    const backend = memoryBackend();
    const state = createDefaultState();
    state.settings.muted = true;
    await saveState(state, backend);
    expect(await loadState(backend)).toEqual(state);
  });

  it('returns defaults when the backend throws', async () => {
    expect(await loadState(failingBackend(), EPOCH_ENV)).toEqual(createDefaultState());
  });
});

describe('localStorage backend', () => {
  it('stores JSON under the save key', async () => {
    const storage = fakeLocalStorage();
    const backend = createLocalStorageBackend(storage);
    const state = createDefaultState();
    await saveState(state, backend, 1234);
    expect(JSON.parse(storage.items.get(SAVE_KEY)!)).toEqual({ ...state, savedAt: 1234 });
    expect(await loadState(backend)).toEqual(state);
  });

  it('treats corrupt JSON as no save', async () => {
    const storage = fakeLocalStorage();
    storage.setItem(SAVE_KEY, '{not json');
    expect(await loadState(createLocalStorageBackend(storage), EPOCH_ENV)).toEqual(createDefaultState());
  });
});

describe('fallback backend', () => {
  it('falls back to localStorage when IndexedDB fails', async () => {
    const storage = fakeLocalStorage();
    const backend = createFallbackBackend(failingBackend(), createLocalStorageBackend(storage));
    const state = createDefaultState();
    state.settings.muted = true;
    await saveState(state, backend);
    expect(storage.items.has(SAVE_KEY)).toBe(true);
    expect(await loadState(backend)).toEqual(state);
  });

  it('prefers the primary when it works', async () => {
    const primary = memoryBackend();
    const secondary = memoryBackend();
    const backend = createFallbackBackend(primary, secondary);
    await saveState(createDefaultState(), backend);
    expect(primary.data.has(SAVE_KEY)).toBe(true);
    expect(secondary.data.has(SAVE_KEY)).toBe(false);
  });

  it('reads the secondary when the primary has no save', async () => {
    const secondary = memoryBackend();
    const state = createDefaultState();
    state.giraffes.baby.name = 'Dot';
    await saveState(state, secondary);
    expect(await loadState(createFallbackBackend(memoryBackend(), secondary))).toEqual(state);
  });
});

describe('startAutosave', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('debounces saves after state changes', async () => {
    const backend = memoryBackend();
    const setSpy = vi.spyOn(backend, 'set');
    const store = createStore();
    startAutosave(store, { backend, delayMs: 100 });

    store.dispatch({ type: 'settings/toggleMute' });
    store.dispatch({ type: 'settings/toggleMute' });
    store.dispatch({ type: 'settings/toggleMute' });
    expect(setSpy).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(100);
    expect(setSpy).toHaveBeenCalledTimes(1);
    expect(backend.data.get(SAVE_KEY)).toMatchObject(store.getState());
    expect(store.getState().settings.muted).toBe(true);
  });

  it('flush writes immediately, and stop stops listening', async () => {
    const backend = memoryBackend();
    const setSpy = vi.spyOn(backend, 'set');
    const store = createStore();
    const autosave = startAutosave(store, { backend, delayMs: 10_000 });

    store.dispatch({ type: 'settings/toggleMute' });
    await autosave.flush();
    expect(setSpy).toHaveBeenCalledTimes(1);

    await autosave.stop();
    store.dispatch({ type: 'settings/toggleMute' });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(setSpy).toHaveBeenCalledTimes(1);
  });

  it('reports save errors without throwing', async () => {
    const onError = vi.fn();
    const store = createStore();
    startAutosave(store, { backend: failingBackend(), delayMs: 10, onError });
    store.dispatch({ type: 'settings/toggleMute' });
    await vi.advanceTimersByTimeAsync(10);
    expect(onError).toHaveBeenCalledTimes(1);
  });
});

describe('default backend in a non-browser environment', () => {
  it('loads defaults without IndexedDB or localStorage', async () => {
    expect(await loadState(undefined, EPOCH_ENV)).toEqual(createDefaultState());
  });

  it('starts fresh need timers from the real clock by default', async () => {
    const before = Date.now();
    const state = await loadState(memoryBackend());
    for (const g of Object.values(state.giraffes)) {
      expect(g.needs.active).toBeNull();
      expect(g.needs.nextNeedAt).toBeGreaterThanOrEqual(before + NEED_INTERVAL_MIN_MS);
      expect(g.needs.nextNeedAt).toBeLessThanOrEqual(Date.now() + NEED_INTERVAL_MAX_MS);
    }
  });
});

describe('save-loss guards', () => {
  it('loads the newer save when the fallback holds a newer copy than the primary', async () => {
    // One IndexedDB write failed, so the latest save went to localStorage; IndexedDB still has an old one.
    const primary = memoryBackend();
    const secondary = memoryBackend();
    const old = createDefaultState();
    old.giraffes.baby.name = 'Old';
    const newer = createDefaultState();
    newer.giraffes.baby.name = 'New';
    await saveState(old, primary, 1000);
    await saveState(newer, secondary, 2000);
    const loaded = await loadState(createFallbackBackend(primary, secondary), EPOCH_ENV);
    expect(loaded.giraffes.baby.name).toBe('New');
  });

  it('still prefers the primary when it is the newer copy', async () => {
    const primary = memoryBackend();
    const secondary = memoryBackend();
    const a = createDefaultState();
    a.giraffes.baby.name = 'Primary';
    const b = createDefaultState();
    b.giraffes.baby.name = 'Secondary';
    await saveState(b, secondary, 1000);
    await saveState(a, primary, 2000);
    expect((await loadState(createFallbackBackend(primary, secondary), EPOCH_ENV)).giraffes.baby.name).toBe(
      'Primary',
    );
  });

  it('after a failed primary read, never writes to the primary for the rest of the session', async () => {
    const real = createDefaultState();
    real.giraffes.baby.name = 'Real';
    const data = new Map<string, unknown>([[SAVE_KEY, { ...real, savedAt: 5 }]]);
    let failReads = true;
    const primary: StorageBackend = {
      get: async (key) => {
        if (failReads) throw new Error('hiccup');
        return data.get(key);
      },
      set: async (key, value) => {
        data.set(key, value);
      },
    };
    const secondary = memoryBackend();
    const backend = createFallbackBackend(primary, secondary);
    const result = await loadSave(backend, EPOCH_ENV, { retries: 0 });
    expect(result.state.giraffes.baby.name).not.toBe('Real');
    await saveState(result.state, backend, 10);
    // The real save in the primary is untouched; this session went to the fallback.
    expect((data.get(SAVE_KEY) as { giraffes: { baby: { name: string } } }).giraffes.baby.name).toBe('Real');
    expect(secondary.data.has(SAVE_KEY)).toBe(true);
    failReads = false;
  });

  it('does not allow saving when storage cannot be read at all, after retrying', async () => {
    const get = vi.fn(() => Promise.reject(new Error('blocked')));
    const result = await loadSave({ get, set: () => Promise.resolve() }, EPOCH_ENV, { retryDelayMs: 0 });
    expect(get).toHaveBeenCalledTimes(3);
    expect(result).toEqual({ state: createDefaultState(), problem: 'unreadable', canSave: false });
  });

  it('recovers when a retry succeeds', async () => {
    const state = createDefaultState();
    state.giraffes.mommy.name = 'Momo';
    let calls = 0;
    const backend: StorageBackend = {
      get: async () => {
        calls += 1;
        if (calls === 1) throw new Error('hiccup');
        return { ...state, savedAt: 1 };
      },
      set: async () => {},
    };
    const result = await loadSave(backend, EPOCH_ENV, { retryDelayMs: 0 });
    expect(result.problem).toBeNull();
    expect(result.canSave).toBe(true);
    expect(result.state.giraffes.mommy.name).toBe('Momo');
  });

  it('backs up a save it cannot recognize before allowing autosave', async () => {
    const backend = memoryBackend();
    const future = { version: 999, giraffes: {} };
    backend.data.set(SAVE_KEY, future);
    const result = await loadSave(backend, EPOCH_ENV);
    expect(result.problem).toBe('unrecognized');
    expect(result.canSave).toBe(true);
    expect(backend.data.get(BACKUP_KEY)).toEqual(future);
  });

  it('backs up corrupt localStorage text', async () => {
    const storage = fakeLocalStorage();
    storage.setItem(SAVE_KEY, '{not json');
    const result = await loadSave(createLocalStorageBackend(storage), EPOCH_ENV);
    expect(result.problem).toBe('unrecognized');
    expect(JSON.parse(storage.items.get(BACKUP_KEY)!)).toBe('{not json');
  });

  it('does not allow saving when the backup of an unrecognized save fails', async () => {
    const backend: StorageBackend = {
      get: async () => ({ version: 999 }),
      set: () => Promise.reject(new Error('full')),
    };
    const result = await loadSave(backend, EPOCH_ENV);
    expect(result).toMatchObject({ problem: 'unrecognized', canSave: false });
  });

  it('a missing save is not a problem', async () => {
    expect(await loadSave(memoryBackend(), EPOCH_ENV)).toEqual({
      state: createDefaultState(),
      problem: null,
      canSave: true,
    });
  });
});
