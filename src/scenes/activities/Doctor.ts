/**
 * Doctor time at the little house with the plus (M6). Owned by the World scene; it only renders
 * and dispatches, the rules live in src/state/doctor.ts.
 *
 * A boo-boo (from a tree-bark meal or a slide trip, rolled in the reducer) shows a soft pink mark
 * on the giraffe and the "ouch" (bandage) bubble. Bring her to the doctor house (standing on the
 * ground there; lift her out of the cart):
 *
 *  0. If it's the baby and mommy is at the doctor house too, mommy walks over and kisses her
 *     first: a lean, a "mwah" and a pink heart that floats onto the boo-boo.
 *  1. Wash: the little soft brush rests in the bucket of warm water (steam). Pick it up (it drips)
 *     and rub it over the mark until it is clean (`rubStroke`, DOCTOR_WASH_RUB_PX): `doctor/washed`.
 *  2. Ointment: drag the bottle (it turns nozzle-down) onto the mark: squeeze, squirt sound, a mint
 *     dab: `doctor/ointment`.
 *  3. Bandage: drag the bandage onto the mark: pat, `doctor/bandage` ('hurt' met: giggle + heart).
 *     It stays on for DOCTOR_BANDAGE_STAY_MS, then fades away (taken off by `needs/tick`).
 *
 * Zero reading: the tool for the next step bounces, and the mark glows while a tool is carried.
 */
import Phaser from 'phaser';
import { app } from '../../context';
import { BATH_TEXTURE, boxOrigin, ensureBathTextures } from '../../entities/bathArt';
import {
  BUCKET_BOX,
  DOCTOR_BRUSH_BOX,
  DOCTOR_TEXTURE,
  ensureDoctorTextures,
  OINTMENT_BOX,
  TRAY_BOX,
  BANDAGE_BOX,
  booBooSpotPoint,
} from '../../entities/doctorArt';
import { Draggable, registerDropZone, type DragContext, type HighlightState } from '../../entities/Draggable';
import type { Giraffe } from '../../entities/Giraffe';
import {
  isAtDoctor,
  isWashed,
  kissWanted,
  rubStroke,
  treatmentStepOf,
  type BooBooSpot,
  type DoctorState,
  type TreatmentStep,
} from '../../state/doctor';
import { bandageOn } from '../../state/doctorActions';
import { GIRAFFE_IDS, type GameState, type GiraffeId } from '../../state/schema';
import { nearestGroundSpot, walkDurationMs } from '../../state/world';
import {
  DOCTOR_BANDAGE_FADE_MS,
  DOCTOR_KISS_GAP_PX,
  DOCTOR_KISS_MS,
  DOCTOR_MARK_DROP_RADIUS,
  DOCTOR_TOOL_SOUND_MS,
  DOCTOR_WASH_RADIUS,
  NEED_MET_DELAY_MS,
} from '../../tuning';
import { PLACES } from '../../world/places';

export type DoctorTool = 'brush' | 'ointment' | 'bandage';

/** Which tool each treatment step needs. */
export const STEP_TOOL: Readonly<Record<TreatmentStep, DoctorTool>> = { wash: 'brush', ointment: 'ointment', bandage: 'bandage' };

/** What a doctor-tool drag tells drop zones (`DragInfo.data` for kind 'doctor-tool'). */
export interface DoctorToolDragData {
  tool: DoctorTool;
}

/** Drop zone over a giraffe's boo-boo: 'booboo:<giraffeId>' (ointment and bandage go here). */
export const markZoneId = (id: GiraffeId): string => `booboo:${id}`;

const PROP_DEPTH = 1_100; // foreground, in front of every giraffe (like the bath props)
const FX_DEPTH = 9_600;

interface Tool {
  kind: DoctorTool;
  image: Phaser.GameObjects.Image;
  draggable: Draggable;
  home: { x: number; y: number };
  hinting: boolean;
  /** Busy with its own animation (hopping home, squeezing, flying onto a mark): no hints. */
  busy: boolean;
  lastSound: number;
  last: { x: number; y: number } | null;
}

export interface DoctorStatus {
  atDoctor: boolean;
  step: TreatmentStep | null;
  /** How far the brush has rubbed the mark (game px; DOCTOR_WASH_RUB_PX washes it). */
  rubbed: number;
  /** Mommy is kissing the baby right now. */
  kissing: boolean;
  /** Mommy kissed this boo-boo already (baby only). */
  kissed: boolean;
  /** What the giraffe shows: the mark (spot + step) and the bandage spot. */
  mark: { spot: BooBooSpot; step: TreatmentStep } | null;
  bandage: BooBooSpot | null;
}

export class Doctor {
  private readonly tools: Tool[] = [];
  private readonly rubbed: Record<GiraffeId, number> = { mommy: 0, baby: 0 };
  /** The boo-boo (by its time) each rub count belongs to. */
  private readonly rubFor: Record<GiraffeId, number | null> = { mommy: null, baby: null };
  /** The baby's boo-boo (by its time) mommy already kissed, and whether a kiss is playing. */
  private kissedFor: number | null = null;
  private kissing = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly giraffes: Record<GiraffeId, Giraffe>,
  ) {
    ensureDoctorTextures(scene);
    ensureBathTextures(scene); // drops + sparkles

    const props = PLACES.find((p) => p.doctor)?.doctor;
    if (props) {
      const trayAt = { x: (props.ointment.x + props.bandage.x) / 2, y: props.bandage.y + 22 };
      const tray = boxOrigin(TRAY_BOX);
      scene.add.image(trayAt.x, trayAt.y, DOCTOR_TEXTURE.tray).setOrigin(tray.x, tray.y).setDepth(PROP_DEPTH - 2);
      const bucket = boxOrigin(BUCKET_BOX);
      scene.add
        .image(props.bucket.x, props.bucket.y, DOCTOR_TEXTURE.bucket)
        .setOrigin(bucket.x, bucket.y)
        .setDepth(PROP_DEPTH)
        .setName('doctor:bucket');
      this.makeSteam(props.bucket);
      // The brush rests in the bucket, bristles in the warm water (drawn behind the bucket's front).
      this.tools.push(
        this.makeTool('brush', { x: props.bucket.x + 6, y: props.bucket.y - 40 }, PROP_DEPTH - 1, DOCTOR_BRUSH_BOX, DOCTOR_TEXTURE.brush),
        this.makeTool('ointment', props.ointment, PROP_DEPTH + 1, OINTMENT_BOX, DOCTOR_TEXTURE.ointment),
        this.makeTool('bandage', props.bandage, PROP_DEPTH + 1, BANDAGE_BOX, DOCTOR_TEXTURE.bandage),
      );
    }

    for (const id of GIRAFFE_IDS) this.registerMarkZone(id);

    const { store } = app();
    this.apply(store.getState(), null);
    const unsubscribe = store.subscribe((next, prev) => {
      if (GIRAFFE_IDS.some((id) => next.giraffes[id].doctor !== prev.giraffes[id].doctor)) this.apply(next, prev);
    });
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.update, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubscribe();
      scene.events.off(Phaser.Scenes.Events.UPDATE, this.update, this);
    });
  }

  // --- State → view --------------------------------------------------------------------

  /** Shows marks and bandages from state; a new boo-boo says "ouch". */
  private apply(state: GameState, prev: GameState | null): void {
    for (const id of GIRAFFE_IDS) {
      const d: DoctorState = state.giraffes[id].doctor;
      const before = prev?.giraffes[id].doctor;
      const giraffe = this.giraffes[id];
      if (d.booboo?.at !== this.rubFor[id]) {
        this.rubFor[id] = d.booboo?.at ?? null;
        this.rubbed[id] = 0;
      }
      giraffe.setBooBoo(d.booboo?.spot ?? null, d.booboo?.step ?? 'wash');
      // A bandage that comes off by itself fades slowly; one replaced by a new boo-boo just goes.
      giraffe.setBandage(d.bandage?.spot ?? null, d.booboo === null, DOCTOR_BANDAGE_FADE_MS);
      if (prev && d.booboo && d.booboo.at !== before?.booboo?.at) {
        app().sfx.play('booboo.ouch');
        giraffe.shakeHead();
      }
    }
  }

  // --- Frame update -------------------------------------------------------------------------

  private update(): void {
    const state = app().store.getState();
    const baby = state.giraffes.baby.doctor.booboo;
    if (baby && !this.kissing && this.kissedFor !== baby.at && this.rubbed.baby === 0 && kissWanted(state)) {
      this.startKiss(state, baby.at);
    }
    this.updateHints(state);
  }

  /** The step giraffe `id` is ready for right now (at the doctor, not waiting for mommy's kiss). */
  readyStep(id: GiraffeId, state: GameState = app().store.getState()): TreatmentStep | null {
    const step = treatmentStepOf(state.giraffes[id]);
    if (!step) return null;
    if (id === 'baby' && this.kissPending(state)) return null;
    return step;
  }

  private kissPending(state: GameState): boolean {
    const b = state.giraffes.baby.doctor.booboo;
    if (!b) return false;
    if (this.kissing) return true;
    return this.kissedFor !== b.at && this.rubbed.baby === 0 && kissWanted(state);
  }

  private updateHints(state: GameState): void {
    const wanted = new Set(GIRAFFE_IDS.map((id) => this.readyStep(id, state)).filter((s) => s !== null).map((s) => STEP_TOOL[s]));
    for (const tool of this.tools) {
      if (tool.draggable.isDragging || tool.busy) continue;
      const want = wanted.has(tool.kind);
      if (want === tool.hinting) continue;
      tool.hinting = want;
      this.scene.tweens.killTweensOf(tool.image);
      tool.image.setPosition(tool.home.x, tool.home.y).setScale(1).setAngle(0);
      if (want) {
        this.scene.tweens.add({ targets: tool.image, y: tool.home.y - 26, scale: 1.08, duration: 420, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      }
    }
  }

  // --- Mommy's kiss ----------------------------------------------------------------------------

  private startKiss(state: GameState, at: number): void {
    this.kissing = true;
    const mommy = this.giraffes.mommy;
    const baby = this.giraffes.baby;
    const m = state.giraffes.mommy;
    const side = mommy.x <= baby.x ? -1 : 1;
    const spot = nearestGroundSpot({ x: baby.x + side * DOCTOR_KISS_GAP_PX, y: baby.y - 12 });
    const far = Math.hypot(mommy.x - spot.x, mommy.y - spot.y) > 40;
    if (m.inCart || mommy.isHeld || !far) {
      // From the cart (or already beside her): a kiss right where she is.
      this.kissNow(at);
      return;
    }
    // Mommy walks over first (her new spot is saved), then kisses.
    app().store.dispatch({ type: 'giraffe/place', id: 'mommy', x: spot.x, y: spot.y });
    const ms = Math.min(2_000, walkDurationMs(mommy, spot));
    mommy.walkTo(spot.x, spot.y, ms, () => this.kissNow(at));
    // If she's picked up on the way the walk stops: kiss anyway, from wherever she is.
    this.scene.time.delayedCall(ms + 400, () => this.kissNow(at));
  }

  private kissNow(at: number): void {
    if (this.kissedFor === at) return;
    this.kissedFor = at;
    const mommy = this.giraffes.mommy;
    const baby = this.giraffes.baby;
    const facing: 1 | -1 = baby.x < mommy.x ? -1 : 1;
    if (!mommy.isHeld) mommy.setFacing(facing).lean(facing * 9, DOCTOR_KISS_MS * 0.7);
    app().sfx.play('mommy.kiss');
    const from = mommy.getMouthWorldPoint();
    const booboo = app().store.getState().giraffes.baby.doctor.booboo;
    const to = booboo ? baby.getBooBooWorldPoint(booboo.spot) : baby.getHeadWorldPoint();
    const heart = this.scene.add.image(from.x, from.y, DOCTOR_TEXTURE.kiss).setDepth(FX_DEPTH).setScale(0.3);
    this.scene.tweens.chain({
      targets: heart,
      tweens: [
        { x: to.x, y: to.y, scale: 1, duration: DOCTOR_KISS_MS * 0.55, ease: 'Sine.easeInOut' },
        { y: to.y - 70, alpha: 0, scale: 1.3, duration: DOCTOR_KISS_MS * 0.45, ease: 'Sine.easeOut' },
      ],
      onComplete: () => heart.destroy(),
    });
    this.scene.time.delayedCall(DOCTOR_KISS_MS * 0.55, () => {
      baby.setExpression('happy');
      this.sparkleAround(to, 4);
    });
    this.scene.time.delayedCall(DOCTOR_KISS_MS, () => {
      this.kissing = false;
    });
  }

  // --- Tools -------------------------------------------------------------------------------

  private makeTool(
    kind: DoctorTool,
    home: { x: number; y: number },
    depth: number,
    box: { left: number; top: number; right: number; bottom: number },
    texture: string,
  ): Tool {
    const o = boxOrigin(box);
    const image = this.scene.add.image(home.x, home.y, texture).setOrigin(o.x, o.y).setDepth(depth).setName(`doctor:${kind}`);
    const tool: Tool = { kind, image, home: { ...home }, hinting: false, busy: false, lastSound: 0, last: null, draggable: null as unknown as Draggable };
    const data: DoctorToolDragData = { tool: kind };
    tool.draggable = new Draggable(this.scene, image, {
      kind: 'doctor-tool',
      data,
      autoPan: true,
      liftScale: 1.1,
      onDragStart: (ctx) => {
        this.scene.tweens.killTweensOf(image);
        tool.hinting = false;
        tool.busy = false; // grabbed mid-hop home: that tween is gone
        tool.last = { x: ctx.x, y: ctx.y };
        if (kind === 'brush') {
          app().sfx.play('doctor.dip');
          this.spawnDrops(ctx.x, ctx.y, 4);
        }
        // The bottle turns nozzle-down, ready to squeeze.
        image.setAngle(kind === 'ointment' ? 180 : 0);
      },
      onDragMove: (ctx) => {
        if (kind === 'brush') this.rub(tool, ctx);
      },
      onDrop: (zone) => {
        const id = GIRAFFE_IDS.find((g) => markZoneId(g) === zone.id);
        if (!id || this.readyStep(id) === null || STEP_TOOL[this.readyStep(id)!] !== kind) return false;
        if (kind === 'ointment') this.squeeze(tool, id);
        else if (kind === 'bandage') this.putBandage(tool, id);
        return true;
      },
      onMiss: () => {
        this.hopHome(tool);
        return true;
      },
      onTap: () => {
        this.scene.tweens.add({ targets: image, angle: { from: -8, to: 8 }, duration: 90, yoyo: true, repeat: 1, onComplete: () => image.setAngle(0) });
      },
    });
    return tool;
  }

  private hopHome(tool: Tool, delay = 0): void {
    tool.busy = true;
    this.scene.tweens.add({
      targets: tool.image,
      x: tool.home.x,
      y: tool.home.y,
      angle: 0,
      scale: 1,
      alpha: 1,
      delay,
      duration: 320,
      ease: 'Back.easeOut',
      onComplete: () => {
        tool.busy = false;
        if (tool.kind === 'brush') app().sfx.play('doctor.dip');
      },
    });
  }

  /** The brush moved: rub every mark waiting to be washed that it is over. */
  private rub(tool: Tool, ctx: DragContext): void {
    const p = { x: ctx.x, y: ctx.y };
    const last = tool.last ?? p;
    tool.last = p;
    tool.image.setAngle(Math.sin(ctx.x / 16) * 10);
    const state = app().store.getState();
    let rubbing = false;
    for (const id of GIRAFFE_IDS) {
      if (this.readyStep(id, state) !== 'wash') continue;
      const booboo = state.giraffes[id].doctor.booboo!;
      const mark = this.giraffes[id].getBooBooWorldPoint(booboo.spot);
      const add = rubStroke(last, p, mark, DOCTOR_WASH_RADIUS);
      if (add <= 0) continue;
      rubbing = true;
      const before = this.rubbed[id];
      this.rubbed[id] += add;
      if (Math.floor(before / 90) !== Math.floor(this.rubbed[id] / 90)) this.spawnSuds(mark);
      if (isWashed(this.rubbed[id])) this.finishWash(id, mark);
    }
    if (rubbing) {
      const now = this.scene.time.now;
      if (now - tool.lastSound >= DOCTOR_TOOL_SOUND_MS) {
        tool.lastSound = now;
        app().sfx.play('doctor.scrub');
      }
    }
  }

  private finishWash(id: GiraffeId, mark: { x: number; y: number }): void {
    const { store, sfx } = app();
    const before = store.getState();
    store.dispatch({ type: 'doctor/washed', id });
    if (store.getState() === before) return;
    sfx.play('doctor.clean');
    this.sparkleAround(mark, 5);
  }

  private squeeze(tool: Tool, id: GiraffeId): void {
    const giraffe = this.giraffes[id];
    const booboo = app().store.getState().giraffes[id].doctor.booboo!;
    const mark = giraffe.getBooBooWorldPoint(booboo.spot);
    tool.busy = true;
    // Nozzle just above the mark, a squish, a squirt, a mint dab.
    this.scene.tweens.chain({
      targets: tool.image,
      tweens: [
        { x: mark.x, y: mark.y - 18, angle: 180, scale: 1, duration: 160, ease: 'Sine.easeOut' },
        { scaleX: 1.25, scaleY: 0.8, duration: 140, yoyo: true, ease: 'Sine.easeInOut' },
      ],
      onComplete: () => this.hopHome(tool, 120),
    });
    this.scene.time.delayedCall(220, () => {
      app().sfx.play('doctor.squirt');
      app().store.dispatch({ type: 'doctor/ointment', id });
    });
  }

  private putBandage(tool: Tool, id: GiraffeId): void {
    const { store, sfx } = app();
    const giraffe = this.giraffes[id];
    const booboo = store.getState().giraffes[id].doctor.booboo!;
    const mark = giraffe.getBooBooWorldPoint(booboo.spot);
    const p = booBooSpotPoint(id, booboo.spot);
    tool.busy = true;
    this.scene.tweens.add({
      targets: tool.image,
      x: mark.x,
      y: mark.y,
      angle: p.angle * giraffe.getFacing(),
      scale: p.scale,
      duration: 160,
      ease: 'Sine.easeOut',
      onComplete: () => {
        tool.image.setVisible(false);
        const before = store.getState().giraffes[id].needs;
        store.dispatch(bandageOn(id));
        const met = store.getState().giraffes[id].needs !== before;
        sfx.play('doctor.pat');
        this.sparkleAround(mark, 6);
        this.scene.time.delayedCall(NEED_MET_DELAY_MS, () => {
          if (met) sfx.play('need.met');
          giraffe.celebrate();
        });
        // A fresh bandage pops back onto the tray.
        this.scene.time.delayedCall(600, () => {
          tool.image.setPosition(tool.home.x, tool.home.y).setAngle(0).setAlpha(1).setScale(0).setVisible(true);
          this.scene.tweens.add({
            targets: tool.image,
            scale: 1,
            duration: 300,
            ease: 'Back.easeOut',
            onComplete: () => {
              tool.busy = false;
            },
          });
        });
      },
    });
  }

  private registerMarkZone(id: GiraffeId): void {
    const giraffe = this.giraffes[id];
    const markPoint = (): Phaser.Math.Vector2 | null => {
      const booboo = app().store.getState().giraffes[id].doctor.booboo;
      return booboo ? giraffe.getBooBooWorldPoint(booboo.spot) : null;
    };
    const glow = this.scene.add.graphics().setDepth(9_000).setVisible(false);
    const highlight = (state: HighlightState): void => {
      this.scene.tweens.killTweensOf(glow);
      const m = markPoint();
      if (state === 'off' || !m) {
        glow.setVisible(false);
        return;
      }
      const hover = state === 'hover';
      const r = DOCTOR_MARK_DROP_RADIUS * 0.6;
      glow.clear().setPosition(m.x, m.y).setAlpha(1).setScale(1).setVisible(true);
      glow.fillStyle(0xfff6b0, hover ? 0.4 : 0.18);
      glow.fillCircle(0, 0, r);
      glow.lineStyle(hover ? 12 : 8, hover ? 0xffd23f : 0xffffff, 0.9);
      glow.strokeCircle(0, 0, r);
      if (!hover) this.scene.tweens.add({ targets: glow, alpha: 0.45, scale: 1.1, duration: 520, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    };
    const unregister = registerDropZone(this.scene, {
      id: markZoneId(id),
      accepts: (drag) => {
        if (drag.kind !== 'doctor-tool') return false;
        const step = this.readyStep(id);
        return step !== null && STEP_TOOL[step] === (drag.data as DoctorToolDragData | undefined)?.tool;
      },
      contains: (x, y) => {
        const m = markPoint();
        return !!m && Math.hypot(x - m.x, y - m.y) <= DOCTOR_MARK_DROP_RADIUS;
      },
      bounds: () => {
        const m = markPoint() ?? new Phaser.Math.Vector2(-10_000, -10_000);
        const r = DOCTOR_MARK_DROP_RADIUS;
        return new Phaser.Geom.Rectangle(m.x - r, m.y - r, r * 2, r * 2);
      },
      highlight,
      priority: 3,
    });
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, unregister);
  }

  // --- Little effects ----------------------------------------------------------------------

  private makeSteam(bucket: { x: number; y: number }): void {
    for (let k = 0; k < 3; k++) {
      const wisp = this.scene.add
        .image(bucket.x - 30 + k * 30, bucket.y - 100, DOCTOR_TEXTURE.steam)
        .setDepth(PROP_DEPTH + 1)
        .setAlpha(0);
      this.scene.tweens.add({
        targets: wisp,
        y: bucket.y - 170,
        alpha: { from: 0.8, to: 0 },
        duration: 1_600,
        delay: k * 520,
        repeat: -1,
        ease: 'Sine.easeOut',
      });
    }
  }

  private spawnDrops(x: number, y: number, count: number): void {
    for (let k = 0; k < count; k++) {
      const d = this.scene.add.image(x + Phaser.Math.Between(-18, 18), y + Phaser.Math.Between(0, 12), BATH_TEXTURE.drop).setDepth(FX_DEPTH);
      this.scene.tweens.add({
        targets: d,
        y: d.y + Phaser.Math.Between(70, 120),
        alpha: 0,
        duration: 420,
        ease: 'Sine.easeIn',
        onComplete: () => d.destroy(),
      });
    }
  }

  /** A few soap bubbles around the mark while it is brushed. */
  private spawnSuds(p: { x: number; y: number }): void {
    for (let k = 0; k < 3; k++) {
      const b = this.scene.add
        .image(p.x + Phaser.Math.Between(-30, 30), p.y + Phaser.Math.Between(-20, 20), BATH_TEXTURE.bubble)
        .setDepth(FX_DEPTH)
        .setScale(0);
      this.scene.tweens.add({
        targets: b,
        scale: Phaser.Math.FloatBetween(0.4, 0.8),
        y: b.y - 40,
        alpha: { from: 1, to: 0 },
        duration: 600,
        delay: k * 80,
        onComplete: () => b.destroy(),
      });
    }
  }

  private sparkleAround(p: { x: number; y: number }, count: number): void {
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2;
      const s = this.scene.add.image(p.x, p.y, BATH_TEXTURE.sparkle).setDepth(FX_DEPTH + 5).setScale(0.3);
      this.scene.tweens.add({
        targets: s,
        x: p.x + Math.cos(a) * 90,
        y: p.y + Math.sin(a) * 70,
        scale: 0.8,
        alpha: 0,
        angle: 90,
        duration: 600,
        ease: 'Sine.easeOut',
        onComplete: () => s.destroy(),
      });
    }
  }

  // --- Test hooks -------------------------------------------------------------------------

  status(id: GiraffeId): DoctorStatus {
    const state = app().store.getState();
    const g = state.giraffes[id];
    const booboo = g.doctor.booboo;
    return {
      atDoctor: isAtDoctor(g),
      step: this.readyStep(id, state),
      rubbed: this.rubbed[id],
      kissing: id === 'baby' && this.kissing,
      kissed: id === 'baby' && !!booboo && this.kissedFor === booboo.at && !this.kissing,
      mark: this.giraffes[id].booBooShown,
      bandage: this.giraffes[id].bandageShown,
    };
  }

  /** A tool's resting spot: its working point (the bristles, the nozzle, the bandage's pad). */
  toolPoint(tool: DoctorTool): { x: number; y: number } | null {
    const t = this.tools.find((x) => x.kind === tool);
    return t ? { ...t.home } : null;
  }

  /** World point of a giraffe's boo-boo (or bandage), or null. */
  markPoint(id: GiraffeId): { x: number; y: number } | null {
    const d = app().store.getState().giraffes[id].doctor;
    const spot = d.booboo?.spot ?? d.bandage?.spot;
    if (!spot) return null;
    const p = this.giraffes[id].getBooBooWorldPoint(spot);
    return { x: p.x, y: p.y };
  }
}
