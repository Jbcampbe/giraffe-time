import Phaser from 'phaser';
import { installAudioUnlock, preloadSounds } from '../audio/sfx';
import { GAME_HEIGHT, GAME_WIDTH } from '../tuning';
import { SceneKeys } from './keys';

/** Loads every asset (with a simple progress bar) and arms the audio unlock. */
export class Preload extends Phaser.Scene {
  constructor() {
    super(SceneKeys.Preload);
  }

  preload(): void {
    const barWidth = 600;
    const barHeight = 40;
    const x = (GAME_WIDTH - barWidth) / 2;
    const y = (GAME_HEIGHT - barHeight) / 2;
    this.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, barWidth + 12, barHeight + 12, 0xffffff, 0.6);
    const bar = this.add.rectangle(x, y, 0, barHeight, 0xf6c445).setOrigin(0, 0);
    this.load.on(Phaser.Loader.Events.PROGRESS, (p: number) => {
      bar.width = barWidth * p;
    });
    // A missing asset must never block the game.
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: Phaser.Loader.File) => {
      console.warn(`[giraffe-time] could not load ${file.key}`);
    });

    preloadSounds(this.load);
  }

  create(): void {
    installAudioUnlock(this.sound);
    this.scene.start(SceneKeys.World);
  }
}
