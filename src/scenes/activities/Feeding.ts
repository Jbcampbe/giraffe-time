/**
 * Feeding (M2): the food basket at the savanna and leaf clusters on the food trees (savanna and
 * next to the playground). Drag a food to a giraffe's mouth: it chews with a crunch, and if it was
 * hungry the need is met (giggle + heart; the bubble clears from state). A full giraffe still eats
 * happily, nothing changes. A missed drop snaps back; eaten food grows/pops back.
 *
 * Owned by the World scene. It only renders and dispatches: the outcome comes from the reducer.
 */
import Phaser from 'phaser';
import { app } from '../../context';
import { Draggable, registerDropZone, type HighlightState } from '../../entities/Draggable';
import type { Giraffe } from '../../entities/Giraffe';
import type { FoodId } from '../../state/foods';
import { booBooChance } from '../../state/doctorActions';
import { activityDone } from '../../state/needsActions';
import { GIRAFFE_IDS, type GiraffeId } from '../../state/schema';
import { FOOD_RESPAWN_MS, MOUTH_DROP_RADIUS, NEED_MET_DELAY_MS, TREE_LEAF_REGROW_MS } from '../../tuning';
import { PLACES } from '../../world/places';
import { foodTreeLeafSpots } from '../worldArt';
import { BASKET_BOX, BASKET_RIM_Y, BASKET_TEXTURE, ensureFoodTextures, FOOD_SOUND, FOOD_TEXTURE } from './foodArt';

/** Where a food came from. A 'tree' meal is a tree-bark meal: a small boo-boo chance (M6). */
export type FoodSource = 'basket' | 'tree';

/** What a food drag tells drop zones (`DragInfo.data` for kind 'food'). */
export interface FoodDragData {
  food: FoodId;
  source: FoodSource;
}

interface FoodItem {
  image: Phaser.GameObjects.Image;
  draggable: Draggable;
  food: FoodId;
  source: FoodSource;
  home: { x: number; y: number };
}

/** Basket layout: foods sit on the rim, this many per row. */
const BASKET_PER_ROW = 3;
const BASKET_SPACING = 112;
const BASKET_ROW_RISE = 88;
const BASKET_DEPTH = 1_100; // in front of every giraffe standing on the ground band
const TREE_LEAF_DEPTH = 700; // in front of the scenery, behind the giraffes
const TREE_LEAF_SCALE = 0.85;

export const mouthZoneId = (id: GiraffeId): string => `mouth:${id}`;

export class Feeding {
  private basketItems: FoodItem[] = [];
  private readonly treeItems: FoodItem[] = [];
  private readonly basketPos: { x: number; y: number } | null;
  private foods: readonly FoodId[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly giraffes: Record<GiraffeId, Giraffe>,
  ) {
    ensureFoodTextures(scene);

    const savanna = PLACES.find((p) => p.basket);
    this.basketPos = savanna?.basket ? { ...savanna.basket } : null;
    if (this.basketPos) {
      const { x, y } = this.basketPos;
      const originY = -BASKET_BOX.top / (BASKET_BOX.bottom - BASKET_BOX.top);
      scene.add.image(x, y, BASKET_TEXTURE.back).setOrigin(0.5, originY).setDepth(BASKET_DEPTH);
      scene.add.image(x, y, BASKET_TEXTURE.front).setOrigin(0.5, originY).setDepth(BASKET_DEPTH + 2);
    }

    for (const place of PLACES) {
      for (const spot of foodTreeLeafSpots(place)) {
        this.treeItems.push(this.makeItem('leaves', 'tree', spot, TREE_LEAF_DEPTH, TREE_LEAF_SCALE));
      }
    }

    for (const id of GIRAFFE_IDS) this.registerMouth(giraffes[id]);
  }

  /** Shows these foods in the basket (from `inventory.foods`); rebuilds only when they change. */
  setFoods(foods: readonly FoodId[]): void {
    if (foods.length === this.foods.length && foods.every((f, i) => f === this.foods[i])) return;
    this.foods = [...foods];
    for (const item of this.basketItems) item.image.destroy(); // also destroys its Draggable
    this.basketItems = [];
    if (!this.basketPos) return;
    const { x, y } = this.basketPos;
    foods.forEach((food, i) => {
      const row = Math.floor(i / BASKET_PER_ROW);
      const inRow = Math.min(BASKET_PER_ROW, foods.length - row * BASKET_PER_ROW);
      const col = i % BASKET_PER_ROW;
      // Later rows (earned foods, M8) sit behind and peek out above the first one.
      const home = { x: x + (col - (inRow - 1) / 2) * BASKET_SPACING, y: y + BASKET_RIM_Y - 40 - row * BASKET_ROW_RISE };
      this.basketItems.push(this.makeItem(food, 'basket', home, BASKET_DEPTH + 1 - row * 0.1, row === 0 ? 1 : 0.92));
    });
  }

  /** Basket food's resting position in world coordinates (tests), or null. */
  basketFoodPoint(food: FoodId): { x: number; y: number } | null {
    const item = this.basketItems.find((i) => i.food === food);
    return item ? { ...item.home } : null;
  }

  /** The tree leaf clusters' resting positions in world coordinates (tests). */
  treeLeafPoints(): { x: number; y: number }[] {
    return this.treeItems.map((i) => ({ ...i.home }));
  }

  private registerMouth(giraffe: Giraffe): void {
    // A soft glowing ring around the mouth while food is being dragged ("bring it here").
    const glow = this.scene.add.graphics().setDepth(9_000).setVisible(false);
    const highlight = (state: HighlightState): void => {
      this.scene.tweens.killTweensOf(glow);
      if (state === 'off') {
        glow.setVisible(false);
        return;
      }
      const m = giraffe.getMouthWorldPoint();
      const hover = state === 'hover';
      glow.clear().setPosition(m.x, m.y).setAlpha(1).setScale(1).setVisible(true);
      glow.fillStyle(0xfff6b0, hover ? 0.4 : 0.18);
      glow.fillCircle(0, 0, MOUTH_DROP_RADIUS * 0.8);
      glow.lineStyle(hover ? 14 : 10, hover ? 0xffd23f : 0xffffff, 0.9);
      glow.strokeCircle(0, 0, MOUTH_DROP_RADIUS * 0.8);
      if (!hover) {
        this.scene.tweens.add({ targets: glow, alpha: 0.45, scale: 1.08, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      }
    };
    const unregister = registerDropZone(this.scene, {
      id: mouthZoneId(giraffe.id),
      accepts: (drag) => drag.kind === 'food',
      contains: (x, y) => {
        const m = giraffe.getMouthWorldPoint();
        return Phaser.Math.Distance.Between(x, y, m.x, m.y) <= MOUTH_DROP_RADIUS;
      },
      bounds: () => {
        const m = giraffe.getMouthWorldPoint();
        const r = MOUTH_DROP_RADIUS;
        return new Phaser.Geom.Rectangle(m.x - r, m.y - r, r * 2, r * 2);
      },
      highlight,
      priority: 2,
    });
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, unregister);
  }

  private makeItem(
    food: FoodId,
    source: FoodSource,
    home: { x: number; y: number },
    depth: number,
    scale: number,
  ): FoodItem {
    const image = this.scene.add.image(home.x, home.y, FOOD_TEXTURE[food]).setDepth(depth).setScale(scale);
    image.setName(`food:${source}:${food}`);
    const item: FoodItem = { image, food, source, home, draggable: null as unknown as Draggable };
    const data: FoodDragData = { food, source };
    item.draggable = new Draggable(this.scene, image, {
      kind: 'food',
      data,
      autoPan: true,
      liftScale: 1.15,
      onDrop: (zone) => {
        const id = GIRAFFE_IDS.find((g) => mouthZoneId(g) === zone.id);
        if (!id) return false;
        this.feed(item, this.giraffes[id]);
        return true;
      },
      onTap: () => this.wiggle(item),
    });
    return item;
  }

  private wiggle(item: FoodItem): void {
    this.scene.tweens.killTweensOf(item.image);
    item.image.setAngle(0);
    this.scene.tweens.add({ targets: item.image, angle: { from: -10, to: 10 }, duration: 90, yoyo: true, repeat: 1, onComplete: () => item.image.setAngle(0) });
  }

  private feed(item: FoodItem, giraffe: Giraffe): void {
    const { store, sfx } = app();
    const { image } = item;
    const baseScale = image.scaleX;
    item.draggable.setEnabled(false);

    // Into the mouth it goes.
    const mouth = giraffe.getMouthWorldPoint();
    this.scene.tweens.add({
      targets: image,
      x: mouth.x,
      y: mouth.y,
      scale: baseScale * 0.3,
      alpha: 0,
      duration: 180,
      ease: 'Sine.easeIn',
      onComplete: () => image.setVisible(false),
    });
    sfx.play(FOOD_SOUND[item.food]);
    giraffe.eat();

    // The reducer decides: it only changes state when the meal met a need.
    const before = store.getState().giraffes[giraffe.id].needs;
    store.dispatch(activityDone(giraffe.id, 'feed'));
    if (store.getState().giraffes[giraffe.id].needs !== before) {
      this.scene.time.delayedCall(NEED_MET_DELAY_MS, () => {
        sfx.play('need.met');
        giraffe.celebrate();
      });
    }
    // Leaves eaten straight off a tree: the bark might scratch (doctor.ts rolls the chance).
    if (item.source === 'tree') store.dispatch(booBooChance(giraffe.id, 'bark'));

    // Grow / pop back.
    this.scene.time.delayedCall(item.source === 'tree' ? TREE_LEAF_REGROW_MS : FOOD_RESPAWN_MS, () => {
      if (!image.active) return;
      this.scene.tweens.killTweensOf(image);
      image.setPosition(item.home.x, item.home.y).setAngle(0).setAlpha(1).setScale(0).setVisible(true);
      this.scene.tweens.add({
        targets: image,
        scale: baseScale,
        duration: 320,
        ease: 'Back.easeOut',
        onComplete: () => item.draggable.setEnabled(true),
      });
    });
  }
}
