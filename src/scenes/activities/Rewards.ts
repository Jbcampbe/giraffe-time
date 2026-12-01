/**
 * Surprise presents (M8). Owned by the World scene; it only renders and dispatches, the rules
 * (counting met needs, the roll, the unlock order) live in src/state/rewards.ts.
 *
 * When a present is waiting (`rewards.pending`, earned by a met need or given by a test hook) and
 * the moment is right (day, names picked, nobody being treated at the doctor or bathing in the pond,
 * nothing being dragged, nobody playing at the playground, and PRESENT_DELIVERY_DELAY_MS after it was
 * earned so the need-met giggle plays first):
 *
 *  1. Mommy and baby walk to the front of the current view (out of the cart if they ride in it),
 *     mommy on the left, the baby on the right. Their new spots are saved (`giraffe/place`).
 *  2. Mommy says "Thank you!": a speech bubble with a big heart (the one place with words, build
 *     plan §1; the heart carries it for kids who can't read) and the voice sting; both giraffes
 *     do their happy hop with a heart.
 *  3. They hand over the present: the box hops from between them to the front and wobbles gently
 *     ("tap me"). Tap it (or press and drag it: any touch opens it): `rewards/open`.
 *  4. The lid pops off with confetti and sparkles, and the new thing flies to where it lives: a food
 *     to the basket at the savanna, a clothes pair to the mommy-sized and baby-sized racks at the
 *     shed. If that place is off-screen, it flies to the screen edge in its direction and fades out
 *     there ("it went that way"). With everything earned, the box holds a double shower of confetti.
 *
 * A present still waiting when the app is closed is saved and delivered again after a reload.
 */
import Phaser from 'phaser';
import { app } from '../../context';
import { reducedMotion } from '../../motion';
import type { Cart } from '../../entities/Cart';
import { ensureClothesTextures, rackArtKey } from '../../entities/clothesArt';
import { boxOrigin, BATH_TEXTURE, ensureBathTextures } from '../../entities/bathArt';
import { Draggable, isAnyDragActive } from '../../entities/Draggable';
import type { Giraffe } from '../../entities/Giraffe';
import {
  BOX_BODY,
  BOX_LID,
  ensureRewardsTextures,
  REWARDS_TEXTURE,
  THANKS_BOX,
  THANKS_TEXT_Y,
} from '../../entities/rewardsArt';
import { CLOTHES } from '../../state/clothes';
import { deliveryBlock, nextReward, presentContents, unlockedCount, type DeliveryBlock, type Reward } from '../../state/rewards';
import { GIRAFFE_IDS, type GiraffeId } from '../../state/schema';
import { nearestGroundSpot, walkDurationMs, type Point } from '../../state/world';
import {
  PRESENT_BABY_OFFSET_PX,
  PRESENT_CONFETTI_PIECES,
  PRESENT_DELIVERY_DELAY_MS,
  PRESENT_FLY_MS,
  PRESENT_MOMMY_OFFSET_PX,
  PRESENT_THANKS_MS,
  PRESENT_WALK_MAX_MS,
  REDUCED_MOTION_CONFETTI_PIECES,
} from '../../tuning';
import { placeAt, placeById } from '../../world/places';
import { FOOD_TEXTURE } from './foodArt';
import type { Playground } from './Playground';

export type PresentPhase = 'idle' | 'arriving' | 'thanks' | 'ready' | 'opening';

export interface RewardsStatus {
  phase: PresentPhase;
  /** A present is waiting in state (earned, not opened). */
  pending: boolean;
  /** Why it isn't being delivered yet (state rules only), or null. */
  blocked: DeliveryBlock | null;
  /** Met needs since the last present. */
  metNeeds: number;
  /** What the next present holds. */
  next: Reward;
  /** How many unlocks are owned (of UNLOCK_ORDER). */
  unlocked: number;
  /** What the last opened present held (this session), or null. */
  lastOpened: Reward | null;
  /** Items still flying to the basket / racks. */
  flying: number;
}

const BOX_DEPTH = 9_700; // in front of everything in the world (giraffes, basket, racks)
const FX_DEPTH = 9_800;
const BUBBLE_DEPTH = 9_750;
/** Where they line up: mommy a bit further back than the baby, the box in front of both. */
const MOMMY_Y = 950;
const BABY_Y = 990;
const BOX_Y = 1_050;
/** Nobody stands closer than this to the cart's middle (it would hide them). */
const CART_CLEARANCE_PX = 300;
const CONFETTI_COLORS = [0xff6f91, 0xffd23f, 0x6cc94e, 0x5bc0eb, 0xb388ff, 0xff9f43];

export class Rewards {
  private phase: PresentPhase = 'idle';
  private body: Phaser.GameObjects.Image | null = null;
  private lid: Phaser.GameObjects.Image | null = null;
  private boxDraggable: Draggable | null = null;
  private bubble: Phaser.GameObjects.Container | null = null;
  private timers: Phaser.Time.TimerEvent[] = [];
  private lastOpened: Reward | null = null;
  private flying = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly giraffes: Record<GiraffeId, Giraffe>,
    private readonly cart: Cart,
    private readonly playground: Playground,
  ) {
    ensureRewardsTextures(scene);
    ensureBathTextures(scene); // sparkles
    ensureClothesTextures(scene);

    scene.events.on(Phaser.Scenes.Events.UPDATE, this.update, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.events.off(Phaser.Scenes.Events.UPDATE, this.update, this);
      this.clearTimers();
    });
  }

  // --- Frame update --------------------------------------------------------------------

  private update(): void {
    const state = app().store.getState();
    if (this.phase === 'idle') {
      if (deliveryBlock(state) !== null) return;
      if (Date.now() - state.rewards.pending!.earnedAt < PRESENT_DELIVERY_DELAY_MS) return;
      if (isAnyDragActive(this.scene) || this.isPlaying()) return;
      this.deliver();
      return;
    }
    // The present vanished from state (e.g. a save was loaded): tidy up.
    if (!state.rewards.pending && this.phase !== 'opening') this.reset();
  }

  private isPlaying(): boolean {
    return GIRAFFE_IDS.some((id) => this.playground.status(id).station !== null);
  }

  // --- 1. They walk over ----------------------------------------------------------------

  /**
   * Where mommy, the baby and the box go: the front of the current view, around its middle. If the
   * (empty) cart or the pond is there, they line up a bit to one side so nobody hides behind the
   * cart or stands in the water.
   */
  private spots(): { mommy: Point; baby: Point; box: Point } {
    const cam = this.scene.cameras.main;
    const mid = cam.scrollX + cam.width / 2;
    const at = (cx: number): { mommy: Point; baby: Point; box: Point } => {
      const mommy = nearestGroundSpot({ x: cx - PRESENT_MOMMY_OFFSET_PX, y: MOMMY_Y });
      const baby = nearestGroundSpot({ x: cx + PRESENT_BABY_OFFSET_PX, y: BABY_Y });
      return { mommy, baby, box: { x: (mommy.x + baby.x) / 2, y: BOX_Y } };
    };
    type Spots = { mommy: Point; baby: Point; box: Point };
    const clearOfCart = (s: Spots): boolean => [s.mommy, s.baby, s.box].every((p) => Math.abs(p.x - this.cart.x) >= CART_CLEARANCE_PX);
    // Never into the pond: a giraffe standing there would hold up the next present (deliveryBlock).
    const dry = (s: Spots): boolean => [s.mommy, s.baby].every((p) => placeAt(p.x)?.id !== 'pond');
    const candidates = [0, -0.22, 0.22, -0.32, 0.32].map((k) => at(mid + k * cam.width));
    return candidates.find((c) => dry(c) && clearOfCart(c)) ?? candidates.find(dry) ?? candidates[0]!;
  }

  private deliver(): void {
    const { store } = app();
    this.phase = 'arriving';
    const spots = this.spots();
    let longest = 0;
    for (const id of GIRAFFE_IDS) {
      const giraffe = this.giraffes[id];
      const to = spots[id];
      if (this.cart.hasRider(giraffe)) this.cart.removeRider(giraffe);
      this.playground.letGo(id);
      giraffe.stopWalking();
      // Decided now (and saved); the walk is just the animation.
      store.dispatch({ type: 'giraffe/place', id, x: to.x, y: to.y });
      const ms = Math.min(PRESENT_WALK_MAX_MS, walkDurationMs(giraffe, to));
      longest = Math.max(longest, ms);
      giraffe.setNameTagVisible(false);
      giraffe.walkTo(to.x, to.y, ms, () => giraffe.setFacing(id === 'mommy' ? 1 : -1).setNameTagVisible(true));
    }
    this.later(longest + 150, () => this.sayThanks(spots));
  }

  // --- 2. "Thank you!" --------------------------------------------------------------------

  private sayThanks(spots: { box: Point }): void {
    const { sfx } = app();
    this.phase = 'thanks';
    const mommy = this.giraffes.mommy;
    const head = mommy.getHeadWorldPoint();
    const o = boxOrigin(THANKS_BOX);
    const bubbleImage = this.scene.add.image(0, 0, REWARDS_TEXTURE.thanks).setOrigin(o.x, o.y);
    const words = this.scene.add
      .text(0, THANKS_TEXT_Y, 'Thank you!', {
        fontFamily: '"Arial Rounded MT Bold", "Nunito", "Trebuchet MS", sans-serif',
        fontSize: '40px',
        color: '#c2185b',
      })
      .setOrigin(0.5);
    this.bubble = this.scene.add
      .container(head.x + 30, head.y - 70, [bubbleImage, words])
      .setDepth(BUBBLE_DEPTH)
      .setScale(0.2)
      .setAlpha(0)
      .setName('present:thanks');
    this.scene.tweens.add({ targets: this.bubble, scale: 1, alpha: 1, duration: 320, ease: 'Back.easeOut' });
    sfx.play('present.thanks');
    mommy.celebrate();
    this.later(260, () => this.giraffes.baby.celebrate());
    this.later(PRESENT_THANKS_MS, () => this.handOver(spots.box));
  }

  // --- 3. The box ------------------------------------------------------------------------------

  private handOver(at: Point): void {
    const { sfx } = app();
    if (this.bubble) {
      const bubble = this.bubble;
      this.bubble = null;
      this.scene.tweens.add({ targets: bubble, scale: 0.2, alpha: 0, duration: 220, ease: 'Sine.easeIn', onComplete: () => bubble.destroy() });
    }
    // The box comes from between their heads and hops down in front of them.
    const from = this.giraffes.baby.getHeadWorldPoint();
    const ob = boxOrigin(BOX_BODY);
    const ol = boxOrigin(BOX_LID);
    const body = this.scene.add.image(from.x, from.y, REWARDS_TEXTURE.box).setOrigin(ob.x, ob.y).setDepth(BOX_DEPTH).setName('present:box');
    const lid = this.scene.add.image(from.x, from.y + BOX_BODY.top, REWARDS_TEXTURE.lid).setOrigin(ol.x, ol.y).setDepth(BOX_DEPTH + 1);
    for (const img of [body, lid]) img.setScale(0.4);
    this.body = body;
    this.lid = lid;
    const syncLid = (): void => {
      lid.setPosition(body.x, body.y + BOX_BODY.top * body.scaleY).setScale(body.scaleX, body.scaleY).setAngle(body.angle);
    };
    this.scene.tweens.add({
      targets: body,
      x: at.x,
      y: at.y,
      scale: 1,
      duration: 520,
      ease: 'Quad.easeIn',
      onUpdate: syncLid,
      onComplete: () => {
        syncLid();
        sfx.play('present.land');
        this.phase = 'ready';
        // "Tap me": a gentle wobble.
        this.scene.tweens.add({
          targets: body,
          angle: { from: -4, to: 4 },
          scaleY: 1.04,
          duration: 520,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
          onUpdate: syncLid,
        });
      },
    });
    this.boxDraggable = new Draggable(this.scene, body, {
      kind: 'present',
      move: false,
      liftScale: 1,
      liftDepth: null,
      canDrag: () => this.phase === 'ready',
      onTap: () => this.open(),
      // Pressed and dragged a little: that opens it too (little fingers wobble).
      onMiss: () => {
        this.open();
        return true;
      },
    });
  }

  // --- 4. Opening -------------------------------------------------------------------------------

  private open(): void {
    if (this.phase !== 'ready' || !this.body || !this.lid) return;
    const { store, sfx } = app();
    const reward = presentContents(store.getState());
    if (!reward) return;
    store.dispatch({ type: 'rewards/open' });
    this.phase = 'opening';
    this.lastOpened = reward;
    const body = this.body;
    const lid = this.lid;
    this.boxDraggable?.destroy();
    this.boxDraggable = null;
    this.scene.tweens.killTweensOf(body);
    body.setAngle(0).setScale(1);
    const top = { x: body.x, y: body.y + BOX_BODY.top };

    // Lid pop.
    sfx.play('present.pop');
    this.scene.tweens.killTweensOf(lid);
    // Reduce motion (M10): the lid lifts a little and fades instead of flying off spinning.
    const calm = reducedMotion();
    this.scene.tweens.add({
      targets: lid,
      x: lid.x + (calm ? 0 : 140),
      y: lid.y - (calm ? 40 : 260),
      angle: calm ? 0 : 200,
      alpha: 0,
      duration: calm ? 600 : 700,
      ease: 'Quad.easeOut',
    });
    this.scene.tweens.add({ targets: body, scaleY: 0.85, duration: 90, yoyo: true, ease: 'Sine.easeOut' });

    // Confetti and sparkles.
    this.confetti(top, reward.kind === 'confetti' ? PRESENT_CONFETTI_PIECES * 2 : PRESENT_CONFETTI_PIECES);
    this.later(120, () => {
      sfx.play('present.sparkle');
      this.sparkle(top, 7);
    });

    // The new thing flies to where it lives.
    const flights = this.flightsFor(reward);
    this.flying = flights.length;
    flights.forEach((f, i) => this.later(260 + i * 160, () => this.fly(top, f.texture, f.to, f.scale)));

    for (const id of GIRAFFE_IDS) this.later(400 + (id === 'baby' ? 200 : 0), () => this.giraffes[id].celebrate());
    const done = 260 + flights.length * 160 + PRESENT_FLY_MS + 300;
    this.later(done, () => {
      this.scene.tweens.add({ targets: body, alpha: 0, scale: 0.6, duration: 300, ease: 'Sine.easeIn' });
      this.later(320, () => this.reset());
    });
  }

  private flightsFor(reward: Reward): { texture: string; to: Point; scale: number }[] {
    if (reward.kind === 'food') {
      const basket = placeById('savanna').basket!;
      return [{ texture: FOOD_TEXTURE[reward.food], to: { x: basket.x, y: basket.y - 60 }, scale: 1 }];
    }
    if (reward.kind === 'clothes') {
      const racks = placeById('shed').dressUp!.racks;
      return reward.items.map((item) => {
        const rack = racks[CLOTHES[item].size];
        return { texture: rackArtKey(item), to: { x: rack.x, y: rack.y + 100 }, scale: 0.8 };
      });
    }
    return [];
  }

  /**
   * Flies an item from the open box to `to`. If `to` is off-screen it goes to that edge of the
   * screen instead and fades out there, so the child sees which way it went.
   */
  private fly(from: Point, texture: string, to: Point, scale: number): void {
    const { sfx } = app();
    const view = this.scene.cameras.main.worldView;
    const margin = 90;
    const visible = to.x >= view.left + margin && to.x <= view.right - margin;
    const end = visible ? to : { x: Phaser.Math.Clamp(to.x, view.left + margin, view.right - margin), y: Math.min(to.y, 700) };
    const item = this.scene.add.image(from.x, from.y, texture).setDepth(FX_DEPTH).setScale(0.3 * scale).setName('present:item');
    const peak = { x: (from.x + end.x) / 2, y: Math.min(from.y, end.y) - 260 };
    this.scene.tweens.chain({
      targets: item,
      tweens: [
        { y: from.y - 150, scale: 1.2 * scale, duration: 300, ease: 'Back.easeOut' },
        { x: peak.x, y: peak.y, duration: PRESENT_FLY_MS * 0.45, ease: 'Sine.easeOut' },
        { x: end.x, y: end.y, scale: (visible ? 0.9 : 0.6) * scale, alpha: visible ? 1 : 0, duration: PRESENT_FLY_MS * 0.55, ease: 'Sine.easeIn' },
      ],
      onComplete: () => {
        sfx.play('present.arrive');
        if (visible) this.sparkle(end, 5);
        this.scene.tweens.add({ targets: item, alpha: 0, scale: 0.2 * scale, duration: 240, onComplete: () => item.destroy() });
        this.flying = Math.max(0, this.flying - 1);
      },
    });
  }

  private confetti(at: Point, count: number): void {
    if (reducedMotion()) {
      this.calmConfetti(at, count > PRESENT_CONFETTI_PIECES ? REDUCED_MOTION_CONFETTI_PIECES * 2 : REDUCED_MOTION_CONFETTI_PIECES);
      return;
    }
    for (let k = 0; k < count; k++) {
      const piece = this.scene.add
        .image(at.x, at.y, REWARDS_TEXTURE.confetti)
        .setDepth(FX_DEPTH - 1)
        .setTint(CONFETTI_COLORS[k % CONFETTI_COLORS.length]!)
        .setAngle(Phaser.Math.Between(0, 360));
      const a = -Math.PI / 2 + Phaser.Math.FloatBetween(-1.1, 1.1);
      const speed = Phaser.Math.Between(260, 560);
      const peak = { x: at.x + Math.cos(a) * speed, y: at.y + Math.sin(a) * speed };
      this.scene.tweens.chain({
        targets: piece,
        tweens: [
          { x: peak.x, y: peak.y, angle: `+=${Phaser.Math.Between(180, 540)}`, duration: 520, ease: 'Quad.easeOut' },
          {
            x: peak.x + Phaser.Math.Between(-80, 80),
            y: peak.y + Phaser.Math.Between(260, 420),
            angle: `+=${Phaser.Math.Between(180, 540)}`,
            alpha: 0,
            duration: 1_100,
            ease: 'Sine.easeIn',
          },
        ],
        onComplete: () => piece.destroy(),
      });
    }
  }

  /** Reduce motion (M10): confetti that fades in and out around the box, without flying. */
  private calmConfetti(at: Point, count: number): void {
    for (let k = 0; k < count; k++) {
      const a = -Math.PI / 2 + ((k + 0.5) / count - 0.5) * 2.4;
      const r = Phaser.Math.Between(110, 220);
      const piece = this.scene.add
        .image(at.x + Math.cos(a) * r, at.y + Math.sin(a) * r * 0.8, REWARDS_TEXTURE.confetti)
        .setDepth(FX_DEPTH - 1)
        .setTint(CONFETTI_COLORS[k % CONFETTI_COLORS.length]!)
        .setAngle(Phaser.Math.Between(0, 360))
        .setAlpha(0);
      this.scene.tweens.add({
        targets: piece,
        alpha: { from: 0, to: 1 },
        duration: 360,
        delay: k * 30,
        hold: 700,
        yoyo: true,
        onComplete: () => piece.destroy(),
      });
    }
  }

  private sparkle(p: Point, count: number): void {
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2;
      const texture = k % 2 === 0 ? REWARDS_TEXTURE.star : BATH_TEXTURE.sparkle;
      const s = this.scene.add.image(p.x, p.y, texture).setDepth(FX_DEPTH + 1).setScale(0.3);
      this.scene.tweens.add({
        targets: s,
        x: p.x + Math.cos(a) * 120,
        y: p.y + Math.sin(a) * 90,
        scale: 0.9,
        alpha: 0,
        angle: 90,
        duration: 700,
        ease: 'Sine.easeOut',
        onComplete: () => s.destroy(),
      });
    }
  }

  // --- Housekeeping --------------------------------------------------------------------------

  private later(ms: number, fn: () => void): void {
    this.timers.push(this.scene.time.delayedCall(ms, fn));
  }

  private clearTimers(): void {
    for (const t of this.timers) t.remove(false);
    this.timers = [];
  }

  private reset(): void {
    this.clearTimers();
    this.boxDraggable?.destroy();
    this.boxDraggable = null;
    for (const obj of [this.body, this.lid, this.bubble]) {
      if (!obj) continue;
      this.scene.tweens.killTweensOf(obj);
      obj.destroy();
    }
    this.body = null;
    this.lid = null;
    this.bubble = null;
    this.flying = 0;
    this.phase = 'idle';
  }

  // --- Test hooks ----------------------------------------------------------------------------

  status(): RewardsStatus {
    const state = app().store.getState();
    return {
      phase: this.phase,
      pending: state.rewards.pending !== null,
      blocked: deliveryBlock(state),
      metNeeds: state.rewards.metNeeds,
      next: nextReward(state.inventory),
      unlocked: unlockedCount(state.inventory),
      lastOpened: this.lastOpened,
      flying: this.flying,
    };
  }

  /** The box's middle (world coordinates) while it waits to be tapped, else null. */
  presentPoint(): Point | null {
    if (this.phase !== 'ready' || !this.body) return null;
    return { x: this.body.x, y: this.body.y + (BOX_BODY.top / 2) * this.body.scaleY };
  }
}
