import { chromium, type Browser, type Page } from '@playwright/test';

export const webglArgs = ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

export function launchBrowser(): Promise<Browser> {
  return chromium.launch({ args: webglArgs });
}

export async function freezeClock(page: Page): Promise<void> {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
}

export async function settleScene(page: Page, timeoutMs = 120_000): Promise<string | undefined> {
  const deadline = Date.now() + timeoutMs;
  while ((await page.evaluate(() => document.documentElement.dataset.scene)) === 'pending') {
    if (Date.now() > deadline) throw new Error('la escena no salió de «pending»');
    await page.clock.runFor(32);
    await page.waitForTimeout(400);
  }
  await page.clock.runFor(32);
  await page.waitForTimeout(700);
  return page.evaluate(() => document.documentElement.dataset.scene);
}
