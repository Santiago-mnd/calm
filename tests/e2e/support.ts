import { expect, type Page } from '@playwright/test';
import sharp from 'sharp';

export interface Seen {
  x: number;
  y: number;
  intensity: number;
  timeMs: number;
}

export interface Counters {
  draws: number;
  rafRequests: number;
  textures: number;
  liveTextures: number;
  bufferSources: number;
  frames: number;
}

export async function installCounters(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const counters = { draws: 0, rafRequests: 0, textures: 0, liveTextures: 0, bufferSources: 0, frames: 0 };
    Object.assign(window, { __counters: counters });
    const gl = WebGL2RenderingContext.prototype;
    const wrap = (name: 'drawArrays' | 'drawElements' | 'createTexture' | 'deleteTexture', after: () => void): void => {
      const original = gl[name] as unknown as (...args: unknown[]) => unknown;
      Object.defineProperty(gl, name, {
        value(this: WebGL2RenderingContext, ...args: unknown[]) {
          after();
          return original.apply(this, args);
        },
      });
    };
    wrap('drawArrays', () => counters.draws++);
    wrap('drawElements', () => counters.draws++);
    wrap('createTexture', () => {
      counters.textures++;
      counters.liveTextures++;
    });
    wrap('deleteTexture', () => counters.liveTextures--);
    const rawFrame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => {
      counters.rafRequests++;
      return rawFrame(callback);
    };
    if (typeof BaseAudioContext !== 'undefined') {
      const original = BaseAudioContext.prototype.createBufferSource;
      BaseAudioContext.prototype.createBufferSource = function (this: BaseAudioContext) {
        counters.bufferSources++;
        return original.call(this);
      };
    }
    const sample = (): void => {
      counters.frames++;
      rawFrame(sample);
    };
    rawFrame(sample);
  });
}

export function counters(page: Page): Promise<Counters> {
  return page.evaluate(() => ({ ...(window as unknown as { __counters: Counters }).__counters }));
}

export async function watchDrops(page: Page): Promise<void> {
  await page.evaluate(() => {
    const seen: Seen[] = [];
    Object.assign(window, { __drops: seen });
    document
      .querySelector('[data-stage]')
      ?.addEventListener('calm:drop', (event) => seen.push((event as CustomEvent<Seen>).detail));
  });
}

export function drops(page: Page): Promise<Seen[]> {
  return page.evaluate(() => [...(window as unknown as { __drops: Seen[] }).__drops]);
}

export async function openLive(page: Page, path = '/'): Promise<void> {
  await page.goto(path);
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
}

export async function openFrozen(page: Page, path = '/'): Promise<void> {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.goto(path);
  const deadline = Date.now() + 100_000;
  while ((await page.evaluate(() => document.documentElement.dataset.scene)) === 'pending') {
    if (Date.now() > deadline) throw new Error('la escena no quedó viva');
    await page.clock.runFor(32);
    await page.waitForTimeout(400);
  }
  await page.clock.runFor(32);
  await page.waitForTimeout(500);
}

export async function runFrames(page: Page, count: number, stepMs = 16): Promise<void> {
  for (let step = 0; step < count; step += 1) {
    await page.clock.runFor(stepMs);
    await page.waitForTimeout(40);
  }
}

export interface Moved {
  y: number;
  moved: boolean;
}

export function tramoTravel(page: Page): Promise<number> {
  return page.evaluate(() => {
    const section = document.querySelector('[data-tramo]');
    const canvas = document.querySelector('[data-stage] canvas');
    if (!section || !canvas) return 0;
    return section.getBoundingClientRect().height - canvas.getBoundingClientRect().height;
  });
}

export async function scrollToProgress(page: Page, progress: number): Promise<Moved> {
  const travel = await tramoTravel(page);
  const target = Math.round(progress * travel);
  return page.evaluate((top) => {
    const before = window.scrollY;
    window.scrollTo({ top, behavior: 'instant' });
    return { y: window.scrollY, moved: window.scrollY !== before };
  }, target);
}

export async function untilQuiet(page: Page, quietMs = 600, timeoutMs = 20_000): Promise<number> {
  const deadline = Date.now() + timeoutMs;
  let last = (await counters(page)).draws;
  let since = Date.now();
  while (Date.now() < deadline) {
    await page.waitForTimeout(100);
    const now = (await counters(page)).draws;
    if (now !== last) {
      last = now;
      since = Date.now();
    } else if (Date.now() - since >= quietMs) {
      return now;
    }
  }
  throw new Error('la pintura no se quedó quieta');
}

export async function scrollAndSettle(page: Page, progress: number): Promise<{ y: number; draws: number }> {
  const before = (await counters(page)).draws;
  const { y, moved } = await scrollToProgress(page, progress);
  if (!moved) return { y, draws: 0 };
  await expect.poll(async () => (await counters(page)).draws, { timeout: 20_000 }).toBeGreaterThan(before);
  const after = await untilQuiet(page);
  return { y, draws: after - before };
}

export async function canvasShown(page: Page): Promise<void> {
  await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-stage] canvas')!).opacity === '1', null, {
    timeout: 30_000,
    polling: 200,
  });
}

export interface PixelDiff {
  changed: number;
  max: number;
}

export async function pixelDiff(first: Buffer, second: Buffer): Promise<PixelDiff> {
  const a = await sharp(first).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const b = await sharp(second).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  if (a.info.width !== b.info.width || a.info.height !== b.info.height) throw new Error('las capturas no miden lo mismo');
  const channels = a.info.channels;
  const pixels = a.info.width * a.info.height;
  let changed = 0;
  let max = 0;
  for (let index = 0; index < pixels; index += 1) {
    let pixelMax = 0;
    for (let channel = 0; channel < channels; channel += 1) {
      const offset = index * channels + channel;
      const delta = Math.abs((a.data[offset] ?? 0) - (b.data[offset] ?? 0));
      if (delta > pixelMax) pixelMax = delta;
    }
    if (pixelMax > 0) changed += 1;
    if (pixelMax > max) max = pixelMax;
  }
  return { changed, max };
}
