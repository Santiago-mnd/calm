import { expect, test, type Page } from '@playwright/test';
import { canvasShown, counters, drops, installCounters, openLive, pixelDiff, scrollAndSettle, untilQuiet, watchDrops } from './support';

test.use({ viewport: { width: 1440, height: 900 }, hasTouch: true });

const pause = (page: Page) => page.getByRole('button', { name: 'Pausa' });

async function oneFramePerChange(page: Page): Promise<Record<string, Buffer>> {
  await untilQuiet(page);
  const shots: Record<string, Buffer> = {};
  const route: ReadonlyArray<readonly [string, number]> = [
    ['25-ida', 0.25],
    ['60-ida', 0.6],
    ['final', 1],
    ['60-vuelta', 0.6],
    ['25-vuelta', 0.25],
    ['arriba', 0],
  ];
  for (const [name, progress] of route) {
    const { draws } = await scrollAndSettle(page, progress);
    expect(draws, `un solo cuadro al llegar a ${name}`).toBe(1);
    shots[name] = await page.screenshot({ type: 'png' });
  }
  const settled = await counters(page);
  await page.waitForTimeout(2500);
  const rest = await counters(page);
  expect(rest.draws).toBe(settled.draws);
  expect(rest.rafRequests).toBe(settled.rafRequests);
  return shots;
}

async function expectReversible(shots: Record<string, Buffer>): Promise<void> {
  const need = (name: string): Buffer => {
    const shot = shots[name];
    if (!shot) throw new Error(`falta la captura ${name}`);
    return shot;
  };
  expect(await pixelDiff(need('25-ida'), need('25-vuelta'))).toEqual({ changed: 0, max: 0 });
  expect(await pixelDiff(need('60-ida'), need('60-vuelta'))).toEqual({ changed: 0, max: 0 });
  expect((await pixelDiff(need('25-ida'), need('60-ida'))).changed).toBeGreaterThan(5_000);
  expect((await pixelDiff(need('60-ida'), need('final'))).changed).toBeGreaterThan(5_000);
}

test('en pausa el scroll sigue cambiando la pintura, con un cuadro por cambio y 0 rAF en reposo', async ({ page }) => {
  test.setTimeout(240_000);
  await installCounters(page);
  await openLive(page);
  await canvasShown(page);
  await pause(page).click();
  await expect(pause(page)).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.move(0, 0);
  const shots = await oneFramePerChange(page);
  await expectReversible(shots);
});

test.describe('movimiento reducido', () => {
  test.use({ reducedMotion: 'reduce' });

  test('el scroll cambia la pintura con un cuadro por cambio, sin gotas solas y con 0 rAF en reposo', async ({ page }) => {
    test.setTimeout(240_000);
    await installCounters(page);
    await openLive(page);
    await canvasShown(page);
    await watchDrops(page);
    await expect(pause(page)).toHaveAttribute('aria-pressed', 'false');
    const shots = await oneFramePerChange(page);
    await expectReversible(shots);
    expect(await drops(page)).toHaveLength(0);
  });

  test('saltar con el teclado al final y volver al principio deja la misma pintura', async ({ page }) => {
    test.setTimeout(240_000);
    await installCounters(page);
    await openLive(page);
    await canvasShown(page);
    await untilQuiet(page);
    const first = await page.screenshot({ type: 'png' });

    const before = (await counters(page)).draws;
    await page.keyboard.press('End');
    await expect.poll(async () => (await counters(page)).draws, { timeout: 20_000 }).toBeGreaterThan(before);
    await untilQuiet(page);
    const reachedEnd = await page.evaluate(() => ({ y: window.scrollY, max: document.documentElement.scrollHeight - window.innerHeight }));
    expect(reachedEnd.y).toBe(reachedEnd.max);
    const end = await page.screenshot({ type: 'png' });
    expect((await pixelDiff(first, end)).changed).toBeGreaterThan(5_000);

    const beforeHome = (await counters(page)).draws;
    await page.keyboard.press('Home');
    await expect.poll(async () => (await counters(page)).draws, { timeout: 20_000 }).toBeGreaterThan(beforeHome);
    await untilQuiet(page);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    const home = await page.screenshot({ type: 'png' });
    expect(await pixelDiff(first, home)).toEqual({ changed: 0, max: 0 });
  });

  test('deslizar con scroll real hace scroll y no deja gota, y un toque deliberado después sí', async ({ page }) => {
    test.setTimeout(240_000);
    await installCounters(page);
    await openLive(page);
    await canvasShown(page);
    await watchDrops(page);
    await untilQuiet(page);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    const client = await page.context().newCDPSession(page);
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 700, y: 700 }] });
    for (let step = 1; step <= 14; step += 1) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 700, y: 700 - step * 36 }] });
      await page.waitForTimeout(16);
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 10_000 }).toBeGreaterThan(100);
    await page.waitForTimeout(800);
    await untilQuiet(page);
    expect(await drops(page)).toHaveLength(0);

    await page.touchscreen.tap(600, 500);
    const seen = await drops(page);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.x).toBeCloseTo(600 / 1440, 2);
  });
});
