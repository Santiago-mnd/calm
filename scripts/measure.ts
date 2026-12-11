import type { Page } from '@playwright/test';
import { launchBrowser } from './browser.ts';

interface Counters {
  draws: number;
  textures: number;
  liveTextures: number;
  framebuffers: number;
  renderbuffers: number;
  programs: number;
  rafRequests: number;
}

const [baseUrl = 'http://127.0.0.1:4417'] = process.argv.slice(2);
const browser = await launchBrowser();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: true });
  const page = await context.newPage();
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.addInitScript(() => {
    const counters = { draws: 0, textures: 0, liveTextures: 0, framebuffers: 0, renderbuffers: 0, programs: 0, rafRequests: 0 };
    Object.assign(window, { __calmCounters: counters });
    const proto = WebGL2RenderingContext.prototype;
    const wrap = <K extends keyof WebGL2RenderingContext>(name: K, after: () => void) => {
      const original = proto[name] as unknown as (...args: unknown[]) => unknown;
      Object.defineProperty(proto, name, {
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
    wrap('createFramebuffer', () => counters.framebuffers++);
    wrap('createRenderbuffer', () => counters.renderbuffers++);
    wrap('createProgram', () => counters.programs++);
    const originalFrame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => {
      counters.rafRequests++;
      return originalFrame(callback);
    };
  });
  const read = (target: Page) => target.evaluate(() => ({ ...(window as unknown as { __calmCounters: Counters }).__calmCounters }));
  const delta = (before: Counters, after: Counters) => ({ draws: after.draws - before.draws, rafRequests: after.rafRequests - before.rafRequests });

  await page.goto(baseUrl, { waitUntil: 'load' });
  const deadline = Date.now() + 120_000;
  while ((await page.evaluate(() => document.documentElement.dataset.scene)) === 'pending') {
    if (Date.now() > deadline) throw new Error('la escena no quedó viva');
    await page.clock.runFor(32);
    await page.waitForTimeout(400);
  }
  await page.clock.runFor(32);
  await page.waitForTimeout(500);
  const afterLoad = await read(page);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.clock.runFor(32);
  await page.waitForTimeout(800);
  const afterResize = await read(page);

  const restStart = await read(page);
  await page.clock.runFor(2000);
  const restEnd = await read(page);
  const rest = delta(restStart, restEnd);

  const tap = async (x: number, y: number) => {
    await page.touchscreen.tap(x, y);
  };
  await tap(560, 640);
  const dropsStart = await read(page);
  const steps = 8;
  for (let step = 0; step < steps; step += 1) {
    await page.clock.runFor(16);
    await page.waitForTimeout(150);
  }
  const dropsEnd = await read(page);
  const animating = delta(dropsStart, dropsEnd);

  const timeline: number[] = [];
  for (let second = 0; second < 24; second += 1) {
    const before = await read(page);
    await page.clock.runFor(1000);
    await page.waitForTimeout(60);
    const after = await read(page);
    timeline.push(after.rafRequests - before.rafRequests);
  }

  await tap(540, 650);
  await page.clock.runFor(16);
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const stage = document.querySelector<HTMLElement>('[data-stage]');
    if (stage) stage.style.transform = 'translateY(-200%)';
  });
  await page.waitForTimeout(1200);
  await page.clock.runFor(100);
  await page.waitForTimeout(300);
  const outStart = await read(page);
  await page.clock.runFor(2000);
  const outEnd = await read(page);
  const outOfView = delta(outStart, outEnd);

  await page.evaluate(() => {
    const stage = document.querySelector<HTMLElement>('[data-stage]');
    if (stage) stage.style.transform = '';
  });
  await page.waitForTimeout(800);
  await page.clock.runFor(100);
  await page.waitForTimeout(1500);
  await tap(600, 660);
  await page.clock.runFor(16);
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.runFor(100);
  await page.waitForTimeout(300);
  const hiddenStart = await read(page);
  await page.clock.runFor(2000);
  const hiddenEnd = await read(page);
  const hidden = delta(hiddenStart, hiddenEnd);

  const scene = await page.evaluate(() => document.documentElement.dataset.scene);
  console.log(
    JSON.stringify(
      {
        scene,
        afterLoad,
        afterResize,
        reposo2s: rest,
        conGotas: { ...animating, cuadrosSimulados: steps, nota: 'un pedido por cuadro dibujado' },
        pedidosPorSegundoTrasLaGota: timeline,
        fueraDeVista2s: outOfView,
        paginaOculta2s: hidden,
      },
      null,
      2,
    ),
  );
  await context.close();
} finally {
  await browser.close();
}
