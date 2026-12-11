import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';
import { launchBrowser } from './browser.ts';

const [baseUrl = 'http://127.0.0.1:4417', outDir = 'capturas', beforeUrl = ''] = process.argv.slice(2);
await mkdir(outDir, { recursive: true });

const width = 1440;
const height = 900;
const row = 745;
const [start, end] = [330, 1030];
const speed = 600;
const stepMs = 48;
const stops = [1.5, 2.0, 2.5, 3.0];

function position(seconds: number): number {
  const span = end - start;
  const travelled = (speed * seconds) % (2 * span);
  return start + (travelled <= span ? travelled : 2 * span - travelled);
}

function label(text: string, labelWidth: number, labelHeight: number): Buffer {
  const size = Math.round(labelHeight * 0.62);
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${labelWidth}" height="${labelHeight}"><rect width="100%" height="100%" fill="#272f34"/><text x="${labelWidth / 2}" y="${labelHeight * 0.72}" font-family="sans-serif" font-size="${size}" fill="#f0f1e5" text-anchor="middle">${text}</text></svg>`,
  );
}

async function pass(browser: Awaited<ReturnType<typeof launchBrowser>>, url: string): Promise<Buffer[]> {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto(url, { waitUntil: 'load' });
  const deadline = Date.now() + 120_000;
  while ((await page.evaluate(() => document.documentElement.dataset.scene)) === 'pending') {
    if (Date.now() > deadline) throw new Error('la escena no quedó viva');
    await page.clock.runFor(32);
    await page.waitForTimeout(400);
  }
  await page.clock.runFor(32);
  await page.waitForTimeout(700);
  const seen: number[] = [];
  await page.evaluate(() => {
    const store: number[] = [];
    Object.assign(window, { __drops: store });
    document.querySelector('[data-stage]')?.addEventListener('calm:drop', (event) => store.push((event as CustomEvent<{ timeMs: number }>).detail.timeMs));
  });
  const shots: Buffer[] = [];
  await page.mouse.move(position(0), row);
  const startedAt = await page.evaluate(() => performance.now());
  let next = 0;
  for (let elapsed = stepMs; elapsed <= 3000 + 1; elapsed += stepMs) {
    await page.clock.fastForward(stepMs);
    await page.mouse.move(position(elapsed / 1000), row);
    await page.waitForTimeout(450);
    const stop = stops[next];
    if (stop !== undefined && elapsed >= stop * 1000) {
      await page.waitForTimeout(3000);
      shots.push(await page.screenshot({ type: 'png', timeout: 120_000 }));
      next += 1;
    }
  }
  if (shots.length < stops.length) {
    await page.waitForTimeout(3000);
    shots.push(await page.screenshot({ type: 'png', timeout: 120_000 }));
  }
  const times = await page.evaluate(() => [...(window as unknown as { __drops: number[] }).__drops]);
  seen.push(...times.map((time) => Math.round(time - startedAt)));
  console.log(`${url}: gotas a los ${seen.join(', ')} ms`);
  await context.close();
  return shots;
}

const browser = await launchBrowser();
try {
  const after = await pass(browser, baseUrl);
  for (const [index, shot] of after.entries()) {
    await sharp(shot).toFile(join(outDir, `pasada-cursor-${stops[index]}s.png`));
  }
  const before = beforeUrl ? await pass(browser, beforeUrl) : null;
  if (before) {
    for (const [index, shot] of before.entries()) {
      await sharp(shot).toFile(join(outDir, `pasada-cursor-antes-${stops[index]}s.png`));
    }
  }
  const region = { left: 250, top: 640, width: 1000, height: 240 };
  const thumbWidth = region.width;
  const thumbHeight = region.height;
  const bar = 34;
  const rows = before ? 2 : 1;
  const sheet = sharp({ create: { width: thumbWidth * stops.length, height: rows * (thumbHeight + bar), channels: 3, background: '#272f34' } });
  const layers: OverlayOptions[] = [];
  const place = async (shots: readonly Buffer[], title: string, rowIndex: number) => {
    for (const [index, shot] of shots.entries()) {
      const x = index * thumbWidth;
      const y = rowIndex * (thumbHeight + bar);
      layers.push({ input: label(`${title}, recorte del charco, t = ${stops[index]} s`, thumbWidth, bar), left: x, top: y });
      layers.push({ input: await sharp(shot).extract(region).png().toBuffer(), left: x, top: y + bar });
    }
  };
  if (before) await place(before, 'antes (encargo 3)', 0);
  await place(after, before ? 'después (encargo 9)' : 'pasada del cursor', before ? 1 : 0);
  const file = join(outDir, 'pasada-cursor.png');
  await sheet.composite(layers).png().toFile(file);
  console.log(file);
} finally {
  await browser.close();
}
