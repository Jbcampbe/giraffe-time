import { describe, expect, it, vi } from 'vitest';
import { createDefaultState } from '../../src/state/schema';
import { createStore, reduce } from '../../src/state/store';
import { CART_MAX_X, CART_MIN_X, GROUND_MAX_Y, GROUND_MIN_Y, WORLD_EDGE_MARGIN } from '../../src/tuning';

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

  it('places a giraffe on the ground, snapping sky drops down, and takes it out of the cart', () => {
    let s = reduce(createDefaultState(), { type: 'giraffe/enterCart', id: 'mommy' });
    expect(s.giraffes.mommy.inCart).toBe(true);
    s = reduce(s, { type: 'giraffe/place', id: 'mommy', x: 2500, y: 100 });
    expect(s.giraffes.mommy).toMatchObject({ inCart: false, position: { x: 2500, y: GROUND_MIN_Y } });
    s = reduce(s, { type: 'giraffe/place', id: 'mommy', x: -50, y: 5000 });
    expect(s.giraffes.mommy.position).toEqual({ x: WORLD_EDGE_MARGIN, y: GROUND_MAX_Y });
    expect(s.giraffes.baby).toEqual(createDefaultState().giraffes.baby);
  });

  it('returns the same state for no-op cart and placement actions', () => {
    const s = reduce(createDefaultState(), { type: 'giraffe/enterCart', id: 'baby' });
    expect(reduce(s, { type: 'giraffe/enterCart', id: 'baby' })).toBe(s);
    expect(reduce(s, { type: 'cart/move', x: s.cart.x })).toBe(s);
    const { x, y } = s.giraffes.mommy.position;
    expect(reduce(s, { type: 'giraffe/place', id: 'mommy', x, y })).toBe(s);
  });

  it('moves the cart within the world, keeping riders in it', () => {
    let s = reduce(createDefaultState(), { type: 'giraffe/enterCart', id: 'baby' });
    s = reduce(s, { type: 'cart/move', x: 4000 });
    expect(s.cart.x).toBe(4000);
    expect(s.giraffes.baby.inCart).toBe(true);
    expect(reduce(s, { type: 'cart/move', x: 1e9 }).cart.x).toBe(CART_MAX_X);
    expect(reduce(s, { type: 'cart/move', x: Number.NaN }).cart.x).toBe(CART_MIN_X);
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
