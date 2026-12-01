/**
 * Drag the background to pan the world camera (clamped to the camera bounds), with a little
 * glide after letting go. Presses that start on an interactive object (a giraffe, the cart
 * handle, ...) never pan: those pointers belong to Draggable.
 */
import Phaser from 'phaser';
import { isPointerClaimed } from '../entities/Draggable';

const GLIDE_DECAY_PER_SECOND = 0.004; // fraction of speed left after one second
const MIN_GLIDE_SPEED = 20; // px/s

export class CameraPan {
  private pan: { pointerId: number; startX: number; startScroll: number; lastX: number; lastTime: number } | null =
    null;
  private velocity = 0;
  private enabled = true;

  constructor(private readonly scene: Phaser.Scene) {
    const input = scene.input;
    input.on(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
    input.on(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    input.on(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
    input.on(Phaser.Input.Events.POINTER_WHEEL, this.onWheel, this);
    scene.events.on(Phaser.Scenes.Events.UPDATE, this.onUpdate, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      input.off(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
      input.off(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
      input.off(Phaser.Input.Events.POINTER_UP, this.onUp, this);
      input.off(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
      input.off(Phaser.Input.Events.POINTER_WHEEL, this.onWheel, this);
      scene.events.off(Phaser.Scenes.Events.UPDATE, this.onUpdate, this);
    });
  }

  get isPanning(): boolean {
    return this.pan !== null;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.pan = null;
      this.velocity = 0;
    }
  }

  /** Scrolls to x (clamped), stopping any glide. */
  scrollTo(scrollX: number): void {
    const cam = this.scene.cameras.main;
    cam.scrollX = cam.clampX(scrollX);
    this.velocity = 0;
  }

  private onDown(pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): void {
    if (!this.enabled || this.pan) return;
    if (over.length > 0 || isPointerClaimed(this.scene, pointer)) return;
    this.velocity = 0;
    this.pan = {
      pointerId: pointer.id,
      startX: pointer.x,
      startScroll: this.scene.cameras.main.scrollX,
      lastX: pointer.x,
      lastTime: this.scene.time.now,
    };
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    const pan = this.pan;
    if (!pan || pointer.id !== pan.pointerId) return;
    const cam = this.scene.cameras.main;
    cam.scrollX = cam.clampX(pan.startScroll - (pointer.x - pan.startX));
    const now = this.scene.time.now;
    const dt = Math.max(1, now - pan.lastTime);
    // Smoothed velocity (px/s, in scroll direction) for the glide.
    this.velocity = this.velocity * 0.5 + ((-(pointer.x - pan.lastX) / dt) * 1000) * 0.5;
    pan.lastX = pointer.x;
    pan.lastTime = now;
  }

  private onUp(pointer: Phaser.Input.Pointer): void {
    if (!this.pan || pointer.id !== this.pan.pointerId) return;
    // No glide if the finger stopped before lifting.
    if (this.scene.time.now - this.pan.lastTime > 80) this.velocity = 0;
    this.pan = null;
  }

  private onWheel(_p: Phaser.Input.Pointer, _over: unknown, dx: number, dy: number): void {
    if (!this.enabled) return;
    const cam = this.scene.cameras.main;
    cam.scrollX = cam.clampX(cam.scrollX + (Math.abs(dx) > Math.abs(dy) ? dx : dy));
  }

  private onUpdate(_time: number, delta: number): void {
    const pan = this.pan;
    if (pan) {
      // A scene above may swallow the release; poll the pointer too.
      const pointer = this.scene.input.manager.pointers.find((p) => p.id === pan.pointerId);
      if (!pointer?.isDown) this.pan = null;
      return;
    }
    if (Math.abs(this.velocity) < MIN_GLIDE_SPEED) {
      this.velocity = 0;
      return;
    }
    const cam = this.scene.cameras.main;
    const before = cam.scrollX;
    cam.scrollX = cam.clampX(before + (this.velocity * delta) / 1000);
    if (cam.scrollX === before) this.velocity = 0;
    this.velocity *= Math.pow(GLIDE_DECAY_PER_SECOND, delta / 1000);
  }
}
