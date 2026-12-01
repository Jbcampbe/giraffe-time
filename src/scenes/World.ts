import Phaser from 'phaser';
import { app } from '../context';
import { GAME_HEIGHT, GAME_WIDTH } from '../tuning';
import { SceneKeys } from './keys';

/**
 * The single big world. M0: a placeholder sky and ground.
 * Scenes render state and dispatch actions; they never decide outcomes.
 */
export class World extends Phaser.Scene {
  constructor() {
    super(SceneKeys.World);
  }

  create(): void {
    this.drawPlaceholderBackground();
    this.scene.launch(SceneKeys.Hud);
    app().sfx.playMusic('music.day');
  }

  private drawPlaceholderBackground(): void {
    const g = this.add.graphics();
    const horizon = GAME_HEIGHT * 0.68;

    // Sky
    g.fillGradientStyle(0x6ec6f0, 0x6ec6f0, 0xc8ecfb, 0xc8ecfb, 1);
    g.fillRect(0, 0, GAME_WIDTH, horizon);

    // Sun
    g.fillStyle(0xffe066, 1);
    g.fillCircle(260, 200, 90);

    // Clouds
    g.fillStyle(0xffffff, 0.9);
    for (const [cx, cy] of [
      [700, 180],
      [1300, 130],
      [1650, 260],
    ] as const) {
      g.fillEllipse(cx, cy, 220, 80);
      g.fillEllipse(cx + 70, cy - 25, 150, 80);
      g.fillEllipse(cx - 60, cy - 15, 120, 60);
    }

    // Distant hills
    g.fillStyle(0x9bd16b, 1);
    g.fillEllipse(400, horizon + 40, 1100, 260);
    g.fillEllipse(1500, horizon + 50, 1300, 300);

    // Ground
    g.fillStyle(0xe8c872, 1);
    g.fillRect(0, horizon, GAME_WIDTH, GAME_HEIGHT - horizon);
    g.fillStyle(0xd9b45c, 1);
    g.fillRect(0, horizon, GAME_WIDTH, 16);
  }
}
