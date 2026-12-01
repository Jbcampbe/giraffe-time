import { afterEach, describe, expect, it, vi } from 'vitest';

const idb = new Map<string, unknown>();
vi.mock('idb-keyval', () => ({
  get: vi.fn(async (key: string) => idb.get(key)),
  set: vi.fn(async (key: string, value: unknown) => {
    idb.set(key, value);
  }),
}));

const { createIdbBackend, loadState, saveState, SAVE_KEY } = await import('../../src/state/persistence');
const { createDefaultState } = await import('../../src/state/schema');

describe('IndexedDB backend (idb-keyval mocked)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    idb.clear();
  });

  it('saves and loads through idb-keyval when IndexedDB exists', async () => {
    vi.stubGlobal('indexedDB', {});
    const backend = createIdbBackend();
    const state = createDefaultState();
    state.settings.muted = true;
    await saveState(state, backend, 1234);
    expect(idb.get(SAVE_KEY)).toEqual({ ...state, savedAt: 1234 });
    expect(await loadState(backend)).toEqual(state);
  });

  it('rejects when IndexedDB is unavailable, so the fallback can take over', async () => {
    vi.stubGlobal('indexedDB', undefined);
    await expect(createIdbBackend().get(SAVE_KEY)).rejects.toThrow('IndexedDB unavailable');
  });
});
