import { expect, test, type Page } from '@playwright/test';
import {
  canvasShown,
  counters,
  drops,
  installCounters,
  openLive,
  pixelDiff,
  scrollAndSettle,
  untilQuiet,
  watchDrops,
} from './support';

test.use({ viewport: { width: 1440, height: 900 }, hasTouch: true, reducedMotion: 'reduce' });

const scene = (page: Page) => page.locator('html');

function loseContext(page: Page): Promise<void> {
  return page.evaluate(() => {
    const canvas = document.querySelector('[data-stage] canvas') as HTMLCanvasElement;
    const gl = canvas.getContext('webgl2') as WebGL2RenderingContext;
    const extension = gl.getExtension('WEBGL_lose_context');
    Object.assign(window, { __loseContext: extension });
    extension?.loseContext();
  });
}

function restoreContext(page: Page): Promise<void> {
  return page.evaluate(() => {
    (window as unknown as { __loseContext: WEBGL_lose_context | null }).__loseContext?.restoreContext();
  });
}

test('perder el contexto a mitad del tramo se recupera en la pintura que marca el scroll, con un solo bucle', async ({ page }) => {
  test.setTimeout(420_000);
  await installCounters(page);
  await openLive(page);
  await canvasShown(page);
  await untilQuiet(page);

  await scrollAndSettle(page, 0.85);
  const reference85 = await page.screenshot({ type: 'png' });
  await scrollAndSettle(page, 0.5);
  const reference50 = await page.screenshot({ type: 'png' });
  expect((await pixelDiff(reference50, reference85)).changed).toBeGreaterThan(5_000);

  await loseContext(page);
  await expect(scene(page)).toHaveAttribute('data-scene', 'pending');
  const lost = await counters(page);
  await page.evaluate(() => window.scrollTo({ top: Math.round(0.85 * (document.documentElement.scrollHeight - window.innerHeight)), behavior: 'instant' }));
  await page.waitForTimeout(800);
  expect((await counters(page)).draws).toBe(lost.draws);

  await restoreContext(page);
  await expect(scene(page)).toHaveAttribute('data-scene', 'live', { timeout: 120_000 });
  await canvasShown(page);
  await untilQuiet(page);
  const recovered = await page.screenshot({ type: 'png' });
  expect(await pixelDiff(recovered, reference85)).toEqual({ changed: 0, max: 0 });

  const afterRestore = await counters(page);
  await page.waitForTimeout(2500);
  expect((await counters(page)).draws).toBe(afterRestore.draws);
  expect((await counters(page)).rafRequests).toBe(afterRestore.rafRequests);

  const { draws } = await scrollAndSettle(page, 0.5);
  expect(draws).toBe(1);
  expect(await pixelDiff(await page.screenshot({ type: 'png' }), reference50)).toEqual({ changed: 0, max: 0 });
  await expect(scene(page)).toHaveAttribute('data-scene', 'live');
});

test('con el contexto perdido los toques no crean gotas y al volver la imagen es la misma, con la entrada rearmada', async ({ page }) => {
  test.setTimeout(420_000);
  await installCounters(page);
  await openLive(page);
  await canvasShown(page);
  await watchDrops(page);
  await untilQuiet(page);

  await scrollAndSettle(page, 0.6);
  const reference = await page.screenshot({ type: 'png' });

  await loseContext(page);
  await expect(scene(page)).toHaveAttribute('data-scene', 'pending');
  const lost = await counters(page);
  await page.touchscreen.tap(700, 320);
  await page.touchscreen.tap(900, 520);
  await page.waitForTimeout(800);
  expect(await drops(page)).toEqual([]);
  expect((await counters(page)).draws).toBe(lost.draws);

  await restoreContext(page);
  await expect(scene(page)).toHaveAttribute('data-scene', 'live', { timeout: 120_000 });
  await canvasShown(page);
  await untilQuiet(page);
  expect(await drops(page)).toEqual([]);
  expect(await pixelDiff(await page.screenshot({ type: 'png' }), reference)).toEqual({ changed: 0, max: 0 });

  const quiet = await counters(page);
  await page.touchscreen.tap(700, 320);
  await expect.poll(async () => (await drops(page)).length).toBe(1);
  await expect.poll(async () => (await counters(page)).draws, { timeout: 20_000 }).toBeGreaterThan(quiet.draws);
});
