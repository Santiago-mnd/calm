import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';
import type { Page } from '@playwright/test';
import { freezeClock, launchBrowser, settleScene } from './browser.ts';

interface Layout {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  readonly mobile: boolean;
  readonly thumbnail: number;
  readonly crop: readonly [number, number, number, number];
}

interface Stop {
  readonly name: string;
  readonly progress: number;
}

interface Frame {
  readonly stop: Stop;
  readonly scrollY: number;
  readonly progress: number;
  readonly draws: number;
  readonly png: Buffer;
}

interface Diff {
  readonly pair: string;
  readonly changedPixels: number;
  readonly changedPercent: number;
  readonly pixelsOverTwo: number;
  readonly maxChannelDelta: number;
  readonly meanChannelDelta: number;
}

const layouts: readonly Layout[] = [
  { name: 'escritorio-1440x900', width: 1440, height: 900, scale: 1, mobile: false, thumbnail: 420, crop: [0.2, 0.55, 1, 1] },
  { name: 'vertical-390x844', width: 390, height: 844, scale: 2, mobile: true, thumbnail: 280, crop: [0, 0.5, 1, 0.95] },
  { name: 'horizontal-844x390', width: 844, height: 390, scale: 2, mobile: true, thumbnail: 420, crop: [0.15, 0.5, 1, 1] },
];

const stops: readonly Stop[] = [
  { name: 'arriba', progress: 0 },
  { name: 'mitad', progress: 0.5 },
  { name: 'final', progress: 1 },
  { name: 'mitad-de-vuelta', progress: 0.5 },
  { name: 'arriba-otra-vez', progress: 0 },
];

const [baseUrl = 'http://127.0.0.1:4417', outDir = 'capturas', only = ''] = process.argv.slice(2);
await mkdir(join(outDir, 'frames'), { recursive: true });

function label(text: string, width: number, height: number): Buffer {
  const size = Math.round(height * 0.55);
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#272f34"/><text x="${width / 2}" y="${height * 0.7}" font-family="sans-serif" font-size="${size}" fill="#f0f1e5" text-anchor="middle">${text}</text></svg>`,
  );
}

async function drawCount(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __draws: number }).__draws);
}

async function travelOf(page: Page): Promise<number> {
  return page.evaluate(() => {
    const section = document.querySelector('[data-tramo]');
    const canvas = document.querySelector('[data-stage] canvas');
    if (!section || !canvas) return 0;
    return section.getBoundingClientRect().height - canvas.getBoundingClientRect().height;
  });
}

async function goTo(page: Page, stop: Stop, travel: number): Promise<Frame> {
  const before = await drawCount(page);
  const target = stop.progress * travel;
  await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), target);
  for (let step = 0; step < 4; step += 1) {
    await page.clock.runFor(16);
    await page.waitForTimeout(160);
  }
  await page.waitForTimeout(300);
  const scrollY = await page.evaluate(() => window.scrollY);
  const png = await page.screenshot({ type: 'png' });
  return { stop, scrollY, progress: travel > 0 ? Math.min(1, Math.max(0, scrollY / travel)) : 0, draws: (await drawCount(page)) - before, png };
}

async function raw(png: Buffer): Promise<{ data: Buffer; width: number; height: number; channels: number }> {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, channels: info.channels };
}

async function compare(pair: string, first: Buffer, second: Buffer): Promise<{ diff: Diff; map: (gain: number) => Promise<Buffer> }> {
  const a = await raw(first);
  const b = await raw(second);
  if (a.width !== b.width || a.height !== b.height) throw new Error(`${pair}: las capturas no miden lo mismo`);
  let changed = 0;
  let overTwo = 0;
  let maxDelta = 0;
  let sum = 0;
  const pixels = a.width * a.height;
  const delta = Buffer.alloc(pixels);
  for (let index = 0; index < pixels; index += 1) {
    let pixelMax = 0;
    for (let channel = 0; channel < a.channels; channel += 1) {
      const offset = index * a.channels + channel;
      const difference = Math.abs((a.data[offset] ?? 0) - (b.data[offset] ?? 0));
      sum += difference;
      if (difference > pixelMax) pixelMax = difference;
    }
    delta[index] = pixelMax;
    if (pixelMax > 0) changed += 1;
    if (pixelMax > 2) overTwo += 1;
    if (pixelMax > maxDelta) maxDelta = pixelMax;
  }
  const map = (gain: number): Promise<Buffer> => {
    const scaled = Buffer.alloc(pixels);
    for (let index = 0; index < pixels; index += 1) scaled[index] = Math.min(255, (delta[index] ?? 0) * gain);
    return sharp(scaled, { raw: { width: a.width, height: a.height, channels: 1 } }).png().toBuffer();
  };
  return {
    diff: {
      pair,
      changedPixels: changed,
      changedPercent: Math.round((changed / pixels) * 100000) / 1000,
      pixelsOverTwo: overTwo,
      maxChannelDelta: maxDelta,
      meanChannelDelta: Math.round((sum / (pixels * a.channels)) * 10000) / 10000,
    },
    map,
  };
}

async function capture(layout: Layout, browser: Awaited<ReturnType<typeof launchBrowser>>): Promise<void> {
  const context = await browser.newContext({
    viewport: { width: layout.width, height: layout.height },
    deviceScaleFactor: layout.scale,
    isMobile: layout.mobile,
    hasTouch: layout.mobile,
  });
  const page = await context.newPage();
  await page.addInitScript(() => {
    Object.assign(window, { __draws: 0 });
    const proto = WebGL2RenderingContext.prototype;
    for (const name of ['drawArrays', 'drawElements'] as const) {
      const original = proto[name] as unknown as (...args: unknown[]) => unknown;
      Object.defineProperty(proto, name, {
        value(this: WebGL2RenderingContext, ...args: unknown[]) {
          (window as unknown as { __draws: number }).__draws += 1;
          return original.apply(this, args);
        },
      });
    }
  });
  await freezeClock(page);
  await page.goto(baseUrl, { waitUntil: 'load' });
  const scene = await settleScene(page);
  if (scene !== 'live') throw new Error(`${layout.name}: la escena quedó en «${scene}»`);
  await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-stage] canvas')!).opacity === '1', null, {
    timeout: 30_000,
    polling: 200,
  });
  const travel = await travelOf(page);
  const scrollHeight = await page.evaluate(() => document.documentElement.scrollHeight);
  console.log(`${layout.name}: recorrido del tramo ${travel} px, alto del documento ${scrollHeight} px, ventana ${layout.height} px`);

  const frames: Frame[] = [];
  for (const stop of stops) {
    const frame = await goTo(page, stop, travel);
    frames.push(frame);
    await writeFile(join(outDir, 'frames', `${layout.name}-${frames.length}-${stop.name}.png`), frame.png);
    console.log(`  ${stop.name}: scrollY=${frame.scrollY} avance=${frame.progress.toFixed(4)} cuadros dibujados=${frame.draws}`);
  }
  await context.close();

  const [first, middle, last, back, again] = frames;
  if (!first || !middle || !last || !back || !again) throw new Error('faltan capturas');
  const roundTrip = await compare('arriba contra arriba otra vez', first.png, again.png);
  const middlePair = await compare('mitad contra mitad de vuelta', middle.png, back.png);
  const toMiddle = await compare('arriba contra mitad', first.png, middle.png);
  const toEnd = await compare('arriba contra final', first.png, last.png);
  const diffs = [roundTrip.diff, middlePair.diff, toMiddle.diff, toEnd.diff];
  for (const diff of diffs) console.log(`  ${JSON.stringify(diff)}`);
  await writeFile(join(outDir, `metricas-${layout.name}.json`), JSON.stringify({ layout: layout.name, travel, scrollHeight, frames: frames.map(({ stop, scrollY, progress, draws }) => ({ stop: stop.name, scrollY, progress, draws })), diffs }, null, 2));

  const tw = layout.thumbnail;
  const th = Math.round((tw * layout.height) / layout.width);
  const [cx0, cy0, cx1, cy1] = layout.crop;
  const cropLeft = Math.round(cx0 * layout.width * layout.scale);
  const cropTop = Math.round(cy0 * layout.height * layout.scale);
  const cropWidth = Math.round((cx1 - cx0) * layout.width * layout.scale);
  const cropHeight = Math.round((cy1 - cy0) * layout.height * layout.scale);
  const ch = Math.round((tw * cropHeight) / cropWidth);
  const bar = 34;
  const columns = frames.length;
  const rows = bar + th + bar + ch + bar + th;
  const layers: OverlayOptions[] = [];
  for (const [index, frame] of frames.entries()) {
    const x = index * tw;
    layers.push({ input: label(`${frame.stop.name} · y=${frame.scrollY} · p=${frame.progress.toFixed(2)}`, tw, bar), left: x, top: 0 });
    layers.push({ input: await sharp(frame.png).resize(tw, th).png().toBuffer(), left: x, top: bar });
    layers.push({ input: label('charco y piedra, recorte', tw, bar), left: x, top: bar + th });
    layers.push({
      input: await sharp(frame.png).extract({ left: cropLeft, top: cropTop, width: cropWidth, height: cropHeight }).resize(tw, ch).png().toBuffer(),
      left: x,
      top: bar + th + bar,
    });
  }
  const mapTop = bar + th + bar + ch;
  const maps: ReadonlyArray<readonly [string, { diff: Diff; map: (gain: number) => Promise<Buffer> }, number]> = [
    ['arriba - arriba otra vez, ganancia 64', roundTrip, 64],
    ['mitad - mitad de vuelta, ganancia 64', middlePair, 64],
    ['arriba - mitad, ganancia 4', toMiddle, 4],
    ['arriba - final, ganancia 4', toEnd, 4],
  ];
  for (const [index, [title, result, gain]] of maps.entries()) {
    const x = index * tw;
    layers.push({ input: label(`${title}: ${result.diff.changedPixels} px`, tw, bar), left: x, top: mapTop });
    layers.push({ input: await sharp(await result.map(gain)).resize(tw, th).png().toBuffer(), left: x, top: mapTop + bar });
  }
  const file = join(outDir, `hoja-${layout.name}.png`);
  await sharp({ create: { width: tw * columns, height: rows, channels: 3, background: '#272f34' } })
    .composite(layers)
    .png()
    .toFile(file);
  console.log(`  hoja: ${file}`);
}

const browser = await launchBrowser();
try {
  for (const layout of layouts.filter((item) => !only || only.split(',').includes(item.name))) await capture(layout, browser);
} finally {
  await browser.close();
}
