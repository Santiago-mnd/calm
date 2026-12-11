import { registerHooks } from 'node:module';
import sharp from 'sharp';
import { launchBrowser } from './browser.ts';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && !/\.[a-z]+$/.test(specifier)) return nextResolve(`${specifier}.ts`, context);
    return nextResolve(specifier, context);
  },
});

const dropsModule: typeof import('../src/lib/paint/drops.ts') = await import('../src/lib/paint/drops.ts');
const compositionModule: typeof import('../src/lib/paint/composition.ts') = await import('../src/lib/paint/composition.ts');

interface Scenario {
  readonly name: 'horizontal' | 'reflejo' | 'papel' | 'suave';
  readonly point: readonly [number, number];
  readonly input: 'tap' | 'cursor';
}

interface Frame {
  readonly width: number;
  readonly height: number;
  readonly luma: Float32Array;
}

const scenarios: readonly Scenario[] = [
  { name: 'horizontal', point: [700, 735], input: 'tap' },
  { name: 'reflejo', point: [1120, 770], input: 'tap' },
  { name: 'papel', point: [500, 330], input: 'tap' },
  { name: 'suave', point: [700, 735], input: 'cursor' },
];

const times = [0.12, 0.3, 0.6, 1.2, 2.5];
const [baseUrl = 'http://127.0.0.1:4417', only = '', saveDir = ''] = process.argv.slice(2);

const width = 1440;
const height = 900;
const scene = compositionModule.composeActII({ seed: 20261211, progress: 0, viewport: compositionModule.describeViewport(width, height) });
const scalePx = scene.stone.scale * scene.unit;
const squash = Math.max(scene.reflection.stoneSquash, 0.2);
const lambda = 0.05 * scalePx;
const puddleLuma = 224;

async function toFrame(png: Buffer): Promise<Frame> {
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const luma = new Float32Array(info.width * info.height);
  for (let index = 0; index < luma.length; index += 1) {
    luma[index] = 0.2126 * (data[index * 3] ?? 0) + 0.7152 * (data[index * 3 + 1] ?? 0) + 0.0722 * (data[index * 3 + 2] ?? 0);
  }
  return { width: info.width, height: info.height, luma };
}

function sample(frame: Frame, x: number, y: number): number {
  const x0 = Math.min(frame.width - 2, Math.max(0, Math.floor(x)));
  const y0 = Math.min(frame.height - 2, Math.max(0, Math.floor(y)));
  const fx = Math.min(1, Math.max(0, x - x0));
  const fy = Math.min(1, Math.max(0, y - y0));
  const at = (px: number, py: number) => frame.luma[py * frame.width + px] ?? 0;
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
}

function around(center: readonly [number, number], radius: number, degrees: number): [number, number] {
  const angle = (degrees * Math.PI) / 180;
  return [center[0] + radius * Math.cos(angle), center[1] + squash * radius * Math.sin(angle)];
}

function mean(values: readonly number[]): number {
  return values.length === 0 ? Number.NaN : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function diskMean(before: Frame, after: Frame, center: readonly [number, number], radius: number, absolute: 'before' | 'after' | null = null): number {
  const values: number[] = [];
  for (let ring = 0; ring <= 6; ring += 1) {
    const r = (radius * ring) / 6;
    const count = ring === 0 ? 1 : ring * 6;
    for (let step = 0; step < count; step += 1) {
      const [x, y] = around(center, r, (360 * step) / count);
      values.push(absolute === 'before' ? sample(before, x, y) : absolute === 'after' ? sample(after, x, y) : sample(after, x, y) - sample(before, x, y));
    }
  }
  return mean(values);
}

function annulusBins(before: Frame, after: Frame, center: readonly [number, number], inner: number, outer: number, binDegrees: number): number[] {
  const bins: number[] = [];
  for (let start = 0; start < 360; start += binDegrees) {
    const values: number[] = [];
    for (let angle = start; angle < start + binDegrees; angle += 2) {
      for (let r = inner; r <= outer; r += 1) {
        const [x, y] = around(center, r, angle);
        values.push(sample(after, x, y) - sample(before, x, y));
      }
    }
    bins.push(mean(values));
  }
  return bins;
}

interface RingStats {
  readonly lowerPeak: number;
  readonly lowerMean: number;
  readonly upperPeak: number;
  readonly upperMean: number;
  readonly broken: number;
  readonly valid: number;
}

function ringStats(before: Frame, after: Frame, center: readonly [number, number], radius: number): RingStats {
  const strengths: Array<number | null> = [];
  for (let start = 0; start < 360; start += 10) {
    let best = Number.NEGATIVE_INFINITY;
    let validAtCenter = 0;
    for (let sub = 0; sub < 10; sub += 1) {
      const [x, y] = around(center, radius, start + sub);
      if (sample(before, x, y) < puddleLuma) validAtCenter += 1;
    }
    if (validAtCenter < 7) {
      strengths.push(null);
      continue;
    }
    for (let offset = -1.2 * lambda; offset <= 0.9 * lambda; offset += 1) {
      const values: number[] = [];
      for (let sub = 0; sub < 10; sub += 1) {
        const [x, y] = around(center, radius + offset, start + sub);
        if (sample(before, x, y) < puddleLuma) values.push(sample(before, x, y) - sample(after, x, y));
      }
      if (values.length >= 6) best = Math.max(best, mean(values));
    }
    strengths.push(Number.isFinite(best) ? best : null);
  }
  const pick = (from: number, to: number) => strengths.slice(from, to + 1).filter((value): value is number => value !== null);
  const lower = pick(5, 13);
  const upper = pick(23, 31);
  const all = strengths.filter((value): value is number => value !== null);
  const peak = Math.max(...all, 0);
  return {
    lowerPeak: Math.max(...lower, Number.NEGATIVE_INFINITY),
    lowerMean: mean(lower),
    upperPeak: Math.max(...upper, Number.NEGATIVE_INFINITY),
    upperMean: mean(upper),
    broken: all.filter((value) => value < 0.4 * peak).length,
    valid: all.length,
  };
}

function edgeShift(before: Frame, after: Frame, rows: readonly [number, number], from: number, to: number): { peak: number; spread: number } {
  const shifts: number[] = [];
  const smooth = (frame: Frame, x: number, y: number): number => (sample(frame, x, y - 1) + sample(frame, x, y) + sample(frame, x, y + 1)) / 3;
  const crossing = (frame: Frame, y: number): number | null => {
    for (let x = to; x > from; x -= 1) {
      const here = smooth(frame, x, y);
      const left = smooth(frame, x - 1, y);
      if (here <= 160 && left > 160) return x - (160 - here) / (left - here) + 0.5;
    }
    return null;
  };
  const steepest = (frame: Frame, y: number, near: number): number => {
    let best = 0;
    let bestAt = near;
    for (let x = near - 12; x <= near + 12; x += 0.25) {
      const gradient = smooth(frame, x - 2, y) - smooth(frame, x + 2, y);
      if (gradient > best) {
        best = gradient;
        bestAt = x;
      }
    }
    return bestAt;
  };
  for (let y = rows[0]; y <= rows[1]; y += 2) {
    if (Math.abs(y - (rows[0] + rows[1]) / 2) < 10) continue;
    const base = crossing(before, y);
    if (base === null) continue;
    shifts.push(steepest(after, y, base) - steepest(before, y, base));
  }
  return { peak: Math.max(...shifts.map(Math.abs), 0), spread: Math.max(...shifts, 0) - Math.min(...shifts, 0) };
}

function fixed(value: number, digits = 1): string {
  return Number.isFinite(value) ? value.toFixed(digits) : 'n/d';
}

const browser = await launchBrowser();
try {
  for (const scenario of scenarios.filter((item) => !only || only.split(',').includes(item.name))) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: true });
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
    const before = await toFrame(await page.screenshot({ type: 'png' }));
    const born = page.evaluate(
      () =>
        new Promise<{ timeMs: number; intensity: number }>((resolve) =>
          document.querySelector('[data-stage]')?.addEventListener('calm:drop', (event) => resolve((event as CustomEvent<{ timeMs: number; intensity: number }>).detail), { once: true }),
        ),
    );
    if (scenario.input === 'tap') await page.touchscreen.tap(scenario.point[0], scenario.point[1]);
    else await page.mouse.move(scenario.point[0], scenario.point[1]);
    const { timeMs: bornAt, intensity } = await born;
    console.log(`\n== ${scenario.name} en (${scenario.point.join(', ')}), intensidad ${intensity}`);
    for (const time of times) {
      const target = bornAt + time * 1000;
      const now = await page.evaluate(() => performance.now());
      if (target > now) await page.clock.fastForward(Math.ceil(target - now));
      else await page.clock.runFor(16);
      await page.waitForTimeout(400);
      const drawn = await page.evaluate(() => (window as unknown as { __frameTimes: number[] }).__frameTimes.at(-1) ?? 0);
      const age = (drawn - bornAt) / 1000;
      const png = await page.screenshot({ type: 'png' });
      if (saveDir) await sharp(png).toFile(`${saveDir}/${scenario.name}-${time}.png`);
      const after = await toFrame(png);
      const shape = dropsModule.dropShape(age, intensity);
      const center: readonly [number, number] = scenario.point;
      const bloomPx = shape.bloomRadius * scalePx;
      const markPx = shape.markRadius * scalePx;
      const ringPx = shape.ring * scalePx;
      const peakShift = shape.amplitude * ((2 * Math.PI) / lambda) * 0.09 * scalePx;
      const parts: string[] = [`t=${time} (cuadro a ${fixed(age * 1000, 0)} ms, anillo ${fixed(ringPx, 0)} px)`];
      if (scenario.name === 'papel') {
        const centerMean = diskMean(before, after, center, 0.5 * markPx);
        const edge = annulusBins(before, after, center, 0.8 * markPx, 1.2 * markPx, 20);
        const closed = edge.filter((value) => value < centerMean - 2).length;
        parts.push(`marca: centro ${fixed(centerMean)}, orilla mínima ${fixed(Math.min(...edge))}, contorno más oscuro que el centro en ${closed}/${edge.length} sectores`);
      } else {
        const centerMean = diskMean(before, after, center, 0.6 * bloomPx);
        const rim = annulusBins(before, after, center, Math.max(0, bloomPx - 4), bloomPx + 3, 20);
        parts.push(
          `centro ${fixed(centerMean)} (de ${fixed(diskMean(before, after, center, 0.6 * bloomPx, 'before'), 0)} a ${fixed(diskMean(before, after, center, 0.6 * bloomPx, 'after'), 0)}, radio ${fixed(bloomPx)} px), orilla del centro (a ±4 px del borde) más oscura ${fixed(Math.min(...rim))}, media ${fixed(mean(rim))}`,
        );
        if (time >= 0.3 && ringPx > 25) {
          const ring = ringStats(before, after, center, ringPx);
          parts.push(
            `anillo: abajo pico ${fixed(ring.lowerPeak)} media ${fixed(ring.lowerMean)}, arriba pico ${fixed(ring.upperPeak)} media ${fixed(ring.upperMean)}, roto ${ring.broken}/${ring.valid} sectores`,
          );
        }
        if (scenario.name === 'reflejo') {
          const edge = edgeShift(before, after, [scenario.point[1] - 30, scenario.point[1] + 30], 1040, 1180);
          parts.push(`orilla del reflejo: desplazamiento máximo ${fixed(edge.peak)} px, oscilación ${fixed(edge.spread)} px; desplazamiento analítico del pico ${fixed(peakShift)} px`);
        }
      }
      console.log(parts.join('\n   '));
    }
    await context.close();
  }
} finally {
  await browser.close();
}
