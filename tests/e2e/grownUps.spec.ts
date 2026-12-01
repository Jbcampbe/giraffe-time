import { expect, test, type Page } from '@playwright/test';

type Pt = { x: number; y: number };

async function waitForHud(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__giraffe?.grownUpsButtonPoint() != null);
}

async function control(page: Page, name: string, value?: number): Promise<Pt> {
  await page.waitForFunction(([n, v]) => window.__giraffe?.grownUpsControlPoint(n as string, v as number | undefined) != null, [name, value] as const);
  return page.evaluate(([n, v]) => window.__giraffe!.grownUpsControlPoint(n as string, v as number | undefined)!, [name, value] as const);
}

async function tap(page: Page, p: Pt): Promise<void> {
  await page.mouse.click(p.x, p.y);
}

async function hold(page: Page, p: Pt, ms: number): Promise<void> {
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}

const isOpen = (page: Page): Promise<boolean> => page.evaluate(() => window.__giraffe!.isGrownUpsOpen());

test('grown-up corner: long-press opens it, settings stick across a reload, reset starts over', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('./');
  await waitForHud(page);
  // Name both giraffes (as after a first launch) and reload, so the name picker is gone.
  await page.evaluate(async () => {
    const g = window.__giraffe!;
    g.store.dispatch({ type: 'giraffe/rename', id: 'mommy', name: 'Rosie' });
    g.store.dispatch({ type: 'giraffe/rename', id: 'baby', name: 'Dot' });
    await g.flushSave();
  });
  await page.reload();
  await waitForHud(page);
  expect(await page.evaluate(() => window.__giraffe!.isNamePickerOpen())).toBe(false);
  expect(await page.evaluate(() => window.__giraffe!.getState().settings)).toMatchObject({
    reduceMotion: false,
    needPace: 'normal',
    booBoos: true,
    presents: 'normal',
  });
  expect(await page.evaluate(() => window.__giraffe!.movingLoopsPlaying())).toBeGreaterThan(0);

  // A toddler tap does nothing.
  const corner = await page.evaluate(() => window.__giraffe!.grownUpsButtonPoint()!);
  await tap(page, corner);
  await page.waitForTimeout(2_600);
  expect(await isOpen(page)).toBe(false);
  // Letting go halfway does nothing either.
  await hold(page, corner, 900);
  await page.waitForTimeout(1_500);
  expect(await isOpen(page)).toBe(false);

  // Holding it opens the corner; the world pauses behind it.
  await hold(page, corner, 2_400);
  await expect.poll(() => isOpen(page)).toBe(true);
  expect(await page.evaluate(() => window.__giraffe!.game.scene.isPaused('World'))).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__giraffe!.grownUpsStatus()!.backup)).toBe('none');

  // Reduce motion on: the moving loops stop.
  await tap(page, await control(page, 'reduceMotion:true'));
  await expect.poll(() => page.evaluate(() => window.__giraffe!.getState().settings.reduceMotion)).toBe(true);
  expect(await page.evaluate(() => window.__giraffe!.movingLoopsPlaying())).toBe(0);
  // Music volume to 20%, needs slower, boo-boos off.
  await tap(page, await control(page, 'musicVolume', 0.2));
  await expect.poll(() => page.evaluate(() => window.__giraffe!.getState().settings.musicVolume)).toBeCloseTo(0.2, 1);
  await tap(page, await control(page, 'needPace:slower'));
  await tap(page, await control(page, 'booBoos:false'));
  await expect
    .poll(() => page.evaluate(() => window.__giraffe!.getState().settings))
    .toMatchObject({ needPace: 'slower', booBoos: false });

  // Close: the world runs again.
  await tap(page, await control(page, 'close'));
  await expect.poll(() => isOpen(page)).toBe(false);
  expect(await page.evaluate(() => window.__giraffe!.game.scene.isPaused('World'))).toBe(false);

  await page.evaluate(() => window.__giraffe!.flushSave());
  await page.reload();
  await waitForHud(page);
  const settings = await page.evaluate(() => window.__giraffe!.getState().settings);
  expect(settings).toMatchObject({ reduceMotion: true, needPace: 'slower', booBoos: false });
  expect(settings.musicVolume).toBeCloseTo(0.2, 1);
  expect(await page.evaluate(() => window.__giraffe!.reducedMotion())).toBe(true);
  expect(await page.evaluate(() => window.__giraffe!.movingLoopsPlaying())).toBe(0);

  // Reset everything: tap reset, then "Keep playing" backs out...
  await hold(page, await page.evaluate(() => window.__giraffe!.grownUpsButtonPoint()!), 2_400);
  await expect.poll(() => isOpen(page)).toBe(true);
  await tap(page, await control(page, 'reset'));
  await expect.poll(() => page.evaluate(() => window.__giraffe!.grownUpsStatus()!.confirming)).toBe('reset');
  await tap(page, await control(page, 'cancel'));
  await expect.poll(() => page.evaluate(() => window.__giraffe!.grownUpsStatus()!.confirming)).toBeNull();
  // ...and a quick tap on the confirm button does nothing.
  await tap(page, await control(page, 'reset'));
  const confirm = await control(page, 'confirm');
  await tap(page, confirm);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__giraffe!.getState().giraffes.mommy.name)).toBe('Rosie');

  // Holding it resets: the page reloads into a fresh save with the name picker.
  const reloaded = page.waitForEvent('load');
  await hold(page, confirm, 2_000);
  await reloaded;
  await page.waitForFunction(() => window.__giraffe?.isNamePickerOpen() === true);
  const fresh = await page.evaluate(() => window.__giraffe!.getState());
  expect(fresh.giraffes.mommy.name).toBeNull();
  expect(fresh.giraffes.baby.name).toBeNull();
  expect(fresh.settings).toMatchObject({ reduceMotion: false, needPace: 'normal', booBoos: true });
  // The reset was saved (autosave didn't write the old game back).
  await page.reload();
  await page.waitForFunction(() => window.__giraffe?.isNamePickerOpen() === true);
  expect(await page.evaluate(() => window.__giraffe!.getState().giraffes.mommy.name)).toBeNull();
});

test('accessibility: every touch target is at least 64 game px', async ({ page }) => {
  await page.goto('./');
  await waitForHud(page);
  // First launch: the name picker is up over the world.
  await page.waitForFunction(() => window.__giraffe?.isNamePickerOpen() === true);
  expect(await page.evaluate(() => window.__giraffe!.smallHitAreas())).toEqual([]);
  // Close the picker by picking names with pictures only (no reading or typing needed).
  for (const id of ['mommy', 'baby'] as const) {
    const tile = await page.evaluate((who) => window.__giraffe!.nameTilePoint(who, 0)!, id);
    await tap(page, tile);
  }
  await tap(page, await page.evaluate(() => window.__giraffe!.nameConfirmPoint()!));
  await expect.poll(() => page.evaluate(() => window.__giraffe!.isNamePickerOpen())).toBe(false);
  expect(await page.evaluate(() => window.__giraffe!.interactiveCount())).toBeGreaterThan(20);
  expect(await page.evaluate(() => window.__giraffe!.smallHitAreas())).toEqual([]);
  // The grown-up corner too.
  await hold(page, await page.evaluate(() => window.__giraffe!.grownUpsButtonPoint()!), 2_400);
  await expect.poll(() => isOpen(page)).toBe(true);
  await tap(page, await control(page, 'reset'));
  expect(await page.evaluate(() => window.__giraffe!.smallHitAreas())).toEqual([]);
});
