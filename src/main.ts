import Phaser from 'phaser';
import { createSfx } from './audio/sfx';
import { setAppContext } from './context';
import { Boot } from './scenes/Boot';
import { NamePicker } from './scenes/NamePicker';
import { Preload } from './scenes/Preload';
import { World } from './scenes/World';
import { Hud } from './scenes/ui/Hud';
import { installTestHooks } from './testHooks';
import { loadState, startAutosave } from './state/persistence';
import { createStore } from './state/store';
import { GAME_HEIGHT, GAME_WIDTH } from './tuning';

async function main(): Promise<void> {
  const store = createStore();
  store.dispatch({ type: 'state/loaded', state: await loadState() });

  const autosave = startAutosave(store);
  // Tablets often kill backgrounded tabs: write pending changes when the page is hidden.
  const flush = (): void => void autosave.flush();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  window.addEventListener('pagehide', flush);

  setAppContext({ store, sfx: createSfx(store), autosave });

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
    // Order is draw order: the name picker covers the world; the HUD stays on top of both.
    scene: [Boot, Preload, World, NamePicker, Hud],
  });

  if (import.meta.env.DEV || import.meta.env.VITE_TEST_HOOKS === '1') {
    installTestHooks(game);
  }
}

void main();
