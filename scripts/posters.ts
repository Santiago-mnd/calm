import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { launchBrowser } from './browser.ts';

interface Poster {
  readonly file: string;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly format: 'webp' | 'jpeg';
}

const posters: readonly Poster[] = [
  { file: 'act-ii-landscape.webp', width: 1920, height: 1200, scale: 1, format: 'webp' },
  { file: 'act-ii-portrait.webp', width: 390, height: 844, scale: 2, format: 'webp' },
  { file: 'act-ii-social.jpg', width: 1200, height: 630, scale: 1, format: 'jpeg' },
];

const [baseUrl = 'http://127.0.0.1:4417', outDir = 'public/posters'] = process.argv.slice(2);
await mkdir(outDir, { recursive: true });
const browser = await launchBrowser();
try {
  for (const poster of posters) {
    const context = await browser.newContext({
      viewport: { width: poster.width, height: poster.height },
      deviceScaleFactor: poster.scale,
    });
    const page = await context.newPage();
    await page.goto(baseUrl, { waitUntil: 'load' });
    await page.waitForFunction(() => document.documentElement.dataset.scene !== 'pending', null, { timeout: 120_000 });
    const scene = await page.evaluate(() => document.documentElement.dataset.scene);
    if (scene !== 'live') throw new Error(`la escena quedó en «${scene}»; el póster tiene que salir del renderer real`);
    await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-stage] canvas')!).opacity === '1', null, {
      timeout: 30_000,
    });
    await page.addStyleTag({ content: '[data-reserve] { visibility: hidden !important; }' });
    const png = await page.screenshot({ type: 'png' });
    const target = join(outDir, poster.file);
    const image = sharp(png);
    await (poster.format === 'webp' ? image.webp({ quality: 82, effort: 6 }) : image.jpeg({ quality: 84, mozjpeg: true })).toFile(target);
    const meta = await sharp(target).metadata();
    console.log(`${poster.file}: ${meta.width}x${meta.height}`);
    await context.close();
  }
} finally {
  await browser.close();
}
