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
  /** Advance every giraffe's needs to `now`; only ALLOWED_NEEDS can appear. Dispatched ~1/s. */
  | { type: 'needs/tick'; now: number; seed: number }
  /**
   * The giraffe did an activity (ate, bathed, ...). Clears its need if the activity resolves it;
   * otherwise nothing changes (feeding a full giraffe is still fun, it just isn't a met need).
   */
  | { type: 'needs/activityDone'; id: GiraffeId; activity: Activity; now: number; seed: number }
  /** Shows `kind` right away, replacing any current need (dev/test hook; 'hurt' = a boo-boo). */
  | { type: 'needs/force'; id: GiraffeId; kind: NeedKind; now: number };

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
      let next = state;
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
