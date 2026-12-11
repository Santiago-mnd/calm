import { expect, type Page } from '@playwright/test';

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
