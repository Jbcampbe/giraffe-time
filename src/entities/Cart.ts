/**
 * The cart: both giraffes fit (one seat each). Drop a giraffe on it to climb in, then drag
 * the handle to pull it along the ground; riders move with it.
 *
 * Drawn in two layers so riders sit *inside*: the back wall (behind riders) and the front
 * wall + wheels + handle (in front of riders). The handle grip is an invisible, large drag
 * target that goes through Draggable like every other drag.
 */
import Phaser from 'phaser';
import type { GiraffeId } from '../state/schema';
import { CART_FLOOR_HEIGHT, cartSeatPosition, clampCartX, isInCartDropZone, type Point } from '../state/world';
import { CART_DROP_HALF_WIDTH, CART_DROP_HEIGHT, CART_Y } from '../tuning';
import { bakeCanvas, clipped, css, ellipsePath, heartPath, line, outlined, roundRectPath, softDot } from './canvasArt';
import { Draggable, registerDropZone, type DropZone } from './Draggable';
import type { Giraffe } from './Giraffe';

const HALF_WIDTH = 210;
const WALL_TOP = -CART_FLOOR_HEIGHT - 120;
const WHEEL_RADIUS = 52;
const WHEEL_XS = [-128, 128] as const;
/** The grip, relative to the cart's (x, CART_Y). */
const GRIP = { x: 350, y: -150 } as const;
const GRIP_HIT = 150;

const WOOD = 0xe0533d;
const WOOD_DARK = 0xb63c2c;
const TRIM = 0xffd23f;
const OUTLINE = 0x7a3322;

export interface CartOptions {
  /** The player let go of the handle; persist the cart position here. */
  onPullEnd?(x: number): void;
  onPullStart?(): void;
}

export class Cart {
  readonly back: Phaser.GameObjects.Container;
  readonly front: Phaser.GameObjects.Container;
  /** Invisible drag target over the handle grip. */
  readonly grip: Phaser.GameObjects.Zone;
  readonly handle: Draggable;
  readonly dropZone: DropZone;
  private readonly wheels: Phaser.GameObjects.Image[] = [];
  private readonly riderMap = new Map<GiraffeId, Giraffe>();
  private cartX: number;
  private pullOffset = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    x: number,
    options: CartOptions = {},
  ) {
    this.cartX = clampCartX(x);
    this.back = scene.add.container(this.cartX, CART_Y).setDepth(CART_Y - 2);
    this.front = scene.add.container(this.cartX, CART_Y).setDepth(CART_Y);
    this.drawBack();
    this.drawFront();

    this.grip = scene.add.zone(this.cartX + GRIP.x, CART_Y + GRIP.y, GRIP_HIT, GRIP_HIT);
    this.handle = new Draggable(scene, this.grip, {
      kind: 'cart-handle',
      autoPan: true,
      liftScale: 1,
      liftDepth: null,
      snapBack: false,
      constrain: (gx) => ({ x: clampCartX(gx - GRIP.x) + GRIP.x, y: CART_Y + GRIP.y }),
      onDragStart: () => {
        this.pullOffset = 0;
        options.onPullStart?.();
      },
      onDragMove: (ctx) => this.setX(ctx.x - GRIP.x),
      // Letting go of the handle anywhere just leaves the cart where it is.
      onMiss: () => {
        this.setX(this.cartX);
        options.onPullEnd?.(this.cartX);
        return true;
      },
    });

    this.dropZone = {
      id: 'cart',
      accepts: (drag) => drag.kind === 'giraffe',
      contains: (px, py) => isInCartDropZone({ x: px, y: py }, this.cartX),
      bounds: () =>
        new Phaser.Geom.Rectangle(
          this.cartX - CART_DROP_HALF_WIDTH,
          CART_Y - CART_DROP_HEIGHT,
          CART_DROP_HALF_WIDTH * 2,
          CART_DROP_HEIGHT + 40,
        ),
      priority: 1,
    };
    const unregister = registerDropZone(scene, this.dropZone);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, unregister);
  }

  get x(): number {
    return this.cartX;
  }

  /** Moves the cart (clamped to the world) and its riders. Wheels roll. */
  setX(x: number): this {
    const next = clampCartX(x);
    const dx = next - this.cartX;
    this.cartX = next;
    this.back.x = next;
    this.front.x = next;
    if (!this.handle.isDragging) this.grip.setPosition(next + GRIP.x, CART_Y + GRIP.y);
    for (const wheel of this.wheels) wheel.rotation += dx / WHEEL_RADIUS;
    this.pullOffset += Math.abs(dx);
    for (const g of this.riderMap.values()) this.seat(g, Math.sin(this.pullOffset / 40) * 3);
    return this;
  }

  /** Seats a giraffe in its own spot (both always fit). */
  addRider(giraffe: Giraffe): this {
    this.riderMap.set(giraffe.id, giraffe);
    giraffe.stopWalking().setFacing(1).setRiding(true);
    this.seat(giraffe);
    return this;
  }

  removeRider(giraffe: Giraffe): this {
    this.riderMap.delete(giraffe.id);
    giraffe.setRiding(false);
    return this;
  }

  hasRider(giraffe: Giraffe): boolean {
    return this.riderMap.get(giraffe.id) === giraffe;
  }

  get riders(): Giraffe[] {
    return [...this.riderMap.values()];
  }

  seatPosition(id: GiraffeId): Point {
    return cartSeatPosition(id, this.cartX);
  }

  /** World position of the handle grip (for tests and hints). */
  handleWorldPoint(): Point {
    return { x: this.cartX + GRIP.x, y: CART_Y + GRIP.y };
  }

  private seat(giraffe: Giraffe, bounce = 0): void {
    const p = this.seatPosition(giraffe.id);
    giraffe.setPosition(p.x, p.y + bounce);
    // Between the back wall and the front wall; the baby sits in front of mommy.
    giraffe.setDepth(CART_Y - 1.5 + (giraffe.id === 'baby' ? 0.5 : 0));
  }

  private drawBack(): void {
    ensureCartTextures(this.scene);
    this.back.add(this.scene.add.image(0, 0, CART_TEXTURE.back).setOrigin(...originOf(BACK_BOX)));
  }

  private drawFront(): void {
    const s = this.scene;
    ensureCartTextures(s);
    // Handle pole (behind the wall), the wall, the wheels and the grip: baked once, shown as Images.
    const pole = s.add.image(0, 0, CART_TEXTURE.pole).setOrigin(...originOf(POLE_BOX));
    const wall = s.add.image(0, 0, CART_TEXTURE.wall).setOrigin(...originOf(WALL_BOX));
    this.front.add([pole, wall]);
    for (const wx of WHEEL_XS) {
      const wheel = s.add.image(wx, -WHEEL_RADIUS, CART_TEXTURE.wheel);
      this.wheels.push(wheel);
      this.front.add(wheel);
    }

    // The grip: a big bright ring that says "pull me".
    const grip = s.add.image(GRIP.x, GRIP.y, CART_TEXTURE.grip).setName('grip');
    this.front.add(grip);
    s.tweens.add({ targets: grip, scale: 1.08, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }
}

// --- Art (M9): drawn once with the canvas API, baked into textures --------------------------

export const CART_TEXTURE = {
  back: 'cart.back',
  pole: 'cart.pole',
  wall: 'cart.wall',
  wheel: 'cart.wheel',
  grip: 'cart.grip',
} as const;

const WALL_H = -WALL_TOP - 20;
const BACK_BOX = { left: -HALF_WIDTH, top: WALL_TOP - 30, right: HALF_WIDTH, bottom: -CART_FLOOR_HEIGHT + 44 };
const POLE_BOX = { left: HALF_WIDTH - 40, top: GRIP.y - 20, right: GRIP.x + 20, bottom: -CART_FLOOR_HEIGHT - 30 };
const WALL_BOX = { left: -HALF_WIDTH - 8, top: WALL_TOP - 8, right: HALF_WIDTH + 8, bottom: WALL_TOP + WALL_H + 8 };
const WHEEL_BOX = { left: -WHEEL_RADIUS - 4, top: -WHEEL_RADIUS - 4, right: WHEEL_RADIUS + 4, bottom: WHEEL_RADIUS + 4 };
const GRIP_BOX = { left: -44, top: -44, right: 44, bottom: 44 };

function originOf(box: { left: number; top: number; right: number; bottom: number }): [number, number] {
  return [-box.left / (box.right - box.left), -box.top / (box.bottom - box.top)];
}

function ensureCartTextures(scene: Phaser.Scene): void {
  bakeCanvas(scene, { key: CART_TEXTURE.back, ...BACK_BOX }, (ctx) => {
    const p = roundRectPath(-HALF_WIDTH + 14, WALL_TOP - 22, HALF_WIDTH * 2 - 28, -WALL_TOP - CART_FLOOR_HEIGHT + 60, 26);
    outlined(ctx, p, css(WOOD_DARK), OUTLINE, 4);
    clipped(ctx, p, () => {
      for (let y = WALL_TOP - 4; y < 0; y += 30) {
        line(ctx, 0x9a3024, 3, (c) => {
          c.moveTo(-HALF_WIDTH, y);
          c.lineTo(HALF_WIDTH, y);
        }, 0.6);
      }
    });
  });
  bakeCanvas(scene, { key: CART_TEXTURE.pole, ...POLE_BOX }, (ctx) => {
    const pole = (c: CanvasRenderingContext2D): void => {
      c.moveTo(HALF_WIDTH - 20, -CART_FLOOR_HEIGHT - 50);
      c.lineTo(GRIP.x, GRIP.y);
    };
    line(ctx, OUTLINE, 18, pole);
    line(ctx, 0xc98a4b, 10, pole);
    line(ctx, 0xe8b77a, 3, pole, 0.8);
  });
  bakeCanvas(scene, { key: CART_TEXTURE.wall, ...WALL_BOX }, (ctx) => {
    const wall = roundRectPath(-HALF_WIDTH, WALL_TOP, HALF_WIDTH * 2, WALL_H, 28);
    const g = ctx.createLinearGradient(0, WALL_TOP, 0, WALL_TOP + WALL_H);
    g.addColorStop(0, css(0xf0664e));
    g.addColorStop(1, css(WOOD));
    outlined(ctx, wall, g, OUTLINE, 4);
    clipped(ctx, wall, () => {
      for (const px of [-70, 70]) {
        line(ctx, WOOD_DARK, 4, (c) => {
          c.moveTo(px, WALL_TOP + 14);
          c.lineTo(px, WALL_TOP + WALL_H - 14);
        });
      }
      ctx.fillStyle = css(TRIM);
      ctx.fill(roundRectPath(-HALF_WIDTH + 18, WALL_TOP + 14, HALF_WIDTH * 2 - 36, 16, 8));
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fill(roundRectPath(-HALF_WIDTH + 26, WALL_TOP + 16, HALF_WIDTH - 20, 5, 3));
      softDot(ctx, 0, WALL_TOP + WALL_H, HALF_WIDTH, 20, 0x8a2a1e, 0.35);
    });
    // A heart on the side: it's a cute cart.
    outlined(ctx, heartPath(0, WALL_TOP + WALL_H * 0.52, 56), '#ffffff', 0xd94a5a, 3);
    softDot(ctx, -10, WALL_TOP + WALL_H * 0.45, 7, 5, 0xffd6e0, 0.9);
  });
  bakeCanvas(scene, { key: CART_TEXTURE.wheel, ...WHEEL_BOX }, (ctx) => {
    const r = WHEEL_RADIUS;
    outlined(ctx, ellipsePath(0, 0, r - 2, r - 2), css(0x5b3a22), 0x3f2716, 2);
    ctx.fillStyle = css(0xffe08a);
    ctx.fill(ellipsePath(0, 0, r - 12, r - 12));
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3;
      line(ctx, 0x5b3a22, 7, (c) => {
        c.moveTo(-Math.cos(a) * (r - 12), -Math.sin(a) * (r - 12));
        c.lineTo(Math.cos(a) * (r - 12), Math.sin(a) * (r - 12));
      });
    }
    outlined(ctx, ellipsePath(0, 0, 12, 12), css(TRIM), 0x5b3a22, 3);
    line(ctx, 0xffffff, 4, (c) => c.arc(0, 0, r - 7, Math.PI * 1.1, Math.PI * 1.45), 0.4);
  });
  bakeCanvas(scene, { key: CART_TEXTURE.grip, ...GRIP_BOX }, (ctx) => {
    const g = ctx.createRadialGradient(-10, -10, 4, 0, 0, 36);
    g.addColorStop(0, css(0xfff0a0));
    g.addColorStop(1, css(TRIM));
    outlined(ctx, ellipsePath(0, 0, 35, 35), g, OUTLINE, 5);
    softDot(ctx, -11, -12, 10, 8, 0xffffff, 0.8);
  });
}
