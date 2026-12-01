import { describe, expect, it, vi } from 'vitest';
import { createDefaultState } from '../../src/state/schema';
import { createStore, reduce } from '../../src/state/store';

describe('reduce', () => {
  it('toggles mute without mutating the previous state', () => {
    const before = createDefaultState();
    const after = reduce(before, { type: 'settings/toggleMute' });
    expect(after.settings.muted).toBe(true);
    expect(before.settings.muted).toBe(false);
    expect(reduce(after, { type: 'settings/toggleMute' }).settings.muted).toBe(false);
  });

  it('returns the same object when setMuted does not change anything', () => {
    const state = createDefaultState();
    expect(reduce(state, { type: 'settings/setMuted', muted: false })).toBe(state);
  });

  it('clamps volumes to 0..1', () => {
    const s = createDefaultState();
    expect(reduce(s, { type: 'settings/setMusicVolume', volume: 2 }).settings.musicVolume).toBe(1);
    expect(reduce(s, { type: 'settings/setSfxVolume', volume: -1 }).settings.sfxVolume).toBe(0);
  });

  it('renames a giraffe, trimming and treating blank as unnamed', () => {
    let s = reduce(createDefaultState(), { type: 'giraffe/rename', id: 'baby', name: '  Dot ' });
    expect(s.giraffes.baby.name).toBe('Dot');
    expect(s.giraffes.mommy.name).toBeNull();
    s = reduce(s, { type: 'giraffe/rename', id: 'baby', name: '   ' });
    expect(s.giraffes.baby.name).toBeNull();
  });

  it('replaces the whole state on state/loaded', () => {
    const loaded = createDefaultState();
    loaded.settings.muted = true;
    expect(reduce(createDefaultState(), { type: 'state/loaded', state: loaded })).toBe(loaded);
  });
});

describe('createStore', () => {
  it('starts from the defaults', () => {
    expect(createStore().getState()).toEqual(createDefaultState());
  });

  it('notifies subscribers with state, prev and action, and supports unsubscribe', () => {
    const store = createStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    const prev = store.getState();
    store.dispatch({ type: 'settings/toggleMute' });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(store.getState(), prev, { type: 'settings/toggleMute' });

    unsubscribe();
    store.dispatch({ type: 'settings/toggleMute' });
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('does not notify when an action changes nothing', () => {
    const store = createStore();
    const listener = vi.fn();
    store.subscribe(listener);
    store.dispatch({ type: 'settings/setMuted', muted: false });
    expect(listener).not.toHaveBeenCalled();
  });
});
