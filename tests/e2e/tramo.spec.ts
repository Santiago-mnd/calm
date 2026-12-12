import { expect, test, type Page } from '@playwright/test';
import {
  canvasShown,
  drops,
  openFrozen,
  openLive,
  pixelDiff,
  runFrames,
  scrollToProgress,
  tramoTravel,
  watchDrops,
} from './support';

test.use({ viewport: { width: 1440, height: 900 }, hasTouch: true });

async function frozenFrame(page: Page, progress: number): Promise<{ y: number; png: Buffer }> {
  const { y } = await scrollToProgress(page, progress);
  await runFrames(page, 4, 16);
  await page.waitForTimeout(300);
  return { y, png: await page.screenshot({ type: 'png' }) };
}

for (const path of ['/', '/en/']) {
  test(`el tramo tiene scroll nativo en ${path} y el lienzo se queda fijo`, async ({ page }) => {
    await openLive(page, path);
    await canvasShown(page);
    const layout = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
      behavior: getComputedStyle(document.documentElement).scrollBehavior,
      canvas: document.querySelector('[data-stage] canvas')!.getBoundingClientRect().toJSON(),
    }));
    expect(layout.behavior).toBe('auto');
    expect(layout.scrollHeight).toBeGreaterThanOrEqual(layout.innerHeight * 2.4);
    expect(layout.scrollHeight).toBeLessThanOrEqual(layout.innerHeight * 2.6);
    expect(await tramoTravel(page)).toBeCloseTo(layout.innerHeight * 1.5, 0);

    await scrollToProgress(page, 1);
    await page.waitForTimeout(500);
    const end = await page.evaluate(() => ({
      y: window.scrollY,
      max: document.documentElement.scrollHeight - window.innerHeight,
      canvas: document.querySelector('[data-stage] canvas')!.getBoundingClientRect().toJSON(),
    }));
    expect(end.y).toBe(end.max);
    expect(end.canvas.top).toBe(layout.canvas.top);
    expect(end.canvas.height).toBe(layout.canvas.height);
    await expect(page.locator('html')).toHaveAttribute('data-scene', 'live');
    await expect(page.getByRole('button', { name: /Sonido|Sound/ })).toBeVisible();
  });
}

test.describe('sin JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  for (const [path, heading] of [
    ['/', 'II. Tierra mojada'],
    ['/en/', 'II. Wet ground'],
  ] as const) {
    test(`en ${path} no hay recorrido: queda una pantalla con el póster y la descripción`, async ({ page }) => {
      await page.goto(path);
      const section = await page.locator('[data-tramo]').boundingBox();
      expect(section?.height).toBeCloseTo(900, 0);
      await expect(page.getByRole('heading', { level: 2, name: heading })).toBeVisible();
      await expect(page.locator('[data-tramo] img')).toBeVisible();
      await expect(page.locator('[data-tramo] p')).toBeVisible();
    });
  }
});

test.describe('sin WebGL', () => {
  test('el recorrido se acorta a una pantalla y se ven el póster y la descripción', async ({ page }) => {
    await page.addInitScript(() => {
      Reflect.deleteProperty(window, 'WebGL2RenderingContext');
    });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-scene', 'static');
    const layout = await page.evaluate(() => ({
      scrollHeight: document.documentElement.scrollHeight,
      innerHeight: window.innerHeight,
    }));
    expect(layout.scrollHeight).toBeLessThanOrEqual(layout.innerHeight);
    await expect(page.getByRole('heading', { level: 2, name: 'II. Tierra mojada' })).toBeVisible();
    await expect(page.locator('[data-tramo] img')).toBeVisible();
  });
});

test('con el reloj fijo, arriba, mitad, final y arriba otra vez dan los mismos píxeles al volver', async ({ page }) => {
  test.setTimeout(300_000);
  await openFrozen(page);
  await watchDrops(page);
  await canvasShown(page);

  const top = await frozenFrame(page, 0);
  const middle = await frozenFrame(page, 0.5);
  const end = await frozenFrame(page, 1);
  const back = await frozenFrame(page, 0.5);
  const again = await frozenFrame(page, 0);

  expect(top.y).toBe(0);
  expect(again.y).toBe(0);
  expect(back.y).toBe(middle.y);
  expect(await drops(page)).toHaveLength(0);

  const roundTrip = await pixelDiff(top.png, again.png);
  expect(roundTrip).toEqual({ changed: 0, max: 0 });
  const middlePair = await pixelDiff(middle.png, back.png);
  expect(middlePair).toEqual({ changed: 0, max: 0 });

  const toMiddle = await pixelDiff(top.png, middle.png);
  const toEnd = await pixelDiff(top.png, end.png);
  const middleToEnd = await pixelDiff(middle.png, end.png);
  expect(toMiddle.changed).toBeGreaterThan(5_000);
  expect(toEnd.changed).toBeGreaterThan(toMiddle.changed);
  expect(middleToEnd.changed).toBeGreaterThan(5_000);
  console.log(JSON.stringify({ roundTrip, middlePair, toMiddle, toEnd, middleToEnd }));
});

test.describe('en el teléfono, en vertical', () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

  test('arriba, mitad, final y arriba otra vez dan los mismos píxeles al volver', async ({ page }) => {
    test.setTimeout(300_000);
    await openFrozen(page);
    await watchDrops(page);
    await canvasShown(page);

    const top = await frozenFrame(page, 0);
    const middle = await frozenFrame(page, 0.5);
    const end = await frozenFrame(page, 1);
    const back = await frozenFrame(page, 0.5);
    const again = await frozenFrame(page, 0);

    expect(await drops(page)).toHaveLength(0);
    expect(await pixelDiff(top.png, again.png)).toEqual({ changed: 0, max: 0 });
    expect(await pixelDiff(middle.png, back.png)).toEqual({ changed: 0, max: 0 });
    expect((await pixelDiff(top.png, middle.png)).changed).toBeGreaterThan(5_000);
    expect((await pixelDiff(top.png, end.png)).changed).toBeGreaterThan(5_000);
  });
});
