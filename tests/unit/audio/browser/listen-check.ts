import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';

interface Block {
  time: number;
  rms: number;
}

interface AmbientReadout {
  selected: string;
  playing: string;
  pending: string;
  failed: string;
  selectValue: string;
  status: string;
}

const root = join(import.meta.dirname, '..', '..', '..', '..');
const holeFloor = 1e-3;
const offFloor = 2e-3;
const designLevel = 0.03 * 0.8;
const levelToleranceDb = 4;
const results: Array<{ name: string; ok: boolean }> = [];

function check(name: string, ok: boolean, detail: unknown): void {
  results.push({ name, ok });
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${name} ${JSON.stringify(detail)}`);
}

function decibels(value: number): number {
  return value > 0 ? Number((20 * Math.log10(value)).toFixed(1)) : Number.NEGATIVE_INFINITY;
}

function installTap(): void {
  const scope = window as unknown as Record<string, unknown> & { AudioContext: typeof AudioContext };
  const blocks: Array<[number, number]> = [];
  const contexts: AudioContext[] = [];
  scope['__blocks'] = blocks;
  scope['__contexts'] = contexts;
  const Original = scope.AudioContext;
  scope.AudioContext = new Proxy(Original, {
    construct(target, args, newTarget) {
      const created = Reflect.construct(target, args, newTarget) as AudioContext;
      contexts.push(created);
      return created;
    },
  });
  const originalConnect = AudioNode.prototype.connect as (this: AudioNode, ...args: unknown[]) => unknown;
  const tapped = new WeakSet<object>();
  AudioNode.prototype.connect = function patched(this: AudioNode, destination: unknown, ...rest: unknown[]): unknown {
    const result = originalConnect.call(this, destination, ...rest);
    if (destination instanceof AudioDestinationNode && this instanceof DynamicsCompressorNode && !tapped.has(this.context)) {
      tapped.add(this.context);
      const context = this.context as AudioContext;
      const processor = context.createScriptProcessor(1024, 2, 2);
      processor.onaudioprocess = (event) => {
        const left = event.inputBuffer.getChannelData(0);
        const right = event.inputBuffer.getChannelData(1);
        let sum = 0;
        for (let index = 0; index < left.length; index += 1) sum += (left[index] ?? 0) ** 2 + (right[index] ?? 0) ** 2;
        blocks.push([event.playbackTime, Math.sqrt(sum / (left.length * 2))]);
      };
      originalConnect.call(this, processor);
      originalConnect.call(processor, context.destination);
    }
    return result;
  } as typeof AudioNode.prototype.connect;
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      probe.close(() => resolve(port));
    });
  });
}

async function waitForServer(url: string): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    const response = await fetch(url).catch(() => null);
    if (response?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`el servidor no respondió en ${url}`);
}

class ListenPage {
  readonly requests: string[] = [];
  readonly consoleErrors: string[] = [];
  readonly pageErrors: string[] = [];
  readonly page: Page;

  constructor(page: Page) {
    this.page = page;
    page.on('request', (request) => {
      if (request.url().includes('ambient-trickle')) this.requests.push(request.url().split('/').pop() ?? '');
    });
    page.on('console', (message) => {
      if (message.type() === 'error') this.consoleErrors.push(message.text());
    });
    page.on('pageerror', (error) => this.pageErrors.push(String(error)));
  }

  async open(base: string): Promise<void> {
    await this.page.goto(`${base}/audio/listen.html`);
    await this.page.waitForFunction(() => document.getElementById('status')?.textContent?.includes('apagado') === true);
  }

  async turnOn(): Promise<void> {
    await this.page.click('#toggle');
    await this.page.waitForFunction(() => document.getElementById('status')?.textContent?.includes('sonando') === true, undefined, { timeout: 20_000 });
  }

  async turnOff(): Promise<void> {
    await this.page.click('#toggle');
    await this.page.waitForFunction(() => document.getElementById('status')?.textContent?.includes('apagado') === true);
  }

  readout(): Promise<AmbientReadout> {
    return this.page.evaluate(() => ({
      selected: document.getElementById('ambient-selected')?.textContent ?? '',
      playing: document.getElementById('ambient-playing')?.textContent ?? '',
      pending: document.getElementById('ambient-pending')?.textContent ?? '',
      failed: document.getElementById('ambient-failed')?.textContent ?? '',
      selectValue: (document.getElementById('ambient') as HTMLSelectElement).value,
      status: document.getElementById('status')?.textContent ?? '',
    }));
  }

  waitFor(field: 'selected' | 'playing' | 'pending' | 'failed', value: string, timeout = 8000): Promise<unknown> {
    const id = `ambient-${field}`;
    return this.page.waitForFunction(({ id: target, expected }) => document.getElementById(target)?.textContent === expected, { id, expected: value }, { timeout });
  }

  choose(kind: 'procedural' | 'recording'): Promise<unknown> {
    return this.page.selectOption('#ambient', kind);
  }

  clock(): Promise<number> {
    return this.page.evaluate(() => ((window as unknown as { __contexts: AudioContext[] }).__contexts.at(-1)?.currentTime ?? 0));
  }

  contextCount(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as { __contexts: AudioContext[] }).__contexts.length);
  }

  contextState(): Promise<string> {
    return this.page.evaluate(() => (window as unknown as { __contexts: AudioContext[] }).__contexts.at(-1)?.state ?? 'sin contexto');
  }

  blocks(): Promise<Block[]> {
    return this.page.evaluate(() =>
      (window as unknown as { __blocks: Array<[number, number]> }).__blocks.map(([time, rms]) => ({ time, rms })),
    );
  }

  async between(from: number, to: number): Promise<Block[]> {
    return (await this.blocks()).filter((block) => block.time >= from && block.time <= to);
  }

  async pause(ms: number): Promise<void> {
    await this.page.waitForTimeout(ms);
  }
}

function smoothed(blocks: Block[], width = 5): number[] {
  const values: number[] = [];
  for (let index = 0; index + width <= blocks.length; index += 1) {
    const slice = blocks.slice(index, index + width);
    values.push(Math.sqrt(slice.reduce((sum, block) => sum + block.rms ** 2, 0) / width));
  }
  return values;
}

function mean(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function longestGap(blocks: Block[]): number {
  let gap = 0;
  for (let index = 1; index < blocks.length; index += 1) gap = Math.max(gap, (blocks[index]?.time ?? 0) - (blocks[index - 1]?.time ?? 0));
  return gap;
}

async function expectNoSilence(label: string, listen: ListenPage, from: number, to: number, baseline: number): Promise<void> {
  const blocks = await listen.between(from, to);
  const windows = smoothed(blocks);
  const average = mean(windows);
  const quietest = Math.min(...blocks.map((block) => block.rms));
  const lowest = Math.min(...windows);
  const offset = decibels(average) - decibels(designLevel);
  check(
    `${label}: sin silencio y cerca del nivel de diseño`,
    blocks.length > 20 && quietest > holeFloor && lowest > holeFloor && Math.abs(offset) < levelToleranceDb && longestGap(blocks) < 0.15,
    {
      blocks: blocks.length,
      designDb: decibels(designLevel),
      lastBaselineDb: decibels(baseline),
      meanDb: decibels(average),
      meanOffsetDb: Number(offset.toFixed(1)),
      lowestWindowDb: decibels(lowest),
      lowestBlockDb: decibels(quietest),
      longestGapMs: Math.round(longestGap(blocks) * 1000),
    },
  );
}

async function expectSuspendedSilence(label: string, listen: ListenPage): Promise<void> {
  await listen.page.waitForFunction(() => (window as unknown as { __contexts: AudioContext[] }).__contexts.at(-1)?.state === 'suspended', undefined, { timeout: 5000 });
  const end = await listen.clock();
  const tail = await listen.between(end - 0.08, end);
  const peak = tail.length === 0 ? 0 : Math.max(...tail.map((block) => block.rms));
  check(`${label}: el contexto queda suspendido y la cola es silencio`, tail.length > 0 && peak < offFloor, { tailBlocks: tail.length, tailPeakDb: decibels(peak) });
}

async function expectStillSuspended(label: string, listen: ListenPage): Promise<void> {
  const before = await listen.clock();
  await listen.pause(500);
  const after = await listen.clock();
  const state = await listen.contextState();
  check(`${label}: el contexto sigue suspendido, sin tiempo de audio corriendo`, state === 'suspended' && after === before, { state, before, after });
}

async function baselineOf(listen: ListenPage, seconds: number): Promise<number> {
  const end = await listen.clock();
  const blocks = await listen.between(end - seconds, end);
  return mean(smoothed(blocks));
}

async function freshPage(browser: Browser): Promise<ListenPage> {
  const context = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  const page = await context.newPage();
  await page.addInitScript(installTap);
  return new ListenPage(page);
}

async function hotSwitch(browser: Browser, base: string): Promise<void> {
  const listen = await freshPage(browser);
  await listen.page.route('**/ambient-trickle.m4a', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.continue();
  });
  await listen.open(base);
  const initial = await listen.readout();
  check('arranque: procedural elegido, nada suena, nada pendiente ni fallido', initial.selected === 'procedural' && initial.playing === 'ninguno' && initial.pending === 'no' && initial.failed === 'no', initial);
  check('arranque: no hay descarga de la grabación', listen.requests.length === 0, listen.requests);

  await listen.turnOn();
  await listen.waitFor('playing', 'procedural');
  await listen.pause(2500);
  check('encendido: sigue sin descargar la grabación', listen.requests.length === 0, listen.requests);
  const baseline = await baselineOf(listen, 2);
  check('encendido: el procedural suena a un nivel audible', baseline > 0.005, { baselineDb: decibels(baseline) });

  const startedAt = await listen.clock();
  await listen.choose('recording');
  const pending = await listen.readout();
  check('elegir la grabación: pendiente al instante y el procedural sigue sonando', pending.selected === 'grabación' && pending.pending === 'sí' && pending.playing === 'procedural' && pending.status.includes('sonando'), pending);
  await listen.waitFor('playing', 'grabación');
  const arrivedAt = await listen.clock();
  const crossed = await listen.readout();
  check('al decodificar: suena la grabación, ya no está pendiente y el estado sigue en sonando', crossed.playing === 'grabación' && crossed.pending === 'no' && crossed.failed === 'no' && crossed.status.includes('sonando'), crossed);
  check('la descarga empezó con el sonido encendido y fue una sola, en m4a', listen.requests.length === 1 && listen.requests[0] === 'ambient-trickle.m4a', listen.requests);
  await listen.pause(2200);
  await expectNoSilence('procedural a grabación (espera y fundido)', listen, startedAt, arrivedAt + 1.6, baseline);
  await expectNoSilence('procedural a grabación (solo el fundido)', listen, arrivedAt - 0.1, arrivedAt + 1.6, baseline);

  const backAt = await listen.clock();
  await listen.choose('procedural');
  const back = await listen.readout();
  check('volver al procedural: suena el procedural de inmediato, sin pendiente', back.playing === 'procedural' && back.selected === 'procedural' && back.pending === 'no', back);
  await listen.pause(2200);
  await expectNoSilence('grabación a procedural', listen, backAt - 0.1, backAt + 1.6, baseline);
  check('volver al procedural no descarga de nuevo', listen.requests.length === 1, listen.requests);

  const againAt = await listen.clock();
  await listen.choose('recording');
  const again = await listen.readout();
  check('elegir la grabación otra vez: suena al instante, sin pendiente', again.playing === 'grabación' && again.pending === 'no', again);
  await listen.pause(2200);
  await expectNoSilence('procedural a grabación, segunda vez', listen, againAt - 0.1, againAt + 1.6, baseline);
  check('la segunda vez tampoco descarga', listen.requests.length === 1, listen.requests);

  check('un solo contexto de audio y sigue corriendo', (await listen.contextCount()) === 1 && (await listen.contextState()) === 'running', { contexts: await listen.contextCount(), state: await listen.contextState() });
  check('sin errores en consola ni en la página', listen.consoleErrors.length === 0 && listen.pageErrors.length === 0, { console: listen.consoleErrors, page: listen.pageErrors });
  await listen.page.context().close();
}

async function forcedFailure(browser: Browser, base: string): Promise<void> {
  const listen = await freshPage(browser);
  await listen.page.route('**/ambient-trickle.*', (route) => route.fulfill({ status: 404, body: 'no existe' }));
  await listen.open(base);
  await listen.turnOn();
  await listen.pause(2500);
  const baseline = await baselineOf(listen, 2);
  const startedAt = await listen.clock();
  await listen.choose('recording');
  await listen.waitFor('failed', 'sí');
  const failed = await listen.readout();
  check('404: la elección vuelve a procedural, marca el fallo y sigue sonando', failed.selected === 'procedural' && failed.selectValue === 'procedural' && failed.playing === 'procedural' && failed.pending === 'no' && failed.failed === 'sí' && failed.status.includes('sonando'), failed);
  check('404: probó el m4a y después el mp3', listen.requests.join(',') === 'ambient-trickle.m4a,ambient-trickle.mp3', listen.requests);
  await listen.pause(1500);
  await expectNoSilence('fallo con 404', listen, startedAt, (await listen.clock()) - 0.2, baseline);

  await listen.page.unroute('**/ambient-trickle.*');
  const retryAt = await listen.clock();
  await listen.choose('recording');
  const retrying = await listen.readout();
  check('reintento: limpia el fallo y queda pendiente', retrying.failed === 'no' && retrying.selected === 'grabación' && retrying.playing === 'procedural', retrying);
  await listen.waitFor('playing', 'grabación');
  const recovered = await listen.readout();
  check('reintento: la grabación suena y no hay fallo', recovered.playing === 'grabación' && recovered.failed === 'no' && recovered.pending === 'no', recovered);
  check('reintento: volvió a pedir el m4a', listen.requests.slice(2).join(',') === 'ambient-trickle.m4a', listen.requests);
  await listen.pause(2000);
  await expectNoSilence('reintento tras el fallo', listen, retryAt - 0.1, (await listen.clock()) - 0.1, baseline);
  const harmful = listen.consoleErrors.filter((text) => !text.includes('404'));
  check('404: la consola solo trae los 404 provocados', harmful.length === 0 && listen.pageErrors.length === 0, { console: listen.consoleErrors, page: listen.pageErrors });
  await listen.page.context().close();
}

async function noDownloadWithoutSound(browser: Browser, base: string): Promise<void> {
  const listen = await freshPage(browser);
  await listen.open(base);
  await listen.choose('recording');
  await listen.pause(1000);
  const saved = await listen.readout();
  check('sin sonido: la elección se guarda', saved.selected === 'grabación' && saved.playing === 'ninguno' && saved.pending === 'no', saved);
  check('sin sonido: no se descarga nada', listen.requests.length === 0, listen.requests);
  await listen.turnOn();
  await listen.waitFor('playing', 'grabación', 12_000);
  check('al encender: la grabación elegida entra y se descarga una vez', listen.requests.join(',') === 'ambient-trickle.m4a', listen.requests);
  await listen.pause(1500);
  const baseline = await baselineOf(listen, 1);
  check('al encender con la grabación: suena', baseline > 0.005, { baselineDb: decibels(baseline) });

  await listen.turnOff();
  const off = await listen.readout();
  check('apagado: no suena nada y la elección se conserva', off.playing === 'ninguno' && off.selected === 'grabación' && off.pending === 'no', off);
  await expectSuspendedSilence('apagado', listen);
  await listen.turnOn();
  await listen.waitFor('playing', 'grabación');
  check('encender otra vez: vuelve la grabación sin descargar de nuevo', listen.requests.length === 1, listen.requests);
  await listen.page.context().close();
}

async function switchWhileOff(browser: Browser, base: string): Promise<void> {
  const listen = await freshPage(browser);
  await listen.page.route('**/ambient-trickle.m4a', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    await route.continue();
  });
  await listen.open(base);
  await listen.turnOn();
  await listen.pause(800);
  await listen.choose('recording');
  await listen.turnOff();
  const midway = await listen.readout();
  check('apagar a media descarga: nada suena y la descarga sigue pendiente', midway.playing === 'ninguno' && midway.pending === 'sí', midway);
  await expectSuspendedSilence('apagado a media descarga', listen);
  await listen.waitFor('pending', 'no', 10_000);
  await listen.pause(500);
  const done = await listen.readout();
  check('terminó la descarga con el sonido apagado: sigue sin sonar nada', done.playing === 'ninguno' && done.selected === 'grabación' && done.pending === 'no' && done.failed === 'no', done);
  await expectStillSuspended('descarga terminada con el sonido apagado', listen);
  await listen.turnOn();
  await listen.waitFor('playing', 'grabación');
  await listen.pause(1500);
  const resumed = await listen.blocks();
  const last = smoothed(resumed.slice(-60));
  check('al encender suena lo elegido, la grabación', mean(last) > 0.005 && listen.requests.length === 1, { levelDb: decibels(mean(last)), requests: listen.requests });
  await listen.page.context().close();
}

async function main(): Promise<void> {
  const workdir = await mkdtemp(join(tmpdir(), 'calm-listen-'));
  let server: ChildProcess | null = null;
  let browser: Browser | null = null;
  try {
    await cp(join(root, 'public', 'audio'), join(workdir, 'audio'), { recursive: true });
    const port = await freePort();
    server = spawn(process.execPath, [join(root, 'scripts', 'serve.ts'), String(port)], {
      cwd: root,
      env: { ...process.env, CALM_DIST: workdir },
      stdio: 'ignore',
    });
    const guard = setTimeout(() => server?.kill(), 600_000);
    guard.unref();
    const base = `http://127.0.0.1:${port}`;
    await waitForServer(`${base}/audio/listen.html`);
    browser = await chromium.launch();
    console.log(`Chromium ${browser.version()} en ${base} con ${join(workdir, 'audio')}`);
    await hotSwitch(browser, base);
    await forcedFailure(browser, base);
    await noDownloadWithoutSound(browser, base);
    await switchWhileOff(browser, base);
  } finally {
    await browser?.close();
    server?.kill();
    await rm(workdir, { recursive: true, force: true });
  }
  const failed = results.filter((result) => !result.ok);
  console.log(`\n${results.length - failed.length} de ${results.length} comprobaciones pasaron`);
  if (failed.length > 0) {
    for (const result of failed) console.log(`FALLÓ: ${result.name}`);
    process.exitCode = 1;
  }
}

await main();
