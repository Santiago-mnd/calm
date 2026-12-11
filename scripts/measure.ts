import { launchBrowser } from './browser.ts';

interface Counters {
  draws: number;
  textures: number;
  liveTextures: number;
  framebuffers: number;
  renderbuffers: number;
  programs: number;
}

const [baseUrl = 'http://127.0.0.1:4417'] = process.argv.slice(2);
const browser = await launchBrowser();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(() => {
    const counters = { draws: 0, textures: 0, liveTextures: 0, framebuffers: 0, renderbuffers: 0, programs: 0 };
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
  });
  const page = await context.newPage();
  await page.goto(baseUrl, { waitUntil: 'load' });
  await page.waitForFunction(() => document.documentElement.dataset.scene !== 'pending', null, { timeout: 120_000 });
  const read = () => page.evaluate(() => ({ ...(window as unknown as { __calmCounters: Counters }).__calmCounters }));
  await page.waitForTimeout(500);
  const afterLoad = await read();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(1500);
  const afterResize = await read();
  await page.waitForTimeout(1500);
  const idle = await read();
  const scene = await page.evaluate(() => document.documentElement.dataset.scene);
  console.log(JSON.stringify({ scene, afterLoad, afterResize, idle }, null, 2));
  await context.close();
} finally {
  await browser.close();
}
