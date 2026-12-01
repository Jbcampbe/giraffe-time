/**
 * Rewards (M8), pure logic: counting met needs, the surprise-present roll, the fixed unlock order
 * and opening a present. No Phaser (the Rewards scene renders this and dispatches actions).
 *
 * Present roll (build plan §1, PRESENT_* in tuning.ts), read as:
 *   - every met need counts (any giraffe, any activity: feeding, bath, dawn, play, the bandage);
 *   - met needs 1..PRESENT_MIN_MET_NEEDS (5) never give a present;
 *   - each later one (6th, 7th, ...) gives one with PRESENT_CHANCE (30%);
 *   - the PRESENT_GUARANTEED_BY-th (10th) always does;
 *   - the count starts again from 0 after each present.
 *   While a present is waiting to be opened (`pending`), met needs don't count, so presents never
 *   pile up. The roll comes from the action's seed (`recordMetNeeds`), so it is deterministic.
 *
 * What is inside is decided when the box is opened (`presentContents`): the first entry of
 * UNLOCK_ORDER the player doesn't fully own yet. So unlock progress *is* the inventory (saved
 * already), and a save from before M8 picks up where its inventory is. Once everything is owned,
 * a present holds confetti (a shower of confetti and sparkles, nothing to keep).
 *
 * Saved: `state.rewards = { metNeeds, pending }` (SAVE_VERSION 7). A present earned but not opened
 * survives a reload and is delivered again.
 */
import { PRESENT_GUARANTEED_BY } from '../tuning';
import { isAtBath } from './bath';
import { CLOTHES_UNLOCK_ORDER, normalizeClothes, type ItemId } from './clothes';
import { isAtDoctor } from './doctor';
import { normalizeFoods, type FoodId } from './foods';
import type { Rng } from './needs';
import type { GameState, GiraffeId, Inventory } from './schema';
import { presentRule, type PresentPace } from './settings';

/** What a present holds: a new food, a mommy + baby clothes pair, or (all earned) confetti. */
export type Reward =
  | { kind: 'food'; food: FoodId }
  | { kind: 'clothes'; items: readonly ItemId[] }
  | { kind: 'confetti' };

const food = (f: FoodId): Reward => ({ kind: 'food', food: f });
const clothes = (i: number): Reward => ({ kind: 'clothes', items: CLOTHES_UNLOCK_ORDER[i]! });

/**
 * The single fixed unlock order (build plan §1: banana → watermelon → acacia flowers, and
 * dresses → shirts → flower hat → shoes → necklaces → bead hat). The two lists are interleaved,
 * food first, so the basket and the racks both grow early on; once the foods run out the rest of
 * the clothes follow in their own order.
 */
export const UNLOCK_ORDER: readonly Reward[] = [
  food('banana'),
  clothes(0), // dresses
  food('watermelon'),
  clothes(1), // shirts
  food('acacia'),
  clothes(2), // flower hats
  clothes(3), // shoes
  clothes(4), // necklaces
  clothes(5), // bead hats
];

export const CONFETTI: Reward = { kind: 'confetti' };

/** A present earned but not opened yet. */
export interface PendingPresent {
  /** When it was earned (wall-clock ms). */
  earnedAt: number;
}

/** Saved rewards progress (the unlocks themselves are the inventory). */
export interface RewardsState {
  /** Met needs since the last present (or since the start). */
  metNeeds: number;
  /** The present waiting to be delivered and opened, or null. */
  pending: PendingPresent | null;
}

export function createRewardsState(): RewardsState {
  return { metNeeds: 0, pending: null };
}

/** True when the inventory already has everything `reward` gives. */
export function isRewardOwned(reward: Reward, inventory: Pick<Inventory, 'foods' | 'clothes'>): boolean {
  switch (reward.kind) {
    case 'food':
      return inventory.foods.includes(reward.food);
    case 'clothes':
      return reward.items.every((item) => inventory.clothes.includes(item));
    case 'confetti':
      return false;
  }
}

/** The next unlock (first in UNLOCK_ORDER not owned yet), or confetti once everything is earned. */
export function nextReward(inventory: Pick<Inventory, 'foods' | 'clothes'>): Reward {
  return UNLOCK_ORDER.find((r) => !isRewardOwned(r, inventory)) ?? CONFETTI;
}

/** How many unlocks are fully owned (progress, 0..UNLOCK_ORDER.length). */
export function unlockedCount(inventory: Pick<Inventory, 'foods' | 'clothes'>): number {
  return UNLOCK_ORDER.filter((r) => isRewardOwned(r, inventory)).length;
}

/** What the pending present holds, or null if there is none. */
export function presentContents(state: Pick<GameState, 'rewards' | 'inventory'>): Reward | null {
  return state.rewards.pending ? nextReward(state.inventory) : null;
}

/**
 * Chance that the `n`-th met need since the last present gives a present:
 * 0 up to PRESENT_MIN_MET_NEEDS, then PRESENT_CHANCE, and 1 from PRESENT_GUARANTEED_BY on.
 * `pace` 'more' (the grown-up corner, M10) uses PRESENT_MORE_* instead (settings.ts).
 */
export function presentChance(n: number, pace: PresentPace = 'normal'): number {
  const rule = presentRule(pace);
  if (n >= rule.guaranteedBy) return 1;
  if (n <= rule.minMetNeeds) return 0;
  return rule.chance;
}

/** Met needs still to go until a present is certain (the guarantee), counting from `metNeeds`. */
export function metNeedsUntilGuaranteed(metNeeds: number, pace: PresentPace = 'normal'): number {
  return Math.max(1, presentRule(pace).guaranteedBy - metNeeds);
}

/**
 * `count` needs were just met: counts them and rolls for a present on each (one rng draw per met
 * need). Stops counting once a present is pending. Same object when nothing changes.
 */
export function recordMetNeeds<S extends Pick<GameState, 'rewards'>>(
  state: S,
  count: number,
  now: number,
  rng: Rng,
  pace: PresentPace = 'normal',
): S {
  if (count <= 0 || state.rewards.pending) return state;
  let metNeeds = state.rewards.metNeeds;
  for (let i = 0; i < count; i++) {
    metNeeds += 1;
    if (rng() < presentChance(metNeeds, pace)) {
      return { ...state, rewards: { metNeeds: 0, pending: { earnedAt: now } } };
    }
  }
  return { ...state, rewards: { ...state.rewards, metNeeds } };
}

/** Giraffe ids in canonical order (kept local: schema.ts imports this module). */
const IDS: readonly GiraffeId[] = ['mommy', 'baby'];

/**
 * How many needs one action met: giraffes whose bubble was cleared by being resolved (it had a
 * need before, has none now, and that need is now `lastResolved`).
 */
export function metNeedsBetween(prev: Pick<GameState, 'giraffes'>, next: Pick<GameState, 'giraffes'>): number {
  let count = 0;
  for (const id of IDS) {
    const a = prev.giraffes[id].needs;
    const b = next.giraffes[id].needs;
    if (a === b || a.active === null || b.active !== null) continue;
    if (b.lastResolved === a.active) count += 1;
  }
  return count;
}

/** Opens the pending present: its contents go into the basket / onto the racks. */
export function openPresent<S extends Pick<GameState, 'rewards' | 'inventory'>>(state: S): S {
  const reward = presentContents(state);
  if (!reward) return state;
  let inventory = state.inventory;
  if (reward.kind === 'food') inventory = { ...inventory, foods: normalizeFoods([...inventory.foods, reward.food]) };
  if (reward.kind === 'clothes') inventory = { ...inventory, clothes: normalizeClothes([...inventory.clothes, ...reward.items]) };
  return { ...state, inventory, rewards: { ...state.rewards, pending: null } };
}

/** A present right now (dev/test hook: no dice). Same object if one is already pending. */
export function forcePresent<S extends Pick<GameState, 'rewards'>>(state: S, now: number): S {
  if (state.rewards.pending) return state;
  return { ...state, rewards: { metNeeds: 0, pending: { earnedAt: now } } };
}

/** As if a present had just come: the count starts again (dev/test hook: no surprise presents soon). */
export function holdOffPresents<S extends Pick<GameState, 'rewards'>>(state: S): S {
  if (state.rewards.metNeeds === 0) return state;
  return { ...state, rewards: { ...state.rewards, metNeeds: 0 } };
}

export type DeliveryBlock =
  /** No present is waiting. */
  | 'none'
  /** Lights are off: presents wait for the morning. */
  | 'night'
  /** Names aren't picked yet (the name picker is up). */
  | 'unnamed'
  /** A giraffe is being treated at the doctor house. */
  | 'treatment'
  /** A giraffe is in the pond, or her clothes are still on the bath pile. */
  | 'bath';

/**
 * Why the pending present can't be delivered right now (null: it can). The scene adds what only it
 * knows (a drag in progress, playing at the playground, a short pause after the need was met).
 */
export function deliveryBlock(state: Pick<GameState, 'rewards' | 'night' | 'giraffes'>): DeliveryBlock | null {
  if (!state.rewards.pending) return 'none';
  if (state.night) return 'night';
  if (IDS.some((id) => state.giraffes[id].name === null)) return 'unnamed';
  if (IDS.some((id) => state.giraffes[id].doctor.booboo && isAtDoctor(state.giraffes[id]))) return 'treatment';
  if (IDS.some((id) => isAtBath(state.giraffes[id]) || state.giraffes[id].bath.pile.length > 0)) return 'bath';
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Validates saved rewards. A bad count becomes 0 (and is kept below the guarantee); a pending
 * present without a good time, or earned "in the future" (the clock went backwards), gets `now`.
 */
export function normalizeRewardsState(raw: unknown, now: number): RewardsState {
  const r = isRecord(raw) ? raw : {};
  const m = r.metNeeds;
  const metNeeds = typeof m === 'number' && Number.isFinite(m) ? Math.min(Math.max(0, Math.floor(m)), PRESENT_GUARANTEED_BY - 1) : 0;
  const p = isRecord(r.pending) ? r.pending : null;
  if (!p) return { metNeeds, pending: null };
  const earnedAt = typeof p.earnedAt === 'number' && Number.isFinite(p.earnedAt) ? Math.min(p.earnedAt, now) : now;
  return { metNeeds, pending: { earnedAt } };
}
