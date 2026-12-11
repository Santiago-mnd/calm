import { expect, test, type Page } from '@playwright/test';
import { counters, installCounters, openLive } from './support';

test.use({ viewport: { width: 1440, height: 900 }, hasTouch: true });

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

async function framesWithDrop(page: Page): Promise<{ draws: number; frames: number }> {
  const before = await counters(page);
  await page.touchscreen.tap(700 + Math.round(Math.random() * 100), 320);
  await page.waitForTimeout(1600);
  const after = await counters(page);
  return { draws: after.draws - before.draws, frames: after.frames - before.frames };
}

test('tres pérdidas de contexto seguidas dejan un solo ciclo vivo, sin texturas de más y la escena viva', async ({ page }) => {
  test.setTimeout(420_000);
  await installCounters(page);
  await openLive(page);
  await page.waitForTimeout(2500);
  const baseline = await counters(page);
  const reference = await framesWithDrop(page);
  expect(reference.draws).toBeGreaterThan(0);
  expect(reference.draws).toBeLessThanOrEqual(reference.frames + 2);
  await page.waitForTimeout(4000);

  for (let round = 1; round <= 3; round += 1) {
    await loseContext(page);
    await expect(scene(page)).toHaveAttribute('data-scene', 'pending');
    const lost = await counters(page);
    await page.waitForTimeout(700);
    expect((await counters(page)).draws).toBe(lost.draws);
    await restoreContext(page);
    await expect(scene(page)).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
    await page.waitForTimeout(1500);
  }

  const afterThree = await counters(page);
  expect(afterThree.liveTextures).toBe(baseline.liveTextures);
  expect(afterThree.textures).toBeLessThanOrEqual((baseline.textures + 1) * 4);

  await page.waitForTimeout(5000);
  const idle = await counters(page);
  await page.waitForTimeout(2000);
  expect((await counters(page)).draws).toBe(idle.draws);

  const withDrop = await framesWithDrop(page);
  expect(withDrop.draws).toBeGreaterThan(0);
  expect(withDrop.draws).toBeLessThanOrEqual(withDrop.frames + 2);
  await expect(scene(page)).toHaveAttribute('data-scene', 'live');
});

test('si el contexto no vuelve queda el póster con su descripción y el idioma sigue disponible', async ({ page }) => {
  await openLive(page);
  await loseContext(page);
  await expect(scene(page)).toHaveAttribute('data-scene', 'pending');
  await expect(page.getByRole('link', { name: 'English' })).toBeVisible();
  await expect(page.getByRole('img', { name: /Acuarela|acuarela|papel/ }).first()).toBeAttached();
});
