import Phaser from 'phaser';
import { app } from '../../context';
import { GAME_WIDTH, MIN_HIT_AREA_PX } from '../../tuning';
import { SceneKeys } from '../keys';

const BUTTON_RADIUS = Math.max(56, MIN_HIT_AREA_PX / 2);
const MARGIN = 40;

/**
 * Corner buttons, running in parallel above World. Icon-only (zero reading).
 * M0: mute. Later: rename, and the night switch at the barn.
 */
export class Hud extends Phaser.Scene {
  private muteIcon!: Phaser.GameObjects.Graphics;
  /** Center of the mute button in game coordinates (used by the e2e test hook). */
  readonly muteButtonCenter = { x: GAME_WIDTH - MARGIN - BUTTON_RADIUS, y: MARGIN + BUTTON_RADIUS };

  constructor() {
    super(SceneKeys.Hud);
  }

  create(): void {
    const { store } = app();
    const { x, y } = this.muteButtonCenter;

    const button = this.add.container(x, y);
    const bg = this.add.circle(0, 0, BUTTON_RADIUS, 0xffffff, 0.85).setStrokeStyle(6, 0x7a5230);
    this.muteIcon = this.add.graphics();
    button.add([bg, this.muteIcon]);

    button.setSize(BUTTON_RADIUS * 2, BUTTON_RADIUS * 2);
    button.setInteractive(
      new Phaser.Geom.Circle(BUTTON_RADIUS, BUTTON_RADIUS, BUTTON_RADIUS),
      Phaser.Geom.Circle.Contains,
    );
    if (button.input) button.input.cursor = 'pointer';

    button.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => button.setScale(0.92));
    button.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, () => button.setScale(1));
    button.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
      button.setScale(1);
      store.dispatch({ type: 'settings/toggleMute' });
    });

    this.drawMuteIcon(store.getState().settings.muted);
    const unsubscribe = store.subscribe((state, prev) => {
      if (state.settings.muted !== prev.settings.muted) this.drawMuteIcon(state.settings.muted);
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);
  }

  private drawMuteIcon(muted: boolean): void {
    const g = this.muteIcon;
    const color = 0x7a5230;
    g.clear();

    // Speaker body
    g.fillStyle(color, 1);
    g.fillRect(-30, -12, 16, 24);
    g.fillTriangle(-14, -12, 6, -30, 6, 30);
    g.fillTriangle(-14, -12, -14, 12, 6, 30);

    g.lineStyle(7, muted ? 0xd9534f : color, 1);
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
