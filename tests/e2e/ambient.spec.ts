import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import { drops, openLive, watchDrops } from './support';

test.use({ viewport: { width: 1440, height: 900 }, hasTouch: true });

const recording = '**/audio/ambient-trickle.*';
const sound = (page: Page) => page.getByRole('button', { name: 'Sonido' });
const toggle = (page: Page) => page.getByRole('button', { name: 'Ambiente' });
const panel = (page: Page) => page.locator('[data-ambient-panel]');
const live = (page: Page) => page.locator('[data-ambient-live]');
const status = (page: Page) => page.locator('[data-ambient-option="recording"] [data-ambient-status]');

async function turnOn(page: Page): Promise<void> {
  await sound(page).click();
  await expect(sound(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(sound(page)).not.toHaveAttribute('aria-busy', 'true', { timeout: 30_000 });
  await expect(toggle(page)).toBeVisible();
}

async function delayRecording(page: Page, delayMs: number): Promise<void> {
  await page.route(recording, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    await route.fallback();
  });
}

test('teclado: Escape, Enter, Tab y flechas cambian de ambiente', async ({ page }) => {
  await delayRecording(page, 1200);
  await openLive(page);
  await turnOn(page);
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');

  await page.keyboard.press('Escape');
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(panel(page)).toBeHidden();
  await expect(sound(page)).toBeFocused();

  await toggle(page).focus();
  await page.keyboard.press('Enter');
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(panel(page)).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('radio', { name: 'Generado' })).toBeFocused();

  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('radio', { name: 'Grabado' })).toBeChecked();
  await expect(status(page)).toHaveText('Descargando');
  await expect(live(page)).toContainText('La grabación se está descargando.');
  await expect(status(page)).toHaveText('', { timeout: 30_000 });
  await expect(live(page)).toContainText('Suena el ambiente grabado.');
  await expect(page.getByRole('radio', { name: 'Grabado' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Grabado' })).toBeFocused();
  await expect(panel(page)).toBeVisible();

  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('radio', { name: 'Generado' })).toBeChecked();
  await expect(live(page)).toContainText('Suena el ambiente generado.');

  await page.keyboard.press('Escape');
  await expect(panel(page)).toBeHidden();
  await expect(toggle(page)).toBeFocused();
});

test('el botón y un clic fuera abren y cierran el panel', async ({ page }) => {
  await openLive(page);
  await turnOn(page);
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('radio', { name: 'Generado' }).check({ force: true });
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
  await page.mouse.click(900, 300);
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(panel(page)).toBeHidden();
});

test('un toque en la escena cierra el panel y además suelta su gota', async ({ page }) => {
  await openLive(page);
  await watchDrops(page);
  await turnOn(page);
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
  await page.touchscreen.tap(900, 400);
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
  const seen = await drops(page);
  expect(seen.some((drop) => Math.abs(drop.x - 900 / 1440) < 0.01 && Math.abs(drop.y - 400 / 900) < 0.01)).toBe(true);
});

test('un toque dentro del panel no cierra ni suelta gota', async ({ page }) => {
  await openLive(page);
  await watchDrops(page);
  await turnOn(page);
  const before = (await drops(page)).length;
  const box = await page.locator('[data-ambient-option="procedural"]').boundingBox();
  if (!box) throw new Error('no se encontró la opción');
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
  expect((await drops(page)).length).toBe(before);
});

test('si la grabación falla (404), sigue el generado y elegirla otra vez reintenta', async ({ page }) => {
  let attempts = 0;
  await page.route(recording, (route) => {
    attempts += 1;
    return route.fulfill({ status: 404, body: '' });
  });
  await openLive(page);
  await turnOn(page);
  await page.getByText('Grabado', { exact: true }).click();
  await expect(status(page)).toHaveText('No se pudo descargar', { timeout: 30_000 });
  await expect(page.getByRole('radio', { name: 'Generado' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Grabado' })).not.toBeChecked();
  await expect(live(page)).toContainText('La descarga falló y sigue sonando el ambiente generado.');
  await expect(sound(page)).toHaveAttribute('aria-pressed', 'true');
  expect(attempts).toBeGreaterThan(0);
  const firstRound = attempts;

  await page.unroute(recording);
  await delayRecording(page, 800);
  await page.getByText('Grabado', { exact: true }).click();
  await expect(status(page)).toHaveText('Descargando');
  await expect(status(page)).toHaveText('', { timeout: 30_000 });
  await expect(page.getByRole('radio', { name: 'Grabado' })).toBeChecked();
  await expect(live(page)).toContainText('Suena el ambiente grabado.');
  expect(firstRound).toBeGreaterThan(0);
});

test('la grabación no se descarga con el sonido apagado ni con el generado', async ({ page }) => {
  const requested: string[] = [];
  page.on('request', (request) => {
    if (/ambient-trickle/.test(request.url())) requested.push(request.url());
  });
  await openLive(page);
  await page.waitForTimeout(1500);
  expect(requested).toEqual([]);
  await turnOn(page);
  await page.waitForTimeout(1500);
  expect(requested).toEqual([]);
});

test('abrir y cerrar el panel no cambia la pintura lejos del bloque', async ({ page }) => {
  await openLive(page);
  await page.getByRole('button', { name: 'Pausa' }).click();
  await expect(page.getByRole('button', { name: 'Pausa' })).toHaveAttribute('aria-pressed', 'true');
  await turnOn(page);
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
  await page.waitForTimeout(3500);
  const header = page.locator('header[data-reserve]');
  const closedBox = await header.boundingBox();
  await page.mouse.move(1000, 300);
  await page.waitForTimeout(800);
  const closed = await page.screenshot({ timeout: 90_000 });
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
  await page.waitForTimeout(800);
  const open = await page.screenshot({ timeout: 90_000 });
  const openBox = await header.boundingBox();
  if (!closedBox || !openBox) throw new Error('no se midió el encabezado');
  expect(openBox.height).toBeGreaterThan(closedBox.height);
  const a = await sharp(closed).raw().toBuffer({ resolveWithObject: true });
  const b = await sharp(open).raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = a.info;
  let left = width;
  let top = height;
  let right = 0;
  let bottom = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * channels;
      const changed = [0, 1, 2].some((channel) => (a.data[at + channel] ?? 0) !== (b.data[at + channel] ?? 0));
      if (!changed) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  const margin = 220;
  expect(right).toBeLessThanOrEqual(openBox.x + openBox.width + margin);
  expect(bottom).toBeLessThanOrEqual(openBox.y + openBox.height + margin);
  expect(left).toBeGreaterThanOrEqual(0);
  expect(top).toBeGreaterThanOrEqual(0);
});
