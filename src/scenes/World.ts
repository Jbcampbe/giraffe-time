import Phaser from 'phaser';
import { app } from '../context';
import { Cart } from '../entities/Cart';
import { ensureClothesTextures } from '../entities/clothesArt';
import { Draggable } from '../entities/Draggable';
import { Giraffe } from '../entities/Giraffe';
import { CLOTHES, CLOTHING_SLOTS } from '../state/clothes';
import { moodOf } from '../state/needs';
import { GIRAFFE_IDS, type GameState, type GiraffeId } from '../state/schema';
import { startNeedsDriver } from '../systems/NeedsDriver';
import { isValidGiraffeSpot, nearestGroundSpot, walkDurationMs } from '../state/world';
import { GAME_HEIGHT, WORLD_WIDTH } from '../tuning';
import { Bath } from './activities/Bath';
import { Bedtime } from './activities/Bedtime';
import { Doctor } from './activities/Doctor';
import { DressUp } from './activities/DressUp';
import { Feeding } from './activities/Feeding';
import { Playground, stationOfZone } from './activities/Playground';
import { Rewards } from './activities/Rewards';
import { CameraPan } from './CameraPan';
import { SceneKeys } from './keys';
import { drawWorld } from './worldArt';

/**
 * The single big world: wider than the screen; drag the background to pan.
 * Scenes render state and dispatch actions; drop validity and seating come from
 * the pure helpers in src/state/world.ts.
 */
export class World extends Phaser.Scene {
  giraffes!: Record<GiraffeId, Giraffe>;
  cart!: Cart;
  cameraPan!: CameraPan;
  feeding!: Feeding;
  bath!: Bath;
  bedtime!: Bedtime;
  playground!: Playground;
  doctor!: Doctor;
  dressUp!: DressUp;
  rewards!: Rewards;
  private draggables: Draggable[] = [];

  constructor() {
    super(SceneKeys.World);
  }

  create(): void {
    const { store, sfx } = app();
    const state = store.getState();

    drawWorld(this);
    this.cameras.main.setBounds(0, 0, WORLD_WIDTH, GAME_HEIGHT);
    this.cameraPan = new CameraPan(this);

    this.cart = new Cart(this, state.cart.x, {
      onPullEnd: (x) => store.dispatch({ type: 'cart/move', x }),
    });

    const make = (id: GiraffeId): Giraffe => {
      const g = state.giraffes[id];
      return new Giraffe(this, id, g.position.x, g.position.y).setDepth(g.position.y);
    };
    this.giraffes = { mommy: make('mommy'), baby: make('baby') };
    ensureClothesTextures(this);
    for (const id of GIRAFFE_IDS) {
      const giraffe = this.giraffes[id];
      this.applyName(giraffe, state);
      this.applyNeeds(giraffe, state);
      this.applyOutfit(giraffe, state);
      if (state.giraffes[id].inCart) this.cart.addRider(giraffe);
      this.draggables.push(this.makeGiraffeDraggable(giraffe));
    }

    this.feeding = new Feeding(this, this.giraffes);
    this.feeding.setFoods(state.inventory.foods);
    this.bath = new Bath(this, this.giraffes);
    this.bath.setPiles(state);
    this.playground = new Playground(this, this.giraffes);
    this.doctor = new Doctor(this, this.giraffes);
    this.dressUp = new DressUp(this, this.giraffes);
    this.rewards = new Rewards(this, this.giraffes, this.cart, this.playground);

    // Start looking at mommy and the cart (so its handle isn't at the screen edge).
    const lookX = (this.giraffes.mommy.x + this.cart.x) / 2;
    this.cameras.main.centerOn(lookX, GAME_HEIGHT / 2);

    const unsubscribe = store.subscribe((next, prev) => {
      for (const id of GIRAFFE_IDS) {
        if (next.giraffes[id].name !== prev.giraffes[id].name) this.applyName(this.giraffes[id], next);
        if (next.giraffes[id].needs !== prev.giraffes[id].needs) this.applyNeeds(this.giraffes[id], next);
        if (next.giraffes[id].outfit !== prev.giraffes[id].outfit) this.applyOutfit(this.giraffes[id], next);
      }
      if (next.inventory !== prev.inventory) this.feeding.setFoods(next.inventory.foods);
      if (GIRAFFE_IDS.some((id) => next.giraffes[id].bath !== prev.giraffes[id].bath)) this.bath.setPiles(next);
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, unsubscribe);

    startNeedsDriver(this, store);

    this.scene.launch(SceneKeys.Hud);
    if (GIRAFFE_IDS.some((id) => state.giraffes[id].name === null)) this.scene.launch(SceneKeys.NamePicker);
    sfx.playMusic('music.day');
    // Last, so a night saved mid-way takes over the music and the camera (a night that ended while
    // the app was closed was already ended by the needs driver's first tick).
    this.bedtime = new Bedtime(this, this.giraffes, this.cameraPan);
  }

  private applyName(giraffe: Giraffe, state: GameState): void {
    giraffe.setDisplayName(state.giraffes[giraffe.id].name);
    giraffe.setNameTagVisible(!this.cart.hasRider(giraffe));
  }

  /** Thought bubble + face from the giraffe's needs (sad while a need is unmet). */
  private applyNeeds(giraffe: Giraffe, state: GameState): void {
    const needs = state.giraffes[giraffe.id].needs;
    giraffe.setNeed(needs.active).setMood(moodOf(needs)).setMuddy(needs.active === 'dirty');
  }

  /** Clothes from state: they stay on everywhere (only the bath takes them off). */
  private applyOutfit(giraffe: Giraffe, state: GameState): void {
    const outfit = state.giraffes[giraffe.id].outfit;
    for (const slot of CLOTHING_SLOTS) {
      const item = outfit[slot];
      giraffe.setOutfitItem(slot, item ? CLOTHES[item].art : null);
    }
  }

  /**
   * Puts a giraffe straight onto a ground spot (taking it out of the cart): the same outcome as
   * dragging it there. Used by test hooks.
   */
  placeGiraffe(id: GiraffeId, x: number, y: number): void {
    const { store } = app();
    const giraffe = this.giraffes[id];
    if (this.cart.hasRider(giraffe)) this.cart.removeRider(giraffe);
    this.playground.letGo(id);
    giraffe.stopWalking();
    store.dispatch({ type: 'giraffe/place', id, x, y });
    const p = store.getState().giraffes[id].position;
    giraffe.setPosition(p.x, p.y).setDepth(p.y).setNameTagVisible(true);
  }

  private makeGiraffeDraggable(giraffe: Giraffe): Draggable {
    const { store, sfx } = app();
    const settle = (): void => {
      giraffe.setHeld(false);
      sfx.play('giraffe.drop');
    };
    return new Draggable(this, giraffe, {
      kind: 'giraffe',
      data: { id: giraffe.id },
      hitArea: giraffe.getLocalHitArea(),
      autoPan: true,
      onDragStart: () => {
        giraffe.stopWalking();
        this.playground.letGo(giraffe.id);
        if (this.cart.hasRider(giraffe)) this.cart.removeRider(giraffe);
        giraffe.setHeld(true).setNameTagVisible(false);
        sfx.play('giraffe.pickup');
      },
      onDrop: (zone) => {
        if (stationOfZone(zone.id)) {
          // The playground (M5): onto a slide, swing, trampoline or merry-go-round.
          if (!this.playground.dropGiraffe(giraffe.id, zone.id)) return false;
          settle();
          return true;
        }
        if (zone.id !== 'cart') return false;
        settle();
        this.cart.addRider(giraffe);
        store.dispatch({ type: 'giraffe/enterCart', id: giraffe.id });
        return true;
      },
      onMiss: (ctx) => {
        settle();
        const spot = { x: ctx.x, y: ctx.y };
        const target = nearestGroundSpot(spot);
        // The outcome is decided now (and saved); the walk back is just the animation.
        store.dispatch({ type: 'giraffe/place', id: giraffe.id, x: target.x, y: target.y });
        if (isValidGiraffeSpot(spot)) {
          giraffe.setDepth(spot.y).setNameTagVisible(true);
        } else {
          giraffe.walkTo(target.x, target.y, walkDurationMs(spot, target), () => giraffe.setNameTagVisible(true));
        }
        return true;
      },
      // A tap pushes her swing or adds trampoline bounces (M5).
      onTap: () => this.playground.tapGiraffe(giraffe.id),
    });
  }
}
