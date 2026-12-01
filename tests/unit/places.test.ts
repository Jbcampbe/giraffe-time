import { describe, expect, it } from 'vitest';
import { isValidGiraffeSpot } from '../../src/state/world';
import { GAME_HEIGHT, GROUND_MAX_Y, WORLD_WIDTH } from '../../src/tuning';
import { MAX_NAME_LENGTH, NAME_PRESETS, presetIndexOf } from '../../src/world/namePresets';
import { nearestPlace, placeAt, placeById, PLACES, START } from '../../src/world/places';

describe('places', () => {
  it('has all six places, in the world, left to right without overlapping', () => {
    expect(PLACES.map((p) => p.id).sort()).toEqual(['barn', 'doctor', 'playground', 'pond', 'savanna', 'shed']);
    for (let i = 0; i < PLACES.length; i++) {
      const p = PLACES[i]!;
      expect(p.x - p.width / 2).toBeGreaterThan(0);
      expect(p.x + p.width / 2).toBeLessThan(WORLD_WIDTH);
      expect(isValidGiraffeSpot(p.station)).toBe(true);
      const next = PLACES[i + 1];
      if (next) expect(p.x + p.width / 2).toBeLessThanOrEqual(next.x - next.width / 2);
    }
  });

  it('has trees next to the playground', () => {
    expect(placeById('playground').foodTrees?.length).toBeGreaterThan(0);
  });

  it('has the food basket at the savanna only, in front of the ground band and on screen', () => {
    expect(PLACES.filter((p) => p.basket).map((p) => p.id)).toEqual(['savanna']);
    const savanna = placeById('savanna');
    const basket = savanna.basket!;
    expect(Math.abs(basket.x - savanna.x)).toBeLessThanOrEqual(savanna.width / 2);
    expect(basket.y).toBeGreaterThan(GROUND_MAX_Y);
    expect(basket.y).toBeLessThanOrEqual(GAME_HEIGHT);
  });

  it('finds places by x', () => {
    const pond = placeById('pond');
    expect(nearestPlace(pond.x + 10).id).toBe('pond');
    expect(placeAt(pond.x)?.id).toBe('pond');
    expect(placeAt(-1000)).toBeNull();
  });

  it('starts the giraffes on the ground', () => {
    expect(isValidGiraffeSpot(START.mommy)).toBe(true);
    expect(isValidGiraffeSpot(START.baby)).toBe(true);
  });
});

describe('name presets', () => {
  it('has distinct names and pictures, findable case-insensitively', () => {
    expect(new Set(NAME_PRESETS.map((p) => p.name)).size).toBe(NAME_PRESETS.length);
    expect(new Set(NAME_PRESETS.map((p) => p.icon)).size).toBe(NAME_PRESETS.length);
    for (const p of NAME_PRESETS) expect(p.name.length).toBeLessThanOrEqual(MAX_NAME_LENGTH);
    expect(presetIndexOf(' rosie ')).toBe(1);
    expect(presetIndexOf('Dot')).toBe(-1);
    expect(presetIndexOf(null)).toBe(-1);
  });
});
