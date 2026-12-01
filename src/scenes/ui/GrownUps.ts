import Phaser from 'phaser';
import { app } from '../../context';
import { createDefaultBackend, readBackup, resetSave, restoreBackup, type BackupInfo } from '../../state/persistence';
import { saveEnvFrom, systemClock, type SaveEnv } from '../../state/clock';
import type { Settings } from '../../state/schema';
import type { Action } from '../../state/store';
import { GAME_HEIGHT, GAME_WIDTH, GROWNUPS_CONFIRM_HOLD_MS, MIN_HIT_AREA_PX } from '../../tuning';
import { SceneKeys } from '../keys';

/**
 * The grown-up corner (M10): opened by holding the small HUD corner button (see Hud.ts). The only
 * place in the game with words: grown-ups read it, toddlers never need it.
 *
 * - Music and sound-effect volume sliders.
 * - Reduce motion, and the tuning toggles (needs pace, boo-boos, presents), all saved in settings.
 * - The set-aside save (persistence.ts `BACKUP_KEY`): brought back after a confirm-and-hold, or
 *   shown as there-but-not-openable (a newer version's save, or a damaged one).
 * - Reset everything, after a confirm-and-hold.
 * - The version line.
 *
 * While it is open the world is paused (needs don't tick, nothing moves) and dimmed, and every
 * press is swallowed. Reset and restore write the save, then reload the page so every scene starts
 * from the new state.
 */

const FONT = '"Nunito", "Segoe UI", "Trebuchet MS", "Helvetica Neue", Arial, sans-serif';
const INK = '#4a2f18';
const SOFT_INK = '#7a5a3a';
const BROWN = 0x7a5230;
const CREAM = 0xfff8e7;
const ACCENT = 0x3d8b5a;
const DANGER = 0xc8553d;
const PANEL = { left: 200, top: 50, right: 1720, bottom: 1035 } as const;
const LABEL_X = 280;
const CONTROL_LEFT = 940;
const CONTROL_RIGHT = 1620;
const ROW_Y0 = 230;
const ROW_STEP = 98;
const CONTROL_H = 80;
const CLOSE = { x: PANEL.right - 80, y: PANEL.top + 80, r: 52 } as const;
const SAVE_ROW_Y = 860;

type Point = { x: number; y: number };

interface Option<T> {
  label: string;
  value: T;
}

interface Segmented {
  refresh(settings: Settings): void;
  points: Map<string, Point>;
}

interface Slider {
  refresh(settings: Settings): void;
  pointAt(value: number): Point;
}

type Confirming = 'reset' | 'restore' | null;

/** What the corner shows (e2e test hooks). */
export interface GrownUpsStatus {
  backup: BackupInfo['kind'] | 'checking';
  confirming: Confirming;
  busy: boolean;
  message: string | null;
}

export class GrownUps extends Phaser.Scene {
  private segments: Segmented[] = [];
  private sliders: Slider[] = [];
  private controls = new Map<string, Point>();
  private backup: BackupInfo | null = null;
  private confirming: Confirming = null;
  private busy = false;
  private message: string | null = null;
  private saveRow!: Phaser.GameObjects.Container;
  private confirmLayer!: Phaser.GameObjects.Container;
  private worldWasPaused = false;

  constructor() {
    super(SceneKeys.GrownUps);
  }

  create(): void {
    const { store } = app();
    this.segments = [];
    this.sliders = [];
    this.controls = new Map();
    this.backup = null;
    this.confirming = null;
    this.busy = false;
    this.message = null;

    // The game pauses behind the corner.
    this.worldWasPaused = this.scene.isPaused(SceneKeys.World);
    if (this.scene.isActive(SceneKeys.World)) this.scene.pause(SceneKeys.World);
    // DOM elements (the name picker's typing fields) float above the canvas: hide them meanwhile.
    const dom = this.game.domContainer as HTMLElement | undefined;
    const domVisibility = dom?.style.visibility ?? '';
    if (dom) dom.style.visibility = 'hidden';

    // Dim everything and swallow every press.
    this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x1c130c, 0.62).setOrigin(0).setInteractive();

    const panel = this.add.graphics();
    panel.fillStyle(CREAM, 1);
    panel.fillRoundedRect(PANEL.left, PANEL.top, PANEL.right - PANEL.left, PANEL.bottom - PANEL.top, 40);
    panel.lineStyle(6, BROWN, 1);
    panel.strokeRoundedRect(PANEL.left, PANEL.top, PANEL.right - PANEL.left, PANEL.bottom - PANEL.top, 40);
    // Absorb presses on the panel itself (so a near-miss on a control doesn't fall through).
    this.add
      .zone(PANEL.left, PANEL.top, PANEL.right - PANEL.left, PANEL.bottom - PANEL.top)
      .setOrigin(0)
      .setInteractive();

    this.text(LABEL_X, PANEL.top + 80, 'Grown-ups', 56, INK, true).setOrigin(0, 0.5);
    this.text(LABEL_X + 330, PANEL.top + 84, 'Settings are saved on this device.', 30, SOFT_INK).setOrigin(0, 0.5);
    this.buildClose();

    const row = (i: number): number => ROW_Y0 + i * ROW_STEP;
    this.sliders.push(
      this.slider(row(0), 'Music volume', 'musicVolume', (volume) => ({ type: 'settings/setMusicVolume', volume })),
      this.slider(row(1), 'Sound effects volume', 'sfxVolume', (volume) => ({ type: 'settings/setSfxVolume', volume }), () =>
        app().sfx.play('ui.tap'),
      ),
    );
    this.segments.push(
      this.segmented(row(2), 'Reduce motion', 'reduceMotion', [
        { label: 'Off', value: false },
        { label: 'On', value: true },
      ], (reduceMotion) => ({ type: 'settings/setReduceMotion', reduceMotion })),
      this.segmented(row(3), 'Needs come', 'needPace', [
        { label: 'Normal', value: 'normal' as const },
        { label: 'Slower', value: 'slower' as const },
      ], (needPace) => ({ type: 'settings/setNeedPace', needPace })),
      this.segmented(row(4), 'Boo-boos', 'booBoos', [
        { label: 'On', value: true },
        { label: 'Off', value: false },
      ], (booBoos) => ({ type: 'settings/setBooBoos', booBoos })),
      this.segmented(row(5), 'Surprise presents', 'presents', [
        { label: 'Normal', value: 'normal' as const },
        { label: 'More often', value: 'more' as const },
      ], (presents) => ({ type: 'settings/setPresents', presents })),
    );

    const divider = this.add.graphics();
    divider.lineStyle(3, 0xe2cfa8, 1);
    divider.lineBetween(LABEL_X, SAVE_ROW_Y - 78, CONTROL_RIGHT, SAVE_ROW_Y - 78);

    this.saveRow = this.add.container(0, 0);
    this.confirmLayer = this.add.container(0, 0).setDepth(10);

    const version = (import.meta.env.VITE_APP_VERSION as string | undefined) ?? 'dev';
    this.text(GAME_WIDTH / 2, PANEL.bottom - 34, `Giraffe Time v${version}`, 26, SOFT_INK).setOrigin(0.5);

    this.refresh(store.getState().settings);
    const unsubscribe = store.subscribe((state, prev) => {
      if (state.settings !== prev.settings) this.refresh(state.settings);
    });
    this.input.keyboard?.on('keydown-ESC', () => this.close());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsubscribe();
      this.input.keyboard?.off('keydown-ESC');
      if (dom) dom.style.visibility = domVisibility;
    });

    this.buildSaveRow();
    void this.checkBackup();
  }

  // --- Test hooks (game coordinates) -----------------------------------------------------

  /**
   * Where a control is: 'close', 'reset', 'restore', 'confirm', 'cancel', '<setting>:<value>'
   * (e.g. 'reduceMotion:true', 'needPace:slower'), or '<musicVolume|sfxVolume>' at `value` (0..1).
   */
  controlPoint(name: string, value = 0.5): Point | null {
    if (name === 'musicVolume') return this.sliders[0]!.pointAt(value);
    if (name === 'sfxVolume') return this.sliders[1]!.pointAt(value);
    for (const s of this.segments) {
      const p = s.points.get(name);
      if (p) return p;
    }
    return this.controls.get(name) ?? null;
  }

  status(): GrownUpsStatus {
    return {
      backup: this.backup ? this.backup.kind : 'checking',
      confirming: this.confirming,
      busy: this.busy,
      message: this.message,
    };
  }

  // --- Building blocks ---------------------------------------------------------------

  private text(x: number, y: number, value: string, size: number, color: string, bold = false): Phaser.GameObjects.Text {
    return this.add.text(x, y, value, {
      fontFamily: FONT,
      fontSize: `${size}px`,
      fontStyle: bold ? 'bold' : 'normal',
      color,
    });
  }

  private close(): void {
    if (this.busy) return;
    app().sfx.play('ui.tap');
    if (this.scene.isPaused(SceneKeys.World) && !this.worldWasPaused) this.scene.resume(SceneKeys.World);
    this.scene.stop();
  }

  private buildClose(): void {
    const button = this.add.container(CLOSE.x, CLOSE.y);
    const bg = this.add.circle(0, 0, CLOSE.r, 0xffffff, 1).setStrokeStyle(6, BROWN);
    const x = this.add.graphics();
    x.lineStyle(10, BROWN, 1);
    x.lineBetween(-20, -20, 20, 20);
    x.lineBetween(-20, 20, 20, -20);
    button.add([bg, x]);
    button.setSize(CLOSE.r * 2, CLOSE.r * 2).setInteractive({ cursor: 'pointer' });
    button.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => this.close());
    this.controls.set('close', { x: CLOSE.x, y: CLOSE.y });
  }

  /** A rounded button with a label. Returns the container (its hit area is the whole box). */
  private button(
    parent: Phaser.GameObjects.Container,
    x: number,
    y: number,
    w: number,
    label: string,
    fill: number,
    onTap: () => void,
  ): Phaser.GameObjects.Container {
    const h = Math.max(CONTROL_H, MIN_HIT_AREA_PX);
    const c = this.add.container(x, y);
    const bg = this.add.graphics();
    bg.fillStyle(fill, 1);
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, 22);
    const t = this.text(0, 0, label, 32, '#ffffff', true).setOrigin(0.5);
    c.add([bg, t]);
    c.setSize(w, h).setInteractive({ cursor: 'pointer' });
    c.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
      if (this.busy) return;
      app().sfx.play('ui.tap');
      onTap();
    });
    parent.add(c);
    return c;
  }

  /**
   * A button that acts only after being held for `holdMs` (a bar fills while held; letting go early
   * does nothing).
   */
  private holdButton(
    parent: Phaser.GameObjects.Container,
    x: number,
    y: number,
    w: number,
    label: string,
    fill: number,
    holdMs: number,
    onDone: () => void,
  ): Phaser.GameObjects.Container {
    const h = Math.max(CONTROL_H, MIN_HIT_AREA_PX);
    const c = this.add.container(x, y);
    const bg = this.add.graphics();
    bg.fillStyle(fill, 0.55);
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, 22);
    const bar = this.add.graphics();
    const t = this.text(0, 0, label, 32, '#ffffff', true).setOrigin(0.5);
    c.add([bg, bar, t]);
    c.setSize(w, h).setInteractive({ cursor: 'pointer' });
    let ticker: Phaser.Time.TimerEvent | null = null;
    let heldSince = 0;
    const draw = (progress: number): void => {
      bar.clear();
      if (progress <= 0) return;
      bar.fillStyle(fill, 1);
      bar.fillRoundedRect(-w / 2, -h / 2, Math.max(44, w * progress), h, 22);
    };
    const cancel = (): void => {
      ticker?.remove();
      ticker = null;
      draw(0);
    };
    c.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, () => {
      if (this.busy) return;
      cancel();
      heldSince = this.time.now;
      ticker = this.time.addEvent({
        delay: 16,
        loop: true,
        callback: () => {
          const progress = Math.min(1, (this.time.now - heldSince) / holdMs);
          draw(progress);
          if (progress < 1) return;
          ticker?.remove();
          ticker = null;
          onDone();
        },
      });
    });
    c.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, cancel);
    c.on(Phaser.Input.Events.GAMEOBJECT_POINTER_OUT, cancel);
    parent.add(c);
    return c;
  }

  private slider(
    y: number,
    label: string,
    key: 'musicVolume' | 'sfxVolume',
    action: (value: number) => Action,
    onRelease?: () => void,
  ): Slider {
    const { store } = app();
    this.text(LABEL_X, y, label, 38, INK, true).setOrigin(0, 0.5);
    const left = CONTROL_LEFT + 40;
    const right = CONTROL_RIGHT - 40;
    const track = this.add.graphics();
    const knob = this.add.circle(left, y, 34, 0xffffff, 1).setStrokeStyle(6, BROWN);
    const valueText = this.text(CONTROL_LEFT - 30, y, '', 30, SOFT_INK).setOrigin(1, 0.5);
    const zone = this.add
      .zone(CONTROL_LEFT, y - CONTROL_H / 2 - 8, CONTROL_RIGHT - CONTROL_LEFT, CONTROL_H + 16)
      .setOrigin(0)
      .setInteractive({ cursor: 'pointer' });
    const valueAt = (x: number): number => Phaser.Math.Clamp((x - left) / (right - left), 0, 1);
    let dragging = false;
    const set = (x: number): void => store.dispatch(action(Math.round(valueAt(x) * 100) / 100));
    zone.on(Phaser.Input.Events.GAMEOBJECT_POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      dragging = true;
      set(p.x);
    });
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => {
      if (dragging && p.isDown) set(p.x);
    });
    const release = (): void => {
      if (!dragging) return;
      dragging = false;
      onRelease?.();
    };
    this.input.on(Phaser.Input.Events.POINTER_UP, release);
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, release);
    return {
      refresh: (settings) => {
        const v = settings[key];
        const x = left + v * (right - left);
        track.clear();
        track.fillStyle(0xe2cfa8, 1);
        track.fillRoundedRect(left, y - 10, right - left, 20, 10);
        track.fillStyle(ACCENT, 1);
        track.fillRoundedRect(left, y - 10, Math.max(20, x - left), 20, 10);
        knob.setX(x);
        valueText.setText(`${Math.round(v * 100)}%`);
      },
      pointAt: (value) => ({ x: left + Phaser.Math.Clamp(value, 0, 1) * (right - left), y }),
    };
  }

  private segmented<K extends 'reduceMotion' | 'needPace' | 'booBoos' | 'presents'>(
    y: number,
    label: string,
    key: K,
    options: Option<Settings[K]>[],
    action: (value: Settings[K]) => Action,
  ): Segmented {
    const { store } = app();
    this.text(LABEL_X, y, label, 38, INK, true).setOrigin(0, 0.5);
    const gap = 16;
    const w = (CONTROL_RIGHT - CONTROL_LEFT - gap * (options.length - 1)) / options.length;
    const h = CONTROL_H;
    const points = new Map<string, Point>();
    const parts = options.map((option, i) => {
      const x = CONTROL_LEFT + i * (w + gap) + w / 2;
      const c = this.add.container(x, y);
      const bg = this.add.graphics();
      const t = this.text(0, 0, option.label, 34, INK, true).setOrigin(0.5);
      c.add([bg, t]);
      c.setSize(w, h).setInteractive({ cursor: 'pointer' });
      c.on(Phaser.Input.Events.GAMEOBJECT_POINTER_UP, () => {
        app().sfx.play('ui.tap');
        store.dispatch(action(option.value));
      });
      points.set(`${key}:${String(option.value)}`, { x, y });
      return { option, bg, t };
    });
    return {
      points,
      refresh: (settings) => {
        for (const { option, bg, t } of parts) {
          const on = settings[key] === option.value;
          bg.clear();
          bg.fillStyle(on ? ACCENT : 0xffffff, 1);
          bg.fillRoundedRect(-w / 2, -h / 2, w, h, 22);
          bg.lineStyle(4, on ? ACCENT : 0xd2bc92, 1);
          bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 22);
          t.setColor(on ? '#ffffff' : INK);
        }
      },
    };
  }

  private refresh(settings: Settings): void {
    for (const s of this.sliders) s.refresh(settings);
    for (const s of this.segments) s.refresh(settings);
  }

  // --- Saved game: set-aside save and reset -----------------------------------------------

  private env(): SaveEnv {
    return app().saveEnv?.() ?? saveEnvFrom(systemClock);
  }

  private backend() {
    return app().backend ?? createDefaultBackend();
  }

  private async checkBackup(): Promise<void> {
    const info = await readBackup(this.backend(), this.env());
    if (!this.scene.isActive()) return;
    this.backup = info;
    this.buildSaveRow();
  }

  private backupLine(): string {
    const b = this.backup;
    if (!b) return 'Looking for a set-aside save…';
    switch (b.kind) {
      case 'none':
        return 'No set-aside save.';
      case 'loadable':
        return `A set-aside save${describeSave(b.state, b.savedAt)} can be brought back.`;
      case 'newer':
        return 'A save from a newer version of Giraffe Time is set aside.\nThis version can’t open it; it is kept safe for when the app updates.';
      case 'damaged':
        return 'A set-aside save is damaged and can’t be opened.';
      case 'unreadable':
        return 'Couldn’t check for a set-aside save right now.';
    }
  }

  private buildSaveRow(): void {
    this.saveRow.removeAll(true);
    this.controls.delete('restore');
    this.controls.delete('reset');
    const label = this.text(LABEL_X, SAVE_ROW_Y - 30, 'Saved game', 38, INK, true).setOrigin(0, 0.5);
    const line = this.text(LABEL_X, SAVE_ROW_Y + 26, this.message ?? this.backupLine(), 26, SOFT_INK)
      .setOrigin(0, 0.5)
      .setWordWrapWidth(this.backup?.kind === 'loadable' ? 640 : 900);
    this.saveRow.add([label, line]);

    const resetW = 300;
    const resetX = CONTROL_RIGHT - resetW / 2;
    this.button(this.saveRow, resetX, SAVE_ROW_Y, resetW, 'Reset everything', DANGER, () => this.askConfirm('reset'));
    this.controls.set('reset', { x: resetX, y: SAVE_ROW_Y });
    if (this.backup?.kind === 'loadable') {
      const w = 360;
      const x = resetX - resetW / 2 - 24 - w / 2;
      this.button(this.saveRow, x, SAVE_ROW_Y, w, 'Bring back the save', ACCENT, () => this.askConfirm('restore'));
      this.controls.set('restore', { x, y: SAVE_ROW_Y });
    }
  }

  private askConfirm(kind: 'reset' | 'restore'): void {
    this.confirming = kind;
    this.confirmLayer.removeAll(true);
    const box = { left: 420, top: 300, right: 1500, bottom: 800 };
    const shade = this.add.rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x1c130c, 0.35).setOrigin(0).setInteractive();
    const bg = this.add.graphics();
    bg.fillStyle(0xffffff, 1);
    bg.fillRoundedRect(box.left, box.top, box.right - box.left, box.bottom - box.top, 36);
    bg.lineStyle(6, kind === 'reset' ? DANGER : ACCENT, 1);
    bg.strokeRoundedRect(box.left, box.top, box.right - box.left, box.bottom - box.top, 36);
    const title = this.text(GAME_WIDTH / 2, box.top + 80, kind === 'reset' ? 'Start over?' : 'Bring back the set-aside save?', 46, INK, true).setOrigin(0.5);
    const body =
      kind === 'reset'
        ? 'Names, clothes, foods, presents and these settings go back to the beginning.\nThis can’t be undone.'
        : 'The game you have now is set aside instead,\nso you can swap back the same way.';
    const bodyText = this.text(GAME_WIDTH / 2, box.top + 200, body, 32, SOFT_INK).setOrigin(0.5).setAlign('center');
    this.confirmLayer.add([shade, bg, title, bodyText]);

    const y = box.bottom - 110;
    const cancelX = box.left + 250;
    const goX = box.right - 300;
    this.button(this.confirmLayer, cancelX, y, 360, 'Keep playing', BROWN, () => this.cancelConfirm());
    this.holdButton(
      this.confirmLayer,
      goX,
      y,
      440,
      kind === 'reset' ? 'Hold to start over' : 'Hold to bring it back',
      kind === 'reset' ? DANGER : ACCENT,
      GROWNUPS_CONFIRM_HOLD_MS,
      () => void (kind === 'reset' ? this.doReset() : this.doRestore()),
    );
    this.controls.set('cancel', { x: cancelX, y });
    this.controls.set('confirm', { x: goX, y });
  }

  private cancelConfirm(): void {
    this.confirming = null;
    this.confirmLayer.removeAll(true);
    this.controls.delete('cancel');
    this.controls.delete('confirm');
  }

  private async doReset(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      await resetSave(app().autosave, this.backend(), this.env());
    } catch (error) {
      console.warn('[giraffe-time] reset failed', error);
    }
    // Start every scene from the new save (on a failed write, the old save comes back).
    window.location.reload();
  }

  private async doRestore(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const restored = await restoreBackup(app().store.getState(), app().autosave, this.backend(), this.env());
      if (!restored) {
        this.busy = false;
        this.message = 'That save can’t be brought back.';
        this.cancelConfirm();
        void this.checkBackup();
        return;
      }
    } catch (error) {
      console.warn('[giraffe-time] restore failed', error);
    }
    window.location.reload();
  }
}

function describeSave(state: { giraffes: Record<'mommy' | 'baby', { name: string | null }> }, savedAt: number | null): string {
  const names = [state.giraffes.mommy.name, state.giraffes.baby.name].filter((n): n is string => !!n);
  const who = names.length > 0 ? ` (${names.join(' & ')})` : '';
  let when = '';
  if (savedAt !== null) {
    try {
      when = `, saved ${new Date(savedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`;
    } catch {
      when = '';
    }
  }
  return `${who}${when}`;
}
