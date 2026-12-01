/**
 * The single GameState plus a tiny typed dispatch/subscribe store. Pure TypeScript, no Phaser.
 * Scenes read state with getState()/subscribe() and change it only via dispatch().
 */
import { createDefaultState, type GameState, type GiraffeId } from './schema';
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
  | { type: 'cart/move'; x: number };

export type Listener = (state: GameState, prev: GameState, action: Action) => void;

export interface Store {
  getState(): GameState;
  dispatch(action: Action): void;
  /** Called after every state change. Returns an unsubscribe function. */
  subscribe(listener: Listener): () => void;
}

const clamp01 = (v: number): number => (Number.isNaN(v) ? 0 : Math.min(1, Math.max(0, v)));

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
