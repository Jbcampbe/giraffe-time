/**
 * THE shared drag-and-drop helper. Every drag in the game goes through here (build plan §2).
 * Its API is locked after M2 (milestones M3–M7 build on it in parallel): add options, don't
 * change existing ones.
 *
 * Kinds in use: 'giraffe' (World), 'cart-handle' (Cart), 'food' (Feeding, data: FoodDragData),
 * 'clothing' (Bath, data: ClothingDragData), 'bath-tool' (Bath brush / watering can).
 * Drop-zone ids in use: 'cart', 'mouth:<giraffeId>', 'bath:pile', 'body:<giraffeId>'.
 *
 * - Pointer events only, so touch and mouse behave the same.
 * - Hit areas are at least MIN_HIT_AREA_PX square.
 * - Drop zones are registered per scene; while dragging, every zone that accepts the item is
 *   highlighted, and the one under the drop point glows brighter.
 * - A drop outside any accepting zone is a miss: onMiss runs, then (unless onMiss handled it)
 *   the item tweens back to where it was picked up.
 * - A pointer that starts a drag is "claimed", so background camera panning ignores it
 *   (see `isPointerClaimed`). Dragging an object never pans the world, except the optional
 *   edge auto-pan (`autoPan`) that scrolls the camera while the pointer rests near a screen edge.
 *
 * Usage:
 *
 *   registerDropZone(scene, {
 *     id: 'mouth:mommy',
 *     accepts: (drag) => drag.kind === 'food',
 *     contains: (x, y) => Phaser.Math.Distance.Between(x, y, mouth.x, mouth.y) < 80,
 *     bounds: () => new Phaser.Geom.Rectangle(mouth.x - 80, mouth.y - 80, 160, 160),
 *   });
 *   new Draggable(scene, apple, {
 *     kind: 'food',
 *     data: { food: 'apple' },
 *     onDrop: (zone) => { scene.feed(zone.id); },  // return false to treat as a miss
 *   });                                            // a miss snaps back automatically
 */
import Phaser from 'phaser';
import { edgePanVelocity } from '../state/world';
import { DRAG_THRESHOLD_PX, MIN_HIT_AREA_PX, SNAP_BACK_MS } from '../tuning';

export type HighlightState = 'off' | 'valid' | 'hover';

/** Anything with a position that can be dragged (Image, Container, Sprite, ...). */
export type DragTarget = Phaser.GameObjects.GameObject &
  Phaser.GameObjects.Components.Transform & {
    depth?: number;
    setDepth?(value: number): unknown;
  };

/** What a drop zone gets to look at when deciding whether it accepts a drag. */
export interface DragInfo {
  /** Free-form category, e.g. 'giraffe', 'food', 'clothing', 'brush'. */
  kind: string;
  /** Anything the item wants to tell zones (e.g. { food: 'apple' }). */
  data?: unknown;
  target: DragTarget;
}

export interface DropZone {
  id: string;
  /** Which drags this zone accepts (default: every drag). */
  accepts?(drag: DragInfo): boolean;
  /** Hit test, in the scene's world coordinates. Defaults to `bounds().contains`. */
  contains?(x: number, y: number): boolean;
  /** World-space bounds, used by the default hit test and the default highlight. */
  bounds?(): Phaser.Geom.Rectangle;
  /** Custom highlight. If omitted, a soft glowing outline is drawn around `bounds()`. */
  highlight?(state: HighlightState): void;
  /** When zones overlap, the higher priority wins (default 0). */
  priority?: number;
}

/** Positions passed to callbacks, all in world coordinates. */
export interface DragContext {
  /** The target's current position (its parent's coordinates; world for top-level objects). */
  x: number;
  y: number;
  /** The pointer, in world coordinates. */
  pointerX: number;
  pointerY: number;
  /** Where the target was when the drag started. */
  startX: number;
  startY: number;
  pointer: Phaser.Input.Pointer;
}

export interface DraggableOptions {
  kind: string;
  data?: unknown;
  /**
   * Hit area in the target's local (unscaled) units, relative to its position (origin point).
   * It is grown to at least MIN_HIT_AREA_PX on each side. Default: the target's own frame/size.
   */
  hitArea?: Phaser.Geom.Rectangle;
  /** Point tested against drop zones: the pointer (default) or the target's position. */
  dropPoint?: 'pointer' | 'target';
  /** Whether the target follows the pointer (default true). */
  move?: boolean;
  /** Adjusts the position while dragging, e.g. to keep a cart on a horizontal line. */
  constrain?(x: number, y: number): { x: number; y: number };
  /** Pan the camera while the pointer is near a screen edge (default false). */
  autoPan?: boolean;
  /** Tween back to the start on a miss (default true). */
  snapBack?: boolean;
  /** Scale multiplier while held (default 1.06). */
  liftScale?: number;
  /** Depth while held (default 10000), so the item is on top. null keeps its depth. */
  liftDepth?: number | null;
  /** Return false to refuse a drag right now. */
  canDrag?(): boolean;
  onDragStart?(ctx: DragContext): void;
  onDragMove?(ctx: DragContext): void;
  /** Dropped on an accepting zone. Return false to treat it as a miss instead. */
  onDrop?(zone: DropZone, ctx: DragContext): boolean | void;
  /** Dropped outside every accepting zone. Return true if handled (skips the snap-back). */
  onMiss?(ctx: DragContext): boolean | void;
  /** Pressed and released without moving. */
  onTap?(ctx: DragContext): void;
}

// --- Per-scene registry ------------------------------------------------------

interface Registry {
  zones: Set<DropZone>;
  claimed: Set<number>;
  glows: Map<DropZone, Phaser.GameObjects.Graphics>;
}

const registries = new WeakMap<Phaser.Scene, Registry>();

function registry(scene: Phaser.Scene): Registry {
  let reg = registries.get(scene);
  if (!reg) {
    const fresh: Registry = { zones: new Set(), claimed: new Set(), glows: new Map() };
    registries.set(scene, fresh);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const glow of fresh.glows.values()) glow.destroy();
      registries.delete(scene);
    });
    reg = fresh;
  }
  return reg;
}

/** Adds a drop zone to the scene. Returns a function that removes it. */
export function registerDropZone(scene: Phaser.Scene, zone: DropZone): () => void {
  const reg = registry(scene);
  reg.zones.add(zone);
  return () => {
    setHighlight(scene, zone, 'off');
    reg.zones.delete(zone);
    reg.glows.get(zone)?.destroy();
    reg.glows.delete(zone);
  };
}

/** True while `pointer` is pressing a Draggable (so camera panning must ignore it). */
export function isPointerClaimed(scene: Phaser.Scene, pointer: Phaser.Input.Pointer): boolean {
  return registries.get(scene)?.claimed.has(pointer.id) ?? false;
}

/** True while anything in the scene is being dragged. */
export function isAnyDragActive(scene: Phaser.Scene): boolean {
  return (registries.get(scene)?.claimed.size ?? 0) > 0;
}

function zoneContains(zone: DropZone, x: number, y: number): boolean {
  if (zone.contains) return zone.contains(x, y);
  return zone.bounds?.().contains(x, y) ?? false;
}

function setHighlight(scene: Phaser.Scene, zone: DropZone, state: HighlightState): void {
  if (zone.highlight) {
    zone.highlight(state);
    return;
  }
  const reg = registry(scene);
  let glow = reg.glows.get(zone);
  if (state === 'off') {
    if (glow) {
      scene.tweens.killTweensOf(glow);
      glow.setVisible(false);
    }
    return;
  }
  const rect = zone.bounds?.();
  if (!rect) return;
  if (!glow) {
    glow = scene.add.graphics().setDepth(9_000);
    reg.glows.set(zone, glow);
  }
  glow.clear();
  const hover = state === 'hover';
  glow.fillStyle(0xfff6b0, hover ? 0.35 : 0.15);
  glow.fillRoundedRect(rect.x, rect.y, rect.width, rect.height, 40);
  glow.lineStyle(hover ? 14 : 10, hover ? 0xffd23f : 0xffffff, 0.9);
  glow.strokeRoundedRect(rect.x, rect.y, rect.width, rect.height, 40);
  glow.setVisible(true);
  scene.tweens.killTweensOf(glow);
  glow.setAlpha(1);
  if (!hover) {
    scene.tweens.add({ targets: glow, alpha: 0.45, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }
}

// --- Draggable ---------------------------------------------------------------

interface Press {
  pointer: Phaser.Input.Pointer;
  startPointer: Phaser.Math.Vector2;
  startX: number;
  startY: number;
  /** Where a missed drop snaps back to (the start, or where an interrupted snap-back was headed). */
  restX: number;
  restY: number;
  startScaleX: number;
  startScaleY: number;
  startDepth: number | undefined;
  dragging: boolean;
  /** Last pointer world position handled, so unchanged frames are skipped. */
  lastX: number;
  lastY: number;
  accepting: DropZone[];
  hovered: DropZone | null;
}

export class Draggable {
  readonly info: DragInfo;
  private press: Press | null = null;
  /** Destination of a running snap-back tween (so grabbing mid-flight still snaps home). */
  private snapping: { x: number; y: number; tween: Phaser.Tweens.Tween } | null = null;
  private enabled = true;
  private destroyed = false;

  constructor(
    private readonly scene: Phaser.Scene,
    readonly target: DragTarget,
    private readonly options: DraggableOptions,
  ) {
    this.info = { kind: options.kind, data: options.data, target };
    target.setInteractive(this.hitArea(), Phaser.Geom.Rectangle.Contains);
    if (target.input) target.input.cursor = 'grab';

    target.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, this.onDown, this);
    scene.input.on(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    scene.input.on(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    scene.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.onUpdate, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
    target.once(Phaser.GameObjects.Events.DESTROY, () => this.destroy());
  }

  get isDragging(): boolean {
    return this.press?.dragging ?? false;
  }

  /** Disabled items ignore presses (an in-progress drag is cancelled). */
  setEnabled(enabled: boolean): this {
    this.enabled = enabled;
    if (!enabled) this.cancel();
    return this;
  }

  /** Ends any drag right away, leaving the target where it is (no callbacks, no snap-back). */
  cancel(): void {
    const press = this.press;
    if (!press) return;
    this.release(press);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.cancel();
    this.target.off(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, this.onDown, this);
    this.scene.input?.off(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    this.scene.input?.off(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    this.scene.input?.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
    this.scene.events?.off(Phaser.Scenes.Events.UPDATE, this.onUpdate, this);
  }

  private hitArea(): Phaser.Geom.Rectangle {
    const t = this.target as DragTarget & {
      width?: number;
      height?: number;
      displayOriginX?: number;
      displayOriginY?: number;
    };
    const ox = t.displayOriginX ?? 0;
    const oy = t.displayOriginY ?? 0;
    let rect = this.options.hitArea ? Phaser.Geom.Rectangle.Clone(this.options.hitArea) : undefined;
    if (!rect) {
      // The object's own frame/size (local, unscaled units), relative to its origin point.
      const w = t.width || MIN_HIT_AREA_PX;
      const h = t.height || MIN_HIT_AREA_PX;
      rect = t.width ? new Phaser.Geom.Rectangle(-ox, -oy, w, h) : new Phaser.Geom.Rectangle(-w / 2, -h / 2, w, h);
    }
    if (rect.width < MIN_HIT_AREA_PX) {
      rect.x = rect.centerX - MIN_HIT_AREA_PX / 2;
      rect.width = MIN_HIT_AREA_PX;
    }
    if (rect.height < MIN_HIT_AREA_PX) {
      rect.y = rect.centerY - MIN_HIT_AREA_PX / 2;
      rect.height = MIN_HIT_AREA_PX;
    }
    // Phaser hit-tests in local space measured from the display origin (top-left for images).
    rect.x += ox;
    rect.y += oy;
    return rect;
  }

  private worldPoint(pointer: Phaser.Input.Pointer): Phaser.Math.Vector2 {
    return this.scene.cameras.main.getWorldPoint(pointer.x, pointer.y);
  }

  private context(press: Press): DragContext {
    const p = this.worldPoint(press.pointer);
    return {
      x: this.target.x,
      y: this.target.y,
      pointerX: p.x,
      pointerY: p.y,
      startX: press.startX,
      startY: press.startY,
      pointer: press.pointer,
    };
  }

  private onDown(pointer: Phaser.Input.Pointer): void {
    if (this.destroyed || !this.enabled || this.press) return;
    if (this.options.canDrag && !this.options.canDrag()) return;
    const reg = registry(this.scene);
    if (reg.claimed.has(pointer.id)) return; // another item already took this pointer
    reg.claimed.add(pointer.id);
    // Running tweens (a walk, a hint bounce, a snap-back) are only stopped once a real drag
    // starts (beginDrag): a plain tap must not freeze an animation halfway.
    this.press = {
      pointer,
      startPointer: this.worldPoint(pointer),
      startX: this.target.x,
      startY: this.target.y,
      restX: this.target.x,
      restY: this.target.y,
      startScaleX: this.target.scaleX,
      startScaleY: this.target.scaleY,
      startDepth: this.target.depth,
      dragging: false,
      lastX: Number.NaN,
      lastY: Number.NaN,
      accepting: [],
      hovered: null,
    };
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    const press = this.press;
    if (!press || pointer.id !== press.pointer.id) return;
    this.follow(press);
  }

  private onUpdate(_time: number, delta: number): void {
    const press = this.press;
    if (!press) return;
    // A scene above this one (e.g. the HUD) can swallow the pointer's move/up events, so
    // also poll the pointer itself: let go is let go, wherever it happened.
    if (!press.pointer.isDown) {
      this.onUp(press.pointer);
      return;
    }
    this.follow(press);
    if (!press.dragging) return;
    if (this.options.autoPan) {
      const cam = this.scene.cameras.main;
      const v = edgePanVelocity(press.pointer.x, cam.width);
      if (v !== 0) {
        const before = cam.scrollX;
        // Clamp now (Phaser otherwise clamps on render) so world points stay exact.
        cam.scrollX = cam.useBounds ? cam.clampX(before + (v * delta) / 1000) : before + (v * delta) / 1000;
        if (cam.scrollX !== before) this.follow(press);
      }
    }
  }

  private follow(press: Press): void {
    const now = this.worldPoint(press.pointer);
    if (now.x === press.lastX && now.y === press.lastY) return;
    const dx = now.x - press.startPointer.x;
    const dy = now.y - press.startPointer.y;

    if (!press.dragging) {
      if (Math.hypot(press.pointer.x - press.pointer.downX, press.pointer.y - press.pointer.downY) < DRAG_THRESHOLD_PX) {
        return;
      }
      this.beginDrag(press);
    }
    press.lastX = now.x;
    press.lastY = now.y;

    if (this.options.move !== false) {
      const parentScale = this.target.parentContainer?.getWorldTransformMatrix();
      const sx = parentScale?.scaleX || 1;
      const sy = parentScale?.scaleY || 1;
      let x = press.startX + dx / sx;
      let y = press.startY + dy / sy;
      if (this.options.constrain) ({ x, y } = this.options.constrain(x, y));
      this.target.setPosition(x, y);
    }

    this.updateHover(press, now);
    this.options.onDragMove?.(this.context(press));
  }

  private beginDrag(press: Press): void {
    press.dragging = true;
    // Take over from any running tween and pick the item up from where it is now. If it was
    // still snapping back from a missed drop, a new miss snaps it to that same spot.
    const snap =
      this.snapping && this.scene.tweens.getTweensOf(this.target).includes(this.snapping.tween) ? this.snapping : null;
    this.snapping = null;
    this.scene.tweens.killTweensOf(this.target);
    press.startX = this.target.x;
    press.startY = this.target.y;
    press.restX = snap?.x ?? press.startX;
    press.restY = snap?.y ?? press.startY;
    press.startScaleX = this.target.scaleX;
    press.startScaleY = this.target.scaleY;
    press.startDepth = this.target.depth;
    if (this.target.input) this.target.input.cursor = 'grabbing';
    const lift = this.options.liftScale ?? 1.06;
    this.target.setScale(press.startScaleX * lift, press.startScaleY * lift);
    const depth = this.options.liftDepth === undefined ? 10_000 : this.options.liftDepth;
    if (depth !== null) this.target.setDepth?.(depth);

    const reg = registry(this.scene);
    press.accepting = [...reg.zones].filter((z) => z.accepts?.(this.info) ?? true);
    for (const zone of press.accepting) setHighlight(this.scene, zone, 'valid');
    this.options.onDragStart?.(this.context(press));
  }

  private dropPoint(pointerWorld: Phaser.Math.Vector2): { x: number; y: number } {
    if (this.options.dropPoint === 'target') {
      const m = this.target.getWorldTransformMatrix();
      return { x: m.tx, y: m.ty };
    }
    return pointerWorld;
  }

  private updateHover(press: Press, pointerWorld: Phaser.Math.Vector2): void {
    const p = this.dropPoint(pointerWorld);
    let best: DropZone | null = null;
    for (const zone of press.accepting) {
      if (!zoneContains(zone, p.x, p.y)) continue;
      if (!best || (zone.priority ?? 0) > (best.priority ?? 0)) best = zone;
    }
    if (best === press.hovered) return;
    if (press.hovered) setHighlight(this.scene, press.hovered, 'valid');
    if (best) setHighlight(this.scene, best, 'hover');
    press.hovered = best;
  }

  private release(press: Press): void {
    this.press = null;
    registries.get(this.scene)?.claimed.delete(press.pointer.id);
    if (this.target.input) this.target.input.cursor = 'grab';
    if (press.dragging) {
      for (const zone of press.accepting) setHighlight(this.scene, zone, 'off');
      this.target.setScale(press.startScaleX, press.startScaleY);
      if (press.startDepth !== undefined) this.target.setDepth?.(press.startDepth);
    }
  }

  private onUp(pointer: Phaser.Input.Pointer): void {
    const press = this.press;
    if (!press || pointer.id !== press.pointer.id) return;
    if (press.dragging) this.updateHover(press, this.worldPoint(pointer));
    const ctx = this.context(press);
    const zone = press.hovered;
    const wasDragging = press.dragging;
    this.release(press);

    if (!wasDragging) {
      this.options.onTap?.(ctx);
      return;
    }
    if (zone && this.options.onDrop && this.options.onDrop(zone, ctx) !== false) return;
    if (this.options.onMiss?.(ctx) === true) return;
    if (this.options.snapBack !== false) this.snapBack(press);
  }

  private snapBack(press: Press): void {
    const x = press.restX;
    const y = press.restY;
    const tween = this.scene.tweens.add({ targets: this.target, x, y, duration: SNAP_BACK_MS, ease: 'Back.easeOut' });
    this.snapping = { x, y, tween };
  }
}
