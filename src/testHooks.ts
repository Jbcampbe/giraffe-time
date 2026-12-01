/**
 * Dev/e2e-only hooks on `window.__giraffe`, so Playwright can inspect state and
 * click game objects by converting game coordinates to page coordinates.
 * Only installed when import.meta.env.DEV or VITE_TEST_HOOKS=1 (see .env.e2e).
 */
import type Phaser from 'phaser';
import { app } from './context';
import { SceneKeys } from './scenes/keys';
import type { NamePicker } from './scenes/NamePicker';
import type { Hud } from './scenes/ui/Hud';
import type { World } from './scenes/World';
import type { FoodId } from './state/foods';
import type { NeedKind } from './state/needs';
import { forceNeed, needsTick } from './state/needsActions';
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
}

declare global {
  interface Window {
    __giraffe?: GiraffeTestHooks;
  }
}

export function installTestHooks(game: Phaser.Game): void {
  const { store, autosave } = app();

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
  };
}
