import { expect, test, type Page } from '@playwright/test';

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

const status = (page: Page) => page.evaluate(() => window.__giraffe!.rewardsStatus()!);

/** Waits for the box to be handed over, checks both giraffes came to the front of the view, taps it. */
async function openPresent(page: Page): Promise<void> {
  await expect.poll(() => status(page), { timeout: 20_000 }).toMatchObject({ phase: 'ready' });
  const view = await page.evaluate(() => {
    const h = window.__giraffe!;
    const left = h.cameraScrollX();
    return { left, right: left + 1920, mommy: h.giraffe('mommy')!, baby: h.giraffe('baby')! };
  });
  for (const g of [view.mommy, view.baby]) {
    expect(g.x).toBeGreaterThan(view.left);
    expect(g.x).toBeLessThan(view.right);
    expect(g.inCart).toBe(false);
  }
  const box = await page.evaluate(() => window.__giraffe!.presentPoint()!);
  await page.mouse.click(box.x, box.y);
  await expect.poll(async () => (await status(page)).phase, { timeout: 10_000 }).toBe('idle');
}

test('M8: rewards: met needs earn a present → they bring it → tap → banana in the basket, dresses on the racks → reload keeps it', async ({ page }) => {
  test.setTimeout(120_000);
  await nameBoth(page);
  await page.evaluate(() => window.__giraffe!.holdOffBooBoos());

  // Ten met needs make a present certain (build plan §1); none is waiting yet before that.
  expect(await page.evaluate(() => window.__giraffe!.metNeedsUntilPresent())).toBe(10);
  await page.evaluate(() => window.__giraffe!.meetNeeds(5));
  expect(await status(page)).toMatchObject({ metNeeds: 5, pending: false, phase: 'idle' });
  await page.evaluate(() => {
    const h = window.__giraffe!;
    h.meetNeeds(h.metNeedsUntilPresent());
  });
  expect(await status(page)).toMatchObject({ pending: true, metNeeds: 0, next: { kind: 'food', food: 'banana' } });

  // Mommy and baby walk over (out of the cart if needed) and hand it over; tap to open.
  await page.evaluate(() => {
    const h = window.__giraffe!;
    h.centerCameraOn(h.placeStation('savanna').x);
  });
  await openPresent(page);
  expect(await status(page)).toMatchObject({ pending: false, lastOpened: { kind: 'food', food: 'banana' }, unlocked: 1 });
  expect(await page.evaluate(() => window.__giraffe!.getState().inventory.foods)).toEqual(['leaves', 'apple', 'carrot', 'banana']);
  await expect.poll(() => page.evaluate(() => window.__giraffe!.basketFoodPoint('banana'))).not.toBeNull();

  // The next present (forced) brings the dresses to the shed's racks.
  await page.evaluate(() => {
    const h = window.__giraffe!;
    h.centerCameraOn(h.placeStation('shed').x);
    h.forcePresent();
  });
  await openPresent(page);
  expect((await status(page)).lastOpened).toEqual({ kind: 'clothes', items: ['dress.dots.mommy', 'dress.dots.baby'] });
  await expect.poll(() => page.evaluate(() => window.__giraffe!.dressUpStatus()!.racks)).toEqual({
    mommy: ['dress.dots.mommy'],
    baby: ['dress.dots.baby'],
  });

  // A third present is earned but not opened before the app closes: it comes again after a reload.
  await page.evaluate(() => window.__giraffe!.forcePresent());
  await page.evaluate(() => window.__giraffe!.flushSave());
  await page.reload();
  await page.waitForFunction(() => window.__giraffe?.rewardsStatus() != null && window.__giraffe.renameButtonPoint() != null);
  expect(await status(page)).toMatchObject({ pending: true, unlocked: 2, next: { kind: 'food', food: 'watermelon' } });
  expect(await page.evaluate(() => window.__giraffe!.getState().inventory.foods)).toContain('banana');
  expect(await page.evaluate(() => window.__giraffe!.getState().inventory.clothes)).toEqual(
    expect.arrayContaining(['dress.dots.mommy', 'dress.dots.baby']),
  );
  await openPresent(page);
  expect(await page.evaluate(() => window.__giraffe!.getState().inventory.foods)).toEqual(['leaves', 'apple', 'carrot', 'banana', 'watermelon']);
  await page.evaluate(() => window.__giraffe!.flushSave());
  await page.reload();
  await page.waitForFunction(() => window.__giraffe?.rewardsStatus() != null && window.__giraffe.renameButtonPoint() != null);
  expect(await status(page)).toMatchObject({ pending: false, unlocked: 3, phase: 'idle' });
  expect(await page.evaluate(() => window.__giraffe!.getState().inventory.foods)).toEqual(['leaves', 'apple', 'carrot', 'banana', 'watermelon']);
});
