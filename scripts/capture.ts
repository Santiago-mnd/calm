import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { launchBrowser } from './browser.ts';

interface Shot {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly mobile: boolean;
}

const shots: readonly Shot[] = [
  { name: 'desktop-1440x900', width: 1440, height: 900, scale: 1, mobile: false },
  { name: 'desktop-1920x1080', width: 1920, height: 1080, scale: 1, mobile: false },
  { name: 'phone-390x844', width: 390, height: 844, scale: 2, mobile: true },
  { name: 'phone-844x390', width: 844, height: 390, scale: 2, mobile: true },
];

const [baseUrl = 'http://127.0.0.1:4417', outDir = 'capturas', only = ''] = process.argv.slice(2);
await mkdir(outDir, { recursive: true });
const browser = await launchBrowser();
try {
  for (const shot of shots.filter((item) => !only || only.split(',').includes(item.name))) {
    const context = await browser.newContext({
      viewport: { width: shot.width, height: shot.height },
      deviceScaleFactor: shot.scale,
      isMobile: shot.mobile,
      hasTouch: shot.mobile,
    });
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error' || message.type() === 'warning') errors.push(message.text());
    });
    const started = Date.now();
    await page.goto(baseUrl, { waitUntil: 'load' });
    await page.waitForFunction(() => document.documentElement.dataset.scene !== 'pending', null, { timeout: 120_000 });
    const scene = await page.evaluate(() => document.documentElement.dataset.scene);
    await page.waitForFunction(
      () => {
        const canvas = document.querySelector('[data-stage] canvas');
        return !canvas || getComputedStyle(canvas).opacity === '1' || document.documentElement.dataset.scene !== 'live';
      },
      null,
      { timeout: 30_000 },
    );
    await page.waitForTimeout(300);
    const file = join(outDir, `${shot.name}.png`);
    await page.screenshot({ path: file });
    console.log(`${shot.name}: escena=${scene} en ${Date.now() - started} ms -> ${file}`);
    for (const error of errors) console.log(`  consola: ${error.slice(0, 400)}`);
    await context.close();
  }
} finally {
  await browser.close();
}
