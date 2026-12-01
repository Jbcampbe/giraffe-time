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
