/**
 * Bedtime at the barn (M4). Owned by the World scene; it only renders and dispatches, the rules
 * live in src/state/bedtime.ts.
 *
 *  - The light switch sits in the bottom-left corner of the screen and shows only while the camera
 *    is at the barn (`isViewAtBarn`), and all night long. It gently pulses while a giraffe in the
 *    barn is sleepy (zero reading). Tapping it dispatches `bedtime/lightsOff` / `bedtime/lightsOn`.
 *  - Night: a dark-blue overlay (camera space, above the whole world, below the name picker and
 *    the HUD, so mute keeps working) fades in, stars and a moon come out, the sleepers close their
 *    eyes slowly, and the lullaby plays. The overlay swallows every tap and panning is off, so a
 *    tap during the night does nothing (only the switch, above the overlay, still works).
 *  - Dawn (by the clock via `needs/tick`, or the switch): a warm glow, the lights come back, the
 *    sleepers open their eyes and, if they were sleepy, giggle and get a heart.
 */
import Phaser from 'phaser';
import { app } from '../../context';
import { BEDTIME_TEXTURE, ensureBedtimeTextures } from '../../entities/bedtimeArt';
import type { Giraffe } from '../../entities/Giraffe';
import { giraffesInBarn, isViewAtBarn } from '../../state/bedtime';
import { lightsOff, lightsOn } from '../../state/bedtimeActions';
import { GIRAFFE_IDS, type GameState, type GiraffeId } from '../../state/schema';
import {
  DAWN_EYE_OPEN_MS,
  DAWN_FADE_MS,
  GAME_HEIGHT,
  GAME_WIDTH,
  NEED_MET_DELAY_MS,
  NIGHT_DIM_ALPHA,
  NIGHT_EYE_CLOSE_MS,
  NIGHT_FADE_MS,
} from '../../tuning';
import { placeById } from '../../world/places';
import type { CameraPan } from '../CameraPan';

/** Above everything in the world (carried items use 10_000+), below other scenes. */
const NIGHT_DEPTH = 20_000;
const SKY_DEPTH = NIGHT_DEPTH + 1;
const SWITCH_DEPTH = NIGHT_DEPTH + 10;
const NIGHT_COLOR = 0x0b1640;
const DAWN_COLOR = 0xffa95e;
const DAWN_GLOW_ALPHA = 0.3;
const MARGIN = 40;
/** Where the moon rises: over the sun (the sky's sun sits at about this screen point). */
const MOON_POS = { x: 300, y: 190 };
const STAR_COUNT = 26;

export interface BedtimeViewStatus {
  /** True while the scene shows the night. */
  night: boolean;
  /** Overlay darkness (0 by day, NIGHT_DIM_ALPHA at night). */
  dim: number;
  /** Stars + moon opacity, 0..1. */
  sky: number;
  switchVisible: boolean;
  eyesClosed: Record<GiraffeId, boolean>;
}

export class Bedtime {
  /** The switch's center in screen (camera) coordinates. */
  readonly switchCenter = { x: MARGIN + 60, y: GAME_HEIGHT - MARGIN - 80 };
  private readonly dark: Phaser.GameObjects.Rectangle;
  private readonly glow: Phaser.GameObjects.Rectangle;
  private readonly sky: Phaser.GameObjects.Container;
  private readonly switchImage: Phaser.GameObjects.Image;
  private shownNight = false;
  private hinting = false;
  private pressed = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly giraffes: Record<GiraffeId, Giraffe>,
    private readonly cameraPan: CameraPan,
  ) {
    ensureBedtimeTextures(scene);

    this.dark = scene.add
      .rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, NIGHT_COLOR, 1)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(NIGHT_DEPTH)
      .setAlpha(0)
      .setName('bedtime:dark');
    // At night the overlay is on top of the world: it takes every tap, so nothing happens.
    this.dark.setInteractive();
    this.setOverlayInput(false);

    this.glow = scene.add
      .rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, DAWN_COLOR, 1)
      .setOrigin(0)
      .setScrollFactor(0)
      .setDepth(NIGHT_DEPTH + 0.5)
      .setAlpha(0);

    this.sky = scene.add.container(0, 0).setScrollFactor(0, 0, true).setDepth(SKY_DEPTH).setAlpha(0);
    this.makeSky();

    this.switchImage = scene.add
      .image(this.switchCenter.x, this.switchCenter.y, BEDTIME_TEXTURE.switchOn)
      .setScrollFactor(0)
      .setDepth(SWITCH_DEPTH)
      .setName('bedtime:switch')
      .setVisible(false);
    this.makeSwitchInput();

    const { store } = app();
    const state = store.getState();
    if (state.night) this.showNight(state, false);

    const unsubscribe = store.subscribe((next, prev) => {
      if (!!next.night === !!prev.night) return;
      if (next.night) this.showNight(next, true);
      else this.showDay(prev, next);
    });
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.update, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubscribe();
      scene.events.off(Phaser.Scenes.Events.UPDATE, this.update, this);
    });
  }

  // --- Art ----------------------------------------------------------------------------

  private makeSky(): void {
    // Moon and star textures are centered boxes, so the default origin (0.5) is their middle.
    this.sky.add(this.scene.add.image(MOON_POS.x, MOON_POS.y, BEDTIME_TEXTURE.moon));
    // Spread over the sky, away from the moon and the corner buttons.
    const rnd = new Phaser.Math.RandomDataGenerator(['giraffe-time-stars']);
    let placed = 0;
    for (let tries = 0; placed < STAR_COUNT && tries < 500; tries++) {
      const x = rnd.between(200, GAME_WIDTH - 200);
      const y = rnd.between(40, 380);
      if (Math.hypot(x - MOON_POS.x, y - MOON_POS.y) < 160) continue;
      const star = this.scene.add.image(x, y, BEDTIME_TEXTURE.star).setScale(rnd.realInRange(0.55, 1.15));
      this.sky.add(star);
      this.scene.tweens.add({
        targets: star,
        alpha: 0.35,
        scale: star.scale * 0.8,
        duration: rnd.between(700, 1600),
        delay: rnd.between(0, 1500),
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
      placed++;
    }
  }

  private makeSwitchInput(): void {
    const image = this.switchImage;
    image.setInteractive();
    if (image.input) image.input.cursor = 'pointer';
    // Fires on release only if the press started on it (like the HUD buttons).
    image.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
      this.pressed = true;
    });
    image.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => {
      this.pressed = false;
    });
    image.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
      if (!this.pressed) return;
      this.pressed = false;
      this.flip();
    });
  }

  // --- Input -----------------------------------------------------------------------------

  /** The switch was tapped: the reducer decides whether the lights change. */
  private flip(): void {
    const { store, sfx } = app();
    sfx.play('ui.switch');
    this.scene.tweens.add({ targets: this.switchImage, scaleX: 0.92, scaleY: 0.92, duration: 70, yoyo: true });
    store.dispatch(store.getState().night ? lightsOn() : lightsOff());
  }

  private setOverlayInput(enabled: boolean): void {
    if (this.dark.input) this.dark.input.enabled = enabled;
  }

  // --- Frame update ------------------------------------------------------------------------

  private update(): void {
    const cam = this.scene.cameras.main;
    const visible = this.shownNight || isViewAtBarn(cam.scrollX + cam.width / 2);
    this.switchImage.setVisible(visible);
    if (this.switchImage.input) this.switchImage.input.enabled = visible;

    // Pulse while a sleepy giraffe is in the barn and it is still day.
    const state = app().store.getState();
    const want =
      visible && !state.night && giraffesInBarn(state).some((id) => state.giraffes[id].needs.active === 'sleepy');
    if (want === this.hinting) return;
    this.hinting = want;
    this.scene.tweens.killTweensOf(this.switchImage);
    this.switchImage.setScale(1).setAngle(0);
    if (want) {
      this.scene.tweens.add({
        targets: this.switchImage,
        scale: 1.12,
        angle: { from: -4, to: 4 },
        duration: 480,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }
  }

  // --- State → view ------------------------------------------------------------------------

  private showNight(state: GameState, animated: boolean): void {
    const night = state.night;
    if (!night) return;
    this.shownNight = true;
    const { sfx } = app();
    this.hinting = false;
    this.scene.tweens.killTweensOf([this.dark, this.glow, this.sky, this.switchImage]);
    this.switchImage.setTexture(BEDTIME_TEXTURE.switchOff).setScale(1).setAngle(0);
    this.setOverlayInput(true);
    this.cameraPan.setEnabled(false);
    this.glow.setAlpha(0);
    if (!animated) {
      // Loaded mid-night: look at the barn (where the switch is), already dark.
      const cam = this.scene.cameras.main;
      cam.centerOn(placeById('barn').x, cam.height / 2);
      cam.scrollX = cam.clampX(cam.scrollX);
    }
    for (const id of GIRAFFE_IDS) {
      const sleeps = night.sleepers.includes(id);
      const g = this.giraffes[id];
      if (sleeps) g.setEyesClosed(true, animated, undefined, NIGHT_EYE_CLOSE_MS);
      else if (g.eyesClosed) g.setEyesClosed(false);
    }
    if (animated) {
      this.scene.tweens.add({ targets: this.dark, alpha: NIGHT_DIM_ALPHA, duration: NIGHT_FADE_MS, ease: 'Sine.easeInOut' });
      this.scene.tweens.add({ targets: this.sky, alpha: 1, duration: NIGHT_FADE_MS, delay: NIGHT_FADE_MS * 0.3, ease: 'Sine.easeIn' });
    } else {
      this.dark.setAlpha(NIGHT_DIM_ALPHA);
      this.sky.setAlpha(1);
    }
    sfx.playMusic('music.night');
  }

  /** Dawn: `prev` still holds the night (who slept), `next` the morning (whose need was met). */
  private showDay(prev: GameState, next: GameState): void {
    this.shownNight = false;
    const { sfx } = app();
    this.scene.tweens.killTweensOf([this.dark, this.glow, this.sky, this.switchImage]);
    this.switchImage.setTexture(BEDTIME_TEXTURE.switchOn).setScale(1).setAngle(0);
    this.setOverlayInput(false);
    this.cameraPan.setEnabled(true);
    this.scene.tweens.add({ targets: this.dark, alpha: 0, duration: DAWN_FADE_MS, ease: 'Sine.easeInOut' });
    this.scene.tweens.add({ targets: this.sky, alpha: 0, duration: DAWN_FADE_MS * 0.7, ease: 'Sine.easeOut' });
    this.scene.tweens.add({
      targets: this.glow,
      alpha: DAWN_GLOW_ALPHA,
      duration: DAWN_FADE_MS / 2,
      yoyo: true,
      ease: 'Sine.easeInOut',
      onComplete: () => this.glow.setAlpha(0),
    });
    const sleepers = prev.night?.sleepers ?? [];
    for (const id of sleepers) {
      const met = prev.giraffes[id].needs.active === 'sleepy' && next.giraffes[id].needs.active !== 'sleepy';
      const g = this.giraffes[id];
      this.scene.time.delayedCall(DAWN_FADE_MS * 0.4, () => {
        if (this.shownNight) return; // the lights went off again already
        g.setEyesClosed(false, true, () => {
          if (!met) return;
          this.scene.time.delayedCall(NEED_MET_DELAY_MS, () => {
            sfx.play('need.met');
            g.celebrate();
          });
        }, DAWN_EYE_OPEN_MS);
      });
    }
    sfx.playMusic('music.day');
  }

  // --- Test hooks -------------------------------------------------------------------------------

  status(): BedtimeViewStatus {
    return {
      night: this.shownNight,
      dim: this.dark.alpha,
      sky: this.sky.alpha,
      switchVisible: this.switchImage.visible,
      eyesClosed: { mommy: this.giraffes.mommy.eyesClosed, baby: this.giraffes.baby.eyesClosed },
    };
  }

  /** The switch's center in screen coordinates, or null while it is hidden. */
  switchPoint(): { x: number; y: number } | null {
    return this.switchImage.visible ? { ...this.switchCenter } : null;
  }
}
