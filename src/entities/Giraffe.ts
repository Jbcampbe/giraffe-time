/**
 * A giraffe built from layered parts on a fixed rig (see giraffeRig.ts for the layout and
 * how to swap in final art). Expressions, eye-closing and clothes are layer swaps.
 *
 * The container's origin is the center of the feet on the ground, so its (x, y) is where the
 * giraffe stands; scenes sort giraffes by y. The thought bubble and name tag are children, so they
 * follow the giraffe everywhere (dragged, walking, riding in the cart).
 *
 * This class only *renders*: scenes push state into it (`setNeed`, `setMood`, `setDisplayName`,
 * outfit slots) and never read game outcomes from it.
 *
 * Public API (locked after M2; extend, don't change):
 * - Look: `setMood` (resting face from game state), `setExpression` (one-off face),
 *   `setEyesClosed`, `setOutfitItem`/`getOutfitItem`, `setFacing`, `setDisplayName`/`setNameTagVisible`.
 * - Bubble: `setNeed(kind | null)` (need icon), or `showBubble(iconKey)`/`hideBubble()` for any icon.
 * - Moments: `eat(onDone)` (chewing), `celebrate()` (a heart pops up), `walkTo`, `setHeld`, `setRiding`.
 * - Geometry (world coords): `getMouthWorldPoint`, `getHeadWorldPoint`, `getBodyBounds`, `getLocalHitArea`.
 * - Added in M3: `setMuddy` (mud spots while dirty), `getOutfitWorldPoint(slot)`.
 * - Added in M4: optional `durationMs` on `setEyesClosed` (bedtime's slow eye-close).
 * - Added in M5: `isHeld`, `shakeHead` (a little no-no shake), `tiltHat` (the hat-tilt gag:
 *   the hat slides sideways, then a head shake puts it straight), `hatTilted`.
 * - Added in M6: `setBooBoo(spot, step)` (the soft boo-boo mark, washed / with ointment),
 *   `setBandage(spot, fade)`, `booBooShown`, `bandageShown`, `getBooBooWorldPoint(spot)`,
 *   `lean(angle)` (mommy's kiss).
 */
import Phaser from 'phaser';
import { motion, reducedMotion } from '../motion';
import type { Mood, NeedKind } from '../state/needs';
import type { GiraffeId } from '../state/schema';
import {
  BLINK_INTERVAL_MAX_MS,
  BLINK_INTERVAL_MIN_MS,
  EAR_FLICK_INTERVAL_MAX_MS,
  EAR_FLICK_INTERVAL_MIN_MS,
} from '../tuning';
import { ensureMudTexture, mudPart } from './bathArt';
import type { BooBooSpot, TreatmentStep } from '../state/doctor';
import { booBooSpotPoint, DOCTOR_TEXTURE, ensureDoctorTextures } from './doctorArt';
import { ensureGiraffeTextures, partImage, PLACEHOLDER_ICON } from './giraffeArt';
import { ensureNeedIconTextures, NEED_ICON } from './needIcons';
import {
  GIRAFFE_RIGS,
  OUTFIT_SLOTS,
  SHARED_TEXTURES,
  type Expression,
  type GiraffeRig,
  type OutfitSlot,
} from './giraffeRig';

const BUBBLE_ICON_SIZE = 120;
const EAR_REST_ANGLE = 17; // degrees: ears tilt a little up at rest
const CHEW_COUNT = 4;
const CHEW_MS = 150;

export class Giraffe extends Phaser.GameObjects.Container {
  readonly id: GiraffeId;
  readonly rig: GiraffeRig;

  /** Everything that flips with facing and squashes while breathing. */
  private readonly rigRoot: Phaser.GameObjects.Container;
  private readonly headGroup: Phaser.GameObjects.Container;
  private readonly shadow: Phaser.GameObjects.Image;
  private readonly torso: Phaser.GameObjects.Image;
  private readonly neck: Phaser.GameObjects.Image;
  private readonly head: Phaser.GameObjects.Image;
  private readonly earLeft: Phaser.GameObjects.Image;
  private readonly earRight: Phaser.GameObjects.Image;
  private readonly eyes: Phaser.GameObjects.Image;
  private readonly mouth: Phaser.GameObjects.Image;
  private readonly slotImages: Record<OutfitSlot, Phaser.GameObjects.Image>;
  private readonly mud: Phaser.GameObjects.Image;
  private muddy = false;
  private readonly booBooMark: Phaser.GameObjects.Image;
  private readonly booBooDab: Phaser.GameObjects.Image;
  private readonly bandageImage: Phaser.GameObjects.Image;
  private booBoo: { spot: BooBooSpot; step: TreatmentStep } | null = null;
  private bandage: BooBooSpot | null = null;
  private readonly bubble: Phaser.GameObjects.Container;
  private readonly bubbleIcon: Phaser.GameObjects.Image;
  private readonly nameTag: Phaser.GameObjects.Text;

  private currentExpression: Expression = 'happy';
  /** The face the giraffe returns to after held/eating moments (from game state). */
  private mood: Mood = 'happy';
  private held = false;
  private eating = false;
  private chewTimer: Phaser.Time.TimerEvent | null = null;
  private need: NeedKind | null = null;
  private bubbleHiding = false;
  private eyesAreClosed = false;
  private eyeTween: Phaser.Tweens.Tween | null = null;
  private walkTweens: Phaser.Tweens.Tween[] = [];
  private facing: 1 | -1 = 1;
  private bubbleKey: string | null = null;
  private riding = false;
  private headSway: Phaser.Tweens.Tween | null = null;
  private shaking: Phaser.Tweens.TweenChain | null = null;
  private hatIsTilted = false;

  constructor(scene: Phaser.Scene, id: GiraffeId, x: number, y: number) {
    super(scene, x, y);
    this.name = `giraffe:${id}`;
    ensureGiraffeTextures(scene);
    ensureNeedIconTextures(scene);
    this.id = id;
    this.rig = GIRAFFE_RIGS[id];
    const rig = this.rig;
    const hp = rig.headParts;

    this.shadow = scene.add.image(0, 0, SHARED_TEXTURES.shadow).setScale(rig.shadow.width / 200, rig.shadow.height / 40);
    this.rigRoot = scene.add.container(0, 0);
    this.torso = partImage(scene, rig.body);
    this.neck = partImage(scene, rig.neck);
    this.headGroup = scene.add.container(rig.head.x, rig.head.y);
    this.earLeft = partImage(scene, hp.earLeft).setAngle(EAR_REST_ANGLE);
    this.earRight = partImage(scene, hp.earRight).setAngle(-EAR_REST_ANGLE);
    this.head = partImage(scene, hp.head);
    this.eyes = partImage(scene, hp.eyesOpen);
    this.mouth = partImage(scene, hp.mouth.happy);
    ensureMudTexture(scene, id);
    this.mud = partImage(scene, mudPart(id)).setVisible(false).setName('mud');
    ensureDoctorTextures(scene);
    this.booBooMark = scene.add.image(0, 0, DOCTOR_TEXTURE.mark).setVisible(false).setName('booboo');
    this.booBooDab = scene.add.image(0, 0, DOCTOR_TEXTURE.dab).setVisible(false).setName('booboo:dab');
    this.bandageImage = scene.add.image(0, 0, DOCTOR_TEXTURE.bandage).setVisible(false).setName('bandage');

    const slot = (s: OutfitSlot): Phaser.GameObjects.Image => {
      const spec = rig.slots[s];
      return scene.add.image(spec.x, spec.y, '__DEFAULT').setVisible(false).setName(`slot:${s}`);
    };
    this.slotImages = {
      dress: slot('dress'),
      shoes: slot('shoes'),
      necklace: slot('necklace'),
      hat: slot('hat'),
      bow: slot('bow'),
    };

    this.headGroup.add([
      this.earLeft,
      this.earRight,
      this.head,
      this.eyes,
      this.mouth,
      this.slotImages.hat,
      this.slotImages.bow,
    ]);
    this.rigRoot.add([
      this.torso,
      this.slotImages.shoes,
      this.slotImages.dress,
      this.neck,
      this.mud,
      this.booBooMark,
      this.booBooDab,
      this.bandageImage,
      this.slotImages.necklace,
      this.headGroup,
    ]);

    this.bubbleIcon = scene.add.image(0, -4, PLACEHOLDER_ICON);
    this.bubble = scene.add
      .container(rig.bubble.x, rig.bubble.y, [scene.add.image(0, 0, SHARED_TEXTURES.bubble), this.bubbleIcon])
      .setVisible(false);

    this.nameTag = scene.add
      .text(0, 22, '', {
        fontFamily: '"Arial Rounded MT Bold", "Nunito", "Trebuchet MS", sans-serif',
        fontSize: id === 'mommy' ? '30px' : '26px',
        color: '#6b4220',
        backgroundColor: 'rgba(255,255,255,0.7)',
        padding: { x: 12, y: 4 },
      })
      .setOrigin(0.5, 0)
      .setVisible(false);

    this.add([this.shadow, this.rigRoot, this.bubble, this.nameTag]);
    this.setSize(0, 0);
    scene.add.existing(this);
    this.startIdle();
  }

  // --- Public API ------------------------------------------------------------

  get expression(): Expression {
    return this.currentExpression;
  }

  /**
   * Sets the face directly. It lasts until the next mood change or held/eating moment;
   * for the state-driven resting face use `setMood`.
   */
  setExpression(expression: Expression): this {
    this.currentExpression = expression;
    this.mouth.setTexture(this.rig.headParts.mouth[expression].key);
    return this;
  }

  get eyesClosed(): boolean {
    return this.eyesAreClosed;
  }

  /**
   * Closes or opens the eyes. Animated: the lids lower/raise slowly (bedtime);
   * `onComplete` runs when done. `durationMs` (M4) overrides the animation's length.
   */
  setEyesClosed(closed: boolean, animated = false, onComplete?: () => void, durationMs?: number): this {
    this.eyesAreClosed = closed;
    this.eyeTween?.stop();
    this.eyeTween = null;
    const { eyesOpen, eyesClosed } = this.rig.headParts;
    if (!animated) {
      this.eyes.setTexture(closed ? eyesClosed.key : eyesOpen.key).setScale(1);
      onComplete?.();
      return this;
    }
    if (closed) {
      this.eyes.setTexture(eyesOpen.key);
      this.eyeTween = this.scene.tweens.add({
        targets: this.eyes,
        scaleY: 0.12,
        duration: durationMs ?? 1400,
        ease: 'Sine.easeInOut',
        onComplete: () => {
          this.eyes.setTexture(eyesClosed.key).setScale(1);
          onComplete?.();
        },
      });
    } else {
      this.eyes.setTexture(eyesOpen.key).setScale(1, 0.12);
      this.eyeTween = this.scene.tweens.add({
        targets: this.eyes,
        scaleY: 1,
        duration: durationMs ?? 700,
        ease: 'Back.easeOut',
        onComplete: () => onComplete?.(),
      });
    }
    return this;
  }

  /**
   * The resting face from game state (`moodOf(needs)`): sad while a need is unmet.
   * Being held or eating shows a happy face for a moment, then the mood comes back.
   */
  setMood(mood: Mood): this {
    this.mood = mood;
    this.refreshExpression();
    return this;
  }

  get currentMood(): Mood {
    return this.mood;
  }

  private refreshExpression(): void {
    if (this.eating) return; // the chew animation owns the mouth; it refreshes when done
    this.setExpression(this.held ? 'happy' : this.mood);
  }

  /** Puts an item texture in an outfit slot (drawn centered on the slot's anchor), or clears it. */
  setOutfitItem(slot: OutfitSlot, textureKey: string | null): this {
    const image = this.slotImages[slot];
    if (textureKey === null || !this.scene.textures.exists(textureKey)) {
      image.setVisible(false).setData('item', null);
    } else {
      image.setTexture(textureKey).setVisible(true).setData('item', textureKey);
    }
    return this;
  }

  getOutfitItem(slot: OutfitSlot): string | null {
    return (this.slotImages[slot].getData('item') as string | null | undefined) ?? null;
  }

  /** World position of an outfit slot's anchor (where its item is drawn), e.g. to undress it. */
  getOutfitWorldPoint(slot: OutfitSlot): Phaser.Math.Vector2 {
    const m = this.slotImages[slot].getWorldTransformMatrix();
    return new Phaser.Math.Vector2(m.tx, m.ty);
  }

  /** Mud spots on the body and neck (shown while the giraffe is dirty); fades in/out. */
  setMuddy(muddy: boolean): this {
    if (muddy === this.muddy) return this;
    this.muddy = muddy;
    this.scene.tweens.killTweensOf(this.mud);
    if (muddy) {
      this.mud.setVisible(true).setAlpha(0);
      this.scene.tweens.add({ targets: this.mud, alpha: 1, duration: 400 });
    } else {
      this.scene.tweens.add({ targets: this.mud, alpha: 0, duration: 600, onComplete: () => this.mud.setVisible(false) });
    }
    return this;
  }

  get isMuddy(): boolean {
    return this.muddy;
  }

  /** Every slot, for code that needs to walk them (e.g. undressing at the bath). */
  static readonly SLOTS = OUTFIT_SLOTS;

  /** The mouth's position in world coordinates (feeding drop target). */
  getMouthWorldPoint(): Phaser.Math.Vector2 {
    const m = this.mouth.getWorldTransformMatrix();
    return new Phaser.Math.Vector2(m.tx, m.ty);
  }

  /** The head's center in world coordinates. */
  getHeadWorldPoint(): Phaser.Math.Vector2 {
    const m = this.headGroup.getWorldTransformMatrix();
    return new Phaser.Math.Vector2(m.tx, m.ty);
  }

  /** World bounds of the body, neck and head (not the bubble or name tag). */
  getBodyBounds(): Phaser.Geom.Rectangle {
    const out = this.torso.getBounds();
    Phaser.Geom.Rectangle.Union(out, this.neck.getBounds(), out);
    Phaser.Geom.Rectangle.Union(out, this.head.getBounds(), out);
    return out;
  }

  /**
   * Hit area relative to the feet, covering the whole giraffe (symmetric, so it still
   * fits when the giraffe faces left). Used for picking it up.
   */
  getLocalHitArea(): Phaser.Geom.Rectangle {
    const { body, head, headParts } = this.rig;
    const half = Math.max(-body.left, body.right, head.x + headParts.head.right);
    return new Phaser.Geom.Rectangle(-half, this.rig.top, half * 2, -this.rig.top + 10);
  }

  /** Shows the thought bubble with an icon (a placeholder heart if the texture is missing). */
  showBubble(iconKey: string): this {
    const key = this.scene.textures.exists(iconKey) ? iconKey : PLACEHOLDER_ICON;
    this.bubbleKey = iconKey;
    this.bubbleIcon.setTexture(key);
    const frame = this.bubbleIcon.frame;
    this.bubbleIcon.setScale(Math.min(1, BUBBLE_ICON_SIZE / Math.max(frame.width, frame.height)));
    if (!this.bubble.visible || this.bubbleHiding) {
      this.bubbleHiding = false;
      this.scene.tweens.killTweensOf(this.bubble);
      if (!this.bubble.visible) this.bubble.setVisible(true).setScale(0.2).setAlpha(0);
      this.scene.tweens.add({ targets: this.bubble, scale: 1, alpha: 1, duration: 320, ease: 'Back.easeOut' });
    }
    return this;
  }

  /** Hides the thought bubble (animated). */
  hideBubble(): this {
    this.bubbleKey = null;
    if (!this.bubble.visible || this.bubbleHiding) return this;
    this.bubbleHiding = true;
    this.scene.tweens.killTweensOf(this.bubble);
    this.scene.tweens.add({
      targets: this.bubble,
      scale: 0.2,
      alpha: 0,
      duration: 200,
      ease: 'Sine.easeIn',
      onComplete: () => {
        this.bubbleHiding = false;
        this.bubble.setVisible(false);
      },
    });
    return this;
  }

  /** The icon key the bubble is showing, or null. */
  get bubbleIconKey(): string | null {
    return this.bubbleKey;
  }

  /** Shows the need's icon in the thought bubble (NEED_ICON), or hides the bubble for null. */
  setNeed(kind: NeedKind | null): this {
    this.need = kind;
    if ((kind === null ? null : NEED_ICON[kind]) === this.bubbleKey) return this;
    return kind === null ? this.hideBubble() : this.showBubble(NEED_ICON[kind]);
  }

  /** The need shown in the bubble (via setNeed), or null. */
  get shownNeed(): NeedKind | null {
    return this.need;
  }

  /**
   * Chewing: the mouth opens and closes a few times with a little head bob, then the resting
   * face returns and `onDone` runs. Calling it again while eating restarts the chewing.
   */
  eat(onDone?: () => void): this {
    this.chewTimer?.remove(false);
    this.eating = true;
    let chews = 0;
    const chomp = (): void => {
      const open = chews % 2 === 0;
      this.setExpression(open ? 'chew' : 'happy');
      this.headGroup.y = this.rig.head.y + (open ? 6 : 0);
    };
    chomp();
    this.chewTimer = this.scene.time.addEvent({
      delay: CHEW_MS,
      repeat: CHEW_COUNT * 2 - 1,
      callback: () => {
        if (!this.active) return;
        chews += 1;
        if (chews < CHEW_COUNT * 2) {
          chomp();
          return;
        }
        this.chewTimer = null;
        this.eating = false;
        this.headGroup.y = this.rig.head.y;
        this.refreshExpression();
        onDone?.();
      },
    });
    return this;
  }

  get isEating(): boolean {
    return this.eating;
  }

  /** A happy moment: a heart pops up from the head and floats away (need met). */
  celebrate(): this {
    const head = this.getHeadWorldPoint();
    const heart = this.scene.add
      .image(head.x, head.y - 40, PLACEHOLDER_ICON)
      .setDepth(this.depth + 1)
      .setScale(0.2)
      .setAlpha(0);
    this.scene.tweens.add({
      targets: heart,
      y: head.y - 220,
      scale: 1.1,
      alpha: { from: 1, to: 0 },
      duration: 1100,
      ease: 'Sine.easeOut',
      onComplete: () => heart.destroy(),
    });
    this.scene.tweens.add({
      targets: this.rigRoot,
      // Reduce motion (M10): a smaller hop.
      y: { from: 0, to: motion(-24, -8) },
      duration: 160,
      yoyo: true,
      repeat: 1,
      ease: 'Sine.easeOut',
    });
    return this;
  }

  /** The name tag under the feet (hidden while null). */
  setDisplayName(name: string | null): this {
    this.nameTag.setText(name ?? '').setVisible(!!name);
    return this;
  }

  setNameTagVisible(visible: boolean): this {
    this.nameTag.setVisible(visible && this.nameTag.text.length > 0);
    return this;
  }

  /** 1 faces right (the art's default), -1 faces left. */
  setFacing(facing: 1 | -1): this {
    this.facing = facing;
    this.rigRoot.scaleX = facing;
    this.bubble.x = this.rig.bubble.x * facing;
    return this;
  }

  getFacing(): 1 | -1 {
    return this.facing;
  }

  /** Riding in the cart: no ground shadow or name tag (the cart hides the feet). */
  setRiding(riding: boolean): this {
    this.riding = riding;
    this.shadow.setVisible(!riding);
    this.setNameTagVisible(!riding);
    return this;
  }

  get isRiding(): boolean {
    return this.riding;
  }

  /** Picked-up look: a happy wiggle and a fainter shadow (the mood face returns on release). */
  setHeld(held: boolean): this {
    this.held = held;
    this.shadow.setAlpha(held ? 0.35 : 1).setVisible(held || !this.riding);
    this.scene.tweens.killTweensOf(this.rigRoot);
    this.rigRoot.setAngle(0).setY(0);
    this.refreshExpression();
    if (held) {
      this.scene.tweens.add({ targets: this.rigRoot, angle: { from: -4, to: 4 }, duration: 260, yoyo: true, repeat: -1 });
    } else {
      this.startBreathing();
    }
    return this;
  }

  /** Walks (waddles) to (x, y) over `durationMs`, turning to face the way it goes. */
  walkTo(x: number, y: number, durationMs: number, onComplete?: () => void): this {
    this.stopWalking();
    if (Math.abs(x - this.x) > 12) this.setFacing(x < this.x ? -1 : 1);
    this.scene.tweens.killTweensOf(this.rigRoot);
    this.rigRoot.setAngle(0).setScale(this.facing, 1);
    const waddle = this.scene.tweens.add({
      targets: this.rigRoot,
      angle: { from: -3, to: 3 },
      y: { from: 0, to: -8 },
      duration: 180,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    const move = this.scene.tweens.add({
      targets: this,
      x,
      y,
      duration: durationMs,
      ease: 'Sine.easeInOut',
      onUpdate: () => this.setDepth(this.y),
      onComplete: () => {
        this.stopWalking();
        onComplete?.();
      },
    });
    this.walkTweens = [waddle, move];
    return this;
  }

  get isWalking(): boolean {
    return this.walkTweens.length > 0;
  }

  stopWalking(): this {
    if (this.walkTweens.length === 0) return this;
    for (const t of this.walkTweens) t.stop();
    this.walkTweens = [];
    this.rigRoot.setAngle(0).setY(0);
    this.startBreathing();
    return this;
  }

  // --- Added in M5 (playground) ----------------------------------------------------

  /** True while the player holds the giraffe (between pick-up and drop). */
  get isHeld(): boolean {
    return this.held;
  }

  /** A quick little head shake (side to side); `onDone` runs when the head is still again. */
  shakeHead(onDone?: () => void): this {
    this.shaking?.stop();
    this.headSway?.pause();
    this.headGroup.setAngle(0);
    this.shaking = this.scene.tweens.chain({
      targets: this.headGroup,
      tweens: [-11, 11, -9, 9, -4, 0].map((angle) => ({ angle, duration: 85, ease: 'Sine.easeInOut' })),
      onComplete: () => {
        this.shaking = null;
        // With reduce motion on, the idle sway stays still (src/motion.ts paused it).
        if (!reducedMotion()) this.headSway?.resume();
        onDone?.();
      },
    });
    return this;
  }

  /**
   * The hat-tilt gag: the hat slides sideways and sits crooked for `holdMs`, then a head shake
   * puts it straight (`onFixed`). No-op without a hat, or while the hat is already crooked.
   */
  tiltHat(holdMs = 700, onFixed?: () => void): this {
    const hat = this.slotImages.hat;
    if (!hat.visible || this.hatIsTilted) return this;
    const rest = this.rig.slots.hat;
    this.hatIsTilted = true;
    this.scene.tweens.add({
      targets: hat,
      x: rest.x + 34,
      y: rest.y + 10,
      angle: 24,
      duration: 320,
      ease: 'Back.easeOut',
      onComplete: () => {
        this.scene.time.delayedCall(holdMs, () => {
          if (!this.active) return;
          this.shakeHead();
          this.scene.tweens.add({
            targets: hat,
            x: rest.x,
            y: rest.y,
            angle: 0,
            duration: 380,
            delay: 120,
            ease: 'Back.easeOut',
            onComplete: () => {
              this.hatIsTilted = false;
              onFixed?.();
            },
          });
        });
      },
    });
    return this;
  }

  /** True while the hat sits crooked (the hat-tilt gag is playing). */
  get hatTilted(): boolean {
    return this.hatIsTilted;
  }

  // --- Added in M6 (doctor) -------------------------------------------------------

  /**
   * The boo-boo mark at `spot` (or none). `step` is the treatment step it waits for: a fresh soft
   * pink mark ('wash'), a paler washed one ('ointment'), or washed with a dab of ointment ('bandage').
   * A new mark pops in gently; a cleared one fades.
   */
  setBooBoo(spot: BooBooSpot | null, step: TreatmentStep = 'wash'): this {
    const prev = this.booBoo;
    if (prev?.spot === spot && prev?.step === step) return this;
    this.scene.tweens.killTweensOf([this.booBooMark, this.booBooDab]);
    if (spot === null) {
      this.booBoo = null;
      this.scene.tweens.add({
        targets: [this.booBooMark, this.booBooDab],
        alpha: 0,
        duration: 300,
        onComplete: () => {
          this.booBooMark.setVisible(false);
          this.booBooDab.setVisible(false);
        },
      });
      return this;
    }
    this.booBoo = { spot, step };
    const p = booBooSpotPoint(this.id, spot);
    const markScale = p.scale * (p.angle === 90 ? 0.9 : 1);
    this.booBooMark.setPosition(p.x, p.y).setAngle(p.angle === 90 ? 80 : p.angle).setVisible(true);
    this.booBooDab.setPosition(p.x, p.y).setScale(p.scale);
    if (prev?.spot !== spot) {
      this.booBooMark.setScale(0).setAlpha(1);
      this.scene.tweens.add({ targets: this.booBooMark, scale: markScale, duration: 360, ease: 'Back.easeOut' });
    } else {
      this.booBooMark.setScale(markScale);
    }
    const washed = step !== 'wash';
    this.scene.tweens.add({ targets: this.booBooMark, alpha: washed ? 0.5 : 1, duration: 400 });
    if (step === 'bandage') {
      if (!this.booBooDab.visible) {
        this.booBooDab.setVisible(true).setAlpha(1).setScale(0);
        this.scene.tweens.add({ targets: this.booBooDab, scale: p.scale, duration: 260, ease: 'Back.easeOut' });
      }
    } else {
      this.booBooDab.setVisible(false);
    }
    return this;
  }

  /** The boo-boo mark shown (spot and step), or null. */
  get booBooShown(): { spot: BooBooSpot; step: TreatmentStep } | null {
    return this.booBoo ? { ...this.booBoo } : null;
  }

  /**
   * The bandage at `spot` (or none). Putting it on pats it down; taking it off with `fade` lets it
   * fade away slowly (DOCTOR_BANDAGE_FADE_MS, passed by the scene as `fadeMs`).
   */
  setBandage(spot: BooBooSpot | null, fade = false, fadeMs = 1500): this {
    if (spot === this.bandage) return this;
    this.bandage = spot;
    const img = this.bandageImage;
    this.scene.tweens.killTweensOf(img);
    if (spot === null) {
      if (!fade) {
        img.setVisible(false);
        return this;
      }
      this.scene.tweens.add({ targets: img, alpha: 0, duration: fadeMs, ease: 'Sine.easeIn', onComplete: () => img.setVisible(false) });
      return this;
    }
    const p = booBooSpotPoint(this.id, spot);
    img.setPosition(p.x, p.y).setAngle(p.angle).setAlpha(1).setVisible(true).setScale(p.scale * 1.25);
    this.scene.tweens.add({ targets: img, scale: p.scale, duration: 220, ease: 'Back.easeOut' });
    return this;
  }

  /** The spot wearing a bandage (while it shows), or null. */
  get bandageShown(): BooBooSpot | null {
    return this.bandage;
  }

  /** World position of a boo-boo spot (where the mark, ointment and bandage go). */
  getBooBooWorldPoint(spot: BooBooSpot): Phaser.Math.Vector2 {
    const p = booBooSpotPoint(this.id, spot);
    const m = this.rigRoot.getWorldTransformMatrix();
    const out = new Phaser.Math.Vector2();
    m.transformPoint(p.x, p.y, out);
    return out;
  }

  /** Leans the whole giraffe by `angle` degrees and back (e.g. mommy bending down for a kiss). */
  lean(angle: number, durationMs = 500, onDone?: () => void): this {
    this.scene.tweens.add({
      targets: this,
      angle,
      duration: durationMs / 2,
      yoyo: true,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        this.setAngle(0);
        onDone?.();
      },
    });
    return this;
  }

  // --- Idle animation ---------------------------------------------------------

  private startIdle(): void {
    this.startBreathing();
    this.startHeadSway();
    this.scheduleBlink();
    this.scheduleEarFlick();
  }

  /** The slow side-to-side tilt of the head (paused while the head shakes). */
  private startHeadSway(): void {
    this.headSway = this.scene.tweens.add({
      targets: this.headGroup,
      angle: { from: -2.5, to: 2.5 },
      duration: 2400 + Math.random() * 600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  /** Small bob: a gentle squash from the feet. */
  private startBreathing(): void {
    this.rigRoot.setScale(this.facing, 1);
    this.scene.tweens.add({
      targets: this.rigRoot,
      scaleY: 0.982,
      duration: 1300 + Math.random() * 300,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
      delay: Math.random() * 500,
    });
  }

  private scheduleBlink(): void {
    this.scene.time.delayedCall(Phaser.Math.Between(BLINK_INTERVAL_MIN_MS, BLINK_INTERVAL_MAX_MS), () => {
      if (!this.active) return;
      if (!this.eyesAreClosed && !this.eyeTween) {
        this.scene.tweens.add({ targets: this.eyes, scaleY: 0.1, duration: 70, yoyo: true, ease: 'Sine.easeInOut' });
      }
      this.scheduleBlink();
    });
  }

  private scheduleEarFlick(): void {
    this.scene.time.delayedCall(Phaser.Math.Between(EAR_FLICK_INTERVAL_MIN_MS, EAR_FLICK_INTERVAL_MAX_MS), () => {
      if (!this.active) return;
      const left = Math.random() < 0.5;
      const ear = left ? this.earLeft : this.earRight;
      const rest = left ? EAR_REST_ANGLE : -EAR_REST_ANGLE;
      this.scene.tweens.add({
        targets: ear,
        angle: rest + (left ? 24 : -24),
        duration: 90,
        yoyo: true,
        repeat: 1,
        ease: 'Sine.easeInOut',
        onComplete: () => ear.setAngle(rest),
      });
      this.scheduleEarFlick();
    });
  }
}
