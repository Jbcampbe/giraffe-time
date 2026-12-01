/**
 * Dev/e2e-only hooks on `window.__giraffe`, so Playwright can inspect state and
 * click game objects by converting game coordinates to page coordinates.
 * Only installed when import.meta.env.DEV or VITE_TEST_HOOKS=1 (see .env.e2e).
 */
import type Phaser from 'phaser';
import { app } from './context';
import { SceneKeys } from './scenes/keys';
import type { Hud } from './scenes/ui/Hud';
import type { GameState } from './state/schema';
import type { Store } from './state/store';

export interface Point {
  x: number;
  y: number;
}

export interface GiraffeTestHooks {
  game: Phaser.Game;
  store: Store;
  getState(): GameState;
  /** True once the given scene is running. */
  isSceneActive(key: string): boolean;
  /** Converts a point in game coordinates (1920×1080) to page (CSS pixel) coordinates. */
  toPage(point: Point): Point;
  /** Page coordinates of the mute button's center, or null before the HUD is up. */
  muteButtonPoint(): Point | null;
  /** Writes any pending save immediately. */
  flushSave(): Promise<void>;
}

declare global {
  interface Window {
    __giraffe?: GiraffeTestHooks;
  }
}

export function installTestHooks(game: Phaser.Game): void {
  const { store, autosave } = app();

  const toPage = ({ x, y }: Point): Point => {
    const rect = game.canvas.getBoundingClientRect();
    return {
      x: rect.left + (x / game.scale.gameSize.width) * rect.width,
      y: rect.top + (y / game.scale.gameSize.height) * rect.height,
    };
  };

  window.__giraffe = {
    game,
    store,
    getState: () => store.getState(),
    isSceneActive: (key) => game.scene.isActive(key),
    toPage,
    muteButtonPoint() {
      if (!game.scene.isActive(SceneKeys.Hud)) return null;
      const hud = game.scene.getScene(SceneKeys.Hud) as Hud;
      return toPage(hud.muteButtonCenter);
    },
    flushSave: () => autosave.flush(),
  };
}
