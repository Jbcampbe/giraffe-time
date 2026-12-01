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
import {
  applyBandage,
  DEFAULT_BOOBOO_SPOT,
  expireBandages,
  forceBooBoo,
  markOintment,
  markWashed,
  rollBooBoo,
  type BooBooCause,
  type BooBooSpot,
} from './doctor';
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
import { forcePresent, holdOffPresents, metNeedsBetween, openPresent, recordMetNeeds } from './rewards';
import { rngFromSeed } from './rng';
import { createDefaultState, GIRAFFE_IDS, type GameState, type GiraffeId } from './schema';
import { needIntervalScale, stretchNeedTimer, type NeedPace, type PresentPace } from './settings';
import { clampCartX, nearestGroundSpot } from './world';

export type Action =
  /** Replace the whole state, e.g. after loading a save. */
  | { type: 'state/loaded'; state: GameState }
  | { type: 'settings/toggleMute' }
  | { type: 'settings/setMuted'; muted: boolean }
  | { type: 'settings/setMusicVolume'; volume: number }
  | { type: 'settings/setSfxVolume'; volume: number }
  /** Grown-up corner (M10): calmer animation (see src/motion.ts). */
  | { type: 'settings/setReduceMotion'; reduceMotion: boolean }
  /** Grown-up corner (M10): needs come at the normal pace or slower (NEED_SLOWER_SCALE). */
  | { type: 'settings/setNeedPace'; needPace: NeedPace }
  /** Grown-up corner (M10): whether risky moments can give boo-boos. */
  | { type: 'settings/setBooBoos'; booBoos: boolean }
  /** Grown-up corner (M10): presents come at the normal pace or more often (PRESENT_MORE_*). */
  | { type: 'settings/setPresents'; presents: PresentPace }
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
  /** A risky moment (tree-bark meal, slide trip): maybe a boo-boo, rolled from `seed` (see doctor.ts). */
  | { type: 'doctor/mishap'; id: GiraffeId; cause: BooBooCause; now: number; seed: number }
  /** A boo-boo right now at `spot` (dev/test hook; no chance, no cooldown). */
  | { type: 'doctor/force'; id: GiraffeId; spot: BooBooSpot; now: number }
  /** Starts the boo-boo cooldown now, as if one just happened (dev/test hook: no surprise boo-boos). */
  | { type: 'doctor/holdOff'; now: number }
  /** Treatment step 1 done: the brush washed the mark (only at the doctor). */
  | { type: 'doctor/washed'; id: GiraffeId }
  /** Treatment step 2 done: ointment squeezed on (only at the doctor). */
  | { type: 'doctor/ointment'; id: GiraffeId }
  /** Treatment step 3: the bandage goes on; the boo-boo is gone and 'hurt' is met. */
  | { type: 'doctor/bandage'; id: GiraffeId; now: number; seed: number }
  /**
   * Dress-up (M7): giraffe `id` puts `item` on from its rack at the shed. The item in that slot goes
   * back to its rack. Refused (no change) for a wrong-size item, an item that isn't on a rack, or a
   * giraffe away from the shed (see dressUp.ts).
   */
  | { type: 'dressUp/wear'; id: GiraffeId; item: ItemId }
  /** Dress-up (M7): giraffe `id` takes off the item in `slot`; it goes back to its rack (only at the shed). */
  | { type: 'dressUp/takeOff'; id: GiraffeId; slot: ClothingSlot }
  /** The player now owns `items` (they appear on the racks): rewards (M8), dev hooks. */
  | { type: 'clothes/unlock'; items: ItemId[] }
  /** Rewards (M8): the player opened the present; what's inside goes to the basket / racks (rewards.ts). */
  | { type: 'rewards/open' }
  /** A present right now, as if one was just earned (dev/test hook; no dice). */
  | { type: 'rewards/force'; now: number }
  /** The met-need count starts again, as if a present just came (dev/test hook: no surprise presents soon). */
  | { type: 'rewards/holdOff' };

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

/** Actions that can meet a need (and so count toward a surprise present, M8). */
type MeetsNeeds = Extract<Action, { type: 'needs/activityDone' | 'needs/tick' | 'bedtime/lightsOn' | 'doctor/bandage' }>;

function meetsNeeds(action: Action): action is MeetsNeeds {
  return (
    action.type === 'needs/activityDone' ||
    action.type === 'needs/tick' ||
    action.type === 'bedtime/lightsOn' ||
    action.type === 'doctor/bandage'
  );
}

/** Mixed into the action's seed so the present roll doesn't reuse the need timers' random numbers. */
const PRESENT_ROLL_SALT = 0x9e3779b9;

/**
 * Pure reducer: returns a new state (or the same object when nothing changed).
 * Every need an action meets is counted toward a surprise present (rewards.ts), rolled from the
 * action's seed.
 */
export function reduce(state: GameState, action: Action): GameState {
  const next = applyNeedPace(state, reduceAction(state, action), action);
  if (next === state || !meetsNeeds(action)) return next;
  const met = metNeedsBetween(state, next);
  return recordMetNeeds(next, met, action.now, rngFromSeed(action.seed ^ PRESENT_ROLL_SALT), next.settings.presents);
}

/**
 * "Needs come: slower" (M10 grown-up corner): a need timer the action just scheduled waits
 * NEED_SLOWER_SCALE times longer. Only actions that carry `now` schedule timers.
 */
function applyNeedPace(prev: GameState, next: GameState, action: Action): GameState {
  if (next === prev || action.type === 'state/loaded' || !('now' in action)) return next;
  const scale = needIntervalScale(next.settings);
  if (scale === 1) return next;
  let out = next;
  for (const id of GIRAFFE_IDS) {
    out = withNeeds(out, id, stretchNeedTimer(prev.giraffes[id].needs, out.giraffes[id].needs, action.now, scale));
  }
  return out;
}

function reduceAction(state: GameState, action: Action): GameState {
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
    case 'settings/setReduceMotion':
      if (state.settings.reduceMotion === action.reduceMotion) return state;
      return { ...state, settings: { ...state.settings, reduceMotion: action.reduceMotion } };
    case 'settings/setNeedPace':
      if (state.settings.needPace === action.needPace) return state;
      return { ...state, settings: { ...state.settings, needPace: action.needPace } };
    case 'settings/setBooBoos':
      if (state.settings.booBoos === action.booBoos) return state;
      return { ...state, settings: { ...state.settings, booBoos: action.booBoos } };
    case 'settings/setPresents':
      if (state.settings.presents === action.presents) return state;
      return { ...state, settings: { ...state.settings, presents: action.presents } };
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
      // Bandages come off after a while (M6), day or night.
      let next = tickNight(expireBandages(state, action.now), action.now, rng);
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
      if (action.kind === 'hurt') {
        // 'hurt' always comes with a mark that can be treated (M6).
        if (state.giraffes[action.id].doctor.booboo) return withNeeds(state, action.id, addHurt(current, action.now));
        return forceBooBoo(state, action.id, DEFAULT_BOOBOO_SPOT, action.now);
      }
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
    case 'doctor/mishap':
      // "Boo-boos: off" in the grown-up corner (M10): risky moments are just fun.
      if (!state.settings.booBoos) return state;
      return rollBooBoo(state, action.id, action.cause, action.now, rngFromSeed(action.seed));
    case 'doctor/force':
      return forceBooBoo(state, action.id, action.spot, action.now);
    case 'doctor/holdOff':
      return state.lastBooBooAt === action.now ? state : { ...state, lastBooBooAt: action.now };
    case 'doctor/washed':
      return markWashed(state, action.id);
    case 'doctor/ointment':
      return markOintment(state, action.id);
    case 'doctor/bandage':
      return applyBandage(state, action.id, action.now, rngFromSeed(action.seed));
    case 'dressUp/wear':
      return wearFromRack(state, action.id, action.item);
    case 'dressUp/takeOff':
      return takeOffToRack(state, action.id, action.slot);
    case 'clothes/unlock':
      return unlockClothes(state, action.items);
    case 'rewards/open':
      return openPresent(state);
    case 'rewards/force':
      return forcePresent(state, action.now);
    case 'rewards/holdOff':
      return holdOffPresents(state);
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
