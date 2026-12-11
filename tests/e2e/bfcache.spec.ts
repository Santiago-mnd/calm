import { expect, test } from '@playwright/test';
import { webglArgs } from '../../scripts/browser.ts';
import { counters, installCounters, openLive } from './support';

test.use({
  viewport: { width: 1440, height: 900 },
  hasTouch: true,
  launchOptions: { channel: 'chromium', args: webglArgs, ignoreDefaultArgs: ['--disable-back-forward-cache'] },
});

test('al volver con Atrás la escena sigue viva y quieta', async ({ page }) => {
  await installCounters(page);
  await page.addInitScript(() => {
    Object.assign(window, { __persisted: false });
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) Object.assign(window, { __persisted: true });
    });
  });
  const client = await page.context().newCDPSession(page);
  await client.send('Page.enable');
  const reasons: string[] = [];
  client.on('Page.backForwardCacheNotUsed', (event) => {
    for (const frame of event.notRestoredExplanations ?? []) reasons.push(frame.reason);
  });
  await openLive(page);
  await page.waitForTimeout(2500);
  await page.goto('/en/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.goBack({ waitUntil: 'commit' });
  await expect(page.locator('html')).toHaveAttribute('lang', 'es-MX');
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
  const persisted = await page.evaluate(() => (window as unknown as { __persisted: boolean }).__persisted);
  test.info().annotations.push({
    type: 'bfcache',
    description: persisted ? 'página restaurada desde bfcache' : 'sin bfcache: carga normal',
  });
  console.log(persisted ? 'bfcache: restaurada' : `bfcache: no restaurada (${reasons.join(', ') || 'sin motivo informado'})`);
  const before = await counters(page);
  await page.waitForTimeout(2500);
  expect((await counters(page)).draws).toBe(before.draws);
});
