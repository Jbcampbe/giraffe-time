/**
 * Dress-up at the shed (M7). Owned by the World scene; it only renders and dispatches, the rules
 * live in src/state/dressUp.ts.
 *
 *  - Two racks stand left of the shed: mommy-sized (big face on the sign) and baby-sized (small
 *    face). Each shows the owned clothes of its size that nobody wears; every item has its own
 *    fixed hook, so things always hang in the same place.
 *  - Drag an item from a rack onto a giraffe at the shed to put it on (`dressUp/wear`). Whatever
 *    she wore in that slot hops back to its rack. A wrong-size item is refused: it wiggles, the
 *    giraffe gives a little head shake, and the item snaps back (a soft "nope", never harsh).
 *  - Drag a worn item off a giraffe at the shed onto its rack, or anywhere away from her, to take it
 *    off (`dressUp/takeOff`). Dropped back on her, it stays on. The other rack (wrong size) refuses
 *    it with a wiggle.
 *  - Zero reading: while a giraffe is at the shed the rack clothes sway gently on their hooks, and
 *    while an item is carried the giraffe it fits (or the rack it belongs on) glows.
 *
 * Dress-up meets no need (there is no dress-up bubble), so nothing here calls `activityDone`.
 */
import Phaser from 'phaser';
import { app } from '../../context';
import { ensureClothesTextures, rackArtKey } from '../../entities/clothesArt';
import { Draggable, registerDropZone, type HighlightState } from '../../entities/Draggable';
import { DRESSUP_TEXTURE, ensureDressUpTextures, rackBox } from '../../entities/dressUpArt';
import type { Giraffe } from '../../entities/Giraffe';
import { CLOTHES, CLOTHING_SLOTS, fits, ITEM_IDS, type ClothingSlot, type ItemId } from '../../state/clothes';
import { isAtShed, isOverRack, rackCellPoint, rackGridBounds, rackItems, wearRefusal, type Point } from '../../state/dressUp';
import { GIRAFFE_IDS, type GameState, type GiraffeId } from '../../state/schema';
import { DRESSUP_DROP_MARGIN, DRESSUP_UNDRESS_DROP_DISTANCE, RACK_CELL_PX } from '../../tuning';
import { placeById } from '../../world/places';

/** What a dress-up drag tells drop zones (`DragInfo.data` for kind 'dressUp'). */
export type DressUpDragData = { from: 'rack'; item: ItemId } | { from: 'worn'; id: GiraffeId; slot: ClothingSlot };

export const DRESSUP_DRAG_KIND = 'dressUp';
export const dressZoneId = (id: GiraffeId): string => `dressUp:${id}`;
export const rackZoneId = (size: GiraffeId): string => `rack:${size}`;

const RACK_DEPTH = 1_100; // foreground, in front of every giraffe (like the food basket)
const HANDLE_DEPTH = 9_500; // worn-item handles sit above the giraffes so they win the press
const CARRY_DEPTH = 10_001;
/** Items hang inside their cell with this much room around them. */
const CELL_PAD = 16;

interface RackItem {
  item: ItemId;
  image: Phaser.GameObjects.Image;
  draggable: Draggable;
  home: Point;
  thumbScale: number;
  swaying: boolean;
}

interface WornHandle {
  id: GiraffeId;
  slot: ClothingSlot;
  zone: Phaser.GameObjects.Zone;
  draggable: Draggable;
  carried: Phaser.GameObjects.Image | null;
}

export interface DressUpStatus {
  atShed: Record<GiraffeId, boolean>;
  /** The items hanging on each rack (visible ones), in catalog order. */
  racks: Record<GiraffeId, ItemId[]>;
  /** True while the rack clothes sway (a giraffe is at the shed). */
  hinting: boolean;
}

export class DressUp {
  private readonly racks: Record<GiraffeId, Point> | null;
  private readonly items = new Map<ItemId, RackItem>();
  /** Items flying back to their rack: their rack image stays hidden until they land. */
  private readonly arriving = new Set<ItemId>();
  private readonly handles: WornHandle[] = [];
  private hinting = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly giraffes: Record<GiraffeId, Giraffe>,
  ) {
    ensureDressUpTextures(scene);
    ensureClothesTextures(scene);
    this.racks = placeById('shed').dressUp?.racks ?? null;

    if (this.racks) {
      for (const size of GIRAFFE_IDS) {
        const box = rackBox(size);
        const p = this.racks[size];
        scene.add
          .image(p.x, p.y, DRESSUP_TEXTURE.rack[size])
          .setOrigin(-box.left / (box.right - box.left), -box.top / (box.bottom - box.top))
          .setDepth(RACK_DEPTH)
          .setName(`dressUp:rack:${size}`);
        this.registerRackZone(size);
      }
    }
    for (const id of GIRAFFE_IDS) {
      for (const slot of CLOTHING_SLOTS) this.handles.push(this.makeHandle(id, slot));
      this.registerGiraffeZone(id);
    }

    const { store } = app();
    this.setRacks(store.getState());
    const unsubscribe = store.subscribe((next, prev) => {
      const changed =
        next.inventory.clothes !== prev.inventory.clothes ||
        GIRAFFE_IDS.some((id) => next.giraffes[id].outfit !== prev.giraffes[id].outfit || next.giraffes[id].bath !== prev.giraffes[id].bath);
      if (changed) this.setRacks(next);
    });
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.update, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubscribe();
      scene.events.off(Phaser.Scenes.Events.UPDATE, this.update, this);
    });
  }

  // --- State → view --------------------------------------------------------------

  /** Shows on each rack what hangs there in state (adds and removes only what changed). */
  setRacks(state: GameState): void {
    if (!this.racks) return;
    const wanted = new Set<ItemId>([...rackItems(state, 'mommy'), ...rackItems(state, 'baby')]);
    for (const [item, r] of this.items) {
      if (wanted.has(item)) continue;
      r.draggable.destroy();
      r.image.destroy();
      this.items.delete(item);
    }
    for (const item of wanted) if (!this.items.has(item)) this.items.set(item, this.makeRackItem(item));
  }

  /** Every item has its own hook: its index among the catalog items of its size. */
  private homeOf(item: ItemId): Point {
    const size = CLOTHES[item].size;
    const index = ITEM_IDS.filter((i) => CLOTHES[i].size === size).indexOf(item);
    return rackCellPoint(this.racks![size], index);
  }

  // --- Frame update -----------------------------------------------------------------

  private update(): void {
    const state = app().store.getState();
    const atShed = GIRAFFE_IDS.map((id) => isAtShed(state.giraffes[id], state.cart.x));
    this.hinting = atShed.some(Boolean);
    for (const r of this.items.values()) this.updateSway(r);
    for (const h of this.handles) this.updateHandle(h, state, atShed[GIRAFFE_IDS.indexOf(h.id)]!);
  }

  private updateSway(r: RackItem): void {
    if (r.draggable.isDragging || this.arriving.has(r.item)) return;
    const want = this.hinting;
    if (want === r.swaying) return;
    r.swaying = want;
    this.scene.tweens.killTweensOf(r.image);
    r.image.setPosition(r.home.x, r.home.y).setAngle(0).setScale(r.thumbScale);
    if (want) {
      this.scene.tweens.add({
        targets: r.image,
        angle: { from: -5, to: 5 },
        duration: 900,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
        delay: Phaser.Math.Between(0, 400),
      });
    }
  }

  private handleOffset(id: GiraffeId, slot: ClothingSlot): { dy: number; w: number; h: number } {
    const d = this.giraffes[id].rig.dims;
    const s = id === 'baby' ? 0.85 : 1;
    switch (slot) {
      case 'hat':
        return { dy: -24 * s, w: 170 * s, h: 100 * s };
      case 'bow':
        return { dy: 0, w: 100 * s, h: 70 * s };
      // The dress is grabbed by its skirt, so the middle of the torso still picks the giraffe up.
      case 'dress':
        return { dy: d.bodyHeight / 2 - 4, w: d.bodyWidth * 0.55, h: 64 };
      case 'shoes':
        return { dy: 0, w: Math.max(...d.legXs.map(Math.abs)) * 2, h: 64 };
      case 'necklace':
        return { dy: 6, w: 96 * s, h: 72 * s };
    }
  }

  private updateHandle(h: WornHandle, state: GameState, atShed: boolean): void {
    if (h.carried) return; // being dragged / flying back to the rack
    const usable = atShed && !!state.giraffes[h.id].outfit[h.slot];
    if (h.zone.input) h.zone.input.enabled = usable;
    if (!usable) return;
    const p = this.giraffes[h.id].getOutfitWorldPoint(h.slot);
    h.zone.setPosition(p.x, p.y + this.handleOffset(h.id, h.slot).dy);
  }

  // --- Rack → giraffe -------------------------------------------------------------------

  private makeRackItem(item: ItemId): RackItem {
    const home = this.homeOf(item);
    const image = this.scene.add.image(home.x, home.y, rackArtKey(item)).setDepth(RACK_DEPTH + 1).setName(`dressUp:item:${item}`);
    const room = RACK_CELL_PX - CELL_PAD;
    const thumbScale = Math.min(1, room / image.width, room / image.height);
    image.setScale(thumbScale);
    const r: RackItem = { item, image, home, thumbScale, swaying: false, draggable: null as unknown as Draggable };
    const data: DressUpDragData = { from: 'rack', item };
    // The hit area covers the whole cell (in the image's unscaled units), so small things are easy to grab.
    const cell = RACK_CELL_PX / thumbScale;
    r.draggable = new Draggable(this.scene, image, {
      kind: DRESSUP_DRAG_KIND,
      data,
      autoPan: true,
      liftScale: 1,
      hitArea: new Phaser.Geom.Rectangle(-cell / 2, -cell / 2, cell, cell),
      onDragStart: () => {
        this.scene.tweens.killTweensOf(image);
        r.swaying = false;
        image.setAngle(0);
        // Grows to its real size while carried, so the kid sees how big it is.
        this.scene.tweens.add({ targets: image, scale: 1, duration: 180, ease: 'Back.easeOut' });
        app().sfx.play('giraffe.pickup');
      },
      onDrop: (zone) => {
        const id = GIRAFFE_IDS.find((g) => zone.id === dressZoneId(g));
        this.settle(r);
        if (!id || !this.wear(id, item)) return false;
        return true;
      },
      onMiss: (ctx) => {
        this.settle(r);
        const wrongGiraffe = GIRAFFE_IDS.find((g) => !fits(item, g) && this.overGiraffe(g, ctx.pointerX, ctx.pointerY));
        const wrongRack = GIRAFFE_IDS.find((g) => g !== CLOTHES[item].size && this.overRack(g, ctx.pointerX, ctx.pointerY));
        if (wrongGiraffe) this.refuse(image, this.giraffes[wrongGiraffe]);
        else if (wrongRack) this.refuse(image);
        return false; // snap back to its hook
      },
      onTap: () => this.wiggle(image, 8),
    });
    return r;
  }

  /** A carried rack item lands: back to thumbnail size, no sway until updateSway restarts it. */
  private settle(r: RackItem): void {
    this.scene.tweens.killTweensOf(r.image);
    r.image.setScale(r.thumbScale).setAngle(0);
    r.swaying = false;
  }

  /** Puts `item` on giraffe `id`. Returns false if it was refused. */
  private wear(id: GiraffeId, item: ItemId): boolean {
    const { store, sfx } = app();
    const before = store.getState();
    const displaced = before.giraffes[id].outfit[CLOTHES[item].slot];
    store.dispatch({ type: 'dressUp/wear', id, item });
    if (store.getState() === before) return false;
    sfx.play('dressUp.wear');
    this.sparkleAround(this.giraffes[id].getOutfitWorldPoint(CLOTHES[item].slot), 5);
    // The replaced item hops back onto its hook (its rack image was just created by setRacks).
    if (displaced) this.popIn(displaced);
    return true;
  }

  private popIn(item: ItemId): void {
    const r = this.items.get(item);
    if (!r) return;
    this.scene.tweens.killTweensOf(r.image);
    r.swaying = false;
    this.arriving.add(item); // no sway until it has popped in
    r.image.setPosition(r.home.x, r.home.y).setAngle(0).setScale(0);
    this.scene.tweens.add({
      targets: r.image,
      scale: r.thumbScale,
      duration: 280,
      ease: 'Back.easeOut',
      onComplete: () => this.arriving.delete(item),
    });
  }

  private overGiraffe(id: GiraffeId, x: number, y: number): boolean {
    return distanceToRect(this.giraffes[id].getBodyBounds(), x, y) <= DRESSUP_DROP_MARGIN;
  }

  private overRack(size: GiraffeId, x: number, y: number): boolean {
    return !!this.racks && isOverRack(this.racks[size], size, x, y, DRESSUP_DROP_MARGIN);
  }

  private registerGiraffeZone(id: GiraffeId): void {
    const giraffe = this.giraffes[id];
    const glow = this.scene.add.graphics().setDepth(9_000).setVisible(false);
    const highlight = (state: HighlightState): void => {
      this.scene.tweens.killTweensOf(glow);
      if (state === 'off') {
        glow.setVisible(false);
        return;
      }
      const b = giraffe.getBodyBounds();
      const hover = state === 'hover';
      glow.clear().setAlpha(1).setVisible(true);
      glow.fillStyle(0xfff6b0, hover ? 0.3 : 0.12);
      glow.fillRoundedRect(b.x - 20, b.y - 20, b.width + 40, b.height + 40, 50);
      glow.lineStyle(hover ? 14 : 10, hover ? 0xffd23f : 0xffffff, 0.9);
      glow.strokeRoundedRect(b.x - 20, b.y - 20, b.width + 40, b.height + 40, 50);
      if (!hover) this.scene.tweens.add({ targets: glow, alpha: 0.45, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    };
    const unregister = registerDropZone(this.scene, {
      id: dressZoneId(id),
      accepts: (drag) => {
        const data = drag.data as DressUpDragData | undefined;
        if (drag.kind !== DRESSUP_DRAG_KIND || data?.from !== 'rack') return false;
        return wearRefusal(app().store.getState(), id, data.item) === null;
      },
      contains: (x, y) => this.overGiraffe(id, x, y),
      highlight,
      priority: 2,
    });
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, unregister);
  }

  // --- Giraffe → rack ---------------------------------------------------------------------

  private makeHandle(id: GiraffeId, slot: ClothingSlot): WornHandle {
    const o = this.handleOffset(id, slot);
    const zone = this.scene.add.zone(0, 0, o.w, o.h).setDepth(HANDLE_DEPTH).setName(`dressUp:worn:${id}:${slot}`);
    const h: WornHandle = { id, slot, zone, carried: null, draggable: null as unknown as Draggable };
    const data: DressUpDragData = { from: 'worn', id, slot };
    const wornItem = (): ItemId | undefined => app().store.getState().giraffes[id].outfit[slot];
    h.draggable = new Draggable(this.scene, zone, {
      kind: DRESSUP_DRAG_KIND,
      data,
      liftScale: 1,
      liftDepth: null,
      autoPan: true,
      canDrag: () => {
        const state = app().store.getState();
        return !h.carried && !!wornItem() && isAtShed(state.giraffes[id], state.cart.x);
      },
      onDragStart: (ctx) => {
        const item = wornItem();
        if (!item) return;
        h.carried = this.scene.add.image(ctx.pointerX, ctx.pointerY, CLOTHES[item].art).setDepth(CARRY_DEPTH).setScale(1.06);
        this.giraffes[id].setOutfitItem(slot, null);
        app().sfx.play('giraffe.pickup');
      },
      onDragMove: (ctx) => h.carried?.setPosition(ctx.pointerX, ctx.pointerY),
      onDrop: (zone2) => {
        const item = wornItem();
        if (!item || zone2.id !== rackZoneId(CLOTHES[item].size)) return false;
        this.takeOff(h);
        return true;
      },
      onMiss: (ctx) => {
        const item = wornItem();
        const x = ctx.pointerX;
        const y = ctx.pointerY;
        const other = GIRAFFE_IDS.find((g) => g !== id && this.overGiraffe(g, x, y));
        const wrongRack = item && GIRAFFE_IDS.find((g) => g !== CLOTHES[item].size && this.overRack(g, x, y));
        if (item && other && !fits(item, other)) {
          this.refuse(h.carried, this.giraffes[other], () => this.putBack(h));
        } else if (wrongRack) {
          this.refuse(h.carried, undefined, () => this.putBack(h));
        } else if (distanceToRect(this.giraffes[id].getBodyBounds(), x, y) >= DRESSUP_UNDRESS_DROP_DISTANCE) {
          this.takeOff(h);
        } else {
          this.putBack(h);
        }
        return true;
      },
      onTap: () => this.sparkleAround(this.giraffes[id].getOutfitWorldPoint(slot), 3),
    });
    if (zone.input) zone.input.enabled = false;
    return h;
  }

  /** The carried item goes back onto its giraffe. */
  private putBack(h: WornHandle): void {
    const carried = h.carried;
    const p = this.giraffes[h.id].getOutfitWorldPoint(h.slot);
    const restore = (): void => {
      carried?.destroy();
      h.carried = null;
      const item = app().store.getState().giraffes[h.id].outfit[h.slot];
      this.giraffes[h.id].setOutfitItem(h.slot, item ? CLOTHES[item].art : null);
    };
    if (!carried) return restore();
    this.scene.tweens.add({ targets: carried, x: p.x, y: p.y, scale: 1, angle: 0, duration: 220, ease: 'Back.easeOut', onComplete: restore });
  }

  /** Takes the carried item off; it flies to its hook on the rack. */
  private takeOff(h: WornHandle): void {
    const { store, sfx } = app();
    const item = store.getState().giraffes[h.id].outfit[h.slot];
    if (item) this.arriving.add(item);
    const before = store.getState();
    store.dispatch({ type: 'dressUp/takeOff', id: h.id, slot: h.slot });
    const target = item ? this.items.get(item) : undefined;
    const carried = h.carried;
    if (!item || store.getState() === before || !target || !carried) {
      if (item) this.arriving.delete(item);
      this.putBack(h);
      return;
    }
    sfx.play('dressUp.takeOff');
    target.image.setVisible(false);
    carried.setTexture(rackArtKey(item)); // e.g. shoes fly home as a pair
    this.scene.tweens.add({
      targets: carried,
      x: target.home.x,
      y: target.home.y,
      scale: target.thumbScale,
      angle: 0,
      duration: 360,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        carried.destroy();
        h.carried = null;
        this.arriving.delete(item);
        const landed = this.items.get(item);
        if (!landed) return;
        landed.image.setVisible(true);
        this.wiggle(landed.image, 6);
      },
    });
  }

  private registerRackZone(size: GiraffeId): void {
    const rack = this.racks![size];
    const unregister = registerDropZone(this.scene, {
      id: rackZoneId(size),
      accepts: (drag) => {
        const data = drag.data as DressUpDragData | undefined;
        if (drag.kind !== DRESSUP_DRAG_KIND || data?.from !== 'worn') return false;
        const item = app().store.getState().giraffes[data.id].outfit[data.slot];
        return !!item && CLOTHES[item].size === size;
      },
      bounds: () => {
        const b = rackGridBounds(rack, size);
        const m = DRESSUP_DROP_MARGIN;
        return new Phaser.Geom.Rectangle(b.x - m, b.y - m, b.width + 2 * m, b.height + 2 * m);
      },
      priority: 1,
    });
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, unregister);
  }

  // --- Little moments ---------------------------------------------------------------------

  /** Wrong size: the item wiggles, the giraffe (if any) shakes her head, a soft "nope". */
  private refuse(image: Phaser.GameObjects.Image | null, giraffe?: Giraffe, onDone?: () => void): void {
    app().sfx.play('dressUp.nope');
    giraffe?.shakeHead();
    if (!image) {
      onDone?.();
      return;
    }
    this.scene.tweens.add({
      targets: image,
      angle: { from: -12, to: 12 },
      duration: 80,
      yoyo: true,
      repeat: 2,
      onComplete: () => {
        image.setAngle(0);
        onDone?.();
      },
    });
  }

  private wiggle(image: Phaser.GameObjects.Image, degrees: number): void {
    this.scene.tweens.add({
      targets: image,
      angle: { from: -degrees, to: degrees },
      duration: 90,
      yoyo: true,
      repeat: 1,
      onComplete: () => image.setAngle(0),
    });
  }

  private sparkleAround(p: Point, count: number): void {
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2;
      const s = this.scene.add.image(p.x, p.y, DRESSUP_TEXTURE.sparkle).setDepth(HANDLE_DEPTH + 5).setScale(0.3);
      this.scene.tweens.add({
        targets: s,
        x: p.x + Math.cos(a) * 100,
        y: p.y + Math.sin(a) * 80,
        scale: 0.9,
        alpha: 0,
        angle: 90,
        duration: 600,
        ease: 'Sine.easeOut',
        onComplete: () => s.destroy(),
      });
    }
  }

  // --- Test hooks -------------------------------------------------------------------------

  status(): DressUpStatus {
    const state = app().store.getState();
    const racks: Record<GiraffeId, ItemId[]> = { mommy: [], baby: [] };
    for (const item of ITEM_IDS) {
      const r = this.items.get(item);
      if (r && r.image.visible) racks[CLOTHES[item].size].push(item);
    }
    return {
      atShed: { mommy: isAtShed(state.giraffes.mommy, state.cart.x), baby: isAtShed(state.giraffes.baby, state.cart.x) },
      racks,
      hinting: this.hinting,
    };
  }

  /** Where an item hangs on its rack, or null if it isn't there. */
  rackItemPoint(item: ItemId): Point | null {
    const r = this.items.get(item);
    return r && r.image.visible ? { ...r.home } : null;
  }

  /** The middle of a rack's grid. */
  rackPoint(size: GiraffeId): Point | null {
    if (!this.racks) return null;
    const b = rackGridBounds(this.racks[size], size);
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }

  /** Where a worn item can be grabbed right now (only at the shed), or null. */
  wornItemPoint(id: GiraffeId, slot: ClothingSlot): Point | null {
    const h = this.handles.find((x) => x.id === id && x.slot === slot);
    if (!h || h.carried || !h.zone.input?.enabled) return null;
    return { x: h.zone.x, y: h.zone.y };
  }
}

function distanceToRect(r: Phaser.Geom.Rectangle, x: number, y: number): number {
  const dx = Math.max(r.left - x, 0, x - r.right);
  const dy = Math.max(r.top - y, 0, y - r.bottom);
  return Math.hypot(dx, dy);
}
