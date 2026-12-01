/**
 * Dev/e2e-only hooks on `window.__giraffe`, so Playwright can inspect state and
 * click game objects by converting game coordinates to page coordinates.
 * Only installed when import.meta.env.DEV or VITE_TEST_HOOKS=1 (see .env.e2e).
 */
import Phaser from 'phaser';
import { SOUNDS, soundKey, type SoundName } from './audio/sounds';
import { synthBankStatus } from './audio/synthBank';
import { MIN_HIT_AREA_PX } from './tuning';
import { app } from './context';
import { SceneKeys } from './scenes/keys';
import type { NamePicker } from './scenes/NamePicker';
import type { Hud } from './scenes/ui/Hud';
import type { GrownUps, GrownUpsStatus } from './scenes/ui/GrownUps';
import { movingLoopsPlaying, reducedMotion } from './motion';
import type { World } from './scenes/World';
import type { BathTool } from './scenes/activities/Bath';
import type { BedtimeViewStatus } from './scenes/activities/Bedtime';
import type { DoctorStatus, DoctorTool } from './scenes/activities/Doctor';
import type { DressUpStatus } from './scenes/activities/DressUp';
import type { RewardsStatus } from './scenes/activities/Rewards';
import { nightEndsAt } from './state/bedtime';
import { systemClock } from './state/clock';
import { bandageEndsAt, type BooBooSpot } from './state/doctor';
import { forceBooBoo, holdOffBooBoos } from './state/doctorActions';
import type { PlayKind, StationId, SwingId } from './state/playground';
import type { BathStep } from './state/bath';
import { CLOTHING_SLOTS, ITEM_IDS, type ClothingSlot, type ItemId } from './state/clothes';
import type { FoodId } from './state/foods';
import type { NeedKind } from './state/needs';
import { activityDone, forceNeed, needsTick } from './state/needsActions';
import { metNeedsUntilGuaranteed } from './state/rewards';
import { forcePresent } from './state/rewardsActions';
import type { GameState, GiraffeId } from './state/schema';
import type { Store } from './state/store';
import { placeById, type PlaceId } from './world/places';

export interface Point {
  x: number;
  y: number;
}

export interface GiraffeTestHooks {
  game: Phaser.Game;
  store: Store;
  getState(): GameState;
  /** True once the given scene is running. */
  isSceneActive(key: string): boolean;
  /** Converts a point in game coordinates (1920×1080) to page (CSS pixel) coordinates. */
  toPage(point: Point): Point;
  /** Page coordinates of the mute button's center, or null before the HUD is up. */
  muteButtonPoint(): Point | null;
  /** Writes any pending save immediately. */
  flushSave(): Promise<void>;

  // --- M1: world, giraffes, cart, names --------------------------------------
  /** Converts a world point to page coordinates, accounting for the World camera's scroll. */
  worldToPage(point: Point): Point;
  /** The World camera's horizontal scroll (world x at the screen's left edge). */
  cameraScrollX(): number;
  /** Live (rendered) feet position of a giraffe in world coordinates, and whether it rides. */
  giraffe(id: GiraffeId): { x: number; y: number; inCart: boolean; walking: boolean } | null;
  /** Page coordinates of a good spot to grab the giraffe (middle of its torso). */
  giraffeGrabPoint(id: GiraffeId): Point | null;
  /** Live cart center x in world coordinates. */
  cartX(): number | null;
  /** Page coordinates of the cart handle grip. */
  cartHandlePoint(): Point | null;
  /** A place's station in world coordinates. */
  placeStation(id: PlaceId): Point;
  /** Page coordinates of the HUD rename button, or null while it's hidden. */
  renameButtonPoint(): Point | null;
  isNamePickerOpen(): boolean;
  /** Page coordinates of a preset-name tile in the name picker. */
  nameTilePoint(id: GiraffeId, index: number): Point | null;
  /** Page coordinates of the name picker's confirm (check) button. */
  nameConfirmPoint(): Point | null;

  // --- M2: needs + feeding ---------------------------------------------------
  /** Makes a need appear on a giraffe right now (replacing any other). */
  forceNeed(id: GiraffeId, kind: NeedKind): void;
  /** Runs one needs tick now (normally ~1/s). */
  tickNeeds(): void;
  /** What the giraffe shows: bubble need/icon, face, resting mood, and whether it is chewing. */
  giraffeLook(id: GiraffeId): {
    need: NeedKind | null;
    bubbleIcon: string | null;
    expression: string;
    mood: string;
    eating: boolean;
  } | null;
  /** Page coordinates of a giraffe's mouth (the feeding drop target). */
  mouthPoint(id: GiraffeId): Point | null;
  /** Page coordinates of a food in the basket, or null if it isn't there. */
  basketFoodPoint(food: FoodId): Point | null;
  /** Page coordinates of a leaf cluster on a food tree (index over all trees), or null. */
  treeLeafPoint(index: number): Point | null;

  // --- M3: bath ------------------------------------------------------------------
  /** Puts a giraffe on a ground spot (out of the cart), as if dragged there. */
  placeGiraffe(id: GiraffeId, x: number, y: number): void;
  /** Scrolls the World camera so world x is in the middle of the screen. */
  centerCameraOn(x: number): void;
  /** The giraffe's bath: whether it is in the bath, its step, bubble coverage (0..1). */
  bathStatus(id: GiraffeId): { atBath: boolean; step: BathStep | null; coverage: number; scrubbed: boolean; bubbles: number } | null;
  /** Page points over every body cell of a bathing giraffe, in a zigzag (a scrub/rinse stroke). */
  bathStrokePath(id: GiraffeId): Point[];
  /** Page coordinates of a bath tool's resting spot (its working point: bristles / rose). */
  bathToolPoint(tool: BathTool): Point | null;
  /** Page coordinates of the clothes pile (towel). */
  pilePoint(): Point | null;
  /** Page coordinates of an item lying on the pile, or null. */
  pileItemPoint(item: ItemId): Point | null;
  /** Page coordinates of a worn item that can be taken off right now (undress step), or null. */
  wornItemPoint(id: GiraffeId, slot: ClothingSlot): Point | null;
  /** What the giraffe shows: item texture per outfit slot, and mud spots. */
  giraffeOutfit(id: GiraffeId): { slots: Partial<Record<ClothingSlot, string>>; muddy: boolean } | null;

  // --- M4: bedtime -----------------------------------------------------------------
  /** The night in state (null by day) plus what the scene shows (darkness, sky, switch, eyes). */
  bedtimeStatus(): { state: { startedAt: number; endsAt: number; sleepers: GiraffeId[] } | null; view: BedtimeViewStatus | null };
  /** Page coordinates of the barn's light switch, or null while it is hidden. */
  bedtimeSwitchPoint(): Point | null;
  /** Runs a needs tick at the moment the night ends (dawn), so tests don't wait NIGHT_LENGTH_MS. */
  fastForwardNight(): void;
  // --- M5: playground ---------------------------------------------------------------
  /** What a giraffe is playing (or null), its progress toward "bored", and the hat-tilt gag. */
  playgroundStatus(id: GiraffeId): {
    station: PlayKind | null;
    plays: number;
    playMs: number;
    hatTilted: boolean;
    hatTilts: number;
  } | null;
  /** Page coordinates inside a station's drop zone (let go of a giraffe held by its middle here). */
  playStationPoint(station: StationId): Point | null;
  /** A swing's angle (degrees), amplitude and rider. */
  swingStatus(swing: SwingId): { angle: number; amplitude: number; rider: GiraffeId | null } | null;
  /** Page coordinates of a swing's seat (tap to push, or drag to pull back). */
  swingSeatPoint(swing: SwingId): Point | null;
  /** The ball: world position, whether it rolls, who is fetching it, and its home spot. */
  ballStatus(): { x: number; y: number; rolling: boolean; nudger: GiraffeId | null; home: Point } | null;
  /** Page coordinates of the ball. */
  ballPoint(): Point | null;
  /** Plays the hat-tilt gag on a giraffe now (if she wears a hat). */
  forceHatTilt(id: GiraffeId): void;
  // --- M6: doctor ---------------------------------------------------------------------
  /** Gives a giraffe a boo-boo right now (no dice, no cooldown): the mark + the "ouch" bubble. */
  forceBooBoo(id: GiraffeId, spot?: BooBooSpot): void;
  /** The giraffe's treatment as the scene sees it (step ready, rubbing, mommy's kiss, mark, bandage). */
  doctorStatus(id: GiraffeId): DoctorStatus | null;
  /** Page coordinates of a doctor tool's resting spot (its working point). */
  doctorToolPoint(tool: DoctorTool): Point | null;
  /** Page coordinates of a giraffe's boo-boo (or bandage), or null. */
  booBooPoint(id: GiraffeId): Point | null;
  /** No surprise boo-boos for the next 10 minutes (starts the cooldown now). */
  holdOffBooBoos(): void;
  /** Runs a needs tick at the moment the giraffe's bandage comes off (so tests don't wait). */
  fastForwardBandage(id: GiraffeId): void;
  // --- M7: dress-up --------------------------------------------------------------------
  /** Who is at the shed, what hangs on each rack (visible items), and whether the racks sway. */
  dressUpStatus(): DressUpStatus | null;
  /** Page coordinates of an item hanging on its rack, or null if it isn't there. */
  rackItemPoint(item: ItemId): Point | null;
  /** Page coordinates of the middle of a rack (mommy-sized or baby-sized). */
  rackPoint(size: GiraffeId): Point | null;
  /** Page coordinates of a worn item that can be taken off at the shed right now, or null. */
  dressUpWornPoint(id: GiraffeId, slot: ClothingSlot): Point | null;
  /** Gives the player clothes (default: every item), as a reward would (M8). */
  unlockClothes(items?: ItemId[]): void;
  // --- M8: rewards -----------------------------------------------------------------------
  /** The present in state (count, pending, next unlock) and what the scene shows (phase, flights). */
  rewardsStatus(): RewardsStatus | null;
  /** A present right now, as if just earned (it is delivered once the moment is right). */
  forcePresent(): void;
  /** Page coordinates of the present box while it waits to be tapped, or null. */
  presentPoint(): Point | null;
  /** How many more met needs make a present certain (PRESENT_GUARANTEED_BY minus the count). */
  metNeedsUntilPresent(): number;
  /** Meets `count` needs the real way (a 'hungry' bubble, then a meal), taking turns between the giraffes. */
  meetNeeds(count: number): void;
  /** No surprise presents for the next few met needs (the count starts again). */
  holdOffPresents(): void;
  // --- M10: grown-up corner, reduce motion -----------------------------------------------
  /** Page coordinates of the HUD's grown-up corner button (hold it to open the corner). */
  grownUpsButtonPoint(): Point | null;
  isGrownUpsOpen(): boolean;
  /** Page coordinates of a control in the open corner (see GrownUps.controlPoint), or null. */
  grownUpsControlPoint(name: string, value?: number): Point | null;
  /** What the open corner shows (set-aside save, confirm step), or null while closed. */
  grownUpsStatus(): GrownUpsStatus | null;
  /** True while the reduce-motion setting is on. */
  reducedMotion(): boolean;
  /** How many looping tweens that move something are playing (0 with reduced motion on). */
  movingLoopsPlaying(): number;
  /**
   * Accessibility audit (M10): every enabled, visible interactive object in the running scenes whose
   * touch target is smaller than MIN_HIT_AREA_PX in game pixels (empty when all are big enough).
   */
  smallHitAreas(): HitAreaReport[];
  /** How many enabled, visible interactive objects the audit looked at. */
  interactiveCount(): number;

  // --- M9: sound ----------------------------------------------------------------
  /** Which sounds are in the audio cache, which loops are still rendering, and the music state. */
  soundStatus(): SoundStatus;
}

export interface HitAreaReport {
  scene: string;
  type: string;
  name: string;
  x: number;
  y: number;
  /** Touch target size in game pixels. */
  width: number;
  height: number;
}

export interface SoundStatus {
  /** True when the game plays through WebAudio (the synth needs it). */
  webAudio: boolean;
  /** The WebAudio context state ('suspended' until the first tap, then 'running'), if any. */
  contextState: string | null;
  registered: SoundName[];
  missing: SoundName[];
  pending: SoundName[];
  effectsRenderMs: number | null;
  /** Whether background rendering runs in a Web Worker. */
  worker: boolean;
  music: { name: SoundName | null; playing: boolean; waiting: boolean };
}

declare global {
  interface Window {
    __giraffe?: GiraffeTestHooks;
  }
}

export function installTestHooks(game: Phaser.Game): void {
  const { store, autosave, sfx } = app();

  const toPage = ({ x, y }: Point): Point => {
    const rect = game.canvas.getBoundingClientRect();
    return {
      x: rect.left + (x / game.scale.gameSize.width) * rect.width,
      y: rect.top + (y / game.scale.gameSize.height) * rect.height,
    };
  };

  const world = (): World | null =>
    game.scene.isActive(SceneKeys.World) ? (game.scene.getScene(SceneKeys.World) as World) : null;
  const namePicker = (): NamePicker | null =>
    game.scene.isActive(SceneKeys.NamePicker) ? (game.scene.getScene(SceneKeys.NamePicker) as NamePicker) : null;
  const worldToPage = ({ x, y }: Point): Point => {
    const cam = world()?.cameras.main;
    return toPage({ x: x - (cam?.scrollX ?? 0), y: y - (cam?.scrollY ?? 0) });
  };

  window.__giraffe = {
    game,
    store,
    getState: () => store.getState(),
    isSceneActive: (key) => game.scene.isActive(key),
    toPage,
    muteButtonPoint() {
      if (!game.scene.isActive(SceneKeys.Hud)) return null;
      const hud = game.scene.getScene(SceneKeys.Hud) as Hud;
      return toPage(hud.muteButtonCenter);
    },
    flushSave: () => autosave.flush(),
    soundStatus() {
      const names = Object.keys(SOUNDS) as SoundName[];
      const bank = synthBankStatus();
      const context = (game.sound as unknown as { context?: BaseAudioContext }).context;
      return {
        webAudio: context !== undefined,
        contextState: context?.state ?? null,
        registered: names.filter((n) => game.cache.audio.exists(soundKey(n))),
        missing: names.filter((n) => !game.cache.audio.exists(soundKey(n))),
        pending: bank?.pending ?? [],
        effectsRenderMs: bank?.effectsRenderMs ?? null,
        worker: bank?.worker ?? false,
        music: sfx.musicStatus(),
      };
    },

    worldToPage,
    cameraScrollX: () => world()?.cameras.main.scrollX ?? 0,
    giraffe(id) {
      const scene = world();
      const g = scene?.giraffes?.[id];
      if (!scene || !g) return null;
      return { x: g.x, y: g.y, inCart: scene.cart.hasRider(g), walking: g.isWalking };
    },
    giraffeGrabPoint(id) {
      const g = world()?.giraffes?.[id];
      if (!g) return null;
      return worldToPage({ x: g.x, y: g.y + g.rig.dims.bodyY });
    },
    cartX: () => world()?.cart?.x ?? null,
    cartHandlePoint() {
      const cart = world()?.cart;
      return cart ? worldToPage(cart.handleWorldPoint()) : null;
    },
    placeStation: (id) => ({ ...placeById(id).station }),
    renameButtonPoint() {
      if (!game.scene.isActive(SceneKeys.Hud)) return null;
      const hud = game.scene.getScene(SceneKeys.Hud) as Hud;
      return hud.renameAvailable ? toPage(hud.renameButtonCenter) : null;
    },
    isNamePickerOpen: () => game.scene.isActive(SceneKeys.NamePicker),
    nameTilePoint(id, index) {
      const picker = namePicker();
      return picker ? toPage(picker.tileCenter(id, index)) : null;
    },
    nameConfirmPoint() {
      const picker = namePicker();
      return picker ? toPage(picker.confirmCenter) : null;
    },

    forceNeed: (id, kind) => store.dispatch(forceNeed(id, kind)),
    tickNeeds: () => store.dispatch(needsTick()),
    giraffeLook(id) {
      const g = world()?.giraffes?.[id];
      if (!g) return null;
      return { need: g.shownNeed, bubbleIcon: g.bubbleIconKey, expression: g.expression, mood: g.currentMood, eating: g.isEating };
    },
    mouthPoint(id) {
      const g = world()?.giraffes?.[id];
      return g ? worldToPage(g.getMouthWorldPoint()) : null;
    },
    basketFoodPoint(food) {
      const p = world()?.feeding?.basketFoodPoint(food);
      return p ? worldToPage(p) : null;
    },
    treeLeafPoint(index) {
      const p = world()?.feeding?.treeLeafPoints()[index];
      return p ? worldToPage(p) : null;
    },

    placeGiraffe: (id, x, y) => world()?.placeGiraffe(id, x, y),
    centerCameraOn(x) {
      const cam = world()?.cameras.main;
      if (!cam) return;
      cam.centerOn(x, cam.height / 2);
      cam.scrollX = cam.clampX(cam.scrollX);
    },
    bathStatus: (id) => world()?.bath?.status(id) ?? null,
    bathStrokePath: (id) => (world()?.bath?.strokePath(id) ?? []).map(worldToPage),
    bathToolPoint(tool) {
      const p = world()?.bath?.toolPoint(tool);
      return p ? worldToPage(p) : null;
    },
    pilePoint() {
      const p = world()?.bath?.pilePoint();
      return p ? worldToPage(p) : null;
    },
    pileItemPoint(item) {
      const p = world()?.bath?.pileItemPoint(item);
      return p ? worldToPage(p) : null;
    },
    wornItemPoint(id, slot) {
      const p = world()?.bath?.wornItemPoint(id, slot);
      return p ? worldToPage(p) : null;
    },
    giraffeOutfit(id) {
      const g = world()?.giraffes?.[id];
      if (!g) return null;
      const slots: Partial<Record<ClothingSlot, string>> = {};
      for (const slot of CLOTHING_SLOTS) {
        const item = g.getOutfitItem(slot);
        if (item) slots[slot] = item;
      }
      return { slots, muddy: g.isMuddy };
    },

    bedtimeStatus() {
      const night = store.getState().night;
      return {
        state: night ? { startedAt: night.startedAt, endsAt: nightEndsAt(night), sleepers: [...night.sleepers] } : null,
        view: world()?.bedtime?.status() ?? null,
      };
    },
    bedtimeSwitchPoint() {
      // The switch lives in camera space (it doesn't scroll with the world).
      const p = world()?.bedtime?.switchPoint();
      return p ? toPage(p) : null;
    },
    fastForwardNight() {
      const night = store.getState().night;
      if (!night) return;
      store.dispatch(needsTick({ now: () => nightEndsAt(night), seed: systemClock.seed }));
    },
    playgroundStatus: (id) => world()?.playground?.status(id) ?? null,
    playStationPoint(station) {
      const p = world()?.playground?.stationPoint(station);
      return p ? worldToPage(p) : null;
    },
    swingStatus: (swing) => world()?.playground?.swingStatus(swing) ?? null,
    swingSeatPoint(swing) {
      const p = world()?.playground?.swingSeatPoint(swing);
      return p ? worldToPage(p) : null;
    },
    ballStatus: () => world()?.playground?.ballStatus() ?? null,
    ballPoint() {
      const b = world()?.playground?.ballStatus();
      return b ? worldToPage(b) : null;
    },
    forceHatTilt: (id) => world()?.playground?.forceHatTilt(id),

    forceBooBoo: (id, spot = 'neck') => store.dispatch(forceBooBoo(id, spot)),
    holdOffBooBoos: () => store.dispatch(holdOffBooBoos()),
    doctorStatus: (id) => world()?.doctor?.status(id) ?? null,
    doctorToolPoint(tool) {
      const p = world()?.doctor?.toolPoint(tool);
      return p ? worldToPage(p) : null;
    },
    booBooPoint(id) {
      const p = world()?.doctor?.markPoint(id);
      return p ? worldToPage(p) : null;
    },
    fastForwardBandage(id) {
      const bandage = store.getState().giraffes[id].doctor.bandage;
      if (!bandage) return;
      store.dispatch(needsTick({ now: () => bandageEndsAt(bandage), seed: systemClock.seed }));
    },
    dressUpStatus: () => world()?.dressUp?.status() ?? null,
    rackItemPoint(item) {
      const p = world()?.dressUp?.rackItemPoint(item);
      return p ? worldToPage(p) : null;
    },
    rackPoint(size) {
      const p = world()?.dressUp?.rackPoint(size);
      return p ? worldToPage(p) : null;
    },
    dressUpWornPoint(id, slot) {
      const p = world()?.dressUp?.wornItemPoint(id, slot);
      return p ? worldToPage(p) : null;
    },
    unlockClothes: (items = [...ITEM_IDS]) => store.dispatch({ type: 'clothes/unlock', items }),
    rewardsStatus: () => world()?.rewards?.status() ?? null,
    forcePresent: () => store.dispatch(forcePresent()),
    presentPoint() {
      const p = world()?.rewards?.presentPoint();
      return p ? worldToPage(p) : null;
    },
    metNeedsUntilPresent: () => metNeedsUntilGuaranteed(store.getState().rewards.metNeeds, store.getState().settings.presents),
    meetNeeds(count) {
      for (let i = 0; i < count; i++) {
        const id: GiraffeId = i % 2 === 0 ? 'mommy' : 'baby';
        store.dispatch(forceNeed(id, 'hungry'));
        store.dispatch(activityDone(id, 'feed'));
      }
    },
    holdOffPresents: () => store.dispatch({ type: 'rewards/holdOff' }),

    grownUpsButtonPoint() {
      if (!game.scene.isActive(SceneKeys.Hud)) return null;
      const hud = game.scene.getScene(SceneKeys.Hud) as Hud;
      return toPage(hud.grownUpsButtonCenter);
    },
    isGrownUpsOpen: () => game.scene.isActive(SceneKeys.GrownUps),
    grownUpsControlPoint(name, value) {
      if (!game.scene.isActive(SceneKeys.GrownUps)) return null;
      const p = (game.scene.getScene(SceneKeys.GrownUps) as GrownUps).controlPoint(name, value);
      return p ? toPage(p) : null;
    },
    grownUpsStatus() {
      if (!game.scene.isActive(SceneKeys.GrownUps)) return null;
      return (game.scene.getScene(SceneKeys.GrownUps) as GrownUps).status();
    },
    reducedMotion: () => reducedMotion(),
    smallHitAreas: () => auditHitAreas(game).filter((r) => Math.min(r.width, r.height) < MIN_HIT_AREA_PX - 0.5),
    interactiveCount: () => auditHitAreas(game).length,
    movingLoopsPlaying: () => movingLoopsPlaying(game),
  };
}

/** Every enabled, visible interactive object in the running scenes, with its touch target in game px. */
function auditHitAreas(game: Phaser.Game): HitAreaReport[] {
  const out: HitAreaReport[] = [];
  for (const scene of game.scene.getScenes(true)) {
    const key = scene.sys.settings.key;
    for (const obj of scene.sys.displayList.getChildren()) collect(obj, key, out);
  }
  return out;
}

function collect(obj: Phaser.GameObjects.GameObject, scene: string, out: HitAreaReport[]): void {
  const visible = (obj as Phaser.GameObjects.GameObject & { visible?: boolean }).visible !== false;
  if (!visible) return;
  if (obj instanceof Phaser.GameObjects.Container) {
    for (const child of obj.list) collect(child, scene, out);
  }
  const input = obj.input;
  if (!input || !input.enabled || !input.hitArea) return;
  const shape = input.hitArea as Phaser.Geom.Rectangle | Phaser.Geom.Circle | Phaser.Geom.Ellipse;
  let w: number;
  let h: number;
  if (shape instanceof Phaser.Geom.Circle) {
    w = h = shape.radius * 2;
  } else if (shape instanceof Phaser.Geom.Ellipse) {
    w = shape.width;
    h = shape.height;
  } else if (shape instanceof Phaser.Geom.Rectangle) {
    w = shape.width;
    h = shape.height;
  } else {
    const b = Phaser.Geom.Polygon.GetAABB(shape as unknown as Phaser.Geom.Polygon);
    w = b.width;
    h = b.height;
  }
  const t = obj as Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Transform;
  const m = t.getWorldTransformMatrix?.();
  const sx = m ? Math.hypot(m.a, m.b) : 1;
  const sy = m ? Math.hypot(m.c, m.d) : 1;
  out.push({
    scene,
    type: obj.type,
    name: obj.name,
    x: Math.round(m?.tx ?? 0),
    y: Math.round(m?.ty ?? 0),
    width: Math.round(w * sx),
    height: Math.round(h * sy),
  });
}
