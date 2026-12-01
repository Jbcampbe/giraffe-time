import Phaser from 'phaser';
import { installAudioUnlock, preloadSounds } from '../audio/sfx';
import { installSynthBank } from '../audio/synthBank';
import { app } from '../context';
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
    // Every sound without a loaded file is synthesized: effects now, the long loops in the background.
    const { sfx } = app();
    const bank = installSynthBank(this.sound, this.cache.audio, (name) => sfx.soundReady(name));
    if (bank) sfx.useBank(bank);
    this.scene.start(SceneKeys.World);
  }
}
