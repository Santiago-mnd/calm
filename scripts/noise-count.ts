import sharp from 'sharp';
import { launchBrowser } from './browser.ts';

const [baseUrl = 'http://127.0.0.1:4417', drops = '0'] = process.argv.slice(2);
const dropCount = Number(drops);
const points: ReadonlyArray<readonly [number, number]> = [
  [1190, 700],
  [1260, 735],
  [1330, 710],
  [1150, 760],
  [1230, 680],
  [1300, 770],
  [1370, 740],
  [1210, 725],
];

const browser = await launchBrowser();
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, hasTouch: true });
  const page = await context.newPage();
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.addInitScript(() => {
    const original = WebGL2RenderingContext.prototype.shaderSource;
    Object.defineProperty(WebGL2RenderingContext.prototype, 'shaderSource', {
      value(this: WebGL2RenderingContext, shader: WebGLShader, source: string) {
        let patched = source;
        if (source.includes('fragColor = vec4(linearToSrgb(color), 1.0);')) {
          patched = source
            .replace('const mat2 octaveTurn', 'int noiseCalls = 0;\nconst mat2 octaveTurn')
            .replace('vec3 noised(vec2 x) {', 'vec3 noised(vec2 x) {\n  noiseCalls += 1;')
            .replace('float noise(vec2 x) {', 'float noise(vec2 x) {\n  noiseCalls += 1;')
            .replace('fragColor = vec4(linearToSrgb(color), 1.0);', 'fragColor = vec4(float(noiseCalls) / 255.0, 0.0, 0.0, 1.0);');
        }
        return original.call(this, shader, patched);
      },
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
  for (const [index, point] of points.slice(0, dropCount).entries()) {
    await page.touchscreen.tap(point[0], point[1]);
    await page.clock.fastForward(70 + index * 25);
    await page.waitForTimeout(500);
  }
  await page.clock.fastForward(60);
  await page.waitForTimeout(800);
  await page.addStyleTag({ content: 'body > *:not([data-stage]) { visibility: hidden !important; }' });
  const image = await page.screenshot({ type: 'png' });
  const { data, info } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const histogram = new Map<number, number>();
  let worst = 0;
  let worstAt = [0, 0];
  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      const count = data[(y * info.width + x) * 3] ?? 0;
      histogram.set(count, (histogram.get(count) ?? 0) + 1);
      if (count > worst) {
        worst = count;
        worstAt = [x, y];
      }
    }
  }
  const rows = [...histogram.entries()].sort((a, b) => b[0] - a[0]).slice(0, 6);
  console.log(JSON.stringify({ gotas: dropCount, peorCaso: worst, en: worstAt, mayores: rows.map(([count, pixels]) => ({ evaluaciones: count, pixeles: pixels })) }));
  await context.close();
} finally {
  await browser.close();
}
