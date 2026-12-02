/**
 * Bath time at the pond (M3). Owned by the World scene; it only renders and dispatches, the
 * rules live in src/state/bath.ts.
 *
 * Who is bathed: every giraffe standing on the ground within the pond (`isAtBath`), each with
 * its own bath. A giraffe riding in the cart has to be lifted out first.
 *
 *  1. Undress: drag a worn item off (dropped on the towel, or anywhere away from the giraffe):
 *     it folds and lands on the towel pile in the corner (`bath/undress`). Brushing a giraffe that
 *     is still dressed pops everything off onto the towel at once (playtest: the brush seemed dead).
 *  2. Scrub: drag the brush over the body; bubbles appear (coverage grid, BATH_SCRUB_COVERAGE).
 *  3. Rinse: drag the watering can over the body; bubbles wash off. When (nearly) all are gone:
 *     `bath/rinsed` + `activityDone(id, 'bath')` (clears 'dirty': giggle + heart).
 *  4. Re-dress: drag items from the pile back onto their giraffe (optional). A wrong-size drop
 *     gets a gentle wiggle and hops back.
 *
 * Zero reading: the tool for the current step bounces, worn items sparkle while they can come
 * off, and pile items bounce when they can go back on.
 */
import Phaser from 'phaser';
import { app } from '../../context';
import { Draggable, registerDropZone, type DragContext, type HighlightState } from '../../entities/Draggable';
import { BATH_TEXTURE, BRUSH_BOX, boxOrigin, ensureBathTextures, TOWEL_BOX, WATER_BOX } from '../../entities/bathArt';
import { ensureClothesTextures } from '../../entities/clothesArt';
import type { Giraffe } from '../../entities/Giraffe';
import {
  bathStepOf,
  cellCenter,
  clearBubbles,
  coverage,
  createBathGrid,
  isAtBath,
  isRinsed,
  isScrubbed,
  rinseAt,
  scrubAt,
  type BathGrid,
  type BathStep,
  type BodyShape,
} from '../../state/bath';
import { CLOTHES, CLOTHING_SLOTS, fits, type ClothingSlot, type ItemId } from '../../state/clothes';
import { activityDone } from '../../state/needsActions';
import { GIRAFFE_IDS, type GameState, type GiraffeId } from '../../state/schema';
import {
  BATH_BRUSH_RADIUS,
  BATH_BUBBLES_PER_CELL,
  BATH_FOLD_MS,
  BATH_GRID_CELL_PX,
  BATH_PILE_ITEM_MAX_PX,
  BATH_REDRESS_DROP_MARGIN,
  BATH_RINSE_RADIUS,
  BATH_TOOL_SOUND_MS,
  BATH_UNDRESS_DROP_DISTANCE,
  NEED_MET_DELAY_MS,
} from '../../tuning';
import { PLACES } from '../../world/places';

export type BathTool = 'brush' | 'water';

/** What a clothing drag tells drop zones (`DragInfo.data` for kind 'clothing'). */
export type ClothingDragData =
  | { from: 'worn'; id: GiraffeId; slot: ClothingSlot }
  | { from: 'pile'; id: GiraffeId; item: ItemId };

export const PILE_ZONE_ID = 'bath:pile';
export const bodyZoneId = (id: GiraffeId): string => `body:${id}`;

const PROP_DEPTH = 1_100; // foreground, in front of every giraffe (like the food basket)
const TOWEL_DEPTH = 1_050;
const HANDLE_DEPTH = 9_500; // worn-item handles sit above the giraffes so they win the press
const PILE_STACK_DY = 30;
const PILE_FOLD_SCALE_Y = 0.62;
/** Worn-item handles sit this far from the slot anchor (the hat is grabbed by its crown). */
const HANDLE_OFFSET_Y: Readonly<Record<ClothingSlot, number>> = { hat: -24, bow: 0, dress: 0, shoes: 0, necklace: 0 };
/** Mommy's things on the left of the towel, baby's on the right. */
const PILE_OWNER_DX: Readonly<Record<GiraffeId, number>> = { mommy: -90, baby: 90 };

interface Session {
  grid: BathGrid | null;
  facing: 1 | -1;
  scrubbed: boolean;
  layer: Phaser.GameObjects.Container;
  bubbles: Map<number, Phaser.GameObjects.Image[]>;
}

interface WornHandle {
  id: GiraffeId;
  slot: ClothingSlot;
  zone: Phaser.GameObjects.Zone;
  draggable: Draggable;
  sparkle: Phaser.GameObjects.Image;
  carried: Phaser.GameObjects.Image | null;
}

interface PileItem {
  item: ItemId;
  owner: GiraffeId;
  image: Phaser.GameObjects.Image;
  draggable: Draggable;
  home: { x: number; y: number };
  /** Resting scale on the pile: shrunk to fit BATH_PILE_ITEM_MAX_PX wide (big dresses), and folded flat. */
  baseScaleX: number;
  baseScaleY: number;
}

interface Tool {
  kind: BathTool;
  image: Phaser.GameObjects.Image;
  draggable: Draggable;
  home: { x: number; y: number };
  hinting: boolean;
  returning: boolean;
  lastSound: number;
  lastDrop: number;
}

/** Body shapes in giraffe-local coordinates (feet at 0, 0), mirrored when facing left. */
export function bodyShapes(giraffe: Giraffe, facing: 1 | -1): BodyShape[] {
  const { dims: d, head } = giraffe.rig;
  const f = facing;
  return [
    { kind: 'ellipse', cx: 0, cy: d.bodyY, rx: d.bodyWidth / 2, ry: d.bodyHeight / 2 },
    { kind: 'capsule', ax: d.neckBase.x * f, ay: d.neckBase.y, bx: d.neckTop.x * f, by: d.neckTop.y, r: d.neckWidth / 2 + 6 },
    { kind: 'ellipse', cx: head.x * f, cy: head.y, rx: d.headWidth / 2, ry: d.headHeight / 2 },
  ];
}

export class Bath {
  private readonly pilePos: { x: number; y: number } | null;
  private readonly sessions: Record<GiraffeId, Session>;
  private readonly handles: WornHandle[] = [];
  private pileItems = new Map<ItemId, PileItem>();
  /** Items flying to the pile: their pile image stays hidden until they land. */
  private readonly arriving = new Set<ItemId>();
  private readonly tools: Tool[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly giraffes: Record<GiraffeId, Giraffe>,
  ) {
    ensureBathTextures(scene);
    ensureClothesTextures(scene);

    const pond = PLACES.find((p) => p.bath);
    this.pilePos = pond?.bath ? { ...pond.bath.pile } : null;

    const session = (): Session => ({
      grid: null,
      facing: 1,
      scrubbed: false,
      layer: scene.add.container(0, 0),
      bubbles: new Map(),
    });
    this.sessions = { mommy: session(), baby: session() };

    if (pond?.bath) {
      const o = boxOrigin(TOWEL_BOX);
      scene.add.image(pond.bath.pile.x, pond.bath.pile.y, BATH_TEXTURE.towel).setOrigin(o.x, o.y).setDepth(TOWEL_DEPTH);
      this.tools.push(this.makeTool('brush', pond.bath.brush), this.makeTool('water', pond.bath.water));
      this.registerPileZone();
    }

    for (const id of GIRAFFE_IDS) {
      for (const slot of CLOTHING_SLOTS) this.handles.push(this.makeHandle(id, slot));
      this.registerBodyZone(id);
    }

    scene.events.on(Phaser.Scenes.Events.UPDATE, this.update, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.UPDATE, this.update, this));
  }

  // --- State → view --------------------------------------------------------------

  /** Shows the clothes piles from state (rebuilds only what changed). */
  setPiles(state: GameState): void {
    if (!this.pilePos) return;
    const wanted = new Map<ItemId, { owner: GiraffeId; index: number }>();
    for (const id of GIRAFFE_IDS) {
      state.giraffes[id].bath.pile.forEach((item, index) => wanted.set(item, { owner: id, index }));
    }
    for (const [item, p] of this.pileItems) {
      const w = wanted.get(item);
      if (w && w.owner === p.owner) continue;
      p.image.destroy();
      this.pileItems.delete(item);
    }
    for (const [item, w] of wanted) {
      const home = {
        x: this.pilePos.x + PILE_OWNER_DX[w.owner] + (w.index % 2 === 0 ? -6 : 8),
        y: this.pilePos.y - 18 - w.index * PILE_STACK_DY,
      };
      const existing = this.pileItems.get(item);
      if (existing) {
        if (existing.home.x !== home.x || existing.home.y !== home.y) {
          existing.home = home;
          if (!existing.draggable.isDragging) {
            // Restart any bounce from the new spot (updateHints picks it up next frame).
            this.scene.tweens.killTweensOf(existing.image);
            existing.image.setData('bouncing', false).setAngle(0).setScale(existing.baseScaleX, existing.baseScaleY).setPosition(home.x, home.y);
          }
        }
        existing.image.setDepth(TOWEL_DEPTH + 1 + w.index);
        continue;
      }
      this.pileItems.set(item, this.makePileItem(item, w.owner, home, w.index));
    }
  }

  // --- Frame update -----------------------------------------------------------------

  private update(): void {
    const state = app().store.getState();
    for (const id of GIRAFFE_IDS) this.updateSession(id, state);
    for (const h of this.handles) this.updateHandle(h, state);
    this.updateHints(state);
  }

  /** The step a giraffe is on, or null if it isn't at the bath. */
  stepOf(id: GiraffeId, state: GameState = app().store.getState()): BathStep | null {
    const g = state.giraffes[id];
    if (!isAtBath(g)) return null;
    return bathStepOf(g, this.sessions[id].scrubbed);
  }

  private updateSession(id: GiraffeId, state: GameState): void {
    const s = this.sessions[id];
    const giraffe = this.giraffes[id];
    if (!isAtBath(state.giraffes[id])) {
      if (s.grid) this.resetSession(id);
      return;
    }
    const facing = giraffe.getFacing();
    if (!s.grid || s.facing !== facing) {
      this.resetSession(id);
      s.facing = facing;
      s.grid = createBathGrid(bodyShapes(giraffe, facing), BATH_GRID_CELL_PX);
    }
    s.layer.setPosition(giraffe.x, giraffe.y).setDepth(giraffe.depth + 0.4);
  }

  private resetSession(id: GiraffeId): void {
    const s = this.sessions[id];
    for (const list of s.bubbles.values()) for (const b of list) b.destroy();
    s.bubbles.clear();
    s.grid = null;
    s.scrubbed = false;
  }

  private updateHandle(h: WornHandle, state: GameState): void {
    if (h.carried) return; // being dragged / folding away
    const g = state.giraffes[h.id];
    const item = g.outfit[h.slot];
    const usable = !!item && this.stepOf(h.id, state) === 'undress';
    if (h.zone.input) h.zone.input.enabled = usable;
    h.sparkle.setVisible(usable);
    if (!usable) return;
    const p = this.giraffes[h.id].getOutfitWorldPoint(h.slot);
    const dy = HANDLE_OFFSET_Y[h.slot] * (h.id === 'baby' ? 0.85 : 1);
    h.zone.setPosition(p.x, p.y + dy);
    h.sparkle.setPosition(p.x + (h.slot === 'hat' ? -50 : 40), p.y + dy - 30);
  }

  private updateHints(state: GameState): void {
    const steps = GIRAFFE_IDS.map((id) => this.stepOf(id, state));
    for (const tool of this.tools) {
      if (tool.draggable.isDragging || tool.returning) continue;
      // The brush also bounces while clothes are still on: brushing pops them off.
      const want = tool.kind === 'brush' ? steps.includes('scrub') || steps.includes('undress') : steps.includes('rinse');
      if (want === tool.hinting) continue;
      tool.hinting = want;
      this.scene.tweens.killTweensOf(tool.image);
      tool.image.setScale(1).setAngle(0);
      if (want) {
        tool.image.setPosition(tool.home.x, tool.home.y);
        this.scene.tweens.add({ targets: tool.image, y: tool.home.y - 26, scale: 1.08, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      }
    }
    for (const p of this.pileItems.values()) {
      if (p.draggable.isDragging) continue;
      const ready = state.giraffes[p.owner].bath.rinsed && !this.arriving.has(p.item);
      const bouncing = p.image.getData('bouncing') === true;
      if (ready === bouncing) continue;
      p.image.setData('bouncing', ready);
      this.scene.tweens.killTweensOf(p.image);
      p.image.setPosition(p.home.x, p.home.y).setAngle(0);
      if (ready) {
        this.scene.tweens.add({ targets: p.image, y: p.home.y - 16, duration: 380, yoyo: true, repeat: -1, ease: 'Sine.easeInOut', delay: Phaser.Math.Between(0, 200) });
      }
    }
  }

  // --- Tools (brush, water) ---------------------------------------------------------

  private makeTool(kind: BathTool, home: { x: number; y: number }): Tool {
    const box = kind === 'brush' ? BRUSH_BOX : WATER_BOX;
    const o = boxOrigin(box);
    const image = this.scene.add
      .image(home.x, home.y, kind === 'brush' ? BATH_TEXTURE.brush : BATH_TEXTURE.water)
      .setOrigin(o.x, o.y)
      .setDepth(PROP_DEPTH)
      .setName(`bath:${kind}`);
    const tool: Tool = { kind, image, home: { ...home }, hinting: false, returning: false, lastSound: 0, lastDrop: 0, draggable: null as unknown as Draggable };
    tool.draggable = new Draggable(this.scene, image, {
      kind: 'bath-tool',
      data: { tool: kind },
      autoPan: true,
      liftScale: 1.1,
      onDragStart: () => {
        this.scene.tweens.killTweensOf(image);
        tool.hinting = false;
        tool.returning = false; // grabbed mid-hop home: that tween is gone, its onComplete won't run
        image.setAngle(kind === 'water' ? -24 : 0);
      },
      onDragMove: (ctx) => (kind === 'brush' ? this.scrub(tool, ctx) : this.pour(tool, ctx)),
      onMiss: () => {
        // Tools always hop home when let go.
        tool.returning = true;
        this.scene.tweens.add({
          targets: image,
          x: home.x,
          y: home.y,
          angle: 0,
          scale: 1,
          duration: 300,
          ease: 'Back.easeOut',
          onComplete: () => {
            tool.returning = false;
          },
        });
        return true;
      },
      onTap: () => {
        this.scene.tweens.add({ targets: image, angle: { from: -8, to: 8 }, duration: 90, yoyo: true, repeat: 1, onComplete: () => image.setAngle(0) });
      },
    });
    return tool;
  }

  /** The working point of a tool in giraffe-local coordinates, for each giraffe in the bath. */
  private *toolTargets(ctx: DragContext): Generator<{ id: GiraffeId; s: Session; x: number; y: number }> {
    for (const id of GIRAFFE_IDS) {
      const s = this.sessions[id];
      if (!s.grid) continue;
      const g = this.giraffes[id];
      yield { id, s, x: ctx.x - g.x, y: ctx.y - g.y };
    }
  }

  private scrub(tool: Tool, ctx: DragContext): void {
    // Brushing a giraffe that still has clothes on pops them off onto the towel first, so the
    // brush never seems to do nothing (dragging them off by hand still works too).
    for (const id of GIRAFFE_IDS) {
      if (this.stepOf(id) === 'undress' && this.overBody(id, ctx.x, ctx.y)) this.popOffClothes(id);
    }
    const state = app().store.getState();
    let soaped = 0;
    for (const t of this.toolTargets(ctx)) {
      const step = bathStepOf(state.giraffes[t.id], t.s.scrubbed);
      if (step !== 'scrub' && step !== 'rinse') continue;
      const { grid, changed } = scrubAt(t.s.grid!, t.x, t.y, BATH_BRUSH_RADIUS);
      if (changed.length === 0) continue;
      t.s.grid = grid;
      soaped += changed.length;
      for (const i of changed) this.addBubbles(t.s, i);
      if (!t.s.scrubbed && isScrubbed(grid)) t.s.scrubbed = true;
    }
    // A little back-and-forth wiggle while scrubbing.
    tool.image.setAngle(Math.sin(ctx.x / 18) * 8);
    if (soaped > 0) this.toolSound(tool, 'bath.scrub');
  }

  private pour(tool: Tool, ctx: DragContext): void {
    const now = this.scene.time.now;
    if (now - tool.lastDrop > 50) {
      tool.lastDrop = now;
      this.spawnDrops(ctx.x, ctx.y);
    }
    const state = app().store.getState();
    let splashed = false;
    for (const t of this.toolTargets(ctx)) {
      const { grid, changed } = rinseAt(t.s.grid!, t.x, t.y, BATH_RINSE_RADIUS);
      if (changed.length > 0) {
        t.s.grid = grid;
        splashed = true;
        for (const i of changed) this.popBubbles(t.s, i);
      }
      if (bathStepOf(state.giraffes[t.id], t.s.scrubbed) === 'rinse' && isRinsed(t.s.grid!)) this.finishRinse(t.id);
    }
    if (splashed) this.toolSound(tool, 'bath.splash');
  }

  private toolSound(tool: Tool, name: 'bath.scrub' | 'bath.splash'): void {
    const now = this.scene.time.now;
    if (now - tool.lastSound < BATH_TOOL_SOUND_MS) return;
    tool.lastSound = now;
    app().sfx.play(name);
  }

  private addBubbles(s: Session, cell: number): void {
    const c = cellCenter(s.grid!, cell);
    const list: Phaser.GameObjects.Image[] = [];
    for (let k = 0; k < BATH_BUBBLES_PER_CELL; k++) {
      const scale = Phaser.Math.FloatBetween(0.55, 1.05);
      const b = this.scene.add
        .image(c.x + Phaser.Math.Between(-14, 14), c.y + Phaser.Math.Between(-14, 14), BATH_TEXTURE.bubble)
        .setScale(0);
      s.layer.add(b);
      this.scene.tweens.add({ targets: b, scale, duration: 220, ease: 'Back.easeOut', delay: k * 60 });
      list.push(b);
    }
    s.bubbles.set(cell, list);
  }

  private popBubbles(s: Session, cell: number): void {
    for (const b of s.bubbles.get(cell) ?? []) {
      this.scene.tweens.killTweensOf(b);
      this.scene.tweens.add({ targets: b, scale: b.scale * 1.4, alpha: 0, y: b.y + 24, duration: 200, onComplete: () => b.destroy() });
    }
    s.bubbles.delete(cell);
  }

  private spawnDrops(x: number, y: number): void {
    for (let k = 0; k < 3; k++) {
      const d = this.scene.add
        .image(x + Phaser.Math.Between(-22, 22), y + Phaser.Math.Between(-6, 10), BATH_TEXTURE.drop)
        .setDepth(HANDLE_DEPTH + 10);
      this.scene.tweens.add({
        targets: d,
        y: d.y + Phaser.Math.Between(90, 150),
        x: d.x + Phaser.Math.Between(-20, 20),
        alpha: 0,
        duration: 420,
        ease: 'Sine.easeIn',
        onComplete: () => d.destroy(),
      });
    }
  }

  /** Step 3 done: the last bubbles wash off, the giraffe is clean (and the 'dirty' need met). */
  private finishRinse(id: GiraffeId): void {
    const { store, sfx } = app();
    const s = this.sessions[id];
    for (const cell of [...s.bubbles.keys()]) this.popBubbles(s, cell);
    s.grid = s.grid ? clearBubbles(s.grid) : null;
    s.scrubbed = false;
    store.dispatch({ type: 'bath/rinsed', id });
    const before = store.getState().giraffes[id].needs;
    store.dispatch(activityDone(id, 'bath'));
    const met = store.getState().giraffes[id].needs !== before;
    sfx.play('bath.splash');
    this.sparkleAround(this.giraffes[id].getHeadWorldPoint(), 6);
    this.scene.time.delayedCall(NEED_MET_DELAY_MS, () => {
      if (met) sfx.play('need.met');
      this.giraffes[id].celebrate();
    });
  }

  // --- Undress (worn items → pile) ----------------------------------------------------

  private makeHandle(id: GiraffeId, slot: ClothingSlot): WornHandle {
    const s = id === 'baby' ? 0.85 : 1;
    // The bow sits by the hat's brim, so the hat is grabbed by its crown (HANDLE_OFFSET) and the
    // bow's handle (added later, so on top) stays small.
    const size = slot === 'hat' ? { w: 170 * s, h: 100 * s } : { w: 100 * s, h: 70 * s };
    const zone = this.scene.add.zone(0, 0, size.w, size.h).setDepth(HANDLE_DEPTH).setName(`bath:worn:${id}:${slot}`);
    const sparkle = this.scene.add.image(0, 0, BATH_TEXTURE.sparkle).setDepth(HANDLE_DEPTH + 1).setVisible(false).setScale(0.7);
    this.scene.tweens.add({ targets: sparkle, scale: 1.1, angle: 45, alpha: 0.5, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const h: WornHandle = { id, slot, zone, sparkle, carried: null, draggable: null as unknown as Draggable };
    const data: ClothingDragData = { from: 'worn', id, slot };
    h.draggable = new Draggable(this.scene, zone, {
      kind: 'clothing',
      data,
      liftScale: 1,
      liftDepth: null,
      autoPan: true,
      // Not while the last drag's item is still flying back on / folding away (h.carried).
      canDrag: () => !h.carried && !!app().store.getState().giraffes[id].outfit[slot] && this.stepOf(id) === 'undress',
      onDragStart: (ctx) => {
        const item = app().store.getState().giraffes[id].outfit[slot];
        if (!item) return;
        sparkle.setVisible(false);
        h.carried = this.scene.add.image(ctx.x, ctx.y, CLOTHES[item].art).setDepth(10_001).setScale(1.1);
        this.giraffes[id].setOutfitItem(slot, null);
        app().sfx.play('giraffe.pickup');
      },
      onDragMove: (ctx) => h.carried?.setPosition(ctx.x, ctx.y),
      onDrop: (zone2) => {
        if (zone2.id !== PILE_ZONE_ID) return false;
        this.undress(h);
        return true;
      },
      onMiss: (ctx) => {
        if (distanceToRect(this.giraffes[id].getBodyBounds(), ctx.pointerX, ctx.pointerY) >= BATH_UNDRESS_DROP_DISTANCE) {
          this.undress(h);
        } else {
          this.putBack(h);
        }
        return true;
      },
    });
    if (zone.input) zone.input.enabled = false;
    return h;
  }

  /** The item goes back onto the giraffe (dropped on itself). */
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
    this.scene.tweens.add({ targets: carried, x: p.x, y: p.y, scale: 1, duration: 220, ease: 'Back.easeOut', onComplete: restore });
  }

  /** Every worn item flies off the giraffe and folds onto the towel (brushed while dressed). */
  private popOffClothes(id: GiraffeId): void {
    const giraffe = this.giraffes[id];
    let popped = false;
    for (const h of this.handles) {
      if (h.id !== id || h.carried || h.draggable.isDragging) continue;
      const item = app().store.getState().giraffes[id].outfit[h.slot];
      if (!item) continue;
      const p = giraffe.getOutfitWorldPoint(h.slot);
      h.sparkle.setVisible(false);
      h.carried = this.scene.add.image(p.x, p.y, CLOTHES[item].art).setDepth(10_001);
      giraffe.setOutfitItem(h.slot, null);
      this.undress(h);
      popped = true;
    }
    if (popped) app().sfx.play('giraffe.pickup');
  }

  private undress(h: WornHandle): void {
    const { store, sfx } = app();
    const item = store.getState().giraffes[h.id].outfit[h.slot];
    if (item) this.arriving.add(item);
    const before = store.getState();
    store.dispatch({ type: 'bath/undress', id: h.id, slot: h.slot });
    const after = store.getState();
    const target = item ? this.pileItems.get(item) : undefined;
    if (!item || after === before || !target || !h.carried) {
      if (item) this.arriving.delete(item);
      this.putBack(h);
      return;
    }
    // Fold: squash flat, tuck the sides in, then hop onto the pile.
    sfx.play('bath.fold');
    const carried = h.carried;
    target.image.setVisible(false);
    this.scene.tweens.chain({
      targets: carried,
      tweens: [
        { scaleY: 0.3, scaleX: 1.15, duration: BATH_FOLD_MS / 2, ease: 'Sine.easeInOut' },
        { scaleX: 0.75, scaleY: PILE_FOLD_SCALE_Y, angle: 8, duration: BATH_FOLD_MS / 2, ease: 'Back.easeOut' },
        { x: target.home.x, y: target.home.y, angle: 0, scaleX: target.baseScaleX, scaleY: target.baseScaleY, duration: 420, ease: 'Sine.easeInOut' },
      ],
      onComplete: () => {
        carried.destroy();
        h.carried = null;
        this.arriving.delete(item);
        const landed = this.pileItems.get(item);
        if (!landed) return;
        landed.image.setVisible(true);
        this.scene.tweens.add({ targets: landed.image, scaleY: { from: landed.baseScaleY * 0.6, to: landed.baseScaleY }, duration: 260, ease: 'Back.easeOut' });
        sfx.play('giraffe.drop');
      },
    });
  }

  private registerPileZone(): void {
    const pile = this.pilePos!;
    const unregister = registerDropZone(this.scene, {
      id: PILE_ZONE_ID,
      accepts: (drag) => drag.kind === 'clothing' && (drag.data as ClothingDragData | undefined)?.from === 'worn',
      bounds: () => new Phaser.Geom.Rectangle(pile.x - 210, pile.y - 210, 420, 260),
      priority: 1,
    });
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, unregister);
  }

  // --- Re-dress (pile → giraffe) ------------------------------------------------------

  private makePileItem(item: ItemId, owner: GiraffeId, home: { x: number; y: number }, index: number): PileItem {
    const image = this.scene.add
      .image(home.x, home.y, CLOTHES[item].art)
      .setDepth(TOWEL_DEPTH + 1 + index)
      .setName(`bath:pile:${item}`)
      .setVisible(!this.arriving.has(item));
    const baseScaleX = Math.min(1, BATH_PILE_ITEM_MAX_PX / image.width);
    const baseScaleY = PILE_FOLD_SCALE_Y * baseScaleX;
    image.setScale(baseScaleX, baseScaleY);
    const p: PileItem = { item, owner, image, home, baseScaleX, baseScaleY, draggable: null as unknown as Draggable };
    const data: ClothingDragData = { from: 'pile', id: owner, item };
    p.draggable = new Draggable(this.scene, image, {
      kind: 'clothing',
      data,
      autoPan: true,
      liftScale: 1.1,
      canDrag: () => app().store.getState().giraffes[owner].bath.rinsed && !this.arriving.has(item),
      onDragStart: () => {
        this.scene.tweens.killTweensOf(image);
        image.setData('bouncing', false).setAngle(0);
        // Unfolds while carried.
        this.scene.tweens.add({ targets: image, scaleX: 1.1, scaleY: 1.1, duration: 160 });
      },
      onDrop: (zone) => {
        if (zone.id !== bodyZoneId(owner)) return false;
        this.redress(p);
        return true;
      },
      onMiss: (ctx) => {
        // Dropped on the other giraffe: wrong size, a gentle "nope" wiggle on the way back.
        const other = GIRAFFE_IDS.find((g) => g !== owner && this.overBody(g, ctx.pointerX, ctx.pointerY));
        if (other) {
          app().sfx.play('bath.nope');
          this.scene.tweens.add({ targets: image, angle: { from: -12, to: 12 }, duration: 80, yoyo: true, repeat: 2, onComplete: () => image.setAngle(0) });
        }
        this.scene.tweens.add({ targets: image, scaleX: baseScaleX, scaleY: baseScaleY, duration: 200 });
        return false; // snap back to the pile
      },
      onTap: () => {
        this.scene.tweens.add({ targets: image, angle: { from: -8, to: 8 }, duration: 90, yoyo: true, repeat: 1, onComplete: () => image.setAngle(0) });
      },
    });
    return p;
  }

  private redress(p: PileItem): void {
    const { store, sfx } = app();
    const before = store.getState();
    store.dispatch({ type: 'bath/redress', id: p.owner, item: p.item });
    const after = store.getState();
    if (after === before) return;
    sfx.play('bath.dress');
    const giraffe = this.giraffes[p.owner];
    this.sparkleAround(giraffe.getOutfitWorldPoint(CLOTHES[p.item].slot), 4);
    if (after.giraffes[p.owner].bath.pile.length === 0) {
      this.scene.time.delayedCall(250, () => giraffe.celebrate());
    }
  }

  private overBody(id: GiraffeId, x: number, y: number): boolean {
    return distanceToRect(this.giraffes[id].getBodyBounds(), x, y) <= BATH_REDRESS_DROP_MARGIN;
  }

  private registerBodyZone(id: GiraffeId): void {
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
      id: bodyZoneId(id),
      accepts: (drag) => {
        const data = drag.data as ClothingDragData | undefined;
        return drag.kind === 'clothing' && data?.from === 'pile' && fits(data.item, id);
      },
      contains: (x, y) => this.overBody(id, x, y),
      highlight,
      priority: 2,
    });
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, unregister);
  }

  private sparkleAround(p: { x: number; y: number }, count: number): void {
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2;
      const s = this.scene.add.image(p.x, p.y, BATH_TEXTURE.sparkle).setDepth(HANDLE_DEPTH + 5).setScale(0.3);
      this.scene.tweens.add({
        targets: s,
        x: p.x + Math.cos(a) * 110,
        y: p.y + Math.sin(a) * 90,
        scale: 0.9,
        alpha: 0,
        angle: 90,
        duration: 600,
        ease: 'Sine.easeOut',
        onComplete: () => s.destroy(),
      });
    }
  }

  // --- Test hooks -------------------------------------------------------------------

  /** Bath status of a giraffe (tests). */
  status(id: GiraffeId): { atBath: boolean; step: BathStep | null; coverage: number; scrubbed: boolean; bubbles: number } {
    const s = this.sessions[id];
    return {
      atBath: s.grid !== null,
      step: this.stepOf(id),
      coverage: s.grid ? coverage(s.grid) : 0,
      scrubbed: s.scrubbed,
      bubbles: s.bubbles.size,
    };
  }

  /** World points over every body cell, row by row in a zigzag (tests: a scrub/rinse stroke). */
  strokePath(id: GiraffeId): { x: number; y: number }[] {
    const s = this.sessions[id];
    const g = this.giraffes[id];
    if (!s.grid) return [];
    const grid = s.grid;
    const out: { x: number; y: number }[] = [];
    for (let r = 0; r < grid.rows; r++) {
      const row: { x: number; y: number }[] = [];
      for (let c = 0; c < grid.cols; c++) {
        const i = r * grid.cols + c;
        if (!grid.mask[i]) continue;
        const p = cellCenter(grid, i);
        row.push({ x: g.x + p.x, y: g.y + p.y });
      }
      if (r % 2 === 1) row.reverse();
      out.push(...row);
    }
    return out;
  }

  toolPoint(tool: BathTool): { x: number; y: number } | null {
    const t = this.tools.find((x) => x.kind === tool);
    return t ? { ...t.home } : null;
  }

  pilePoint(): { x: number; y: number } | null {
    return this.pilePos ? { ...this.pilePos } : null;
  }

  pileItemPoint(item: ItemId): { x: number; y: number } | null {
    const p = this.pileItems.get(item);
    return p && p.image.visible ? { ...p.home } : null;
  }

  /** Where a worn item can be grabbed right now (only during the undress step), or null. */
  wornItemPoint(id: GiraffeId, slot: ClothingSlot): { x: number; y: number } | null {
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
