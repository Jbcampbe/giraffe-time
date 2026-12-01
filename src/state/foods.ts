/**
 * Foods (pure data). The basket shows `inventory.foods`; rewards (M8) add more in a fixed order.
 * To add a food: extend FoodId and FOOD_IDS here, then give it art + a crunch sound in
 * src/scenes/activities/foodArt.ts.
 */
export type FoodId = 'leaves' | 'apple' | 'carrot';

/** Every known food, in basket order. */
export const FOOD_IDS: readonly FoodId[] = ['leaves', 'apple', 'carrot'];

/** What the basket holds on a fresh save (build plan §1). */
export const STARTING_FOODS: readonly FoodId[] = ['leaves', 'apple', 'carrot'];

export function isFoodId(value: unknown): value is FoodId {
  return typeof value === 'string' && (FOOD_IDS as readonly string[]).includes(value);
}

/**
 * Validates a saved food list: drops unknown entries and duplicates, and makes sure the starting
 * foods are always there (they can never be lost). Returned in FOOD_IDS (basket) order.
 */
export function normalizeFoods(raw: unknown): FoodId[] {
  const out: FoodId[] = [];
  for (const food of [...STARTING_FOODS, ...(Array.isArray(raw) ? raw : [])]) {
    if (isFoodId(food) && !out.includes(food)) out.push(food);
  }
  return out.sort((a, b) => FOOD_IDS.indexOf(a) - FOOD_IDS.indexOf(b));
}
