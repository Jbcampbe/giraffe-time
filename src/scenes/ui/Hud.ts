import Phaser from 'phaser';
import { app } from '../../context';
import { GAME_WIDTH, MIN_HIT_AREA_PX } from '../../tuning';
import { SceneKeys } from '../keys';

const BUTTON_RADIUS = Math.max(56, MIN_HIT_AREA_PX / 2);
const MARGIN = 40;
const BROWN = 0x7a5230;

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

  update(): void {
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
