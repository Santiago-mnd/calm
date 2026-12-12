import { gzipSync } from 'node:zlib';
import type { Browser, Page } from '@playwright/test';
import { launchBrowser } from './browser.ts';

interface Weight {
  readonly file: string;
  readonly raw: number;
  readonly gzip: number;
}

interface Counters {
  draws: number;
  textures: number;
  liveTextures: number;
  framebuffers: number;
  renderbuffers: number;
  programs: number;
  rafRequests: number;
}

async function weigh(browser: Browser, url: string, turnSoundOn: boolean): Promise<Weight[]> {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: true });
  try {
    const page = await context.newPage();
    const scripts = new Map<string, Weight>();
    page.on('response', async (response) => {
      const path = new URL(response.url()).pathname;
      if (!path.endsWith('.js') || !path.includes('/_astro/')) return;
      const body = await response.body().catch(() => null);
      if (!body) return;
      scripts.set(path, { file: path.split('/').pop() ?? path, raw: body.length, gzip: gzipSync(body, { level: 9 }).length });
    });
    await page.goto(url, { waitUntil: 'load' });
    const deadline = Date.now() + 120_000;
    while ((await page.evaluate(() => document.documentElement.dataset.scene)) === 'pending') {
      if (Date.now() > deadline) throw new Error('la escena no quedó viva');
      await page.waitForTimeout(400);
    }
    await page.waitForTimeout(800);
    if (turnSoundOn) {
      await page.locator('[data-control="sound"]').click();
      await page.waitForFunction(() => !document.querySelector('[data-control="sound"]')?.hasAttribute('aria-busy'), null, { timeout: 60_000 });
      await page.waitForTimeout(500);
    }
    return [...scripts.values()];
  } finally {
    await context.close();
  }
}

function countCalls(): void {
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
}

async function measureScroll(browser: Browser, baseUrl: string): Promise<void> {
  const read = (target: Page) => target.evaluate(() => ({ ...(window as unknown as { __calmCounters: Counters }).__calmCounters }));
  const delta = (before: Counters, after: Counters) => ({ draws: after.draws - before.draws, rafRequests: after.rafRequests - before.rafRequests });
  const scrollContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: true });
  const scrollPage = await scrollContext.newPage();
  await scrollPage.clock.install({ time: 0 });
  await scrollPage.clock.pauseAt(1000);
  await scrollPage.addInitScript(countCalls);
  await scrollPage.goto(baseUrl, { waitUntil: 'load' });
  const scrollDeadline = Date.now() + 120_000;
  while ((await scrollPage.evaluate(() => document.documentElement.dataset.scene)) === 'pending') {
    if (Date.now() > scrollDeadline) throw new Error('la escena no quedó viva');
    await scrollPage.clock.runFor(32);
    await scrollPage.waitForTimeout(400);
  }
  await scrollPage.clock.runFor(32);
  await scrollPage.waitForTimeout(700);
  await scrollPage.locator('[data-control="pause"]').click();
  await scrollPage.clock.runFor(32);
  await scrollPage.waitForTimeout(500);
  const travel = await scrollPage.evaluate(() => {
    const section = document.querySelector('[data-tramo]');
    const canvas = document.querySelector('[data-stage] canvas');
    return section && canvas ? section.getBoundingClientRect().height - canvas.getBoundingClientRect().height : 0;
  });
  const scrollSteps: Array<{ avance: number; scrollY: number; cuadros: number; pedidosDeCuadro: number }> = [];
  for (const progress of [0.25, 0.5, 1, 0.5, 0]) {
    const before = await read(scrollPage);
    const scrollY = await scrollPage.evaluate((top) => {
      window.scrollTo({ top, behavior: 'instant' });
      return window.scrollY;
    }, Math.round(progress * travel));
    for (let step = 0; step < 4; step += 1) {
      await scrollPage.clock.runFor(16);
      await scrollPage.waitForTimeout(120);
    }
    const after = await read(scrollPage);
    scrollSteps.push({ avance: progress, scrollY, cuadros: after.draws - before.draws, pedidosDeCuadro: after.rafRequests - before.rafRequests });
  }
  const scrollRestStart = await read(scrollPage);
  await scrollPage.clock.runFor(2000);
  const scrollRestEnd = await read(scrollPage);
  console.log(
    JSON.stringify(
      {
        scrollEnPausa: {
          recorridoPx: travel,
          cambios: scrollSteps,
          reposo2sTrasElScroll: delta(scrollRestStart, scrollRestEnd),
          texturasVivas: scrollRestEnd.liveTextures,
          nota: 'cuadros = llamadas de dibujo, una por cuadro dibujado; pedidosDeCuadro = llamadas de la página a requestAnimationFrame, que hoy solo salen del bucle de dibujo (el seguidor del scroll ya no pide cuadro propio) y, una vez, del aviso de escena viva; en cada cambio de scroll deben ser 1 y 1',
        },
      },
      null,
      2,
    ),
  );
  await scrollContext.close();
}

function kilobytes(bytes: number): number {
  return Math.round((bytes / 1024) * 100) / 100;
}

const [baseUrl = 'http://127.0.0.1:4417', mode = 'todo'] = process.argv.slice(2);
const browser = await launchBrowser();
try {
  if (mode === 'scroll') {
    await measureScroll(browser, baseUrl);
    await browser.close();
    process.exit(0);
  }
  const html = await (await fetch(baseUrl)).text();
  const critical = [...html.matchAll(/<script[^>]*type="module"[^>]*src="([^"]+)"/g)].map((match) => match[1] ?? '');
  const plain = await weigh(browser, baseUrl, false);
  const withSound = await weigh(browser, baseUrl, true);
  const withPerf = await weigh(browser, `${baseUrl.replace(/\/$/, '')}/?perf`, false);
  const isCritical = (entry: Weight) => critical.some((source) => source.endsWith(entry.file));
  const isAudio = (entry: Weight) => entry.file.startsWith('audio.');
  const isPerf = (entry: Weight) => entry.file.startsWith('perf');
  const sum = (entries: readonly Weight[]) => entries.reduce((total, entry) => total + entry.gzip, 0);
  const deferred = plain.filter((entry) => !isCritical(entry) && !isAudio(entry));
  const weights = {
    criticalGzipBytes: sum(plain.filter(isCritical)),
    diferidoSinAudioNiPerfGzipKB: kilobytes(sum(deferred.filter((entry) => !isPerf(entry)))),
    diferidoConPerfGzipKB: kilobytes(sum(withPerf.filter((entry) => !isCritical(entry) && !isAudio(entry)))),
    audioGzipKB: kilobytes(sum(withSound.filter(isAudio))),
    soloAlEncenderSonido: withSound.filter((entry) => !plain.some((other) => other.file === entry.file)).map((entry) => entry.file),
    archivos: [...new Map([...plain, ...withSound, ...withPerf].map((entry) => [entry.file, entry])).values()].map((entry) => ({
      archivo: entry.file,
      crudoKB: kilobytes(entry.raw),
      gzipKB: kilobytes(entry.gzip),
    })),
  };
  console.log(JSON.stringify({ pesos: weights }, null, 2));

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: true });
  const page = await context.newPage();
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.addInitScript(countCalls);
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

  await measureScroll(browser, baseUrl);
} finally {
  await browser.close();
}
