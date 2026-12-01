import { expect, test } from '@playwright/test';

// M9: every sound is synthesized at startup (effects during Preload, the long loops in the
// background), and the day music starts once audio is unlocked by the first tap.
test('sound bank: all sounds registered, day music playing after the first tap', async ({ page }) => {
  await page.goto('./');
  await page.waitForFunction(() => window.__giraffe?.muteButtonPoint() != null);

  const booted = Date.now();
  const first = await page.evaluate(() => window.__giraffe!.soundStatus());
  console.log(`[sound] at start: ${first.registered.length} registered, pending ${first.pending.join(' ')}, effects ${first.effectsRenderMs?.toFixed(1)} ms`);
  expect(first.webAudio).toBe(true);
  // Preload renders effects within a small time budget (the first-heard ones first); anything
  // else is queued for the background worker.
  expect(first.missing.every((n) => first.pending.includes(n))).toBe(true);
  expect(first.registered).toContain('ui.tap');
  expect(first.registered).toContain('giraffe.pickup');
  expect(first.effectsRenderMs).toBeLessThan(150);
  // Day music was asked for right away (waiting for its buffer, or already playing).
  expect(first.music.name).toBe('music.day');

  // A tap anywhere unlocks audio (as iOS requires).
  const world = await page.evaluate(() => window.__giraffe!.toPage({ x: 960, y: 980 }));
  await page.mouse.click(world.x, world.y);

  await expect
    .poll(() => page.evaluate(() => window.__giraffe!.soundStatus()), { timeout: 20_000 })
    .toMatchObject({
      missing: [],
      pending: [],
      worker: true,
      contextState: 'running',
      music: { name: 'music.day', playing: true, waiting: false },
    });
  console.log(`[sound] everything rendered ${Date.now() - booted} ms after the world was up`);
});
