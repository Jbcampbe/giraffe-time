import { expect, test, type Page } from '@playwright/test';

type Pt = { x: number; y: number };

async function drag(page: Page, from: Pt, to: Pt, steps = 12): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up();
}

async function nameBoth(page: Page): Promise<void> {
  await page.goto('./');
  await page.waitForFunction(() => window.__giraffe?.isNamePickerOpen() === true);
  const rose = await page.evaluate(() => window.__giraffe!.nameTilePoint('mommy', 1)!);
  await page.mouse.click(rose.x, rose.y);
  await page.locator('input[data-giraffe="baby"]').fill('Dot');
  const confirm = await page.evaluate(() => window.__giraffe!.nameConfirmPoint()!);
  await page.mouse.click(confirm.x, confirm.y);
  await expect.poll(() => page.evaluate(() => window.__giraffe!.isNamePickerOpen())).toBe(false);
}

const need = (page: Page, id: 'mommy' | 'baby') =>
  page.evaluate((gid) => window.__giraffe!.getState().giraffes[gid].needs.active, id);

/** Picks a giraffe up by its middle and lets go over a playground station. */
type Station = 'slide' | 'swing:big' | 'swing:small' | 'trampoline' | 'merry';

async function dropOn(page: Page, id: 'mommy' | 'baby', station: Station): Promise<void> {
  const from = await page.evaluate((gid) => window.__giraffe!.giraffeGrabPoint(gid)!, id);
  const to = await page.evaluate((s) => window.__giraffe!.playStationPoint(s)!, station);
  await drag(page, from, to);
}

test('M5: playground: slide, trampoline, swings, merry-go-round and ball each meet "bored"; hat-tilt gag', async ({ page }) => {
  test.setTimeout(150_000);
  await nameBoth(page);

  // Mommy goes to the playground (the cart and the baby stay at home for now).
  await page.evaluate(() => {
    const h = window.__giraffe!;
    h.holdOffBooBoos(); // a slide trip may bump a knee (M6): not in this test
    h.holdOffPresents(); // five met needs here: no surprise present (M8) walking them off mid-test
    const pg = h.placeStation('playground');
    h.placeGiraffe('mommy', pg.x - 60, 960);
    h.centerCameraOn(pg.x);
  });

  // Slide: wheee down, a bounce, and "bored" is met.
  await page.evaluate(() => window.__giraffe!.forceNeed('mommy', 'bored'));
  await expect.poll(() => page.evaluate(() => window.__giraffe!.giraffeLook('mommy')!.bubbleIcon)).toBe('icon.need.bored');
  await dropOn(page, 'mommy', 'slide');
  await expect.poll(() => page.evaluate(() => window.__giraffe!.playgroundStatus('mommy')!.station)).toBe('slide');
  await expect.poll(() => need(page, 'mommy'), { timeout: 15_000 }).toBeNull();
  expect(await page.evaluate(() => window.__giraffe!.getState().giraffes.mommy.needs.lastResolved)).toBe('bored');
  await expect.poll(() => page.evaluate(() => window.__giraffe!.playgroundStatus('mommy')!.station)).toBeNull();
  const afterSlide = await page.evaluate(() => window.__giraffe!.giraffe('mommy')!);
  expect(afterSlide.y).toBeGreaterThanOrEqual(820);

  // Trampoline: a few boings, then she hops off.
  await page.evaluate(() => window.__giraffe!.forceNeed('mommy', 'bored'));
  await dropOn(page, 'mommy', 'trampoline');
  await expect.poll(() => page.evaluate(() => window.__giraffe!.playgroundStatus('mommy')!.station)).toBe('trampoline');
  await expect.poll(() => need(page, 'mommy'), { timeout: 15_000 }).toBeNull();
  await expect.poll(() => page.evaluate(() => window.__giraffe!.playgroundStatus('mommy')!.station)).toBeNull();

  // Swings: mommy doesn't fit the little swing (she just lands on the ground)...
  await dropOn(page, 'mommy', 'swing:small');
  await expect.poll(() => page.evaluate(() => window.__giraffe!.giraffe('mommy')!.walking)).toBe(false);
  expect(await page.evaluate(() => window.__giraffe!.swingStatus('small')!.rider)).toBeNull();
  expect(await page.evaluate(() => window.__giraffe!.playgroundStatus('mommy')!.station)).toBeNull();
  // ...but the baby does. Tap the seat to push; swinging long enough meets "bored".
  await page.evaluate(() => {
    const h = window.__giraffe!;
    h.placeGiraffe('baby', h.placeStation('playground').x + 10, 1035);
    h.forceNeed('baby', 'bored');
  });
  await dropOn(page, 'baby', 'swing:small');
  await expect.poll(() => page.evaluate(() => window.__giraffe!.swingStatus('small')!.rider)).toBe('baby');
  for (let i = 0; i < 3; i++) {
    const seat = await page.evaluate(() => window.__giraffe!.swingSeatPoint('small')!);
    await page.mouse.click(seat.x, seat.y);
  }
  expect(await page.evaluate(() => window.__giraffe!.swingStatus('small')!.amplitude)).toBeGreaterThan(10);
  await expect.poll(() => page.evaluate(() => Math.abs(window.__giraffe!.swingStatus('small')!.angle))).toBeGreaterThan(3);
  await expect.poll(() => need(page, 'baby'), { timeout: 30_000 }).toBeNull();
  expect(await page.evaluate(() => window.__giraffe!.getState().giraffes.baby.needs.lastResolved)).toBe('bored');
  // Lift her off the swing onto the ground in the middle of the playground.
  const babyGrab = await page.evaluate(() => window.__giraffe!.giraffeGrabPoint('baby')!);
  const middle = await page.evaluate(() => {
    const h = window.__giraffe!;
    return h.worldToPage({ x: h.placeStation('playground').x - 40, y: 860 });
  });
  await drag(page, babyGrab, middle);
  await expect.poll(() => page.evaluate(() => window.__giraffe!.swingStatus('small')!.rider)).toBeNull();
  await expect.poll(() => page.evaluate(() => window.__giraffe!.giraffe('baby')!.walking)).toBe(false);

  // Merry-go-round: a ride with music, then she hops off.
  await page.evaluate(() => {
    const h = window.__giraffe!;
    h.holdOffPresents(); // in case a need came up by itself and was met by play
    h.forceNeed('mommy', 'bored');
  });
  await dropOn(page, 'mommy', 'merry');
  await expect.poll(() => page.evaluate(() => window.__giraffe!.playgroundStatus('mommy')!.station)).toBe('merry');
  await expect.poll(() => need(page, 'mommy'), { timeout: 30_000 }).toBeNull();
  await expect.poll(() => page.evaluate(() => window.__giraffe!.playgroundStatus('mommy')!.station)).toBeNull();

  // Ball: flick it to the left; the baby (nearest) fetches it and nudges it back home.
  await page.evaluate(() => window.__giraffe!.forceNeed('baby', 'bored'));
  const ball = await page.evaluate(() => window.__giraffe!.ballPoint()!);
  await drag(page, ball, { x: ball.x - 160, y: ball.y }, 4);
  // It rolls off (to the left, or back from the left end after a bounce).
  await expect
    .poll(() => page.evaluate(() => {
      const b = window.__giraffe!.ballStatus()!;
      return Math.abs(b.x - b.home.x);
    }))
    .toBeGreaterThan(60);
  // Only the ball can have met the baby's "bored" now (she is on the ground, not on a station).
  await expect.poll(() => need(page, 'baby'), { timeout: 30_000 }).toBeNull();
  await expect
    .poll(() => page.evaluate(() => {
      const b = window.__giraffe!.ballStatus()!;
      return !b.rolling && Math.abs(b.x - b.home.x) < 2;
    }), { timeout: 15_000 })
    .toBe(true);

  // The hat-tilt gag: the hat slides sideways, then a head shake puts it straight.
  await page.evaluate(() => window.__giraffe!.forceHatTilt('mommy'));
  await expect.poll(() => page.evaluate(() => window.__giraffe!.playgroundStatus('mommy')!.hatTilted)).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__giraffe!.playgroundStatus('mommy')!.hatTilted), { timeout: 10_000 }).toBe(false);
  expect(await page.evaluate(() => window.__giraffe!.playgroundStatus('mommy')!.hatTilts)).toBeGreaterThanOrEqual(1);

  // Every giraffe is saved standing on the ground.
  const saved = await page.evaluate(() => window.__giraffe!.getState().giraffes);
  for (const g of [saved.mommy, saved.baby]) {
    expect(g.position.y).toBeGreaterThanOrEqual(820);
    expect(g.position.y).toBeLessThanOrEqual(1040);
    expect(g.inCart).toBe(false);
  }
});
