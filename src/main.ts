import Phaser from 'phaser';
import { createSfx } from './audio/sfx';
import { setAppContext } from './context';
import { Boot } from './scenes/Boot';
import { NamePicker } from './scenes/NamePicker';
import { SceneKeys } from './scenes/keys';
import { Preload } from './scenes/Preload';
import { World } from './scenes/World';
import { GrownUps } from './scenes/ui/GrownUps';
import { Hud } from './scenes/ui/Hud';
import { installReducedMotion, prefersReducedMotion } from './motion';
import { saveEnvFrom, systemClock, type SaveEnv } from './state/clock';
import { installTestHooks } from './testHooks';
import { createDefaultBackend, disabledAutosave, loadSave, startAutosave } from './state/persistence';
import { createStore } from './state/store';
import { GAME_HEIGHT, GAME_WIDTH } from './tuning';

async function main(): Promise<void> {
  const store = createStore();
  // One backend for load and save: if reading IndexedDB failed, it keeps writes off it.
  const backend = createDefaultBackend();
  // A fresh save (or one from before the setting existed) starts reduce motion from the device.
  const saveEnv = (): SaveEnv => ({ ...saveEnvFrom(systemClock), prefersReducedMotion: prefersReducedMotion() });
  const loaded = await loadSave(backend, saveEnv());
  store.dispatch({ type: 'state/loaded', state: loaded.state });
  if (loaded.problem) console.warn('[giraffe-time] save not loaded:', loaded.problem);

  // Never autosave over a save we couldn't read: this session just isn't saved.
  const autosave = loaded.canSave ? startAutosave(store, { backend }) : disabledAutosave();
  // Tablets often kill backgrounded tabs: write pending changes when the page is hidden.
  const flush = (): void => void autosave.flush();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  window.addEventListener('pagehide', flush);

  setAppContext({ store, sfx: createSfx(store), autosave, backend, saveEnv });

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: '#8fd3f4',
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    input: { activePointers: 3 },
    // DOM elements (the name picker's typing field) sit over the canvas and scale with it.
    dom: { createContainer: true },
    // Order is draw order: the name picker covers the world; the HUD stays on top of both; the
    // grown-up corner (M10) covers everything while it is open.
    scene: [Boot, Preload, World, NamePicker, Hud, GrownUps],
  });
  installReducedMotion(game);

  hideSplashWhenWorldIsUp(game);

  if (import.meta.env.DEV || import.meta.env.VITE_TEST_HOOKS === '1') {
    installTestHooks(game);
  }
}

/** Fades out the HTML splash (index.html) once the World scene has drawn its first frame. */
function hideSplashWhenWorldIsUp(game: Phaser.Game): void {
  const splash = document.getElementById('splash');
  if (!splash) return;
  const check = (): void => {
    if (!game.scene.isActive(SceneKeys.World)) return;
    game.events.off(Phaser.Core.Events.POST_RENDER, check);
    splash.classList.add('gone');
    window.setTimeout(() => splash.remove(), 600);
  };
  game.events.on(Phaser.Core.Events.POST_RENDER, check);
}

void main();
