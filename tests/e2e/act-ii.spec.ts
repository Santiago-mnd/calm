import { expect, test } from '@playwright/test';

test('la escena se pinta con WebGL2 y esconde la descripción', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'live', { timeout: 60_000 });
  await expect(page.getByRole('heading', { level: 2, name: 'II. Tierra mojada' })).toBeAttached();
  await expect(page.locator('[data-stage] canvas')).toHaveAttribute('aria-hidden', 'true');
});

test.describe('sin JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('se ven el póster y la descripción, sin Sonido ni Pausa', async ({ page }) => {
    await page.goto('/en/');
    await expect(page.getByRole('heading', { level: 2, name: 'II. Wet ground' })).toBeVisible();
    await expect(page.getByText('A wet stone sits beside a puddle that holds the cloudy sky.')).toBeVisible();
    await expect(page.getByRole('img', { name: /On warm, textured paper/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sound' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeHidden();
    await expect(page.getByRole('link', { name: 'Español' })).toBeVisible();
  });

  test('los textos finales y la meta están en el HTML de cada idioma', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Calm · Tierra mojada');
    await expect(page.getByText('También caen donde pasa el cursor o donde se toca la pantalla.')).toBeVisible();
    await page.goto('/en/');
    await expect(page).toHaveTitle('Calm · Wet ground');
  });
});

test.describe('sin WebGL', () => {
  test('sin WebGL2 se ocultan Sonido y Pausa y queda el póster con su descripción', async ({ page }) => {
    await page.addInitScript(() => {
      Reflect.deleteProperty(window, 'WebGL2RenderingContext');
    });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-scene', 'static');
    await expect(page.getByRole('heading', { level: 2, name: 'II. Tierra mojada' })).toBeVisible();
    await expect(page.getByText('Una piedra mojada bordea un charco')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sonido' })).toBeHidden();
    await expect(page.getByRole('button', { name: 'Pausa' })).toBeHidden();
    await expect(page.getByRole('link', { name: 'English' })).toBeVisible();
    await expect(page.locator('[data-ambient]')).toBeHidden();
  });

  test('si el contexto no se puede crear también queda el póster', async ({ page }) => {
    await page.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null;
    });
    await page.goto('/en/');
    await expect(page.locator('html')).toHaveAttribute('data-scene', 'static');
    await expect(page.getByRole('heading', { level: 2, name: 'II. Wet ground' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sound' })).toBeHidden();
  });
});

test('los controles miden 44 px, empiezan sin presionar y el idioma es un enlace', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-scene', /pending|live/);
  for (const name of ['Sonido', 'Pausa']) {
    const button = page.getByRole('button', { name });
    await expect(button).toBeVisible();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    const box = await button.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
  const language = page.getByRole('link', { name: 'English' });
  await expect(language).toHaveAttribute('hreflang', 'en');
  await expect(language).toHaveAttribute('href', '/en/');
});
