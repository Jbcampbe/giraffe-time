/**
 * The playground (M5). Owned by the World scene; it only renders and dispatches, the rules live
 * in src/state/playground.ts.
 *
 * Drop a giraffe on a station (every drop goes through the giraffe's Draggable in World.ts, which
 * hands 'play:<station>' drops to `dropGiraffe`):
 *   - slide: she climbs to the top, "wheee" down the chute, bounces on landing and hops off.
 *   - swings: mommy's big one or baby's little one (only her own lights up). Tap the seat (or the
 *     giraffe) to push, or pull the seat back and let go. Squeaky while swinging.
 *   - trampoline: a few boings; tapping her adds more; then she hops off.
 *   - merry-go-round: a ride with music (both fit), then she hops off.
 * The ball: flick it (or tap it) and it rolls; the nearest free giraffe walks over and nudges it
 * back home.
 *
 * Each finished play (or enough swinging) counts toward "bored" (`addPlay`): then
 * `activityDone(id, 'play')` clears it (giggle + heart). Sometimes (HAT_TILT_CHANCE per play) the
 * hat slides sideways and the giraffe shakes her head to fix it. Nothing here is saved; where a
 * giraffe ends up is saved with `giraffe/place` as soon as the play starts.
 */
import Phaser from 'phaser';
import { app } from '../../context';
import { motion } from '../../motion';
import { boxOrigin } from '../../entities/bathArt';
import { Draggable, registerDropZone } from '../../entities/Draggable';
import type { Giraffe } from '../../entities/Giraffe';
import {
  BALL_BOX,
  drawMerry,
  ensurePlaygroundTextures,
  MAT_BOX,
  PLAY_TEXTURE,
  SLIDE_BOX,
  SWING_FRAME_AT,
  SWING_FRAME_BOX,
  swingBox,
  TRAMPOLINE_BOX,
} from '../../entities/playgroundArt';
import { systemClock } from '../../state/clock';
import { booBooChance } from '../../state/doctorActions';
import { activityDone } from '../../state/needsActions';
import {
  addPlay,
  angleToward,
  ballRollTarget,
  ballTapSpeed,
  canJoin,
  isAtPlayground,
  isSwinging,
  NO_PLAY,
  nudgeSpot,
  pickNudger,
  PLAYGROUND,
  pullSwing,
  pushSwing,
  rollHatTilt,
  seatPoint,
  STATION_IDS,
  stationSpot,
  stepSwing,
  SWING_AT_REST,
  SWING_IDS,
  swingAngle,
  type PlayKind,
  type PlayProgress,
  type StationId,
  type SwingId,
  type SwingMotion,
} from '../../state/playground';
import { GIRAFFE_IDS, type GiraffeId } from '../../state/schema';
import { walkDurationMs } from '../../state/world';
import {
  BALL_FETCH_DELAY_MS,
  BALL_ROLL_SPEED,
  BALL_TAP_SPEED,
  HAT_TILT_HOLD_MS,
  MERRY_RIDE_MS,
  MERRY_TURNS_PER_SECOND,
  NEED_MET_DELAY_MS,
  SLIDE_DOWN_MS,
  SLIDE_LAND_MS,
  SLIDE_START_DELAY_MS,
  TRAMPOLINE_BOUNCE_HEIGHT,
  REDUCED_MOTION_SCALE,
  TRAMPOLINE_BOUNCE_MS,
  TRAMPOLINE_BOUNCES,
  TRAMPOLINE_MAX_BOUNCES,
} from '../../tuning';

/** Drop-zone ids: 'play:<station>' (e.g. 'play:swing:big'). */
export const PLAY_ZONE_PREFIX = 'play:';
export const playZoneId = (station: StationId): string => `${PLAY_ZONE_PREFIX}${station}`;

/** The station a 'play:<station>' drop-zone id names, or null for any other zone. */
export function stationOfZone(zoneId: string): StationId | null {
  if (!zoneId.startsWith(PLAY_ZONE_PREFIX)) return null;
  const station = zoneId.slice(PLAY_ZONE_PREFIX.length);
  return (STATION_IDS as readonly string[]).includes(station) ? (station as StationId) : null;
}

const SCENERY_DEPTH = 860; // behind the back row of giraffes (their depth is their feet y)
const SWING_DEPTH = 870;
/**
 * Swing push handles sit just above a swing's rider (SWING_DEPTH + 1), so a tap on the seat
 * pushes, while a giraffe standing in front of the swings can still be picked up.
 */
const HANDLE_DEPTH = SWING_DEPTH + 2;
const BALL_DEPTH = 1_060;
/** Riders are drawn just in front of what they ride. */
const SLIDE_RIDER_DEPTH = PLAYGROUND.slide.bottom.y + 10;

interface SessionBase {
  /** Timers to cancel if the play is interrupted (the giraffe is picked up). */
  timers: Phaser.Time.TimerEvent[];
}
type Session = SessionBase &
  (
    | { kind: 'slide' }
    | { kind: 'swing'; swing: SwingId }
    | { kind: 'trampoline'; bouncesLeft: number }
    | { kind: 'merry'; offset: number; elapsed: number; riding: boolean }
    | { kind: 'ball' }
  );

interface Swing {
  id: SwingId;
  motion: SwingMotion;
  image: Phaser.GameObjects.Image;
  handle: Phaser.GameObjects.Zone;
  draggable: Draggable;
  rider: GiraffeId | null;
  pulling: boolean;
  squeak: Phaser.Sound.BaseSound | null;
}

interface Ball {
  image: Phaser.GameObjects.Image;
  draggable: Draggable;
  rolling: boolean;
  /** Recent drag positions (time, x) to measure a flick. */
  samples: { t: number; x: number }[];
  fetchTimer: Phaser.Time.TimerEvent | null;
  nudger: GiraffeId | null;
}

export class Playground {
  private readonly sessions: Record<GiraffeId, Session | null> = { mommy: null, baby: null };
  private readonly progress: Record<GiraffeId, PlayProgress> = { mommy: NO_PLAY, baby: NO_PLAY };
  private readonly hatTilts: Record<GiraffeId, number> = { mommy: 0, baby: 0 };
  private readonly swings: Record<SwingId, Swing>;
  private readonly ball: Ball;
  private readonly mat: Phaser.GameObjects.Image;
  private readonly merry: Phaser.GameObjects.Graphics;
  private merryTurn = 0;
  private merryMusic: Phaser.Sound.BaseSound | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly giraffes: Record<GiraffeId, Giraffe>,
  ) {
    ensurePlaygroundTextures(scene);
    const image = (x: number, y: number, key: string, box: Parameters<typeof boxOrigin>[0]): Phaser.GameObjects.Image => {
      const o = boxOrigin(box);
      return scene.add.image(x, y, key).setOrigin(o.x, o.y);
    };

    const { slide, trampoline, merry, ball } = PLAYGROUND;
    image(slide.top.x, slide.top.y, PLAY_TEXTURE.slide, SLIDE_BOX).setDepth(SCENERY_DEPTH).setName('play:slide');
    image(SWING_FRAME_AT.x, SWING_FRAME_AT.y, PLAY_TEXTURE.swingFrame, SWING_FRAME_BOX).setDepth(SCENERY_DEPTH - 1);
    image(trampoline.mat.x, trampoline.mat.y, PLAY_TEXTURE.trampoline, TRAMPOLINE_BOX).setDepth(trampoline.mat.y - 31);
    this.mat = image(trampoline.mat.x, trampoline.mat.y, PLAY_TEXTURE.mat, MAT_BOX).setDepth(trampoline.mat.y - 30);
    this.merry = scene.add.graphics().setPosition(merry.center.x, merry.center.y).setDepth(merry.center.y - merry.ry - 10);
    drawMerry(this.merry, 0);

    this.swings = { big: this.makeSwing('big'), small: this.makeSwing('small') };

    const ballImage = image(ball.home.x, ball.home.y, PLAY_TEXTURE.ball, BALL_BOX).setDepth(BALL_DEPTH).setName('play:ball');
    this.ball = { image: ballImage, rolling: false, samples: [], fetchTimer: null, nudger: null, draggable: null as unknown as Draggable };
    this.ball.draggable = this.makeBallDraggable(ballImage);

    for (const station of STATION_IDS) this.registerZone(station);

    scene.events.on(Phaser.Scenes.Events.UPDATE, this.update, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      scene.events.off(Phaser.Scenes.Events.UPDATE, this.update, this);
      this.merryMusic?.destroy();
      for (const s of Object.values(this.swings)) s.squeak?.destroy();
    });
  }

  // --- Giraffes in and out --------------------------------------------------------

  /** Who is on each station right now. */
  private occupants(station: StationId): GiraffeId[] {
    return GIRAFFE_IDS.filter((id) => this.stationOf(id) === station);
  }

  private stationOf(id: GiraffeId): StationId | null {
    const s = this.sessions[id];
    if (!s || s.kind === 'ball') return null;
    return s.kind === 'swing' ? (s.swing === 'big' ? 'swing:big' : 'swing:small') : s.kind;
  }

  /**
   * A giraffe was dropped on a 'play:<station>' zone. Returns false if she can't play there now
   * (then World treats it as a plain drop on the ground).
   */
  dropGiraffe(id: GiraffeId, zoneId: string): boolean {
    const station = stationOfZone(zoneId);
    if (!station || !canJoin(station, id, this.occupants(station))) return false;
    this.letGo(id);
    // The outcome (where she ends up) is decided and saved now; the play is the animation.
    const spot = stationSpot(station);
    app().store.dispatch({ type: 'giraffe/place', id, x: spot.x, y: spot.y });
    this.giraffes[id].setNameTagVisible(false);
    switch (station) {
      case 'slide':
        this.startSlide(id);
        break;
      case 'swing:big':
      case 'swing:small':
        this.startSwing(id, station === 'swing:big' ? 'big' : 'small');
        break;
      case 'trampoline':
        this.startTrampoline(id);
        break;
      case 'merry':
        this.startMerry(id);
        break;
    }
    return true;
  }

  /** Ends whatever the giraffe was playing right away (she was picked up). */
  letGo(id: GiraffeId): void {
    const s = this.sessions[id];
    if (!s) return;
    this.sessions[id] = null;
    for (const t of s.timers) t.remove(false);
    const giraffe = this.giraffes[id];
    giraffe.stopWalking();
    this.scene.tweens.killTweensOf(giraffe);
    giraffe.setRotation(0);
    if (s.kind === 'swing') this.swings[s.swing].rider = null;
    if (s.kind === 'trampoline' && this.occupants('trampoline').length === 0) this.mat.setScale(1);
    if (s.kind === 'ball' && this.ball.nudger === id) this.ball.nudger = null;
  }

  /** The giraffe was tapped: push her swing, or add trampoline bounces. */
  tapGiraffe(id: GiraffeId): void {
    const s = this.sessions[id];
    if (s?.kind === 'swing') this.push(this.swings[s.swing]);
    if (s?.kind === 'trampoline') s.bouncesLeft = Math.min(TRAMPOLINE_MAX_BOUNCES, s.bouncesLeft + 2);
  }

  private begin(id: GiraffeId, session: Session): Session {
    this.sessions[id] = session;
    const giraffe = this.giraffes[id];
    giraffe.stopWalking();
    giraffe.setRotation(0);
    this.maybeTiltHat(id, session);
    return session;
  }

  /** Runs `fn` after `ms` if the session is still going. */
  private after(id: GiraffeId, session: Session, ms: number, fn: () => void): void {
    const timer = this.scene.time.delayedCall(ms, () => {
      if (this.sessions[id] === session) fn();
    });
    session.timers.push(timer);
  }

  /** The play is over: she hops off to her saved spot and the play counts. */
  private finish(id: GiraffeId, session: Session): void {
    if (this.sessions[id] !== session) return;
    const giraffe = this.giraffes[id];
    giraffe.setRotation(0);
    const spot = app().store.getState().giraffes[id].position;
    const done = (): void => {
      if (this.sessions[id] !== session) return;
      this.sessions[id] = null;
      giraffe.setDepth(spot.y).setNameTagVisible(true);
      this.credit(id, { plays: 1 });
      // A slide trip might end in a bumped knee (M6; doctor.ts rolls the chance, after "bored" is met).
      if (session.kind === 'slide') app().store.dispatch(booBooChance(id, 'slide'));
    };
    if (Math.hypot(giraffe.x - spot.x, giraffe.y - spot.y) < 4) {
      done();
      return;
    }
    giraffe.walkTo(spot.x, spot.y, Math.min(900, walkDurationMs(giraffe, spot)), done);
  }

  /** Counts play toward "bored"; a full play meets the need (giggle + heart). */
  private credit(id: GiraffeId, add: { plays?: number; ms?: number }): void {
    const { progress, done } = addPlay(this.progress[id], add);
    this.progress[id] = progress;
    if (!done) return;
    const { store, sfx } = app();
    const before = store.getState().giraffes[id].needs;
    store.dispatch(activityDone(id, 'play'));
    const met = store.getState().giraffes[id].needs !== before;
    this.scene.time.delayedCall(NEED_MET_DELAY_MS, () => {
      if (met) sfx.play('need.met');
      this.giraffes[id].celebrate();
    });
  }

  /** The hat-tilt gag: sometimes, a little while into a play, the hat slides sideways. */
  private maybeTiltHat(id: GiraffeId, session: Session): void {
    const giraffe = this.giraffes[id];
    if (!rollHatTilt(systemClock.seed(), giraffe.getOutfitItem('hat') !== null)) return;
    this.after(id, session, 700, () => this.tiltHat(id));
  }

  private tiltHat(id: GiraffeId): void {
    const giraffe = this.giraffes[id];
    if (giraffe.hatTilted || giraffe.getOutfitItem('hat') === null) return;
    this.hatTilts[id] += 1;
    giraffe.tiltHat(HAT_TILT_HOLD_MS);
    this.scene.time.delayedCall(320 + HAT_TILT_HOLD_MS, () => app().sfx.play('play.hatShake'));
  }

  // --- Slide ------------------------------------------------------------------------

  private startSlide(id: GiraffeId): void {
    const session = this.begin(id, { kind: 'slide', timers: [] });
    const giraffe = this.giraffes[id];
    const { top, bottom } = PLAYGROUND.slide;
    const slope = (Math.atan2(bottom.y - top.y, bottom.x - top.x) * 180) / Math.PI;
    giraffe.setFacing(1).setDepth(SLIDE_RIDER_DEPTH);
    // Up onto the platform...
    this.scene.tweens.add({ targets: giraffe, x: top.x, y: top.y, duration: 260, ease: 'Back.easeOut' });
    this.after(id, session, 260 + SLIDE_START_DELAY_MS, () => {
      // ...then wheee, down the chute (leaning into the slope)...
      app().sfx.play('slide.wheee');
      this.scene.tweens.add({ targets: giraffe, angle: slope * 0.55, duration: 160, ease: 'Sine.easeOut' });
      this.scene.tweens.add({
        targets: giraffe,
        x: bottom.x,
        y: bottom.y,
        duration: SLIDE_DOWN_MS,
        ease: 'Quad.easeIn',
        onComplete: () => {
          if (this.sessions[id] !== session) return;
          // ...and a bounce on landing.
          app().sfx.play('slide.land');
          giraffe.setAngle(0);
          this.scene.tweens.chain({
            targets: giraffe,
            tweens: [
              { x: bottom.x + 50, y: bottom.y - 70, duration: SLIDE_LAND_MS / 2, ease: 'Quad.easeOut' },
              { x: bottom.x + 90, y: bottom.y, duration: SLIDE_LAND_MS / 2, ease: 'Bounce.easeOut' },
            ],
            onComplete: () => this.finish(id, session),
          });
        },
      });
    });
  }

  // --- Swings -----------------------------------------------------------------------

  private makeSwing(id: SwingId): Swing {
    const geom = PLAYGROUND.swings[id];
    const o = boxOrigin(swingBox(geom.seatWidth, geom.length));
    const image = this.scene.add
      .image(geom.pivot.x, geom.pivot.y, id === 'big' ? PLAY_TEXTURE.swingBig : PLAY_TEXTURE.swingSmall)
      .setOrigin(o.x, o.y)
      .setDepth(SWING_DEPTH)
      .setName(`play:swing:${id}`);
    const seat = seatPoint(geom, 0);
    const handle = this.scene.add
      .zone(seat.x, seat.y + 20, geom.seatWidth + 40, 110)
      .setDepth(HANDLE_DEPTH)
      .setName(`play:swing:${id}:push`);
    const swing: Swing = { id, motion: SWING_AT_REST, image, handle, rider: null, pulling: false, squeak: null, draggable: null as unknown as Draggable };
    swing.draggable = new Draggable(this.scene, handle, {
      kind: 'swing-push',
      data: { swing: id },
      move: false,
      liftScale: 1,
      liftDepth: null,
      snapBack: false,
      onTap: () => this.push(swing),
      // Pull the seat back...
      onDragStart: () => {
        swing.pulling = true;
      },
      onDragMove: (ctx) => {
        swing.motion = pullSwing(angleToward(geom.pivot, { x: ctx.pointerX, y: ctx.pointerY }));
      },
      // ...and let go: it swings from there.
      onMiss: () => {
        swing.pulling = false;
        return true;
      },
    });
    return swing;
  }

  private startSwing(id: GiraffeId, swingId: SwingId): void {
    this.begin(id, { kind: 'swing', swing: swingId, timers: [] });
    const swing = this.swings[swingId];
    swing.rider = id;
    const giraffe = this.giraffes[id];
    giraffe.setFacing(1).setDepth(SWING_DEPTH + 1);
    this.placeOnSwing(swing);
    // A first little push to get going.
    this.push(swing);
  }

  private push(swing: Swing): void {
    if (swing.pulling) return;
    swing.motion = pushSwing(swing.motion);
    app().sfx.play('ui.tap');
  }

  private placeOnSwing(swing: Swing): void {
    const angle = swingAngle(swing.motion);
    const rad = (angle * Math.PI) / 180;
    swing.image.setRotation(-rad);
    const seat = seatPoint(PLAYGROUND.swings[swing.id], angle);
    swing.handle.setPosition(seat.x, seat.y + 20);
    if (swing.rider) {
      const giraffe = this.giraffes[swing.rider];
      if (!giraffe.isHeld) giraffe.setPosition(seat.x, seat.y).setRotation(-rad);
    }
  }

  private updateSwing(swing: Swing, dt: number): void {
    if (!swing.pulling) swing.motion = stepSwing(swing.motion, dt).motion;
    this.placeOnSwing(swing);
    const moving = isSwinging(swing.motion) && !swing.pulling;
    if (moving && !swing.squeak) swing.squeak = app().sfx.play('swing.squeak');
    if (!moving && swing.squeak) {
      swing.squeak.stop();
      swing.squeak.destroy();
      swing.squeak = null;
    }
    if (moving && swing.rider) this.credit(swing.rider, { ms: dt });
  }

  // --- Trampoline -------------------------------------------------------------------

  private startTrampoline(id: GiraffeId): void {
    const session = this.begin(id, { kind: 'trampoline', bouncesLeft: TRAMPOLINE_BOUNCES, timers: [] });
    const giraffe = this.giraffes[id];
    const { mat } = PLAYGROUND.trampoline;
    giraffe.setDepth(mat.y + 1);
    this.scene.tweens.add({
      targets: giraffe,
      x: mat.x,
      y: mat.y,
      duration: 220,
      ease: 'Sine.easeOut',
      onComplete: () => this.bounce(id, session),
    });
  }

  private bounce(id: GiraffeId, session: Session): void {
    if (this.sessions[id] !== session || session.kind !== 'trampoline') return;
    const giraffe = this.giraffes[id];
    const { mat } = PLAYGROUND.trampoline;
    if (session.bouncesLeft <= 0) {
      this.finish(id, session);
      return;
    }
    session.bouncesLeft -= 1;
    app().sfx.play('trampoline.boing');
    this.scene.tweens.add({ targets: this.mat, scaleY: 0.4, scaleX: 1.04, duration: 90, yoyo: true, ease: 'Sine.easeOut' });
    // Reduce motion (M10): smaller hops, same rhythm.
    const height = TRAMPOLINE_BOUNCE_HEIGHT * (id === 'baby' ? 0.8 : 1) * motion(1, REDUCED_MOTION_SCALE);
    this.scene.tweens.chain({
      targets: giraffe,
      tweens: [
        { y: mat.y - height, duration: TRAMPOLINE_BOUNCE_MS / 2, ease: 'Quad.easeOut' },
        { y: mat.y, duration: TRAMPOLINE_BOUNCE_MS / 2, ease: 'Quad.easeIn' },
      ],
      onComplete: () => this.bounce(id, session),
    });
  }

  // --- Merry-go-round -----------------------------------------------------------------

  private startMerry(id: GiraffeId): void {
    const other = GIRAFFE_IDS.map((g) => this.sessions[g]).find((s) => s?.kind === 'merry');
    // Start at the front; a second rider sits across from the first.
    const offset = other?.kind === 'merry' ? other.offset + Math.PI : Math.PI / 2 - this.merryTurn;
    const session = this.begin(id, { kind: 'merry', offset, elapsed: 0, riding: false, timers: [] });
    const giraffe = this.giraffes[id];
    const p = this.merryPoint(offset + this.merryTurn);
    this.scene.tweens.add({
      targets: giraffe,
      x: p.x,
      y: p.y,
      duration: 240,
      ease: 'Back.easeOut',
      onComplete: () => {
        if (this.sessions[id] === session && session.kind === 'merry') session.riding = true;
      },
    });
  }

  private merryPoint(angle: number): { x: number; y: number } {
    const { center, rx, ry } = PLAYGROUND.merry;
    return { x: center.x + Math.cos(angle) * rx, y: center.y - 26 + Math.sin(angle) * ry };
  }

  private updateMerry(dt: number): void {
    const riders = GIRAFFE_IDS.filter((id) => this.sessions[id]?.kind === 'merry');
    const turning = riders.length > 0;
    if (turning) {
      this.merryTurn = (this.merryTurn + (2 * Math.PI * MERRY_TURNS_PER_SECOND * dt) / 1000) % (Math.PI * 2);
      drawMerry(this.merry, this.merryTurn);
      if (!this.merryMusic) this.merryMusic = app().sfx.play('merry.loop');
    } else if (this.merryMusic) {
      this.merryMusic.stop();
      this.merryMusic.destroy();
      this.merryMusic = null;
    }
    for (const id of riders) {
      const s = this.sessions[id]!;
      if (s.kind !== 'merry' || !s.riding) continue;
      const giraffe = this.giraffes[id];
      const a = s.offset + this.merryTurn;
      const p = this.merryPoint(a);
      giraffe.setPosition(p.x, p.y).setDepth(p.y + 40).setFacing(Math.sin(a) > 0 ? -1 : 1);
      s.elapsed += dt;
      if (s.elapsed >= MERRY_RIDE_MS) {
        s.riding = false;
        this.finish(id, s);
      }
    }
  }

  // --- Ball -----------------------------------------------------------------------------

  private makeBallDraggable(image: Phaser.GameObjects.Image): Draggable {
    const ball = (): Ball => this.ball;
    return new Draggable(this.scene, image, {
      kind: 'ball',
      liftScale: 1.1,
      onDragStart: (ctx) => {
        this.stopBall();
        ball().samples = [{ t: this.scene.time.now, x: ctx.x }];
      },
      onDragMove: (ctx) => {
        const b = ball();
        b.samples.push({ t: this.scene.time.now, x: ctx.x });
        if (b.samples.length > 8) b.samples.shift();
      },
      // A flick: it rolls on from where it was let go, as fast as it was thrown.
      onMiss: (ctx) => {
        const samples = ball().samples;
        const now = this.scene.time.now;
        const recent = samples.filter((s) => now - s.t <= 150);
        const first = recent[0] ?? samples[samples.length - 1];
        const dt = Math.max(16, now - (first?.t ?? now));
        const speed = first ? ((ctx.x - first.x) / dt) * 1000 : 0;
        this.rollBall(speed);
        return true;
      },
      onTap: () => {
        this.stopBall();
        this.rollBall(ballTapSpeed(this.ball.image.x, BALL_TAP_SPEED));
      },
    });
  }

  /** Stops a roll or a fetch in progress (the ball was grabbed). */
  private stopBall(): void {
    const b = this.ball;
    this.scene.tweens.killTweensOf(b.image);
    b.rolling = false;
    b.fetchTimer?.remove(false);
    b.fetchTimer = null;
    const nudger = b.nudger;
    if (nudger && this.sessions[nudger]?.kind === 'ball') {
      // The fetcher stops where she is (and that's where she now stands).
      this.letGo(nudger);
      const g = this.giraffes[nudger];
      app().store.dispatch({ type: 'giraffe/place', id: nudger, x: g.x, y: g.y });
      g.setDepth(app().store.getState().giraffes[nudger].position.y);
    }
    b.nudger = null;
  }

  private rollBall(speed: number): void {
    const b = this.ball;
    const { home, radius } = PLAYGROUND.ball;
    const target = ballRollTarget(b.image.x, speed);
    const from = Phaser.Math.Clamp(b.image.x, PLAYGROUND.ball.minX, PLAYGROUND.ball.maxX);
    const dist = Math.abs(target.x - from) + (target.bounced ? 80 : 0);
    const sfx = app().sfx;
    sfx.play('ball.bonk');
    sfx.play('ball.roll');
    b.rolling = true;
    const turn = ((target.x - from) / radius) * (180 / Math.PI);
    this.scene.tweens.add({ targets: b.image, y: home.y, duration: 160, ease: 'Bounce.easeOut' });
    this.scene.tweens.add({
      targets: b.image,
      x: target.x,
      angle: b.image.angle + turn,
      duration: Math.max(300, (dist / BALL_ROLL_SPEED) * 1000),
      ease: 'Cubic.easeOut',
      onComplete: () => {
        b.rolling = false;
        b.image.setPosition(target.x, home.y);
        b.fetchTimer = this.scene.time.delayedCall(BALL_FETCH_DELAY_MS, () => {
          b.fetchTimer = null;
          this.fetchBall();
        });
      },
    });
  }

  /** The nearest free giraffe walks over to the ball and nudges it back home. */
  private fetchBall(): void {
    const b = this.ball;
    const { home } = PLAYGROUND.ball;
    if (Math.abs(b.image.x - home.x) < 30) return;
    const state = app().store.getState();
    const free = GIRAFFE_IDS.filter((id) => {
      const g = this.giraffes[id];
      return !this.sessions[id] && isAtPlayground(state.giraffes[id]) && !g.isHeld && !g.isWalking && !g.isRiding;
    }).map((id) => ({ id, x: this.giraffes[id].x }));
    const id = pickNudger(b.image.x, free);
    if (!id) return;
    const session = this.begin(id, { kind: 'ball', timers: [] });
    b.nudger = id;
    const giraffe = this.giraffes[id];
    const spot = nudgeSpot(b.image.x, id);
    app().store.dispatch({ type: 'giraffe/place', id, x: spot.x, y: spot.y });
    giraffe.walkTo(spot.x, spot.y, walkDurationMs(giraffe, spot), () => {
      if (this.sessions[id] !== session) return;
      giraffe.setFacing(spot.facing);
      // A little nose-nudge toward the ball...
      this.scene.tweens.add({ targets: giraffe, x: spot.x + spot.facing * 30, duration: 140, yoyo: true, ease: 'Sine.easeOut' });
      this.after(id, session, 140, () => {
        // ...and it rolls back home.
        b.nudger = null;
        app().sfx.play('ball.bonk');
        b.rolling = true;
        const turn = ((home.x - b.image.x) / PLAYGROUND.ball.radius) * (180 / Math.PI);
        this.scene.tweens.add({
          targets: b.image,
          x: home.x,
          angle: b.image.angle + turn,
          duration: Math.max(400, (Math.abs(home.x - b.image.x) / BALL_ROLL_SPEED) * 1000 * 1.4),
          ease: 'Cubic.easeOut',
          onComplete: () => {
            b.rolling = false;
          },
        });
        this.finish(id, session);
      });
    });
  }

  // --- Frame update ---------------------------------------------------------------------

  private update(_time: number, delta: number): void {
    const dt = Math.min(100, delta);
    for (const id of SWING_IDS) this.updateSwing(this.swings[id], dt);
    this.updateMerry(dt);
  }

  private registerZone(station: StationId): void {
    const rect = PLAYGROUND.zones[station];
    const unregister = registerDropZone(this.scene, {
      id: playZoneId(station),
      accepts: (drag) => {
        if (drag.kind !== 'giraffe') return false;
        const id = (drag.data as { id?: GiraffeId } | undefined)?.id;
        return !!id && canJoin(station, id, this.occupants(station));
      },
      bounds: () => new Phaser.Geom.Rectangle(rect.x, rect.y, rect.width, rect.height),
      // Below the cart (priority 1), so a cart parked here can always be loaded.
      priority: 0,
    });
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, unregister);
  }

  // --- Test hooks -------------------------------------------------------------------------

  /** What a giraffe is playing, its progress toward "bored", and the hat gag. */
  status(id: GiraffeId): {
    station: PlayKind | null;
    plays: number;
    playMs: number;
    hatTilted: boolean;
    hatTilts: number;
  } {
    const s = this.sessions[id];
    return {
      station: s?.kind === 'ball' ? 'ball' : this.stationOf(id),
      plays: this.progress[id].plays,
      playMs: Math.round(this.progress[id].ms),
      hatTilted: this.giraffes[id].hatTilted,
      hatTilts: this.hatTilts[id],
    };
  }

  /** A point inside a station's drop zone (where to let go of a giraffe held by its middle). */
  stationPoint(station: StationId): { x: number; y: number } {
    const r = PLAYGROUND.zones[station];
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }

  swingStatus(id: SwingId): { angle: number; amplitude: number; rider: GiraffeId | null } {
    const s = this.swings[id];
    return { angle: swingAngle(s.motion), amplitude: s.motion.amplitude, rider: s.rider };
  }

  /** Where to tap (or grab) a swing's seat to push it. */
  swingSeatPoint(id: SwingId): { x: number; y: number } {
    const h = this.swings[id].handle;
    return { x: h.x, y: h.y };
  }

  ballStatus(): { x: number; y: number; rolling: boolean; nudger: GiraffeId | null; home: { x: number; y: number } } {
    const b = this.ball;
    return { x: b.image.x, y: b.image.y, rolling: b.rolling, nudger: b.nudger, home: { ...PLAYGROUND.ball.home } };
  }

  /** Plays the hat-tilt gag on a giraffe now (if she wears a hat). */
  forceHatTilt(id: GiraffeId): void {
    this.tiltHat(id);
  }
}
