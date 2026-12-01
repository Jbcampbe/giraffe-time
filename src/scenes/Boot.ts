import Phaser from 'phaser';
import { app } from '../context';
import { SceneKeys } from './keys';

/** First scene: wires services to the game, then hands over to Preload. */
export class Boot extends Phaser.Scene {
  constructor() {
    super(SceneKeys.Boot);
  }

  create(): void {
    app().sfx.attach(this.sound, this.cache.audio);
    this.scene.start(SceneKeys.Preload);
  }
}
