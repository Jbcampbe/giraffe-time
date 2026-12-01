/**
 * A giraffe built from layered parts on a fixed rig (see giraffeRig.ts for the layout and
 * how to swap in final art). Expressions, eye-closing and clothes are layer swaps.
 *
 * The container's origin is the center of the feet on the ground, so its (x, y) is where the
 * giraffe stands; scenes sort giraffes by y.
 */
import Phaser from 'phaser';
import type { GiraffeId } from '../state/schema';
import {
  BLINK_INTERVAL_MAX_MS,
  BLINK_INTERVAL_MIN_MS,
  EAR_FLICK_INTERVAL_MAX_MS,
  EAR_FLICK_INTERVAL_MIN_MS,
} from '../tuning';
import { ensureGiraffeTextures, partImage, PLACEHOLDER_ICON } from './giraffeArt';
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
  private readonly bubble: Phaser.GameObjects.Container;
  private readonly bubbleIcon: Phaser.GameObjects.Image;
  private readonly nameTag: Phaser.GameObjects.Text;

  private currentExpression: Expression = 'happy';
  private eyesAreClosed = false;
  private eyeTween: Phaser.Tweens.Tween | null = null;
  private walkTweens: Phaser.Tweens.Tween[] = [];
  private facing: 1 | -1 = 1;
  private bubbleKey: string | null = null;
  private riding = false;

  constructor(scene: Phaser.Scene, id: GiraffeId, x: number, y: number) {
    super(scene, x, y);
    this.name = `giraffe:${id}`;
    ensureGiraffeTextures(scene);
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
   * `onComplete` runs when done.
   */
  setEyesClosed(closed: boolean, animated = false, onComplete?: () => void): this {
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
        duration: 1400,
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
        duration: 700,
        ease: 'Back.easeOut',
        onComplete: () => onComplete?.(),
      });
    }
    return this;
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
    if (!this.bubble.visible) {
      this.bubble.setVisible(true).setScale(0.2).setAlpha(0);
      this.scene.tweens.add({ targets: this.bubble, scale: 1, alpha: 1, duration: 320, ease: 'Back.easeOut' });
    }
    return this;
  }

  hideBubble(): this {
    this.bubbleKey = null;
    if (!this.bubble.visible) return this;
    this.scene.tweens.add({
      targets: this.bubble,
      scale: 0.2,
      alpha: 0,
      duration: 200,
      ease: 'Sine.easeIn',
      onComplete: () => this.bubble.setVisible(false),
    });
    return this;
  }

  /** The icon key the bubble is showing, or null. */
  get bubbleIconKey(): string | null {
    return this.bubbleKey;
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

  /** Picked-up look: a happy wiggle and a fainter shadow. */
  setHeld(held: boolean): this {
    this.shadow.setAlpha(held ? 0.35 : 1).setVisible(held || !this.riding);
    this.scene.tweens.killTweensOf(this.rigRoot);
    this.rigRoot.setAngle(0);
    if (held) {
      this.setExpression('happy');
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

  // --- Idle animation ---------------------------------------------------------

  private startIdle(): void {
    this.startBreathing();
    this.scene.tweens.add({
      targets: this.headGroup,
      angle: { from: -2.5, to: 2.5 },
      duration: 2400 + Math.random() * 600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    this.scheduleBlink();
    this.scheduleEarFlick();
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
