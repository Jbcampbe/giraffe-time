import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createFallbackBackend,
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
    await saveState(state, backend);
    expect(JSON.parse(storage.items.get(SAVE_KEY)!)).toEqual(state);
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
    expect(backend.data.get(SAVE_KEY)).toEqual(store.getState());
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
