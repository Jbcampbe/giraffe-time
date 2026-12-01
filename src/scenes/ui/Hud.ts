import Phaser from 'phaser';
import { app } from '../../context';
import { GAME_WIDTH, GROWNUPS_HOLD_MS, MIN_HIT_AREA_PX } from '../../tuning';
import { SceneKeys } from '../keys';

const BUTTON_RADIUS = Math.max(56, MIN_HIT_AREA_PX / 2);
const MARGIN = 40;
const BROWN = 0x7a5230;
/** The grown-up corner button: small and quiet (visual radius), with a full-size touch target. */
const GROWNUPS_RADIUS = 30;
const GROWNUPS_HIT_RADIUS = Math.max(42, MIN_HIT_AREA_PX / 2);

/**
 * Round, icon-only button (zero reading). Fires on release only if the press started on it,
 * so a drag that ends over a button doesn't trigger it.
 */
export function makeRoundButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  icon: Phaser.GameObjects.Graphics,
  onTap: () => void,
): Phaser.GameObjects.Container {
  const button = scene.add.container(x, y);
  const bg = scene.add.circle(0, 0, BUTTON_RADIUS, 0xffffff, 0.85).setStrokeStyle(6, BROWN);
  button.add([bg, icon]);
  button.setSize(BUTTON_RADIUS * 2, BUTTON_RADIUS * 2);
  button.setInteractive(
    new Phaser.Geom.Circle(BUTTON_RADIUS, BUTTON_RADIUS, BUTTON_RADIUS),
    Phaser.Geom.Circle.Contains,
  );
  if (button.input) button.input.cursor = 'pointer';

  let pressed = false;
  button.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
    pressed = true;
    button.setScale(0.92);
  });
  button.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => {
    pressed = false;
    button.setScale(1);
  });
  button.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
    button.setScale(1);
    if (!pressed) return;
    pressed = false;
    onTap();
  });
  return button;
}

/**
 * Corner buttons, running in parallel above World (and above the name picker, so mute
 * always works). Icon-only (zero reading). Later: the night switch in the barn.
 */
export class Hud extends Phaser.Scene {
  private muteIcon!: Phaser.GameObjects.Graphics;
  private renameButton!: Phaser.GameObjects.Container;
  /** Button centers in game coordinates (used by the e2e test hooks). */
  readonly muteButtonCenter = { x: GAME_WIDTH - MARGIN - BUTTON_RADIUS, y: MARGIN + BUTTON_RADIUS };
  readonly renameButtonCenter = { x: MARGIN + BUTTON_RADIUS, y: MARGIN + BUTTON_RADIUS };
  /** The grown-up corner button (M10), tucked under the mute button. */
  readonly grownUpsButtonCenter = { x: GAME_WIDTH - MARGIN - BUTTON_RADIUS, y: MARGIN + BUTTON_RADIUS * 2 + 30 + GROWNUPS_HIT_RADIUS };
  private grownUpsRing!: Phaser.GameObjects.Graphics;
  /** When the current press on the grown-up button started (scene time), or null. */
  private grownUpsHeldSince: number | null = null;

  constructor() {
    super(SceneKeys.Hud);
  }

  create(): void {
    const { store, sfx } = app();

    this.muteIcon = this.add.graphics();
    makeRoundButton(this, this.muteButtonCenter.x, this.muteButtonCenter.y, this.muteIcon, () =>
      store.dispatch({ type: 'settings/toggleMute' }),
    );

    const renameIcon = this.add.graphics();
    drawRenameIcon(renameIcon);
    this.renameButton = makeRoundButton(this, this.renameButtonCenter.x, this.renameButtonCenter.y, renameIcon, () => {
      sfx.play('ui.tap');
      if (!this.scene.isActive(SceneKeys.NamePicker)) this.scene.launch(SceneKeys.NamePicker);
    });

    this.buildGrownUpsButton();

    this.drawMuteIcon(store.getState().settings.muted);
    const unsubscribe = store.subscribe((state, prev) => {
      if (state.settings.muted !== prev.settings.muted) this.drawMuteIcon(state.settings.muted);
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
  }

  /** True while the rename button can be tapped (hidden while the name picker is open). */
  get renameAvailable(): boolean {
    return this.renameButton.visible;
  }

  /** True while the grown-up corner is open. */
  get grownUpsOpen(): boolean {
    return this.scene.isActive(SceneKeys.GrownUps);
  }

  /**
   * The grown-up corner button: a small, quiet gear. Holding it for GROWNUPS_HOLD_MS fills a ring
   * around it and opens the corner; a tap (or letting go early) does nothing.
   */
  private buildGrownUpsButton(): void {
    const { x, y } = this.grownUpsButtonCenter;
    const button = this.add.container(x, y);
    const bg = this.add.circle(0, 0, GROWNUPS_RADIUS, 0xffffff, 0.45).setStrokeStyle(3, BROWN, 0.5);
    const gear = this.add.graphics();
    drawGearIcon(gear);
    gear.setAlpha(0.6);
    button.add([bg, gear]);
    button.setSize(GROWNUPS_HIT_RADIUS * 2, GROWNUPS_HIT_RADIUS * 2);
    button.setInteractive(
      new Phaser.Geom.Circle(GROWNUPS_HIT_RADIUS, GROWNUPS_HIT_RADIUS, GROWNUPS_HIT_RADIUS),
      Phaser.Geom.Circle.Contains,
    );
    this.grownUpsRing = this.add.graphics({ x, y });
    const cancel = (): void => {
      this.grownUpsHeldSince = null;
      this.grownUpsRing.clear();
    };
    button.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
      if (!this.grownUpsOpen) this.grownUpsHeldSince = this.time.now;
    });
    button.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, cancel);
    button.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, cancel);
    this.input.on(Phaser.Input.Events.POINTER_UP, cancel);
  }

  private updateGrownUpsHold(): void {
    if (this.grownUpsHeldSince === null) return;
    const progress = Math.min(1, (this.time.now - this.grownUpsHeldSince) / GROWNUPS_HOLD_MS);
    const ring = this.grownUpsRing;
    ring.clear();
    ring.lineStyle(10, 0x3d8b5a, 1);
    ring.beginPath();
    ring.arc(0, 0, GROWNUPS_RADIUS + 14, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
    ring.strokePath();
    if (progress < 1) return;
    this.grownUpsHeldSince = null;
    ring.clear();
    if (!this.grownUpsOpen) {
      app().sfx.play('ui.tap');
      this.scene.launch(SceneKeys.GrownUps);
    }
  }

  update(): void {
    this.updateGrownUpsHold();
    const pickerOpen =
      this.scene.isActive(SceneKeys.NamePicker) ||
      this.scene.get(SceneKeys.NamePicker).sys.settings.status === Phaser.Scenes.PENDING;
    this.renameButton.setVisible(!pickerOpen);
    if (this.renameButton.input) this.renameButton.input.enabled = !pickerOpen;
  }

  private drawMuteIcon(muted: boolean): void {
    const g = this.muteIcon;
    g.clear();

    // Speaker body
    g.fillStyle(BROWN, 1);
    g.fillRect(-30, -12, 16, 24);
    g.fillTriangle(-14, -12, 6, -30, 6, 30);
    g.fillTriangle(-14, -12, -14, 12, 6, 30);

    g.lineStyle(7, muted ? 0xd9534f : BROWN, 1);
    if (muted) {
      g.lineBetween(16, -16, 40, 16);
      g.lineBetween(16, 16, 40, -16);
    } else {
      g.beginPath();
      g.arc(4, 0, 18, -0.8, 0.8);
      g.strokePath();
      g.beginPath();
      g.arc(4, 0, 32, -0.8, 0.8);
      g.strokePath();
    }
  }
}

/** A small gear (the grown-up corner). */
function drawGearIcon(g: Phaser.GameObjects.Graphics): void {
  g.fillStyle(BROWN, 1);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    g.fillCircle(Math.cos(a) * 15, Math.sin(a) * 15, 5);
  }
  g.fillCircle(0, 0, 15);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(0, 0, 6);
}

/** A name tag with a pencil: "change the names". */
function drawRenameIcon(g: Phaser.GameObjects.Graphics): void {
  // Tag
  g.fillStyle(0xffd23f, 1);
  g.fillRoundedRect(-36, -22, 52, 40, 8);
  g.fillTriangle(16, -22, 34, -2, 16, 18);
  g.lineStyle(5, BROWN, 1);
  g.strokeRoundedRect(-36, -22, 52, 40, 8);
  g.fillStyle(BROWN, 1);
  g.fillCircle(20, -2, 5);
  g.lineStyle(4, BROWN, 1);
  g.lineBetween(-26, -6, 2, -6);
  g.lineBetween(-26, 6, -6, 6);
  // Pencil across the corner
  g.lineStyle(12, 0xff7a59, 1);
  g.lineBetween(-2, 34, 30, 2);
  g.fillStyle(0xffe0b8, 1);
  g.fillTriangle(-10, 42, -7, 28, 4, 39);
  g.fillStyle(BROWN, 1);
  g.fillTriangle(-10, 42, -8.5, 35, -4, 40.5);
}
