/**
 * Doctor time (M6), pure logic: when a boo-boo happens, the treatment steps at the doctor house,
 * the bandage and how long it stays on. No Phaser (the Doctor scene module renders this and
 * dispatches actions).
 *
 * Boo-boos (build plan §1):
 *   - a chance per tree-bark meal (a leaf cluster eaten straight off a food tree: BOOBOO_CHANCE_TREE_BARK_MEAL)
 *     and per slide trip (BOOBOO_CHANCE_SLIDE_TRIP), rolled in the reducer from the action's seed
 *     (`doctor/mishap`, see doctorActions.ts);
 *   - at most one per BOOBOO_MIN_INTERVAL_MS for the whole game (`lastBooBooAt`, saved);
 *   - never at night, never on a giraffe that already has a boo-boo or still wears a bandage.
 *   A boo-boo puts a small soft mark on the giraffe (`doctor.booboo`, saved) and the 'hurt' need
 *   ("ouch" bubble, `addHurt`).
 *
 * Treatment, at the doctor house (standing on the ground there, not in the cart), each step saved:
 *   1. wash:     the soft brush (it rests in the bucket of warm water) rubs the mark (`rubStroke`);
 *   2. ointment: the little bottle is squeezed onto the mark;
 *   3. bandage:  the bandage is dragged onto the mark. The boo-boo is gone, 'hurt' is met
 *                (ACTIVITY_RESOLVES.doctor), and the bandage stays on for DOCTOR_BANDAGE_STAY_MS
 *                (`doctor.bandage`, saved); then `needs/tick` takes it off (the scene fades it).
 * If the baby is hurt and mommy is at the doctor house too, mommy kisses the baby first
 * (`kissWanted`; the kiss itself is an animation, not saved).
 */
import {
  BOOBOO_CHANCE_SLIDE_TRIP,
  BOOBOO_CHANCE_TREE_BARK_MEAL,
  BOOBOO_MIN_INTERVAL_MS,
  DOCTOR_BANDAGE_STAY_MS,
  DOCTOR_WASH_MAX_STEP_PX,
  DOCTOR_WASH_RUB_PX,
} from '../tuning';
import { placeAt } from '../world/places';
import { giraffeX } from './bedtime';
import { ACTIVITY_RESOLVES, addHurt, resolveNeed, type NeedsState, type Rng } from './needs';
import type { GameState, GiraffeId, GiraffeState } from './schema';

/** What caused a boo-boo: tree bark while eating off a tree, or a bumpy slide landing. */
export type BooBooCause = 'bark' | 'slide';
export const BOOBOO_CAUSES: readonly BooBooCause[] = ['bark', 'slide'];

/** Where the mark sits on the giraffe (the rig places it, see doctorArt.ts). */
export type BooBooSpot = 'neck' | 'side' | 'frontLeg' | 'backLeg';
export const BOOBOO_SPOTS: readonly BooBooSpot[] = ['neck', 'side', 'frontLeg', 'backLeg'];

/** Bark scratches the neck or side while reaching into a tree; a slide bumps a knee. */
export const CAUSE_SPOTS: Readonly<Record<BooBooCause, readonly BooBooSpot[]>> = {
  bark: ['neck', 'side'],
  slide: ['frontLeg', 'backLeg'],
};

export const BOOBOO_CHANCE: Readonly<Record<BooBooCause, number>> = {
  bark: BOOBOO_CHANCE_TREE_BARK_MEAL,
  slide: BOOBOO_CHANCE_SLIDE_TRIP,
};

/** A boo-boo given by a dev/test hook or a bare 'hurt' need gets its mark here. */
export const DEFAULT_BOOBOO_SPOT: BooBooSpot = 'neck';

export type TreatmentStep = 'wash' | 'ointment' | 'bandage';
export const TREATMENT_STEPS: readonly TreatmentStep[] = ['wash', 'ointment', 'bandage'];

export interface BooBoo {
  spot: BooBooSpot;
  cause: BooBooCause;
  /** When it happened (wall-clock ms). */
  at: number;
  /** The treatment step it is waiting for. */
  step: TreatmentStep;
}

export interface Bandage {
  spot: BooBooSpot;
  /** When it went on (wall-clock ms); it comes off DOCTOR_BANDAGE_STAY_MS later. */
  appliedAt: number;
}

/** Saved per-giraffe doctor state. */
export interface DoctorState {
  booboo: BooBoo | null;
  bandage: Bandage | null;
}

export function createDoctorState(): DoctorState {
  return { booboo: null, bandage: null };
}

/** Giraffe ids in their canonical order (kept local: schema.ts imports this module). */
const IDS: readonly GiraffeId[] = ['mommy', 'baby'];

type DoctorGiraffe = Pick<GiraffeState, 'needs' | 'doctor'>;
type BooBooState = Pick<GameState, 'night' | 'lastBooBooAt'> & { giraffes: Record<GiraffeId, DoctorGiraffe> };

function unit(rng: Rng): number {
  const v = rng();
  return Number.isFinite(v) ? Math.min(Math.max(v, 0), 0.999999999) : 0;
}

/** True once BOOBOO_MIN_INTERVAL_MS has passed since the last boo-boo (or there never was one). */
export function booBooCooldownOver(lastBooBooAt: number | null, now: number): boolean {
  return lastBooBooAt === null || now - lastBooBooAt >= BOOBOO_MIN_INTERVAL_MS;
}

/** Whether a boo-boo could happen to giraffe `id` right now (before the dice). */
export function canGetBooBoo(state: BooBooState, id: GiraffeId, now: number): boolean {
  const d = state.giraffes[id].doctor;
  return !state.night && d.booboo === null && d.bandage === null && booBooCooldownOver(state.lastBooBooAt, now);
}

/**
 * Gives giraffe `id` a boo-boo: the mark, the 'hurt' need (replacing any other) and the cooldown
 * clock. A bandage still on comes off (the new mark gets its own treatment).
 */
export function giveBooBoo<S extends BooBooState>(
  state: S,
  id: GiraffeId,
  booboo: BooBoo,
  { countsForCooldown = true }: { countsForCooldown?: boolean } = {},
): S {
  const g = state.giraffes[id];
  const giraffe = { ...g, doctor: { booboo, bandage: null }, needs: addHurt(g.needs, booboo.at) };
  return {
    ...state,
    giraffes: { ...state.giraffes, [id]: giraffe },
    lastBooBooAt: countsForCooldown ? booboo.at : state.lastBooBooAt,
  };
}

/**
 * A risky moment (a tree-bark meal, a slide trip): rolls BOOBOO_CHANCE[cause] with `rng`, within
 * the cooldown rules. Returns the same object when nothing happens.
 */
export function rollBooBoo<S extends BooBooState>(state: S, id: GiraffeId, cause: BooBooCause, now: number, rng: Rng): S {
  if (!canGetBooBoo(state, id, now)) return state;
  if (unit(rng) >= BOOBOO_CHANCE[cause]) return state;
  const spots = CAUSE_SPOTS[cause];
  const spot = spots[Math.floor(unit(rng) * spots.length)]!;
  return giveBooBoo(state, id, { spot, cause, at: now, step: 'wash' });
}

/** A boo-boo right now (dev/test hook): ignores chance and cooldown, and doesn't start the cooldown. */
export function forceBooBoo<S extends BooBooState>(state: S, id: GiraffeId, spot: BooBooSpot, now: number): S {
  const cause: BooBooCause = CAUSE_SPOTS.slide.includes(spot) ? 'slide' : 'bark';
  return giveBooBoo(state, id, { spot, cause, at: now, step: 'wash' }, { countsForCooldown: false });
}

// --- Treatment -----------------------------------------------------------------------

/**
 * Who gets treated: a giraffe standing on the ground within the doctor house's footprint.
 * A giraffe riding in the cart does not count (lift her out first, like the bath).
 */
export function isAtDoctor(g: Pick<GiraffeState, 'position' | 'inCart'>): boolean {
  return !g.inCart && placeAt(g.position.x)?.id === 'doctor';
}

/** True while the giraffe is at the doctor house, standing or riding in the cart parked there. */
export function isAtDoctorHouse(g: Pick<GiraffeState, 'position' | 'inCart'>, id: GiraffeId, cartX: number): boolean {
  return placeAt(giraffeX(g, id, cartX))?.id === 'doctor';
}

/** The treatment step giraffe `id` is on, or null (no boo-boo, or not at the doctor). */
export function treatmentStepOf(g: Pick<GiraffeState, 'position' | 'inCart' | 'doctor'>): TreatmentStep | null {
  return g.doctor.booboo && isAtDoctor(g) ? g.doctor.booboo.step : null;
}

/**
 * Mommy kisses a hurt baby first: wanted while the baby waits to be washed at the doctor and
 * mommy is at the doctor house too (standing, or in the cart parked there). Without mommy there,
 * the treatment goes ahead.
 */
export function kissWanted(state: Pick<GameState, 'giraffes' | 'cart'>): boolean {
  const baby = state.giraffes.baby;
  return treatmentStepOf(baby) === 'wash' && isAtDoctorHouse(state.giraffes.mommy, 'mommy', state.cart.x);
}

type TreatState = { giraffes: Record<GiraffeId, Pick<GiraffeState, 'position' | 'inCart' | 'doctor' | 'needs'>> };

/** Moves a boo-boo at step `from` to the next step (only at the doctor). Same object otherwise. */
function advance<S extends TreatState>(state: S, id: GiraffeId, from: TreatmentStep, to: TreatmentStep): S {
  const g = state.giraffes[id];
  if (treatmentStepOf(g) !== from) return state;
  const doctor = { ...g.doctor, booboo: { ...g.doctor.booboo!, step: to } };
  return { ...state, giraffes: { ...state.giraffes, [id]: { ...g, doctor } } };
}

/** Step 1 done: the mark is washed. */
export function markWashed<S extends TreatState>(state: S, id: GiraffeId): S {
  return advance(state, id, 'wash', 'ointment');
}

/** Step 2 done: ointment is on. */
export function markOintment<S extends TreatState>(state: S, id: GiraffeId): S {
  return advance(state, id, 'ointment', 'bandage');
}

/**
 * Step 3: the bandage goes on. The boo-boo is gone, the bandage stays on for a while, and the
 * 'hurt' need is met (like any activity: another need stays).
 */
export function applyBandage<S extends TreatState>(state: S, id: GiraffeId, now: number, rng: Rng): S {
  const g = state.giraffes[id];
  if (treatmentStepOf(g) !== 'bandage') return state;
  const booboo = g.doctor.booboo!;
  const { state: needs } = resolveNeed(g.needs, ACTIVITY_RESOLVES.doctor, now, rng);
  const doctor: DoctorState = { booboo: null, bandage: { spot: booboo.spot, appliedAt: now } };
  return { ...state, giraffes: { ...state.giraffes, [id]: { ...g, needs, doctor } } };
}

/** When the bandage comes off by itself. */
export function bandageEndsAt(b: Bandage): number {
  return b.appliedAt + DOCTOR_BANDAGE_STAY_MS;
}

export function isBandageOn(b: Bandage | null, now: number): boolean {
  return b !== null && now < bandageEndsAt(b);
}

/** Takes off every bandage that has stayed on long enough (run from `needs/tick`). */
export function expireBandages<S extends { giraffes: Record<GiraffeId, Pick<GiraffeState, 'doctor'>> }>(state: S, now: number): S {
  let giraffes = state.giraffes;
  for (const id of IDS) {
    const g = giraffes[id];
    if (g.doctor.bandage && !isBandageOn(g.doctor.bandage, now)) {
      giraffes = { ...giraffes, [id]: { ...g, doctor: { ...g.doctor, bandage: null } } };
    }
  }
  return giraffes === state.giraffes ? state : { ...state, giraffes };
}

// --- Washing (scene helper) ---------------------------------------------------------

export interface Point {
  x: number;
  y: number;
}

/**
 * How much one brush move from `a` to `b` rubs the mark at `mark`: the move's length (capped at
 * DOCTOR_WASH_MAX_STEP_PX) if the bristles end up within `radius` of the mark, else 0.
 */
export function rubStroke(a: Point, b: Point, mark: Point, radius: number): number {
  if (Math.hypot(b.x - mark.x, b.y - mark.y) > radius) return 0;
  return Math.min(DOCTOR_WASH_MAX_STEP_PX, Math.hypot(b.x - a.x, b.y - a.y));
}

/** Washing is done once the brush has rubbed DOCTOR_WASH_RUB_PX. */
export function isWashed(rubbed: number, needed = DOCTOR_WASH_RUB_PX): boolean {
  return rubbed >= needed;
}

// --- Saving --------------------------------------------------------------------------

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function oneOf<T extends string>(list: readonly T[], v: unknown): v is T {
  return typeof v === 'string' && (list as readonly string[]).includes(v);
}

/** A saved time, or null if malformed; a time in the future (the clock went backwards) becomes `now`. */
function savedTime(v: unknown, now: number): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(v, now) : null;
}

/** Validates a saved doctor state. Never throws. */
export function normalizeDoctorState(raw: unknown, now: number): DoctorState {
  const r = isRecord(raw) ? raw : {};
  let booboo: BooBoo | null = null;
  if (isRecord(r.booboo) && oneOf(BOOBOO_SPOTS, r.booboo.spot)) {
    const b = r.booboo;
    const spot = b.spot as BooBooSpot;
    booboo = {
      spot,
      cause: oneOf(BOOBOO_CAUSES, b.cause) ? b.cause : CAUSE_SPOTS.slide.includes(spot) ? 'slide' : 'bark',
      at: savedTime(b.at, now) ?? now,
      step: oneOf(TREATMENT_STEPS, b.step) ? b.step : 'wash',
    };
  }
  let bandage: Bandage | null = null;
  if (isRecord(r.bandage) && oneOf(BOOBOO_SPOTS, r.bandage.spot)) {
    const appliedAt = savedTime(r.bandage.appliedAt, now);
    // A bandage that already came off (while the app was closed) is simply gone.
    if (appliedAt !== null && isBandageOn({ spot: r.bandage.spot, appliedAt }, now)) {
      bandage = { spot: r.bandage.spot, appliedAt };
    }
  }
  return { booboo, bandage };
}

/** Validates the saved time of the last boo-boo (a future time becomes `now`). */
export function normalizeLastBooBooAt(raw: unknown, now: number): number | null {
  return savedTime(raw, now);
}

/**
 * Keeps the mark and the 'hurt' need together after loading: a boo-boo with no bubble gets its
 * "ouch" bubble back, and a 'hurt' bubble with no mark (e.g. forced from a dev hook) gets a mark,
 * so it can always be treated.
 */
export function reconcileHurt(needs: NeedsState, doctor: DoctorState, now: number): { needs: NeedsState; doctor: DoctorState } {
  if (doctor.booboo && needs.active === null) return { needs: addHurt(needs, doctor.booboo.at), doctor };
  if (!doctor.booboo && needs.active === 'hurt') {
    const at = needs.activeSince ?? now;
    return { needs, doctor: { booboo: { spot: DEFAULT_BOOBOO_SPOT, cause: 'bark', at, step: 'wash' }, bandage: null } };
  }
  return { needs, doctor };
}
