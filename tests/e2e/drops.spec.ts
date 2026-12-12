import { expect, test, type Page } from '@playwright/test';

interface Seen {
  x: number;
  y: number;
  intensity: number;
  timeMs: number;
}

test.use({ viewport: { width: 1440, height: 900 }, hasTouch: true });

async function openFrozen(page: Page): Promise<void> {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto('/');
  const deadline = Date.now() + 100_000;
  while ((await page.evaluate(() => document.documentElement.dataset.scene)) === 'pending') {
    if (Date.now() > deadline) throw new Error('la escena no quedó viva');
    await page.clock.runFor(32);
    await page.waitForTimeout(400);
  }
  await page.clock.runFor(32);
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const seen: Seen[] = [];
    Object.assign(window, { __drops: seen });
    document.querySelector('[data-stage]')?.addEventListener('calm:drop', (event) => seen.push((event as CustomEvent<Seen>).detail));
  });
}

function drops(page: Page): Promise<Seen[]> {
  return page.evaluate(() => [...(window as unknown as { __drops: Seen[] }).__drops]);
}

test('un toque deliberado deja caer una gota donde se toca', async ({ page }) => {
  await openFrozen(page);
  await page.touchscreen.tap(360, 300);
  const seen = await drops(page);
  expect(seen).toHaveLength(1);
  expect(seen[0]?.x).toBeCloseTo(360 / 1440, 2);
  expect(seen[0]?.y).toBeCloseTo(300 / 900, 2);
  expect(seen[0]?.intensity).toBeGreaterThan(0.5);
});

test('deslizar el dedo y soltarlo no crea gota', async ({ page }) => {
  await openFrozen(page);
  const client = await page.context().newCDPSession(page);
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 600, y: 500 }] });
  for (const y of [480, 440, 400, 360, 320]) {
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 600, y }] });
  }
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  let resting = -1;
  while ((await page.evaluate(() => window.scrollY)) !== resting) {
    resting = await page.evaluate(() => window.scrollY);
    await page.waitForTimeout(400);
  }
  expect(await drops(page)).toHaveLength(0);
  await page.clock.runFor(400);
  await page.touchscreen.tap(600, 500);
  expect(await drops(page)).toHaveLength(1);
});

test('el cursor deja gotas por donde pasa y respeta el límite de frecuencia', async ({ page }) => {
  await openFrozen(page);
  await page.mouse.move(300, 200);
  for (let step = 1; step <= 20; step += 1) await page.mouse.move(300 + step * 30, 200 + step * 5);
  expect(await drops(page)).toHaveLength(1);

  await page.clock.fastForward(400);
  await page.mouse.move(1000, 400);
  await page.mouse.move(1100, 420);
  expect(await drops(page)).toHaveLength(2);

  await page.clock.fastForward(400);
  await page.mouse.move(1010, 405);
  expect(await drops(page)).toHaveLength(2);

  await page.clock.fastForward(400);
  await page.mouse.move(700, 300);
  const seen = await drops(page);
  expect(seen).toHaveLength(3);
  const gaps = seen.slice(1).map((drop, index) => drop.timeMs - (seen[index]?.timeMs ?? 0));
  gaps.forEach((gap) => expect(gap).toBeGreaterThanOrEqual(360));
});

test('un toque sobre un control no crea gota', async ({ page }) => {
  await openFrozen(page);
  const box = await page.getByRole('button', { name: 'Sonido' }).boundingBox();
  if (!box) throw new Error('no se encontró el botón de sonido');
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  expect(await drops(page)).toHaveLength(0);
});

test('la escena deja caer gotas sola, dentro del charco', async ({ page }) => {
  await openFrozen(page);
  expect(await drops(page)).toHaveLength(0);
  await page.clock.fastForward(3600);
  await page.waitForTimeout(500);
  const seen = await drops(page);
  expect(seen).toHaveLength(1);
  expect(seen[0]?.y).toBeGreaterThan(0.6);
  expect(seen[0]?.x).toBeGreaterThan(0.2);
  expect(seen[0]?.intensity).toBeLessThan(0.7);
});
