/**
 * The single GameState plus a tiny typed dispatch/subscribe store. Pure TypeScript, no Phaser.
 * Scenes read state with getState()/subscribe() and change it only via dispatch().
 *
 * `reduce` is pure and deterministic: actions that need time or randomness carry `now`
 * (wall-clock ms) and `seed` (turned into an Rng with rngFromSeed). Build those actions with the
 * creators in needsActions.ts, which read them from a Clock (see clock.ts).
 *
 * The store API (getState/dispatch/subscribe, `reduce`) is locked after M2; milestones add
 * actions, they don't change existing ones.
 *
 * Adding an action: add it to the union, handle it in `reduce` (the exhaustiveness check fails
 * the build otherwise), and unit-test it in tests/unit/store.test.ts.
 */
import { markRinsed, redressFromPile, undressToPile } from './bath';
import { startNight, switchLightsOn, tickNight } from './bedtime';
import type { ClothingSlot, ItemId } from './clothes';
import { takeOffToRack, unlockClothes, wearFromRack } from './dressUp';
import {
  ACTIVITY_RESOLVES,
  addHurt,
  ALLOWED_NEEDS,
  resolveNeed,
  tickNeeds,
  type Activity,
  type NeedKind,
  type NeedsState,
} from './needs';
import { rngFromSeed } from './rng';
import { createDefaultState, GIRAFFE_IDS, type GameState, type GiraffeId } from './schema';
import { clampCartX, nearestGroundSpot } from './world';

export type Action =
  /** Replace the whole state, e.g. after loading a save. */
  | { type: 'state/loaded'; state: GameState }
  | { type: 'settings/toggleMute' }
  | { type: 'settings/setMuted'; muted: boolean }
  | { type: 'settings/setMusicVolume'; volume: number }
  | { type: 'settings/setSfxVolume'; volume: number }
  | { type: 'giraffe/rename'; id: GiraffeId; name: string | null }
  /** The giraffe now stands at (x, y) on the ground (snapped onto the ground band); leaves the cart. */
  | { type: 'giraffe/place'; id: GiraffeId; x: number; y: number }
  /** The giraffe climbs into its cart seat. */
  | { type: 'giraffe/enterCart'; id: GiraffeId }
  /** The cart was pulled to x (clamped to the world); riders come along. */
  | { type: 'cart/move'; x: number }
  /**
   * Advance every giraffe's needs to `now`; only ALLOWED_NEEDS can appear. Dispatched ~1/s.
   * At night (M4) it brings dawn once the night is over, and no new needs appear while it is dark.
   */
  | { type: 'needs/tick'; now: number; seed: number }
  /**
   * The giraffe did an activity (ate, bathed, ...). Clears its need if the activity resolves it;
   * otherwise nothing changes (feeding a full giraffe is still fun, it just isn't a met need).
   */
  | { type: 'needs/activityDone'; id: GiraffeId; activity: Activity; now: number; seed: number }
  /** Shows `kind` right away, replacing any current need (dev/test hook; 'hurt' = a boo-boo). */
  | { type: 'needs/force'; id: GiraffeId; kind: NeedKind; now: number }
  /** Bath step 1: take the item in `slot` off and lay it on the giraffe's pile (only at the pond). */
  | { type: 'bath/undress'; id: GiraffeId; slot: ClothingSlot }
  /** Bath step 3 done: the giraffe is rinsed, so its pile may go back on (only at the pond). */
  | { type: 'bath/rinsed'; id: GiraffeId }
  /** Bath step 4: put `item` from the giraffe's pile back on (after rinsing, right size only). */
  | { type: 'bath/redress'; id: GiraffeId; item: ItemId }
  /** Bedtime: the barn switch turns the lights off; whoever is in the barn sleeps (see bedtime.ts). */
  | { type: 'bedtime/lightsOff'; now: number }
  /** Bedtime: the switch turns the lights back on early (dawn: sleepers' 'sleepy' is met). */
  | { type: 'bedtime/lightsOn'; now: number; seed: number }
  /**
   * Dress-up (M7): giraffe `id` puts `item` on from its rack at the shed. The item in that slot goes
   * back to its rack. Refused (no change) for a wrong-size item, an item that isn't on a rack, or a
   * giraffe away from the shed (see dressUp.ts).
   */
  | { type: 'dressUp/wear'; id: GiraffeId; item: ItemId }
  /** Dress-up (M7): giraffe `id` takes off the item in `slot`; it goes back to its rack (only at the shed). */
  | { type: 'dressUp/takeOff'; id: GiraffeId; slot: ClothingSlot }
  /** The player now owns `items` (they appear on the racks): rewards (M8), dev hooks. */
  | { type: 'clothes/unlock'; items: ItemId[] };

export type Listener = (state: GameState, prev: GameState, action: Action) => void;

export interface Store {
  getState(): GameState;
  dispatch(action: Action): void;
  /** Called after every state change. Returns an unsubscribe function. */
  subscribe(listener: Listener): () => void;
}

const clamp01 = (v: number): number => (Number.isNaN(v) ? 0 : Math.min(1, Math.max(0, v)));

/** Replaces one giraffe's needs, keeping the same state object when nothing changed. */
function withNeeds(state: GameState, id: GiraffeId, needs: NeedsState): GameState {
  const g = state.giraffes[id];
  if (g.needs === needs) return state;
  return { ...state, giraffes: { ...state.giraffes, [id]: { ...g, needs } } };
}

/** Replaces one giraffe's state, keeping the same state object when nothing changed. */
function withGiraffe(state: GameState, id: GiraffeId, g: GameState['giraffes'][GiraffeId]): GameState {
  if (state.giraffes[id] === g) return state;
  return { ...state, giraffes: { ...state.giraffes, [id]: g } };
}

/** Pure reducer: returns a new state (or the same object when nothing changed). */
export function reduce(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'state/loaded':
      return action.state;
    case 'settings/toggleMute':
      return { ...state, settings: { ...state.settings, muted: !state.settings.muted } };
    case 'settings/setMuted':
      if (state.settings.muted === action.muted) return state;
      return { ...state, settings: { ...state.settings, muted: action.muted } };
    case 'settings/setMusicVolume':
      return { ...state, settings: { ...state.settings, musicVolume: clamp01(action.volume) } };
    case 'settings/setSfxVolume':
      return { ...state, settings: { ...state.settings, sfxVolume: clamp01(action.volume) } };
    case 'giraffe/rename': {
      const name = action.name?.trim() || null;
      return {
        ...state,
        giraffes: { ...state.giraffes, [action.id]: { ...state.giraffes[action.id], name } },
      };
    }
    case 'giraffe/place': {
      const position = nearestGroundSpot({ x: action.x, y: action.y });
      const g = state.giraffes[action.id];
      if (!g.inCart && g.position.x === position.x && g.position.y === position.y) return state;
      return {
        ...state,
        giraffes: { ...state.giraffes, [action.id]: { ...g, position, inCart: false } },
      };
    }
    case 'giraffe/enterCart': {
      const g = state.giraffes[action.id];
      if (g.inCart) return state;
      return { ...state, giraffes: { ...state.giraffes, [action.id]: { ...g, inCart: true } } };
    }
    case 'cart/move': {
      const x = clampCartX(action.x);
      if (x === state.cart.x) return state;
      return { ...state, cart: { ...state.cart, x } };
    }
    case 'needs/tick': {
      const rng = rngFromSeed(action.seed);
      let next = tickNight(state, action.now, rng);
      if (next.night) return next; // needs wait until morning
      for (const id of GIRAFFE_IDS) {
        next = withNeeds(next, id, tickNeeds(next.giraffes[id].needs, action.now, rng, { allowed: ALLOWED_NEEDS }));
      }
      return next;
    }
    case 'needs/activityDone': {
      const kind = ACTIVITY_RESOLVES[action.activity];
      const { state: needs } = resolveNeed(state.giraffes[action.id].needs, kind, action.now, rngFromSeed(action.seed));
      return withNeeds(state, action.id, needs);
    }
    case 'needs/force': {
      const current = state.giraffes[action.id].needs;
      if (action.kind === 'hurt') return withNeeds(state, action.id, addHurt(current, action.now));
      if (current.active === action.kind) return state;
      return withNeeds(state, action.id, { ...current, active: action.kind, activeSince: action.now });
    }
    case 'bath/undress':
      return withGiraffe(state, action.id, undressToPile(state.giraffes[action.id], action.slot));
    case 'bath/rinsed':
      return withGiraffe(state, action.id, markRinsed(state.giraffes[action.id]));
    case 'bath/redress':
      return withGiraffe(state, action.id, redressFromPile(state.giraffes[action.id], action.id, action.item));
    case 'bedtime/lightsOff':
      return startNight(state, action.now);
    case 'bedtime/lightsOn':
      return switchLightsOn(state, action.now, rngFromSeed(action.seed));
    case 'dressUp/wear':
      return wearFromRack(state, action.id, action.item);
    case 'dressUp/takeOff':
      return takeOffToRack(state, action.id, action.slot);
    case 'clothes/unlock':
      return unlockClothes(state, action.items);
    default: {
      // Exhaustiveness check: a new Action without a case is a type error here.
      const exhaustive: never = action;
      void exhaustive;
      return state;
    }
  }
}

export function createStore(initial: GameState = createDefaultState()): Store {
  let state = initial;
  const listeners = new Set<Listener>();

  return {
    getState: () => state,
    dispatch(action) {
      const prev = state;
      const next = reduce(prev, action);
      if (next === prev) return;
      state = next;
      for (const listener of [...listeners]) listener(state, prev, action);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
