import { expect, test, type Page } from '@playwright/test';

async function waitForHud(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__giraffe?.muteButtonPoint() != null);
}

async function isMuted(page: Page): Promise<{ store: boolean; sound: boolean }> {
  return page.evaluate(() => ({
    store: window.__giraffe!.getState().settings.muted,
    sound: window.__giraffe!.game.sound.mute,
  }));
}

test('boot → tap mute → reload → still muted', async ({ page }) => {
  await page.goto('./');
  await waitForHud(page);
  expect(await page.evaluate(() => window.__giraffe!.isSceneActive('World'))).toBe(true);
  // M10: the HTML splash fades out once the world is up, so it never blocks taps.
  await expect(page.locator('#splash')).toHaveCount(0);
  expect(await isMuted(page)).toEqual({ store: false, sound: false });

  const point = await page.evaluate(() => window.__giraffe!.muteButtonPoint()!);
  await page.mouse.click(point.x, point.y);
  await expect.poll(() => isMuted(page)).toEqual({ store: true, sound: true });
  await page.evaluate(() => window.__giraffe!.flushSave());

  await page.reload();
  await waitForHud(page);
  expect(await page.evaluate(() => window.__giraffe!.getState().settings.muted)).toBe(true);

  // A tap on the world unlocks audio (as on iOS); the sound manager must then be muted.
  const world = await page.evaluate(() => window.__giraffe!.toPage({ x: 960, y: 900 }));
  await page.mouse.click(world.x, world.y);
  await expect.poll(() => isMuted(page)).toEqual({ store: true, sound: true });

  // Tapping again unmutes.
  const again = await page.evaluate(() => window.__giraffe!.muteButtonPoint()!);
  await page.mouse.click(again.x, again.y);
  await expect.poll(() => isMuted(page)).toEqual({ store: false, sound: false });
});

type Pt = { x: number; y: number };

async function drag(page: Page, from: Pt, to: Pt): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
}

test('first launch → names → giraffes into cart → pull to the pond → reload keeps it all', async ({ page }) => {
  // Headless Chromium renders slowly, so camera auto-pan (game time) is slow here.
  test.setTimeout(90_000);
  await page.goto('./');
  await page.waitForFunction(() => window.__giraffe?.isNamePickerOpen() === true);
  // The rename button hides while the picker is open.
  expect(await page.evaluate(() => window.__giraffe!.renameButtonPoint())).toBeNull();

  // Mommy by picture (the rose), baby by typing.
  const rose = await page.evaluate(() => window.__giraffe!.nameTilePoint('mommy', 1)!);
  await page.mouse.click(rose.x, rose.y);
  await page.locator('input[data-giraffe="baby"]').fill('Dot');
  const confirm = await page.evaluate(() => window.__giraffe!.nameConfirmPoint()!);
  await page.mouse.click(confirm.x, confirm.y);
  await expect.poll(() => page.evaluate(() => window.__giraffe!.isNamePickerOpen())).toBe(false);
  expect(await page.evaluate(() => window.__giraffe!.getState().giraffes)).toMatchObject({
    mommy: { name: 'Rosie' },
    baby: { name: 'Dot' },
  });

  // Dropped in the sky, mommy walks back down to the ground.
  const mommyGrab = await page.evaluate(() => window.__giraffe!.giraffeGrabPoint('mommy')!);
  const sky = await page.evaluate(() => {
    const m = window.__giraffe!.giraffe('mommy')!;
    return window.__giraffe!.worldToPage({ x: m.x, y: 150 });
  });
  await drag(page, mommyGrab, sky);
  // A tap while she walks must not freeze her halfway (in the sky).
  await expect.poll(() => page.evaluate(() => window.__giraffe!.giraffe('mommy')!.walking)).toBe(true);
  const walkingGrab = await page.evaluate(() => window.__giraffe!.giraffeGrabPoint('mommy')!);
  await page.mouse.click(walkingGrab.x, walkingGrab.y);
  await expect.poll(() => page.evaluate(() => window.__giraffe!.giraffe('mommy')!.walking)).toBe(false);
  const landed = await page.evaluate(() => window.__giraffe!.giraffe('mommy')!);
  expect(landed.y).toBeGreaterThanOrEqual(820);
  expect(landed.inCart).toBe(false);

  // Drag both giraffes into the cart.
  for (const id of ['baby', 'mommy'] as const) {
    const from = await page.evaluate((gid) => window.__giraffe!.giraffeGrabPoint(gid)!, id);
    const to = await page.evaluate(() => {
      const h = window.__giraffe!;
      return h.worldToPage({ x: h.cartX()!, y: 860 });
    });
    await drag(page, from, to);
    await expect.poll(() => page.evaluate((gid) => window.__giraffe!.giraffe(gid)!.inCart, id)).toBe(true);
  }
  expect(await page.evaluate(() => window.__giraffe!.getState().giraffes.baby.inCart)).toBe(true);

  // Pull the cart by its handle: hold at the right edge so the camera pans, then park at the pond.
  const pond = await page.evaluate(() => window.__giraffe!.placeStation('pond'));
  const handle = await page.evaluate(() => window.__giraffe!.cartHandlePoint()!);
  const edge = await page.evaluate(() => window.__giraffe!.toPage({ x: 1910, y: 850 }));
  await page.mouse.move(handle.x, handle.y);
  await page.mouse.down();
  await page.mouse.move(handle.x - 40, handle.y, { steps: 5 });
  await page.mouse.move(edge.x, edge.y);
  // Checked every frame in the page, so the cart barely overshoots.
  await page.waitForFunction((x) => window.__giraffe!.cartX()! > x + 250, pond.x, { polling: 'raf', timeout: 60_000 });
  // The pond is now on screen, behind the handle: one jump there leaves the edge (the camera
  // stops) and lines the cart up with the pond.
  // Measured while the camera was still panning, so aim again once it has stopped.
  for (let i = 0; i < 2; i++) {
    const park = await page.evaluate((x) => window.__giraffe!.worldToPage({ x: x + 350, y: 850 }), pond.x);
    await page.mouse.move(park.x, park.y);
  }
  await page.mouse.up();
  const cartX = await page.evaluate(() => window.__giraffe!.cartX()!);
  expect(Math.abs(cartX - pond.x)).toBeLessThan(60);
  // Riders came along.
  const baby = await page.evaluate(() => window.__giraffe!.giraffe('baby')!);
  expect(Math.abs(baby.x - cartX)).toBeLessThan(150);
  await expect.poll(() => page.evaluate(() => window.__giraffe!.getState().cart.x)).toBe(cartX);
  await page.evaluate(() => window.__giraffe!.flushSave());

  await page.reload();
  await page.waitForFunction(() => window.__giraffe?.cartX() != null && window.__giraffe.renameButtonPoint() != null);
  expect(await page.evaluate(() => window.__giraffe!.isNamePickerOpen())).toBe(false);
  const after = await page.evaluate(() => {
    const h = window.__giraffe!;
    return { state: h.getState(), cartX: h.cartX(), mommy: h.giraffe('mommy'), baby: h.giraffe('baby') };
  });
  expect(after.state.giraffes.mommy).toMatchObject({ name: 'Rosie', inCart: true });
  expect(after.state.giraffes.baby).toMatchObject({ name: 'Dot', inCart: true });
  expect(after.cartX).toBe(cartX);
  expect(after.mommy!.inCart && after.baby!.inCart).toBe(true);

  // The rename button reopens the picker with the saved names.
  const rename = await page.evaluate(() => window.__giraffe!.renameButtonPoint()!);
  await page.mouse.click(rename.x, rename.y);
  await expect.poll(() => page.evaluate(() => window.__giraffe!.isNamePickerOpen())).toBe(true);
  await expect(page.locator('input[data-giraffe="mommy"]')).toHaveValue('Rosie');
});

test('M2: hungry baby → drag an apple to her mouth → need met → reload keeps needs and names', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('./');
  await page.waitForFunction(() => window.__giraffe?.isNamePickerOpen() === true);
  const rose = await page.evaluate(() => window.__giraffe!.nameTilePoint('mommy', 1)!);
  await page.mouse.click(rose.x, rose.y);
  await page.locator('input[data-giraffe="baby"]').fill('Dot');
  const confirm = await page.evaluate(() => window.__giraffe!.nameConfirmPoint()!);
  await page.mouse.click(confirm.x, confirm.y);
  await expect.poll(() => page.evaluate(() => window.__giraffe!.isNamePickerOpen())).toBe(false);

  // A fresh save has no bubbles yet; the first need is a minute or two away.
  expect(await page.evaluate(() => window.__giraffe!.getState().giraffes.baby.needs.active)).toBeNull();

  await page.evaluate(() => window.__giraffe!.forceNeed('baby', 'hungry'));
  await expect
    .poll(() => page.evaluate(() => window.__giraffe!.giraffeLook('baby')))
    .toMatchObject({ need: 'hungry', bubbleIcon: 'icon.need.hungry', mood: 'sad', expression: 'sad' });

  // A missed drop (carrot onto the empty ground) snaps back and changes nothing.
  const carrot = await page.evaluate(() => window.__giraffe!.basketFoodPoint('carrot')!);
  const ground = await page.evaluate(() => window.__giraffe!.toPage({ x: 300, y: 1000 }));
  await drag(page, carrot, ground);
  expect(await page.evaluate(() => window.__giraffe!.getState().giraffes.baby.needs.active)).toBe('hungry');

  // Feed the apple.
  const apple = await page.evaluate(() => window.__giraffe!.basketFoodPoint('apple')!);
  const mouth = await page.evaluate(() => window.__giraffe!.mouthPoint('baby')!);
  await drag(page, apple, mouth);
  await expect.poll(() => page.evaluate(() => window.__giraffe!.getState().giraffes.baby.needs.active)).toBeNull();
  const fed = await page.evaluate(() => window.__giraffe!.getState().giraffes.baby.needs);
  expect(fed.lastResolved).toBe('hungry');
  expect(fed.nextNeedAt).toBeGreaterThan(Date.now());
  await expect
    .poll(() => page.evaluate(() => window.__giraffe!.giraffeLook('baby')))
    .toMatchObject({ need: null, bubbleIcon: null, mood: 'happy' });

  // Mommy is hungry when we leave: her bubble must come back after the reload.
  await page.evaluate(() => window.__giraffe!.forceNeed('mommy', 'hungry'));
  const before = await page.evaluate(() => window.__giraffe!.getState());
  await page.evaluate(() => window.__giraffe!.flushSave());

  await page.reload();
  await page.waitForFunction(() => window.__giraffe?.giraffeLook('mommy') != null && window.__giraffe.renameButtonPoint() != null);
  const after = await page.evaluate(() => window.__giraffe!.getState());
  expect(after.giraffes.mommy).toMatchObject({ name: 'Rosie', needs: before.giraffes.mommy.needs });
  expect(after.giraffes.baby).toMatchObject({ name: 'Dot', needs: before.giraffes.baby.needs });
  expect(after.inventory.foods).toEqual(['leaves', 'apple', 'carrot']);
  await expect
    .poll(() => page.evaluate(() => window.__giraffe!.giraffeLook('mommy')))
    .toMatchObject({ need: 'hungry', mood: 'sad' });
});

/**
 * Presses at `from`, then moves through `points` (a stroke) until `done()` holds (checked every
 * few points), then lets go. Headless rendering is slow, so keep strokes short.
 */
async function stroke(page: Page, from: Pt, points: Pt[], done: () => Promise<boolean>): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 0; i < points.length; i++) {
    await page.mouse.move(points[i]!.x, points[i]!.y, { steps: 2 });
    if (i % 4 === 3 && (await done())) break;
  }
  await page.mouse.up();
}

test('M3 playtest fix: brushing a dressed giraffe pops her clothes onto the towel, then scrubs', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('./');
  await page.waitForFunction(() => window.__giraffe?.isNamePickerOpen() === true);
  const rose = await page.evaluate(() => window.__giraffe!.nameTilePoint('mommy', 1)!);
  await page.mouse.click(rose.x, rose.y);
  await page.locator('input[data-giraffe="baby"]').fill('Dot');
  const confirm = await page.evaluate(() => window.__giraffe!.nameConfirmPoint()!);
  await page.mouse.click(confirm.x, confirm.y);
  await expect.poll(() => page.evaluate(() => window.__giraffe!.isNamePickerOpen())).toBe(false);

  await page.evaluate(() => {
    const h = window.__giraffe!;
    const pond = h.placeStation('pond');
    h.placeGiraffe('mommy', pond.x, pond.y);
    h.centerCameraOn(pond.x);
  });
  await expect.poll(() => page.evaluate(() => window.__giraffe!.bathStatus('mommy'))).toMatchObject({ atBath: true, step: 'undress' });

  // Straight in with the brush, hat and bow still on: they fly to the towel and the bubbles start.
  const brush = await page.evaluate(() => window.__giraffe!.bathToolPoint('brush')!);
  const path = (await page.evaluate(() => window.__giraffe!.bathStrokePath('mommy'))).filter((_, i) => i % 2 === 0);
  await stroke(page, brush, [...path, ...path], async () => (await page.evaluate(() => window.__giraffe!.bathStatus('mommy')!.scrubbed)));
  expect(await page.evaluate(() => window.__giraffe!.getState().giraffes.mommy)).toMatchObject({
    outfit: {},
    bath: { pile: expect.arrayContaining(['hat.sun.mommy', 'bow.pink.mommy']), rinsed: false },
  });
  await expect.poll(() => page.evaluate(() => window.__giraffe!.pileItemPoint('hat.sun.mommy'))).not.toBeNull();
  expect(await page.evaluate(() => window.__giraffe!.bathStatus('mommy'))).toMatchObject({ scrubbed: true, step: 'rinse' });
});

test('M3: dirty mommy at the pond → undress → scrub → rinse → need met → re-dress → reload keeps outfit', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('./');
  await page.waitForFunction(() => window.__giraffe?.isNamePickerOpen() === true);
  const rose = await page.evaluate(() => window.__giraffe!.nameTilePoint('mommy', 1)!);
  await page.mouse.click(rose.x, rose.y);
  await page.locator('input[data-giraffe="baby"]').fill('Dot');
  const confirm = await page.evaluate(() => window.__giraffe!.nameConfirmPoint()!);
  await page.mouse.click(confirm.x, confirm.y);
  await expect.poll(() => page.evaluate(() => window.__giraffe!.isNamePickerOpen())).toBe(false);

  // A fresh save: both giraffes wear their starting hat and bow.
  expect(await page.evaluate(() => window.__giraffe!.getState().giraffes.mommy.outfit)).toEqual({
    hat: 'hat.sun.mommy',
    bow: 'bow.pink.mommy',
  });
  expect(await page.evaluate(() => window.__giraffe!.giraffeOutfit('baby')!.slots)).toEqual({
    hat: 'clothes.hat.sun.baby',
    bow: 'clothes.bow.pink.baby',
  });

  // Mommy gets dirty (mud spots) and goes to the pond.
  await page.evaluate(() => window.__giraffe!.forceNeed('mommy', 'dirty'));
  await expect.poll(() => page.evaluate(() => window.__giraffe!.giraffeOutfit('mommy')!.muddy)).toBe(true);
  await page.evaluate(() => {
    const h = window.__giraffe!;
    const pond = h.placeStation('pond');
    h.placeGiraffe('mommy', pond.x, pond.y);
    h.centerCameraOn(pond.x);
  });
  await expect.poll(() => page.evaluate(() => window.__giraffe!.bathStatus('mommy'))).toMatchObject({ atBath: true, step: 'undress' });
  // Baby stayed home: no bath for her.
  expect(await page.evaluate(() => window.__giraffe!.bathStatus('baby')!.atBath)).toBe(false);

  // 1. Undress: the hat onto the towel, the bow just anywhere away from her: both fold onto the pile.
  const hat = await page.evaluate(() => window.__giraffe!.wornItemPoint('mommy', 'hat')!);
  const pile = await page.evaluate(() => window.__giraffe!.pilePoint()!);
  await drag(page, hat, pile);
  await expect.poll(() => page.evaluate(() => window.__giraffe!.pileItemPoint('hat.sun.mommy'))).not.toBeNull();
  const bow = await page.evaluate(() => window.__giraffe!.wornItemPoint('mommy', 'bow')!);
  const away = await page.evaluate(() => window.__giraffe!.worldToPage({ x: 2850, y: 760 }));
  await drag(page, bow, away);
  await expect.poll(() => page.evaluate(() => window.__giraffe!.pileItemPoint('bow.pink.mommy'))).not.toBeNull();
  expect(await page.evaluate(() => window.__giraffe!.getState().giraffes.mommy)).toMatchObject({
    outfit: {},
    bath: { pile: ['hat.sun.mommy', 'bow.pink.mommy'], rinsed: false },
  });
  expect(await page.evaluate(() => window.__giraffe!.giraffeOutfit('mommy')!.slots)).toEqual({});
  expect(await page.evaluate(() => window.__giraffe!.bathStatus('mommy')!.step)).toBe('scrub');

  // 2. Scrub all over with the brush until she's soapy.
  const brush = await page.evaluate(() => window.__giraffe!.bathToolPoint('brush')!);
  const cells = await page.evaluate(() => window.__giraffe!.bathStrokePath('mommy'));
  expect(cells.length).toBeGreaterThan(10);
  // The brush and the water cover a few cells at a time: every other cell center is plenty.
  const path = cells.filter((_, i) => i % 2 === 0);

  await stroke(page, brush, path, async () => (await page.evaluate(() => window.__giraffe!.bathStatus('mommy')!.scrubbed)));
  const soapy = await page.evaluate(() => window.__giraffe!.bathStatus('mommy')!);
  expect(soapy.coverage).toBeGreaterThanOrEqual(0.6);
  expect(soapy).toMatchObject({ scrubbed: true, step: 'rinse' });
  expect(soapy.bubbles).toBeGreaterThan(0);
  // Still dirty until rinsed.
  expect(await page.evaluate(() => window.__giraffe!.getState().giraffes.mommy.needs.active)).toBe('dirty');

  // 3. Rinse with the watering can: bubbles gone, need met, mud gone.
  const water = await page.evaluate(() => window.__giraffe!.bathToolPoint('water')!);
  await stroke(page, water, path, async () => (await page.evaluate(() => window.__giraffe!.getState().giraffes.mommy.bath.rinsed)));
  await expect.poll(() => page.evaluate(() => window.__giraffe!.getState().giraffes.mommy.needs.active)).toBeNull();
  expect(await page.evaluate(() => window.__giraffe!.getState().giraffes.mommy.needs.lastResolved)).toBe('dirty');
  expect(await page.evaluate(() => window.__giraffe!.bathStatus('mommy'))).toMatchObject({ step: 'redress', bubbles: 0 });
  await expect.poll(() => page.evaluate(() => window.__giraffe!.giraffeOutfit('mommy')!.muddy)).toBe(false);

  // 4. Re-dress: drag both items from the pile back onto her.
  for (const item of ['hat.sun.mommy', 'bow.pink.mommy'] as const) {
    const from = await page.evaluate((i) => window.__giraffe!.pileItemPoint(i)!, item);
    const to = await page.evaluate(() => window.__giraffe!.mouthPoint('mommy')!);
    await drag(page, from, to);
    await expect.poll(() => page.evaluate((i) => window.__giraffe!.pileItemPoint(i), item)).toBeNull();
  }
  expect(await page.evaluate(() => window.__giraffe!.getState().giraffes.mommy)).toMatchObject({
    outfit: { hat: 'hat.sun.mommy', bow: 'bow.pink.mommy' },
    bath: { pile: [], rinsed: true },
  });
  expect(await page.evaluate(() => window.__giraffe!.bathStatus('mommy')!.step)).toBe('undress');
  await page.evaluate(() => window.__giraffe!.flushSave());

  await page.reload();
  await page.waitForFunction(() => window.__giraffe?.giraffeOutfit('mommy') != null && window.__giraffe.renameButtonPoint() != null);
  const after = await page.evaluate(() => window.__giraffe!.getState().giraffes.mommy);
  expect(after.outfit).toEqual({ hat: 'hat.sun.mommy', bow: 'bow.pink.mommy' });
  expect(after.needs.active).toBeNull();
  expect(await page.evaluate(() => window.__giraffe!.giraffeOutfit('mommy')!.slots)).toEqual({
    hat: 'clothes.hat.sun.mommy',
    bow: 'clothes.bow.pink.mommy',
  });
});
