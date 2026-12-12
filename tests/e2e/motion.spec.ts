import { expect, test, type Page } from '@playwright/test';
import { counters, drops, installCounters, openLive, watchDrops } from './support';

test.use({ viewport: { width: 1440, height: 900 }, hasTouch: true });

const pause = (page: Page) => page.getByRole('button', { name: 'Pausa' });

async function settle(page: Page): Promise<void> {
  await page.waitForTimeout(3500);
}

test('la pausa congela la pintura, no suelta gotas y se reanuda con el mismo botón', async ({ page }) => {
  await installCounters(page);
  await openLive(page);
  await watchDrops(page);
  await settle(page);
  await expect(pause(page)).toHaveAttribute('aria-pressed', 'false');
  await pause(page).click();
  await expect(pause(page)).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(3500);
  const frozen = await counters(page);
  const seen = (await drops(page)).length;
  await page.touchscreen.tap(500, 300);
  await page.mouse.move(800, 300);
  await page.mouse.move(900, 340, { steps: 6 });
  await page.waitForTimeout(1500);
  const after = await counters(page);
  expect(after.draws).toBe(frozen.draws);
  expect(after.rafRequests).toBe(frozen.rafRequests);
  expect(await drops(page)).toHaveLength(seen);

  await pause(page).click();
  await expect(pause(page)).toHaveAttribute('aria-pressed', 'false');
  await page.touchscreen.tap(500, 300);
  await expect.poll(async () => (await counters(page)).draws, { timeout: 15_000 }).toBeGreaterThan(after.draws);
  expect((await drops(page)).length).toBeGreaterThan(seen);
});

test('pausar a media gota detiene el anillo y reanudar lo continúa', async ({ page }) => {
  await installCounters(page);
  await openLive(page);
  await watchDrops(page);
  await settle(page);
  await page.touchscreen.tap(700, 300);
  await expect
    .poll(async () => (await drops(page)).some((drop) => Math.abs(drop.x - 700 / 1440) < 0.01))
    .toBe(true);
  await pause(page).click();
  await expect(pause(page)).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(400);
  const frozen = await counters(page);
  await page.waitForTimeout(3500);
  expect((await counters(page)).draws).toBe(frozen.draws);
  await pause(page).click();
  await expect.poll(async () => (await counters(page)).draws, { timeout: 15_000 }).toBeGreaterThan(frozen.draws);
  const resumed = await counters(page);
  await page.waitForTimeout(6000);
  const rest = await counters(page);
  expect(rest.draws).toBeGreaterThan(resumed.draws);
});

test.describe('movimiento reducido', () => {
  test.use({ reducedMotion: 'reduce' });

  test('la escena queda viva y quieta, Pausa sigue sin presionar y no cae ninguna gota sola', async ({ page }) => {
    await installCounters(page);
    await openLive(page);
    await watchDrops(page);
    await settle(page);
    await expect(pause(page)).toHaveAttribute('aria-pressed', 'false');
    const before = await counters(page);
    await page.waitForTimeout(3000);
    const after = await counters(page);
    expect(after.draws).toBe(before.draws);
    expect(after.rafRequests).toBe(before.rafRequests);
    expect(await drops(page)).toHaveLength(0);
  });

  test('un toque deja un anillo fijo que se sostiene y se apaga, y emite la gota', async ({ page }) => {
    await installCounters(page);
    await openLive(page);
    await watchDrops(page);
    await settle(page);
    const before = await counters(page);
    await page.touchscreen.tap(700, 300);
    await expect.poll(async () => (await counters(page)).draws, { timeout: 15_000 }).toBeGreaterThan(before.draws);
    const seen = await drops(page);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.x).toBeCloseTo(700 / 1440, 2);
    await page.waitForTimeout(5000);
    const settled = await counters(page);
    await page.waitForTimeout(2000);
    const end = await counters(page);
    expect(end.draws).toBe(settled.draws);
    expect(end.rafRequests).toBe(settled.rafRequests);
    expect(settled.draws - before.draws).toBeLessThan(400);
  });

  test('el cursor deja anillos fijos, no gotas que se expanden, y la pintura vuelve a quedar quieta', async ({ page }) => {
    await installCounters(page);
    await openLive(page);
    await watchDrops(page);
    await settle(page);
    await page.mouse.move(300, 200);
    await page.mouse.move(900, 500, { steps: 12 });
    await expect.poll(async () => (await drops(page)).length).toBeGreaterThan(0);
    await page.waitForTimeout(6000);
    const settled = await counters(page);
    await page.waitForTimeout(2000);
    const end = await counters(page);
    expect(end.draws).toBe(settled.draws);
    expect(end.rafRequests).toBe(settled.rafRequests);
  });
});
