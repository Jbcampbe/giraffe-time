import Phaser from 'phaser';
import { app } from '../context';
import { Giraffe } from '../entities/Giraffe';
import { GIRAFFE_IDS, type GiraffeId } from '../state/schema';
import { GAME_HEIGHT, GAME_WIDTH } from '../tuning';
import { MAX_NAME_LENGTH, NAME_PRESETS, presetIndexOf, type NameIcon } from '../world/namePresets';
import { SceneKeys } from './keys';

const FONT = '"Arial Rounded MT Bold", "Nunito", "Trebuchet MS", sans-serif';
const BROWN = 0x7a5230;
const PANEL = { left: 180, top: 50, right: 1740, bottom: 1030 } as const;
const COLUMN_X: Record<GiraffeId, number> = { mommy: 570, baby: 1350 };
const TILE_W = 170;
const TILE_H = 145;
const TILE_GAP = 14;
const TILES_TOP = 392;
const INPUT_Y = 772;
const CONFIRM = { x: GAME_WIDTH / 2, y: 940, r: 64 } as const;
const CLOSE = { x: PANEL.right - 70, y: PANEL.top + 70, r: 46 } as const;

interface Column {
  name: string;
  tiles: Phaser.GameObjects.Container[];
  input: HTMLInputElement;
  chosenPicture: Phaser.GameObjects.Graphics;
  chosenText: Phaser.GameObjects.Text;
  portrait: Giraffe;
}

/**
 * First-launch (and rename) overlay. For each giraffe: preset names picked by picture, plus an
 * optional typing field. The big check button saves both names; it only works once both have
 * one. Runs above World and below the HUD (mute stays reachable).
 */
export class NamePicker extends Phaser.Scene {
  private columns = {} as Record<GiraffeId, Column>;
  private confirmButton!: Phaser.GameObjects.Container;

  constructor() {
    super(SceneKeys.NamePicker);
  }

  create(): void {
    const { store } = app();
    const state = store.getState();
    const renaming = GIRAFFE_IDS.every((id) => state.giraffes[id].name !== null);
    this.columns = {} as Record<GiraffeId, Column>;

    // Dim the world and swallow every press so nothing underneath moves.
    this.add
      .rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x2b1d14, 0.45)
      .setOrigin(0)
      .setInteractive();

    const panel = this.add.graphics();
    panel.fillStyle(0xfff8e7, 1);
    panel.fillRoundedRect(PANEL.left, PANEL.top, PANEL.right - PANEL.left, PANEL.bottom - PANEL.top, 48);
    panel.lineStyle(8, BROWN, 1);
    panel.strokeRoundedRect(PANEL.left, PANEL.top, PANEL.right - PANEL.left, PANEL.bottom - PANEL.top, 48);
    panel.lineStyle(4, 0xe9d8b4, 1);
    panel.lineBetween(GAME_WIDTH / 2, PANEL.top + 40, GAME_WIDTH / 2, PANEL.bottom - 150);

    for (const id of GIRAFFE_IDS) this.columns[id] = this.buildColumn(id, state.giraffes[id].name ?? '');

    this.confirmButton = this.buildConfirm();
    if (renaming) this.buildClose();
    this.refresh();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const id of GIRAFFE_IDS) this.columns[id]?.input.blur();
    });
  }

  /** Game-space centers for the e2e test hooks. */
  tileCenter(id: GiraffeId, index: number): { x: number; y: number } {
    const col = index % 4;
    const row = Math.floor(index / 4);
    const left = COLUMN_X[id] - (4 * TILE_W + 3 * TILE_GAP) / 2;
    return {
      x: left + col * (TILE_W + TILE_GAP) + TILE_W / 2,
      y: TILES_TOP + row * (TILE_H + TILE_GAP) + TILE_H / 2,
    };
  }

  get confirmCenter(): { x: number; y: number } {
    return { x: CONFIRM.x, y: CONFIRM.y };
  }

  /** The names currently chosen (not yet saved). */
  chosenNames(): Record<GiraffeId, string> {
    return { mommy: this.columns.mommy.name, baby: this.columns.baby.name };
  }

  private buildColumn(id: GiraffeId, initial: string): Column {
    const cx = COLUMN_X[id];

    const portrait = new Giraffe(this, id, cx - 200, 372);
    portrait.setScale(id === 'mommy' ? 0.46 : 0.66);

    // The chosen name: its picture and the word, big.
    const chosenPicture = this.add.graphics({ x: cx + 140, y: 175 });
    const chosenText = this.add
      .text(cx + 140, 300, '', { fontFamily: FONT, fontSize: '54px', color: '#6b4220' })
      .setOrigin(0.5);

    const tiles = NAME_PRESETS.map((preset, i) => {
      const { x, y } = this.tileCenter(id, i);
      const tile = this.add.container(x, y);
      const bg = this.add.graphics().setName('bg');
      const picture = this.add.graphics({ y: -14 });
      drawNameIcon(picture, preset.icon, 1);
      const label = this.add
        .text(0, TILE_H / 2 - 22, preset.name, { fontFamily: FONT, fontSize: '22px', color: '#8a6a4a' })
        .setOrigin(0.5);
      tile.add([bg, picture, label]);
      tile.setSize(TILE_W, TILE_H).setInteractive({ cursor: 'pointer' });
      tile.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
        app().sfx.play('ui.tap');
        column.name = preset.name;
        column.input.value = preset.name;
        this.tweens.add({ targets: tile, scale: { from: 0.9, to: 1 }, duration: 220, ease: 'Back.easeOut' });
        this.refresh();
      });
      return tile;
    });

    // Optional typing field, with a pencil icon (zero reading).
    const pencil = this.add.graphics({ x: cx - 300, y: INPUT_Y });
    drawPencil(pencil);
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = MAX_NAME_LENGTH;
    input.value = initial;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.dataset.giraffe = id;
    input.setAttribute('aria-label', `${id} name`);
    Object.assign(input.style, {
      width: '520px',
      height: '76px',
      boxSizing: 'border-box',
      fontSize: '40px',
      fontFamily: FONT,
      color: '#6b4220',
      textAlign: 'center',
      border: '6px solid #7a5230',
      borderRadius: '38px',
      background: '#ffffff',
      outline: 'none',
      padding: '0 20px',
    } satisfies Partial<CSSStyleDeclaration>);
    this.add.dom(cx + 40, INPUT_Y, input);
    input.addEventListener('input', () => {
      column.name = input.value.trim();
      this.refresh();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') input.blur();
    });

    const column: Column = { name: initial.trim(), tiles, input, chosenPicture, chosenText, portrait };
    return column;
  }

  private buildConfirm(): Phaser.GameObjects.Container {
    const button = this.add.container(CONFIRM.x, CONFIRM.y);
    const bg = this.add.graphics().setName('bg');
    const check = this.add.graphics();
    check.lineStyle(16, 0xffffff, 1);
    check.beginPath();
    check.moveTo(-28, 2);
    check.lineTo(-8, 24);
    check.lineTo(30, -20);
    check.strokePath();
    button.add([bg, check]);
    button.setSize(CONFIRM.r * 2, CONFIRM.r * 2);
    button.setInteractive(new Phaser.Geom.Circle(CONFIRM.r, CONFIRM.r, CONFIRM.r), Phaser.Geom.Circle.Contains);
    if (button.input) button.input.cursor = 'pointer';
    button.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => this.confirm());
    return button;
  }

  private buildClose(): void {
    const button = this.add.container(CLOSE.x, CLOSE.y);
    const g = this.add.graphics();
    g.fillStyle(0xffffff, 1);
    g.fillCircle(0, 0, CLOSE.r);
    g.lineStyle(6, BROWN, 1);
    g.strokeCircle(0, 0, CLOSE.r);
    g.lineStyle(10, BROWN, 1);
    g.lineBetween(-16, -16, 16, 16);
    g.lineBetween(16, -16, -16, 16);
    button.add(g);
    button.setSize(CLOSE.r * 2, CLOSE.r * 2);
    button.setInteractive(new Phaser.Geom.Circle(CLOSE.r, CLOSE.r, CLOSE.r), Phaser.Geom.Circle.Contains);
    if (button.input) button.input.cursor = 'pointer';
    button.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => this.scene.stop());
  }

  private ready(): boolean {
    return GIRAFFE_IDS.every((id) => this.columns[id].name.length > 0);
  }

  private confirm(): void {
    const { store, sfx } = app();
    if (!this.ready()) {
      // Nudge the giraffe that still needs a name.
      for (const id of GIRAFFE_IDS) {
        const col = this.columns[id];
        if (col.name.length > 0) continue;
        this.tweens.add({ targets: col.portrait, angle: { from: -8, to: 8 }, duration: 90, yoyo: true, repeat: 2, onComplete: () => col.portrait.setAngle(0) });
      }
      return;
    }
    sfx.play('need.met');
    for (const id of GIRAFFE_IDS) store.dispatch({ type: 'giraffe/rename', id, name: this.columns[id].name });
    this.scene.stop();
  }

  private refresh(): void {
    for (const id of GIRAFFE_IDS) {
      const col = this.columns[id];
      const chosen = presetIndexOf(col.name);
      col.tiles.forEach((tile, i) => {
        const bg = tile.getByName('bg') as Phaser.GameObjects.Graphics;
        const selected = i === chosen;
        bg.clear();
        bg.fillStyle(selected ? 0xfff0a0 : 0xffffff, 1);
        bg.fillRoundedRect(-TILE_W / 2, -TILE_H / 2, TILE_W, TILE_H, 26);
        bg.lineStyle(selected ? 8 : 4, selected ? 0xf5a623 : 0xe2cfa8, 1);
        bg.strokeRoundedRect(-TILE_W / 2, -TILE_H / 2, TILE_W, TILE_H, 26);
      });
      col.chosenPicture.clear();
      const preset = NAME_PRESETS[chosen];
      if (preset) {
        drawNameIcon(col.chosenPicture, preset.icon, 1.5);
      } else if (col.name.length === 0) {
        // An empty dashed spot waiting for a name.
        col.chosenPicture.lineStyle(6, 0xe2cfa8, 1);
        col.chosenPicture.strokeCircle(0, 0, 64);
      } else {
        drawPencil(col.chosenPicture);
      }
      col.chosenText.setText(col.name);
      col.portrait.setExpression(col.name.length > 0 ? 'happy' : 'neutral');
    }
    const bg = this.confirmButton.getByName('bg') as Phaser.GameObjects.Graphics;
    const ready = this.ready();
    bg.clear();
    bg.fillStyle(ready ? 0x4caf50 : 0xc9c2b4, 1);
    bg.fillCircle(0, 0, CONFIRM.r);
    bg.lineStyle(6, ready ? 0x2e7d32 : 0xa39b8b, 1);
    bg.strokeCircle(0, 0, CONFIRM.r);
    this.tweens.killTweensOf(this.confirmButton);
    this.confirmButton.setScale(1);
    if (ready) {
      this.tweens.add({ targets: this.confirmButton, scale: 1.08, duration: 600, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
  }
}

function drawPencil(g: Phaser.GameObjects.Graphics): void {
  g.lineStyle(18, 0xff7a59, 1);
  g.lineBetween(-22, 22, 22, -22);
  g.fillStyle(0xffe0b8, 1);
  g.fillTriangle(-36, 36, -31, 14, -14, 31);
  g.fillStyle(BROWN, 1);
  g.fillTriangle(-36, 36, -34, 27, -27, 34);
  g.fillStyle(0xff9eb5, 1);
  g.fillCircle(26, -26, 10);
}

/** Small pictures for the preset names, centered on (0, 0), about 90px across at scale 1. */
export function drawNameIcon(g: Phaser.GameObjects.Graphics, icon: NameIcon, s: number): void {
  switch (icon) {
    case 'sun': {
      g.fillStyle(0xffb000, 1);
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        g.fillTriangle(
          Math.cos(a - 0.22) * 28 * s,
          Math.sin(a - 0.22) * 28 * s,
          Math.cos(a + 0.22) * 28 * s,
          Math.sin(a + 0.22) * 28 * s,
          Math.cos(a) * 44 * s,
          Math.sin(a) * 44 * s,
        );
      }
      g.fillStyle(0xffd23f, 1);
      g.fillCircle(0, 0, 28 * s);
      break;
    }
    case 'rose': {
      g.lineStyle(6 * s, 0x4f9d3a, 1);
      g.lineBetween(0, 10 * s, 0, 44 * s);
      g.fillStyle(0x4f9d3a, 1);
      g.fillEllipse(10 * s, 30 * s, 20 * s, 10 * s);
      g.fillStyle(0xe63962, 1);
      g.fillCircle(0, -6 * s, 26 * s);
      g.fillStyle(0xff6f91, 1);
      g.fillCircle(-6 * s, -10 * s, 15 * s);
      g.lineStyle(4 * s, 0xb52a4b, 1);
      g.beginPath();
      g.arc(0, -6 * s, 12 * s, 0, Math.PI * 1.5, false);
      g.strokePath();
      break;
    }
    case 'star': {
      const pts: Phaser.Math.Vector2[] = [];
      for (let i = 0; i < 10; i++) {
        const r = (i % 2 === 0 ? 44 : 19) * s;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        pts.push(new Phaser.Math.Vector2(Math.cos(a) * r, Math.sin(a) * r + 4 * s));
      }
      g.fillStyle(0xffc928, 1);
      g.fillPoints(pts, true);
      g.lineStyle(4 * s, 0xe09a00, 1);
      g.strokePoints(pts, true);
      break;
    }
    case 'daisy': {
      g.fillStyle(0xffffff, 1);
      g.lineStyle(3 * s, 0xd8d0c0, 1);
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        g.fillEllipse(Math.cos(a) * 24 * s, Math.sin(a) * 24 * s, 26 * s, 26 * s);
        g.strokeEllipse(Math.cos(a) * 24 * s, Math.sin(a) * 24 * s, 26 * s, 26 * s);
      }
      g.fillStyle(0xffc928, 1);
      g.fillCircle(0, 0, 17 * s);
      break;
    }
    case 'berry': {
      g.fillStyle(0xe63946, 1);
      g.fillTriangle(-34 * s, -10 * s, 34 * s, -10 * s, 0, 42 * s);
      g.fillCircle(-17 * s, -8 * s, 18 * s);
      g.fillCircle(17 * s, -8 * s, 18 * s);
      g.fillStyle(0xfff2a8, 1);
      for (const [x, y] of [
        [-14, 0],
        [6, -4],
        [-4, 14],
        [14, 10],
        [0, 28],
        [-22, -12],
        [20, -14],
      ] as const) {
        g.fillEllipse(x * s, y * s, 4 * s, 6 * s);
      }
      g.fillStyle(0x4f9d3a, 1);
      g.fillTriangle(-22 * s, -24 * s, 0, -16 * s, -6 * s, -34 * s);
      g.fillTriangle(22 * s, -24 * s, 0, -16 * s, 6 * s, -34 * s);
      break;
    }
    case 'cloud': {
      g.fillStyle(0xa8d8f0, 1);
      g.fillCircle(-20 * s, 6 * s, 22 * s);
      g.fillCircle(20 * s, 6 * s, 22 * s);
      g.fillCircle(0, -8 * s, 26 * s);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(-20 * s, 4 * s, 18 * s);
      g.fillCircle(20 * s, 4 * s, 18 * s);
      g.fillCircle(0, -10 * s, 22 * s);
      g.fillRect(-20 * s, 4 * s, 40 * s, 18 * s);
      break;
    }
    case 'moon': {
      // A crescent: the outer circle's left side, back along a smaller circle's left side.
      const pts: Phaser.Math.Vector2[] = [];
      const deg = Math.PI / 180;
      for (let a = 50; a <= 310; a += 10) pts.push(new Phaser.Math.Vector2(Math.cos(a * deg) * 38 * s, Math.sin(a * deg) * 38 * s));
      for (let a = 300; a >= 60; a -= 10) {
        pts.push(new Phaser.Math.Vector2((14 + Math.cos(a * deg) * 30) * s, Math.sin(a * deg) * 30 * s));
      }
      g.fillStyle(0xffd23f, 1);
      g.fillPoints(pts, true);
      g.lineStyle(4 * s, 0xe09a00, 1);
      g.strokePoints(pts, true);
      break;
    }
    case 'bubbles': {
      for (const [x, y, r] of [
        [-14, 8, 24],
        [20, -14, 16],
        [22, 22, 11],
      ] as const) {
        g.fillStyle(0xbfe8ff, 0.7);
        g.fillCircle(x * s, y * s, r * s);
        g.lineStyle(4 * s, 0x4fb3e8, 1);
        g.strokeCircle(x * s, y * s, r * s);
        g.fillStyle(0xffffff, 1);
        g.fillCircle((x - r * 0.35) * s, (y - r * 0.35) * s, r * 0.22 * s);
      }
      break;
    }
  }
}
