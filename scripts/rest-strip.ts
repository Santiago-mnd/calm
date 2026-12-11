import { registerHooks } from 'node:module';
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';
import { launchBrowser } from './browser.ts';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier)) return nextResolve(`${specifier}.ts`, context);
    return nextResolve(specifier, context);
  },
});

const dropsModule: typeof import('../src/lib/paint/drops.ts') = await import('../src/lib/paint/drops.ts');

const [baseUrl = 'http://127.0.0.1:4417', file = 'capturas/reposo-40s.png', totalSeconds = '40', stepSeconds = '2', offsetSeconds = '1'] = process.argv.slice(2);
const total = Number(totalSeconds);
const step = Number(stepSeconds);
const offset = Number(offsetSeconds);
const width = 1440;
const height = 900;
const region = { left: 300, top: 560, width: 1140, height: 340 };
const cellWidth = 855;
const cellHeight = Math.round((cellWidth * region.height) / region.width);
const bar = 30;
const columns = 3;
const paintSeed = 20261211;

function label(text: string, labelWidth: number, labelHeight: number, fill = '#272f34'): Buffer {
  const size = Math.round(labelHeight * 0.62);
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${labelWidth}" height="${labelHeight}"><rect width="100%" height="100%" fill="${fill}"/><text x="${labelWidth / 2}" y="${labelHeight * 0.72}" font-family="sans-serif" font-size="${size}" fill="#f0f1e5" text-anchor="middle">${text}</text></svg>`,
  );
}

await mkdir(dirname(file), { recursive: true });
const browser = await launchBrowser();
try {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto(baseUrl, { waitUntil: 'load' });
  const deadline = Date.now() + 120_000;
  while ((await page.evaluate(() => document.documentElement.dataset.scene)) === 'pending') {
    if (Date.now() > deadline) throw new Error('la escena no quedó viva');
    await page.clock.runFor(32);
    await page.waitForTimeout(400);
  }
  await page.clock.runFor(32);
  await page.waitForTimeout(700);
  await page.evaluate(() => {
    const store: Array<{ timeMs: number; intensity: number }> = [];
    Object.assign(window, { __drops: store });
    document.querySelector('[data-stage]')?.addEventListener('calm:drop', (event) => store.push((event as CustomEvent<{ timeMs: number; intensity: number }>).detail));
  });
  const startedAt = await page.evaluate(() => performance.now());
  const shots: Array<{ at: number; image: Buffer }> = [];
  const jump = 0.5;
  for (let at = jump; at <= total + offset + 0.001; at += jump) {
    const target = startedAt + at * 1000;
    const now = await page.evaluate(() => performance.now());
    if (target > now + 16) await page.clock.fastForward(Math.ceil(target - now - 16));
    await page.clock.runFor(16);
    await page.waitForTimeout(250);
    const sinceFirst = at - offset;
    if (sinceFirst > 0.001 && Math.abs(sinceFirst / step - Math.round(sinceFirst / step)) < 0.001) {
      await page.waitForTimeout(150);
      shots.push({ at, image: await page.screenshot({ type: 'png', clip: { x: region.left, y: region.top, width: region.width, height: region.height } }) });
    }
  }
  const drops = await page.evaluate(() => [...(window as unknown as { __drops: Array<{ timeMs: number; intensity: number }> }).__drops]);
  await context.close();
  const born = drops.map((drop) => ({ at: (drop.timeMs - startedAt) / 1000, intensity: drop.intensity }));
  console.log(`gotas propias en ${total} s: ${born.length} (a los ${born.map((drop) => drop.at.toFixed(1)).join(', ')} s)`);
  const life = dropsModule.dropLifeMs / 1000;
  const living = shots.map((shot) => born.find((drop) => shot.at >= drop.at && shot.at < drop.at + life));
  const alive = living.map((drop) => drop !== undefined);
  console.log(`cuadros con una gota viva: ${alive.filter(Boolean).length} de ${shots.length}`);

  const rows = Math.ceil(shots.length / columns);
  const sheet = sharp({ create: { width: cellWidth * columns, height: rows * (cellHeight + bar), channels: 3, background: '#272f34' } });
  const layers: OverlayOptions[] = [];
  for (const [index, shot] of shots.entries()) {
    const x = (index % columns) * cellWidth;
    const y = Math.floor(index / columns) * (cellHeight + bar);
    const drop = living[index];
    const text = drop ? `${shot.at.toFixed(1)} s, gota viva (edad ${(shot.at - drop.at).toFixed(1)} s)` : `${shot.at.toFixed(1)} s, en reposo`;
    layers.push({ input: label(text, cellWidth, bar, drop ? '#4d575d' : '#272f34'), left: x, top: y });
    layers.push({ input: await sharp(shot.image).resize(cellWidth, cellHeight).png().toBuffer(), left: x, top: y + bar });
  }
  await sheet.composite(layers).png().toFile(file);
  console.log(file);

  const gaps = Array.from({ length: 2000 }, (_, index) => dropsModule.ambientDelayMs(paintSeed, index + 1));
  let elapsed = 0;
  let busy = 0;
  for (const gap of gaps) {
    elapsed += gap / 1000;
    busy += life;
  }
  const mean = elapsed / gaps.length;
  console.log(`modelo (primera gota a los ${dropsModule.ambientDelayMs(paintSeed, 0) / 1000} s y luego 2000 gotas): entre gota y gota ${Math.min(...gaps) / 1000}–${Math.max(...gaps) / 1000} s, media ${mean.toFixed(1)} s; anima ${((100 * busy) / elapsed).toFixed(1)} % del tiempo (entre ${((100 * life) / (Math.max(...gaps) / 1000)).toFixed(1)} y ${((100 * life) / (Math.min(...gaps) / 1000)).toFixed(1)} %); silencio de ${(Math.min(...gaps) / 1000 - life).toFixed(1)} a ${(Math.max(...gaps) / 1000 - life).toFixed(1)} s`);
} finally {
  await browser.close();
}
