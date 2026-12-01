import { expect, test, type Page } from '@playwright/test';

type Pt = { x: number; y: number };

async function drag(page: Page, from: Pt, to: Pt): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
}

async function nameBoth(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__giraffe?.isNamePickerOpen() === true);
  const rose = await page.evaluate(() => window.__giraffe!.nameTilePoint('mommy', 1)!);
  await page.mouse.click(rose.x, rose.y);
  await page.locator('input[data-giraffe="baby"]').fill('Dot');
  const confirm = await page.evaluate(() => window.__giraffe!.nameConfirmPoint()!);
  await page.mouse.click(confirm.x, confirm.y);
  await expect.poll(() => page.evaluate(() => window.__giraffe!.isNamePickerOpen())).toBe(false);
}

const status = (page: Page) => page.evaluate(() => window.__giraffe!.bedtimeStatus());
const needs = (page: Page, id: 'mommy' | 'baby') => page.evaluate((i) => window.__giraffe!.getState().giraffes[i].needs, id);

async function tapSwitch(page: Page): Promise<void> {
  const p = await page.evaluate(() => window.__giraffe!.bedtimeSwitchPoint());
  expect(p).not.toBeNull();
  await page.mouse.click(p!.x, p!.y);
}

test('M4: sleepy mommy in the barn → switch off → night (taps do nothing) → reload → dawn clears sleepy', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('./');
  await nameBoth(page);

  await page.evaluate(() => {
    const h = window.__giraffe!;
    h.forceNeed('mommy', 'sleepy');
    h.forceNeed('baby', 'sleepy');
  });
  // The start view is between mommy and the cart, not at the barn: no switch.
  await expect.poll(() => status(page)).toMatchObject({ state: null, view: { night: false, switchVisible: false } });

  // Mommy goes to the barn; baby stays outside. At the barn the switch shows (and pulses).
  await page.evaluate(() => {
    const h = window.__giraffe!;
    const barn = h.placeStation('barn');
    h.placeGiraffe('mommy', barn.x, barn.y);
    h.centerCameraOn(barn.x);
  });
  await expect.poll(() => page.evaluate(() => window.__giraffe!.bedtimeSwitchPoint())).not.toBeNull();

  // Lights off: the night starts with mommy asleep; it gets dark, stars come out, eyes close.
  await tapSwitch(page);
  await expect.poll(async () => (await status(page)).state?.sleepers).toEqual(['mommy']);
  await expect
    .poll(async () => (await status(page)).view, { timeout: 10_000 })
    .toMatchObject({ night: true, sky: 1, switchVisible: true, eyesClosed: { mommy: true, baby: false } });
  expect((await status(page)).view!.dim).toBeGreaterThan(0.5);

  // A tap (or drag) during the night does nothing: mommy stays put, the camera doesn't pan.
  const before = await page.evaluate(() => ({ g: window.__giraffe!.giraffe('mommy'), scroll: window.__giraffe!.cameraScrollX() }));
  const grab = await page.evaluate(() => window.__giraffe!.giraffeGrabPoint('mommy')!);
  await drag(page, grab, { x: grab.x + 300, y: grab.y - 200 });
  const empty = await page.evaluate(() => window.__giraffe!.toPage({ x: 1500, y: 600 }));
  await drag(page, empty, { x: empty.x - 400, y: empty.y });
  expect(await page.evaluate(() => ({ g: window.__giraffe!.giraffe('mommy'), scroll: window.__giraffe!.cameraScrollX() }))).toEqual(before);

  // The mute button still works at night.
  const mute = await page.evaluate(() => window.__giraffe!.muteButtonPoint()!);
  await page.mouse.click(mute.x, mute.y);
  await expect.poll(() => page.evaluate(() => window.__giraffe!.getState().settings.muted)).toBe(true);
  await page.mouse.click(mute.x, mute.y);
  await expect.poll(() => page.evaluate(() => window.__giraffe!.getState().settings.muted)).toBe(false);

  // Reload mid-night: still night, dark straight away, mommy still asleep.
  await page.evaluate(() => window.__giraffe!.flushSave());
  await page.reload();
  await page.waitForFunction(() => window.__giraffe?.bedtimeStatus().view != null && window.__giraffe.renameButtonPoint() != null);
  const reloaded = await status(page);
  expect(reloaded.state?.sleepers).toEqual(['mommy']);
  expect(reloaded.view).toMatchObject({ night: true, eyesClosed: { mommy: true, baby: false } });
  expect(reloaded.view!.dim).toBeGreaterThan(0.5);
  expect(await needs(page, 'mommy')).toMatchObject({ active: 'sleepy' });

  // Dawn (fast-forwarded): the lights come back, mommy wakes rested; baby (outside) is still sleepy.
  await page.evaluate(() => window.__giraffe!.fastForwardNight());
  expect((await status(page)).state).toBeNull();
  expect(await needs(page, 'mommy')).toMatchObject({ active: null, lastResolved: 'sleepy' });
  expect((await needs(page, 'baby')).active).toBe('sleepy');
  await expect
    .poll(async () => (await status(page)).view, { timeout: 10_000 })
    .toMatchObject({ night: false, dim: 0, sky: 0, eyesClosed: { mommy: false, baby: false } });

  // Second night, ended early by the switch: baby joins mommy in the barn this time.
  await page.evaluate(() => {
    const h = window.__giraffe!;
    const barn = h.placeStation('barn');
    h.placeGiraffe('baby', barn.x - 180, barn.y + 40);
  });
  await tapSwitch(page);
  await expect.poll(async () => (await status(page)).state?.sleepers).toEqual(['mommy', 'baby']);
  await expect.poll(async () => (await status(page)).view?.eyesClosed, { timeout: 10_000 }).toEqual({ mommy: true, baby: true });
  await page.waitForTimeout(1_700); // a double tap can't undo the night (NIGHT_MIN_MS)
  await tapSwitch(page);
  await expect.poll(async () => (await status(page)).state).toBeNull();
  expect(await needs(page, 'baby')).toMatchObject({ active: null, lastResolved: 'sleepy' });
  await expect.poll(async () => (await status(page)).view, { timeout: 10_000 }).toMatchObject({ night: false, dim: 0 });

  // Away from the barn the switch hides again.
  await page.evaluate(() => window.__giraffe!.centerCameraOn(window.__giraffe!.placeStation('pond').x));
  await expect.poll(() => page.evaluate(() => window.__giraffe!.bedtimeSwitchPoint())).toBeNull();
});
