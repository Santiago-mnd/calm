import { expect, test, type Page } from '@playwright/test';
import { webglArgs } from '../../scripts/browser.ts';
import { canvasShown, counters, installCounters, openLive, pixelDiff, scrollAndSettle, untilQuiet } from './support';

test.use({
  viewport: { width: 1440, height: 900 },
  hasTouch: true,
  reducedMotion: 'reduce',
  launchOptions: { channel: 'chromium', args: webglArgs, ignoreDefaultArgs: ['--disable-back-forward-cache'] },
});

async function trackPageshow(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.assign(window, { __pageshows: [] as boolean[] });
    window.addEventListener('pageshow', (event) => {
      (window as unknown as { __pageshows: boolean[] }).__pageshows.push(event.persisted);
    });
  });
}

function pageshows(page: Page): Promise<boolean[]> {
  return page.evaluate(() => [...(window as unknown as { __pageshows: boolean[] }).__pageshows]);
}

async function explainBfcache(page: Page): Promise<string[]> {
  const client = await page.context().newCDPSession(page);
  await client.send('Page.enable');
  const reasons: string[] = [];
  client.on('Page.backForwardCacheNotUsed', (event) => {
    for (const frame of event.notRestoredExplanations ?? []) reasons.push(frame.reason);
  });
  return reasons;
}

async function midTramo(page: Page): Promise<{ scrolled: number; reference: Buffer }> {
  await openLive(page);
  await canvasShown(page);
  await untilQuiet(page);
  await scrollAndSettle(page, 0.5);
  const scrolled = await page.evaluate(() => window.scrollY);
  expect(scrolled).toBeGreaterThan(0);
  return { scrolled, reference: await page.screenshot({ type: 'png' }) };
}

async function leaveAndGoBack(page: Page): Promise<void> {
  await page.goto('/en/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.goBack({ waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('lang', 'es-MX');
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
  await canvasShown(page);
}

async function expectSameQuietScene(page: Page, scrolled: number, reference: Buffer): Promise<void> {
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  await untilQuiet(page);
  expect(await pixelDiff(await page.screenshot({ type: 'png' }), reference)).toEqual({ changed: 0, max: 0 });

  const settled = await counters(page);
  await page.waitForTimeout(2500);
  const idle = await counters(page);
  expect(idle.draws).toBe(settled.draws);
  expect(idle.rafRequests).toBe(settled.rafRequests);

  const before = await counters(page);
  const { draws } = await scrollAndSettle(page, 0.8);
  const after = await counters(page);
  expect(draws).toBe(1);
  expect(after.rafRequests - before.rafRequests).toBe(1);
  await page.waitForTimeout(1500);
  expect((await counters(page)).rafRequests).toBe(after.rafRequests);
}

test('Atrás a mitad del tramo restaura la página desde bfcache: mismo progreso, escena viva, quieta y con un solo bucle', async ({ page }) => {
  test.setTimeout(300_000);
  await installCounters(page);
  await trackPageshow(page);
  const reasons = await explainBfcache(page);
  const { scrolled, reference } = await midTramo(page);

  await leaveAndGoBack(page);

  const shows = await pageshows(page);
  console.log(`bfcache: pageshow persisted = ${JSON.stringify(shows)}; motivos: ${reasons.join(', ') || 'sin motivo informado'}`);
  expect(shows.at(-1), `bfcache no restauró la página (${reasons.join(', ') || 'sin motivo informado'})`).toBe(true);
  await expectSameQuietScene(page, scrolled, reference);
});

test('recargar a mitad del tramo deja la escena viva, quieta y en el mismo progreso', async ({ page }) => {
  test.setTimeout(300_000);
  await installCounters(page);
  await trackPageshow(page);
  const { scrolled, reference } = await midTramo(page);

  await page.reload({ waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
  await canvasShown(page);

  expect((await pageshows(page)).every((persisted) => !persisted)).toBe(true);
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 20_000 }).toBe(scrolled);
  await expectSameQuietScene(page, scrolled, reference);
});
