import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';
import { launchBrowser } from './browser.ts';

interface Layout {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly point: readonly [number, number];
  readonly crop: readonly [number, number];
  readonly thumbnail: number;
}

const layouts: readonly Layout[] = [
  { name: 'horizontal', width: 1440, height: 900, scale: 2, point: [700, 735], crop: [340, 190], thumbnail: 420 },
  { name: 'papel', width: 1440, height: 900, scale: 2, point: [500, 330], crop: [340, 190], thumbnail: 420 },
  { name: 'reflejo', width: 1440, height: 900, scale: 2, point: [1120, 770], crop: [340, 190], thumbnail: 420 },
  { name: 'vertical', width: 390, height: 844, scale: 2, point: [190, 655], crop: [260, 150], thumbnail: 195 },
];

const times = [0, 0.12, 0.3, 0.6, 1.2, 2.5];

const [baseUrl = 'http://127.0.0.1:4417', outDir = 'capturas', only = ''] = process.argv.slice(2);
await mkdir(outDir, { recursive: true });

function label(text: string, width: number, height: number): Buffer {
  const size = Math.round(height * 0.62);
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#272f34"/><text x="${width / 2}" y="${height * 0.72}" font-family="sans-serif" font-size="${size}" fill="#f0f1e5" text-anchor="middle">${text}</text></svg>`,
  );
}

const browser = await launchBrowser();
try {
  for (const layout of layouts.filter((item) => !only || only.split(',').includes(item.name))) {
    const context = await browser.newContext({
      viewport: { width: layout.width, height: layout.height },
      deviceScaleFactor: layout.scale,
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1000);
    await page.addInitScript(() => {
      const frames: number[] = [];
      Object.assign(window, { __frameTimes: frames });
      const original = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (callback) =>
        original((time) => {
          frames.push(time);
          callback(time);
        });
    });
    await page.goto(baseUrl, { waitUntil: 'load' });
    const deadline = Date.now() + 120_000;
    while ((await page.evaluate(() => document.documentElement.dataset.scene)) === 'pending') {
      if (Date.now() > deadline) throw new Error('la escena no quedó viva');
      await page.clock.runFor(32);
      await page.waitForTimeout(400);
    }
    await page.clock.runFor(32);
    await page.waitForTimeout(700);
    const ratio = await page.evaluate(() => (document.querySelector('canvas')?.width ?? 0) / window.innerWidth);
    console.log(`${layout.name}: resolución del lienzo ${ratio}x`);
    const events = page.evaluate(
      () => new Promise<number>((resolve) => document.querySelector('[data-stage]')?.addEventListener('calm:drop', (event) => resolve((event as CustomEvent<{ timeMs: number }>).detail.timeMs), { once: true })),
    );
    await page.touchscreen.tap(layout.point[0], layout.point[1]);
    const bornAt = await events;
    const shots: Buffer[] = [];
    const ages: number[] = [];
    for (const time of times) {
      const target = bornAt + time * 1000;
      const now = await page.evaluate(() => performance.now());
      if (target > now) await page.clock.fastForward(Math.ceil(target - now));
      else await page.clock.runFor(16);
      await page.waitForTimeout(400);
      const drawn = await page.evaluate(() => (window as unknown as { __frameTimes: number[] }).__frameTimes.at(-1) ?? 0);
      ages.push(Math.round(drawn - bornAt));
      shots.push(await page.screenshot({ type: 'png' }));
      console.log(`${layout.name} t=${time}: cuadro a ${Math.round(drawn - bornAt)} ms de la gota`);
    }
    const cw = layout.crop[0] * layout.scale;
    const ch = layout.crop[1] * layout.scale;
    const left = Math.max(0, Math.round((layout.point[0] - layout.crop[0] / 2) * layout.scale));
    const top = Math.max(0, Math.round((layout.point[1] - layout.crop[1] * 0.62) * layout.scale));
    const tw = layout.thumbnail;
    const th = Math.round((tw * layout.height) / layout.width);
    const bar = 36;
    const sheet = sharp({ create: { width: Math.max(tw, cw) * times.length, height: th + ch + bar * 2, channels: 3, background: '#272f34' } });
    const layers: OverlayOptions[] = [];
    for (const [index, shot] of shots.entries()) {
      const x = index * Math.max(tw, cw);
      const thumb = await sharp(shot).resize(tw, th).png().toBuffer();
      const crop = await sharp(shot).extract({ left, top, width: cw, height: ch }).png().toBuffer();
      layers.push({ input: label(`t = ${times[index]} s`, Math.max(tw, cw), bar), left: x, top: 0 });
      layers.push({ input: thumb, left: x, top: bar });
      layers.push({ input: label(`recorte 2x, cuadro a ${ages[index]} ms`, Math.max(tw, cw), bar), left: x, top: bar + th });
      layers.push({ input: crop, left: x, top: bar * 2 + th });
    }
    const file = join(outDir, `secuencia-${layout.name}.png`);
    await sheet.composite(layers).png().toFile(file);
    console.log(`${layout.name}: ${file}`);
    await context.close();
  }
} finally {
  await browser.close();
}
