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
  private readonly wheels: Phaser.GameObjects.Graphics[] = [];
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
    const g = this.scene.add.graphics();
    g.fillStyle(WOOD_DARK, 1);
    g.fillRoundedRect(-HALF_WIDTH + 14, WALL_TOP - 22, HALF_WIDTH * 2 - 28, -WALL_TOP - CART_FLOOR_HEIGHT + 60, 26);
    g.lineStyle(6, OUTLINE, 1);
    g.strokeRoundedRect(-HALF_WIDTH + 14, WALL_TOP - 22, HALF_WIDTH * 2 - 28, -WALL_TOP - CART_FLOOR_HEIGHT + 60, 26);
    this.back.add(g);
  }

  private drawFront(): void {
    const s = this.scene;
    // Handle pole, behind the wall.
    const pole = s.add.graphics();
    pole.lineStyle(16, OUTLINE, 1);
    pole.lineBetween(HALF_WIDTH - 20, -CART_FLOOR_HEIGHT - 50, GRIP.x, GRIP.y);
    pole.lineStyle(9, 0xc98a4b, 1);
    pole.lineBetween(HALF_WIDTH - 20, -CART_FLOOR_HEIGHT - 50, GRIP.x, GRIP.y);

    const wall = s.add.graphics();
    const h = -WALL_TOP - 20;
    wall.fillStyle(WOOD, 1);
    wall.fillRoundedRect(-HALF_WIDTH, WALL_TOP, HALF_WIDTH * 2, h, 28);
    wall.lineStyle(7, OUTLINE, 1);
    wall.strokeRoundedRect(-HALF_WIDTH, WALL_TOP, HALF_WIDTH * 2, h, 28);
    // Planks and a sunny trim stripe.
    wall.lineStyle(4, WOOD_DARK, 1);
    for (const px of [-70, 70]) wall.lineBetween(px, WALL_TOP + 14, px, WALL_TOP + h - 14);
    wall.fillStyle(TRIM, 1);
    wall.fillRoundedRect(-HALF_WIDTH + 18, WALL_TOP + 14, HALF_WIDTH * 2 - 36, 16, 8);
    // A heart on the side: it's a cute cart.
    wall.fillStyle(0xffffff, 0.95);
    const hy = WALL_TOP + h * 0.5;
    wall.fillCircle(-12, hy - 7, 14);
    wall.fillCircle(12, hy - 7, 14);
    wall.fillTriangle(-26, hy, 26, hy, 0, hy + 26);

    this.front.add([pole, wall]);
    for (const wx of WHEEL_XS) {
      const wheel = s.add.graphics({ x: wx, y: -WHEEL_RADIUS });
      wheel.fillStyle(0x5b3a22, 1);
      wheel.fillCircle(0, 0, WHEEL_RADIUS);
      wheel.fillStyle(0xffe08a, 1);
      wheel.fillCircle(0, 0, WHEEL_RADIUS - 12);
      wheel.lineStyle(7, 0x5b3a22, 1);
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3;
        wheel.lineBetween(-Math.cos(a) * (WHEEL_RADIUS - 12), -Math.sin(a) * (WHEEL_RADIUS - 12), Math.cos(a) * (WHEEL_RADIUS - 12), Math.sin(a) * (WHEEL_RADIUS - 12));
      }
      wheel.fillStyle(0x5b3a22, 1);
      wheel.fillCircle(0, 0, 12);
      this.wheels.push(wheel);
      this.front.add(wheel);
    }

    // The grip: a big bright ring that says "pull me".
    const grip = s.add.graphics({ x: GRIP.x, y: GRIP.y }).setName('grip');
    grip.fillStyle(OUTLINE, 1);
    grip.fillCircle(0, 0, 40);
    grip.fillStyle(TRIM, 1);
    grip.fillCircle(0, 0, 33);
    grip.fillStyle(0xffffff, 0.6);
    grip.fillCircle(-10, -10, 10);
    this.front.add(grip);
    s.tweens.add({ targets: grip, scale: 1.08, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }
}
