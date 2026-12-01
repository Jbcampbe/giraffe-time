/**
 * The single GameState plus a tiny typed dispatch/subscribe store. Pure TypeScript, no Phaser.
 * Scenes read state with getState()/subscribe() and change it only via dispatch().
 */
import { createDefaultState, type GameState, type GiraffeId } from './schema';

export type Action =
  /** Replace the whole state, e.g. after loading a save. */
  | { type: 'state/loaded'; state: GameState }
  | { type: 'settings/toggleMute' }
  | { type: 'settings/setMuted'; muted: boolean }
  | { type: 'settings/setMusicVolume'; volume: number }
  | { type: 'settings/setSfxVolume'; volume: number }
  | { type: 'giraffe/rename'; id: GiraffeId; name: string | null };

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
