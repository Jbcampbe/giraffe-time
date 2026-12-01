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

const status = (page: Page) => page.evaluate(() => window.__giraffe!.doctorStatus('baby')!);
const baby = (page: Page) => page.evaluate(() => window.__giraffe!.getState().giraffes.baby);

test('M6: hurt baby at the doctor → mommy kiss → wash → reload → ointment → bandage → it fades', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('./');
  await nameBoth(page);

  // A boo-boo on the baby's knee: a soft mark and the "ouch" (bandage) bubble.
  await page.evaluate(() => window.__giraffe!.forceBooBoo('baby', 'frontLeg'));
  expect((await baby(page)).doctor.booboo).toMatchObject({ spot: 'frontLeg', step: 'wash' });
  await expect
    .poll(() => page.evaluate(() => window.__giraffe!.giraffeLook('baby')))
    .toMatchObject({ need: 'hurt', bubbleIcon: 'icon.need.hurt', mood: 'sad' });
  expect(await status(page)).toMatchObject({ atDoctor: false, step: null, mark: { spot: 'frontLeg', step: 'wash' } });

  // Both go to the doctor house; mommy walks over and kisses the baby first.
  await page.evaluate(() => {
    const h = window.__giraffe!;
    const doc = h.placeStation('doctor');
    h.placeGiraffe('baby', doc.x + 60, doc.y + 40);
    h.placeGiraffe('mommy', doc.x - 220, doc.y - 30);
    h.centerCameraOn(doc.x - 200);
  });
  await expect.poll(() => status(page), { timeout: 10_000 }).toMatchObject({ atDoctor: true, kissed: true, step: 'wash' });

  // 1. Wash: pick the brush out of the warm water and rub it back and forth over the mark.
  const brush = await page.evaluate(() => window.__giraffe!.doctorToolPoint('brush')!);
  await page.mouse.move(brush.x, brush.y);
  await page.mouse.down();
  for (let i = 0; i < 40; i++) {
    const mark = await page.evaluate(() => window.__giraffe!.booBooPoint('baby')!);
    await page.mouse.move(mark.x + (i % 2 === 0 ? -25 : 25), mark.y, { steps: 3 });
    if (i % 4 === 3 && (await status(page)).step !== 'wash') break;
  }
  await page.mouse.up();
  expect((await baby(page)).doctor.booboo).toMatchObject({ step: 'ointment' });
  await expect.poll(() => status(page)).toMatchObject({ step: 'ointment', mark: { step: 'ointment' } });
  expect((await baby(page)).needs.active).toBe('hurt');

  // A reload mid-treatment keeps the washed boo-boo (and doesn't need another kiss).
  await page.evaluate(() => window.__giraffe!.flushSave());
  await page.reload();
  await page.waitForFunction(() => window.__giraffe?.doctorStatus('baby') != null && window.__giraffe.renameButtonPoint() != null);
  await page.evaluate(() => window.__giraffe!.centerCameraOn(window.__giraffe!.placeStation('doctor').x - 200));
  await expect.poll(() => status(page)).toMatchObject({ atDoctor: true, step: 'ointment', mark: { spot: 'frontLeg', step: 'ointment' } });

  // 2. Ointment: drag the bottle onto the mark (squeeze, squirt).
  const bottle = await page.evaluate(() => window.__giraffe!.doctorToolPoint('ointment')!);
  const mark = await page.evaluate(() => window.__giraffe!.booBooPoint('baby')!);
  await drag(page, bottle, mark);
  await expect.poll(async () => (await baby(page)).doctor.booboo?.step).toBe('bandage');
  await expect.poll(() => status(page)).toMatchObject({ step: 'bandage', mark: { step: 'bandage' } });

  // 3. Bandage: drag it onto the mark. The boo-boo is gone and "hurt" is met.
  const bandage = await page.evaluate(() => window.__giraffe!.doctorToolPoint('bandage')!);
  const mark2 = await page.evaluate(() => window.__giraffe!.booBooPoint('baby')!);
  await drag(page, bandage, mark2);
  await expect.poll(async () => (await baby(page)).doctor.booboo).toBeNull();
  const done = await baby(page);
  expect(done.doctor.bandage).toMatchObject({ spot: 'frontLeg' });
  expect(done.needs).toMatchObject({ active: null, lastResolved: 'hurt' });
  await expect.poll(() => status(page)).toMatchObject({ mark: null, bandage: 'frontLeg', step: null });

  // The bandage survives a reload, then comes off after a while.
  await page.evaluate(() => window.__giraffe!.flushSave());
  await page.reload();
  await page.waitForFunction(() => window.__giraffe?.doctorStatus('baby') != null && window.__giraffe.renameButtonPoint() != null);
  expect(await status(page)).toMatchObject({ bandage: 'frontLeg', mark: null });
  await page.evaluate(() => window.__giraffe!.fastForwardBandage('baby'));
  expect((await baby(page)).doctor.bandage).toBeNull();
  await expect.poll(() => status(page)).toMatchObject({ bandage: null });
});
