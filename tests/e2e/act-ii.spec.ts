import { expect, test } from '@playwright/test';

test('la escena se pinta con WebGL2 y esconde la descripción', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'live', { timeout: 60_000 });
  await expect(page.getByRole('heading', { level: 2, name: 'II. Tierra mojada' })).toBeAttached();
  await expect(page.locator('[data-stage] canvas')).toHaveAttribute('aria-hidden', 'true');
});

test.describe('sin JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('se ven el póster y la descripción', async ({ page }) => {
    await page.goto('/en/');
    await expect(page.getByRole('heading', { level: 2, name: 'II. Wet ground' })).toBeVisible();
    await expect(page.getByText('A wet stone beside a puddle.')).toBeVisible();
    await expect(page.getByRole('img', { name: /Grey watercolor/ })).toBeVisible();
  });
});

test('los controles miden 44 px y el idioma es un enlace', async ({ page }) => {
  await page.goto('/');
  for (const name of ['Sonido', 'Pausa']) {
    const button = page.getByRole('button', { name });
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    const box = await button.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
  const language = page.getByRole('link', { name: 'English' });
  await expect(language).toHaveAttribute('hreflang', 'en');
  await expect(language).toHaveAttribute('href', '/en/');
});
