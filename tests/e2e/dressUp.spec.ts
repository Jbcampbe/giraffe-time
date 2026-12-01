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

const outfit = (page: Page, id: 'mommy' | 'baby') => page.evaluate((gid) => window.__giraffe!.getState().giraffes[gid].outfit, id);
const rack = (page: Page, id: 'mommy' | 'baby') => page.evaluate((gid) => window.__giraffe!.dressUpStatus()!.racks[gid], id);

test('M7: dress-up shed: take off, wrong size refused, dress up, swap, reload keeps the outfit', async ({ page }) => {
  test.setTimeout(90_000);
  await nameBoth(page);

  // Both giraffes go to the shed.
  await page.evaluate(() => {
    const h = window.__giraffe!;
    const shed = h.placeStation('shed');
    h.placeGiraffe('mommy', shed.x, 930);
    h.placeGiraffe('baby', shed.x + 380, 1010);
    h.centerCameraOn(shed.x);
  });
  await expect.poll(() => page.evaluate(() => window.__giraffe!.dressUpStatus())).toMatchObject({
    atShed: { mommy: true, baby: true },
    racks: { mommy: [], baby: [] }, // a fresh save: everything is worn
    hinting: true,
  });

  // Take mommy's bow off onto her rack.
  const bow = await page.evaluate(() => window.__giraffe!.dressUpWornPoint('mommy', 'bow')!);
  const mommyRack = await page.evaluate(() => window.__giraffe!.rackPoint('mommy')!);
  await drag(page, bow, mommyRack);
  await expect.poll(() => outfit(page, 'mommy')).toEqual({ hat: 'hat.sun.mommy' });
  await expect.poll(() => rack(page, 'mommy')).toEqual(['bow.pink.mommy']);

  // Mommy's bow doesn't fit the baby: refused, it snaps back to the rack.
  const bowOnRack = await page.evaluate(() => window.__giraffe!.rackItemPoint('bow.pink.mommy')!);
  const baby = await page.evaluate(() => window.__giraffe!.giraffeGrabPoint('baby')!);
  await drag(page, bowOnRack, baby);
  await page.waitForTimeout(500);
  expect(await outfit(page, 'baby')).toEqual({ hat: 'hat.sun.baby', bow: 'bow.pink.baby' });
  expect(await outfit(page, 'mommy')).toEqual({ hat: 'hat.sun.mommy' });
  expect(await rack(page, 'mommy')).toEqual(['bow.pink.mommy']);

  // The baby's rack refuses mommy's hat too: it stays on her.
  const hat = await page.evaluate(() => window.__giraffe!.dressUpWornPoint('mommy', 'hat')!);
  const babyRack = await page.evaluate(() => window.__giraffe!.rackPoint('baby')!);
  await drag(page, hat, babyRack);
  await page.waitForTimeout(800);
  expect(await outfit(page, 'mommy')).toEqual({ hat: 'hat.sun.mommy' });
  await expect.poll(() => page.evaluate(() => window.__giraffe!.giraffeOutfit('mommy')!.slots.hat)).toBe('clothes.hat.sun.mommy');

  // New clothes (as a present would bring): dress mommy, and swap her sun hat for the flower hat.
  await page.evaluate(() => window.__giraffe!.unlockClothes());
  await expect.poll(() => rack(page, 'mommy')).toContain('dress.dots.mommy');
  for (const item of ['dress.dots.mommy', 'hat.flower.mommy', 'necklace.beads.mommy'] as const) {
    const from = await page.evaluate((i) => window.__giraffe!.rackItemPoint(i)!, item);
    const to = await page.evaluate(() => window.__giraffe!.giraffeGrabPoint('mommy')!);
    await drag(page, from, to);
    await expect.poll(() => page.evaluate((i) => window.__giraffe!.rackItemPoint(i), item)).toBeNull();
  }
  const dressed = { dress: 'dress.dots.mommy', hat: 'hat.flower.mommy', necklace: 'necklace.beads.mommy' };
  await expect.poll(() => outfit(page, 'mommy')).toEqual(dressed);
  // The sun hat went back on its hook.
  await expect.poll(() => page.evaluate(() => window.__giraffe!.rackItemPoint('hat.sun.mommy'))).not.toBeNull();

  // Clothes stay on away from the shed.
  await page.evaluate(() => {
    const h = window.__giraffe!;
    h.placeGiraffe('mommy', h.placeStation('playground').x, 930);
  });
  expect(await page.evaluate(() => window.__giraffe!.dressUpStatus()!.atShed.mommy)).toBe(false);
  expect(await outfit(page, 'mommy')).toEqual(dressed);
  await page.evaluate(() => window.__giraffe!.flushSave());

  await page.reload();
  await page.waitForFunction(() => window.__giraffe?.dressUpStatus() != null && window.__giraffe.renameButtonPoint() != null);
  expect(await outfit(page, 'mommy')).toEqual(dressed);
  expect(await page.evaluate(() => window.__giraffe!.giraffeOutfit('mommy')!.slots)).toEqual({
    dress: 'clothes.dress.dots.mommy',
    hat: 'clothes.hat.flower.mommy',
    necklace: 'clothes.necklace.beads.mommy',
  });
  expect(await outfit(page, 'baby')).toEqual({ hat: 'hat.sun.baby', bow: 'bow.pink.baby' });
  const mommyRackAfter = await rack(page, 'mommy');
  expect(mommyRackAfter).toContain('hat.sun.mommy');
  expect(mommyRackAfter).toContain('bow.pink.mommy');
  expect(mommyRackAfter).not.toContain('dress.dots.mommy');
});
