import { expect, test, type Page } from '@playwright/test';
import { counters, drops, installCounters, openLive, watchDrops } from './support';

test.use({ viewport: { width: 1440, height: 900 }, hasTouch: true });

const sound = (page: Page) => page.getByRole('button', { name: 'Sonido' });
const ambientButton = (page: Page) => page.getByRole('button', { name: 'Ambiente' });

interface GestureLog {
  created: Array<{ sameTask: boolean; active: boolean }>;
  resumed: Array<{ sameTask: boolean }>;
  states: string[];
}

interface AudioChunkProbe {
  served: number;
}

async function watchContexts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const log = { created: [] as Array<{ sameTask: boolean; active: boolean }>, resumed: [] as Array<{ sameTask: boolean }>, contexts: [] as AudioContext[] };
    Object.assign(window, { __gesture: log });
    let sameTask = false;
    window.addEventListener(
      'click',
      () => {
        sameTask = true;
        setTimeout(() => {
          sameTask = false;
        }, 0);
      },
      true,
    );
    const Original = window.AudioContext;
    window.AudioContext = new Proxy(Original, {
      construct(target, args, newTarget) {
        const created = Reflect.construct(target, args, newTarget) as AudioContext;
        log.created.push({ sameTask, active: navigator.userActivation.isActive });
        log.contexts.push(created);
        return created;
      },
    });
    const resume = Original.prototype.resume;
    Original.prototype.resume = function (this: AudioContext) {
      log.resumed.push({ sameTask });
      return resume.call(this);
    };
  });
}

function gestureLog(page: Page): Promise<GestureLog> {
  return page.evaluate(() => {
    const log = (window as unknown as { __gesture: GestureLog & { contexts: AudioContext[] } }).__gesture;
    return { created: [...log.created], resumed: [...log.resumed], states: log.contexts.map((context) => context.state) };
  });
}

async function delayAudioChunk(page: Page, delayMs: number): Promise<AudioChunkProbe> {
  const probe = { served: 0 };
  await page.route('**/_astro/*.js', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (body.includes('createDynamicsCompressor')) {
      probe.served += 1;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    await route.fulfill({ response, body });
  });
  return probe;
}

async function delayAppChunk(page: Page, delayMs: number): Promise<AudioChunkProbe> {
  const probe = { served: 0 };
  await page.route('**/_astro/app.*.js', async (route) => {
    probe.served += 1;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    await route.continue();
  });
  return probe;
}

async function recordSceneAtClick(page: Page): Promise<void> {
  await page.evaluate(() => {
    const seen: Array<string | undefined> = [];
    Object.assign(window, { __sceneAtClick: seen });
    window.addEventListener('click', () => seen.push(document.documentElement.dataset.scene), true);
  });
}

function scenesAtClick(page: Page): Promise<Array<string | undefined>> {
  return page.evaluate(() => [...(window as unknown as { __sceneAtClick: Array<string | undefined> }).__sceneAtClick]);
}

async function turnOn(page: Page): Promise<void> {
  await sound(page).click();
  await expect(sound(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(sound(page)).not.toHaveAttribute('aria-busy', 'true', { timeout: 30_000 });
}

test('el sonido arranca apagado y el selector de ambiente oculto', async ({ page }) => {
  await openLive(page);
  await expect(sound(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(sound(page)).not.toHaveAttribute('aria-busy');
  await expect(page.locator('[data-ambient]')).toBeHidden();
  await expect(page.locator('[data-sound-note]')).toBeHidden();
});

test('encender muestra «cargando» sin cambiar el texto y luego queda encendido', async ({ page }) => {
  await openLive(page);
  await page.evaluate(() => {
    const history: string[] = [];
    Object.assign(window, { __soundHistory: history });
    const button = document.querySelector('[data-control="sound"]');
    if (!button) return;
    new MutationObserver(() =>
      history.push(`${button.getAttribute('aria-pressed')}/${button.getAttribute('aria-busy')}/${button.textContent}`),
    ).observe(button, { attributes: true, childList: true, characterData: true });
  });
  await turnOn(page);
  const history = await page.evaluate(() => (window as unknown as { __soundHistory: string[] }).__soundHistory);
  expect(history).toContain('true/true/Sonido');
  expect(history.at(-1)).toBe('true/null/Sonido');
  expect(history.every((entry) => entry.endsWith('/Sonido'))).toBe(true);
});

test('la primera vez el panel se abre solo, sin mover el foco, y se anuncia', async ({ page }) => {
  await openLive(page);
  await sound(page).click();
  await expect(ambientButton(page)).toBeVisible();
  await expect(ambientButton(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('radio', { name: 'Generado' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Grabado' })).not.toBeChecked();
  await expect(sound(page)).toBeFocused();
  await expect(page.locator('[data-ambient-live]')).toHaveText('El ambiente se puede cambiar con el botón Ambiente.');
});

test('apagar oculta el selector y la segunda vez el panel arranca cerrado', async ({ page }) => {
  await openLive(page);
  await turnOn(page);
  await expect(ambientButton(page)).toHaveAttribute('aria-expanded', 'true');
  await sound(page).click();
  await expect(sound(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-ambient]')).toBeHidden();
  await sound(page).click();
  await expect(sound(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(ambientButton(page)).toBeVisible();
  await expect(ambientButton(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('[data-ambient-panel]')).toBeHidden();
});

test('sin audio disponible se dice bajo el nombre hasta pulsar Sonido otra vez', async ({ page }) => {
  await page.addInitScript(() => {
    const window_ = window as unknown as Record<string, unknown>;
    window_.__RealAudioContext = window_.AudioContext;
    window_.__RealWebkitAudioContext = window_.webkitAudioContext;
    Reflect.deleteProperty(window, 'AudioContext');
    Reflect.deleteProperty(window, 'webkitAudioContext');
  });
  await openLive(page);
  await sound(page).click();
  const note = page.locator('[data-sound-note]');
  await expect(note).toBeVisible({ timeout: 30_000 });
  await expect(note).toHaveText('Sonido no disponible');
  await expect(sound(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('[data-ambient]')).toBeHidden();
  const box = await note.boundingBox();
  const brand = await page.getByRole('heading', { level: 1, name: 'Calm' }).boundingBox();
  expect(box?.x).toBeCloseTo(brand?.x ?? 0, 0);
  expect(box?.y ?? 0).toBeGreaterThan((brand?.y ?? 0) + (brand?.height ?? 0));
  await page.evaluate(() => {
    const window_ = window as unknown as Record<string, unknown>;
    window_.AudioContext = window_.__RealAudioContext;
    window_.webkitAudioContext = window_.__RealWebkitAudioContext;
  });
  await sound(page).click();
  await expect(note).toBeHidden();
  await expect(sound(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(sound(page)).not.toHaveAttribute('aria-busy', 'true', { timeout: 30_000 });
  await expect(ambientButton(page)).toBeVisible();
});

test('el primer toque con caché limpia y el módulo de audio demorado 3 s crea y reanuda el contexto dentro del gesto', async ({ page }) => {
  await watchContexts(page);
  const chunk = await delayAudioChunk(page, 3000);
  await openLive(page);
  await sound(page).hover();
  expect((await gestureLog(page)).created).toHaveLength(0);
  await sound(page).click();
  const atClick = await gestureLog(page);
  expect(chunk.served).toBe(1);
  expect(atClick.created).toEqual([{ sameTask: true, active: true }]);
  expect(atClick.resumed.length).toBeGreaterThan(0);
  expect(atClick.resumed.every((entry) => entry.sameTask)).toBe(true);
  await expect(sound(page)).toHaveAttribute('aria-busy', 'true');
  await expect(sound(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(sound(page)).not.toHaveAttribute('aria-busy', 'true', { timeout: 30_000 });
  await expect(sound(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-sound-note]')).toBeHidden();
  await expect(ambientButton(page)).toBeVisible();
  const settled = await gestureLog(page);
  expect(settled.created).toHaveLength(1);
  expect(settled.states).toEqual(['running']);
});

test('con el módulo de audio ya cargado, el primer toque también crea el contexto dentro del gesto', async ({ page }) => {
  await watchContexts(page);
  const chunk = await delayAudioChunk(page, 0);
  await openLive(page);
  await sound(page).hover();
  await expect.poll(() => chunk.served, { timeout: 30_000 }).toBe(1);
  await page.waitForTimeout(500);
  expect((await gestureLog(page)).created).toHaveLength(0);
  await sound(page).click();
  const atClick = await gestureLog(page);
  expect(atClick.created).toEqual([{ sameTask: true, active: true }]);
  expect(atClick.resumed.every((entry) => entry.sameTask)).toBe(true);
  await expect(sound(page)).not.toHaveAttribute('aria-busy', 'true', { timeout: 30_000 });
  await expect(page.locator('[data-sound-note]')).toBeHidden();
  expect((await gestureLog(page)).states).toEqual(['running']);
});

test('un clic en Sonido antes de que cargue la escena cuenta: el contexto nace en el gesto y al montar el sonido queda encendido con un solo contexto', async ({ page }) => {
  await watchContexts(page);
  const chunk = await delayAppChunk(page, 3000);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'pending');
  await expect(sound(page)).toBeVisible();
  await recordSceneAtClick(page);
  expect((await gestureLog(page)).created).toHaveLength(0);
  await sound(page).click();
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'pending');
  expect(await scenesAtClick(page)).toEqual(['pending']);
  const atClick = await gestureLog(page);
  expect(chunk.served).toBe(1);
  expect(atClick.created).toEqual([{ sameTask: true, active: true }]);
  expect(atClick.resumed.length).toBeGreaterThan(0);
  expect(atClick.resumed.every((entry) => entry.sameTask)).toBe(true);
  await expect(sound(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(sound(page)).toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
  await expect(sound(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(sound(page)).not.toHaveAttribute('aria-busy', 'true', { timeout: 30_000 });
  await expect(page.locator('[data-sound-note]')).toBeHidden();
  await expect(ambientButton(page)).toBeVisible();
  const settled = await gestureLog(page);
  expect(settled.created).toHaveLength(1);
  expect(settled.states).toEqual(['running']);
});

test('dos clics en Sonido antes de que cargue la escena la dejan apagada y sin contexto abierto', async ({ page }) => {
  await watchContexts(page);
  await delayAppChunk(page, 3000);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'pending');
  await recordSceneAtClick(page);
  await sound(page).click();
  await sound(page).click();
  expect(await scenesAtClick(page)).toEqual(['pending', 'pending']);
  await expect(sound(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(sound(page)).not.toHaveAttribute('aria-busy');
  await expect(page.locator('html')).toHaveAttribute('data-scene', 'live', { timeout: 90_000 });
  await expect(sound(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(sound(page)).not.toHaveAttribute('aria-busy');
  await expect(page.locator('[data-ambient]')).toBeHidden();
  const settled = await gestureLog(page);
  expect(settled.created).toHaveLength(1);
  expect(settled.states).toEqual(['closed']);
});

test('cada gota suena desde su evento y la pausa las silencia', async ({ page }) => {
  await installCounters(page);
  await openLive(page);
  await watchDrops(page);
  await turnOn(page);
  const before = await counters(page);
  await page.touchscreen.tap(700, 300);
  await expect.poll(async () => (await counters(page)).bufferSources, { timeout: 15_000 }).toBeGreaterThan(before.bufferSources);
  expect((await drops(page)).some((drop) => Math.abs(drop.x - 700 / 1440) < 0.01)).toBe(true);

  await page.getByRole('button', { name: 'Pausa' }).click();
  await expect(page.getByRole('button', { name: 'Pausa' })).toHaveAttribute('aria-pressed', 'true');
  const paused = await counters(page);
  const seen = (await drops(page)).length;
  await page.touchscreen.tap(900, 320);
  await page.waitForTimeout(800);
  expect((await counters(page)).bufferSources).toBe(paused.bufferSources);
  expect((await drops(page)).length).toBe(seen);

  await page.getByRole('button', { name: 'Pausa' }).click();
  await expect(page.getByRole('button', { name: 'Pausa' })).toHaveAttribute('aria-pressed', 'false');
  await page.touchscreen.tap(900, 320);
  await expect.poll(async () => (await counters(page)).bufferSources, { timeout: 15_000 }).toBeGreaterThan(paused.bufferSources);
});

test.describe('movimiento reducido', () => {
  test.use({ reducedMotion: 'reduce' });

  test('la gota de un toque suena aunque el anillo quede fijo', async ({ page }) => {
    await installCounters(page);
    await openLive(page);
    await watchDrops(page);
    await turnOn(page);
    await expect(page.getByRole('button', { name: 'Pausa' })).toHaveAttribute('aria-pressed', 'false');
    const before = await counters(page);
    await page.touchscreen.tap(700, 300);
    await expect.poll(async () => (await counters(page)).bufferSources, { timeout: 15_000 }).toBeGreaterThan(before.bufferSources);
    expect(await drops(page)).toHaveLength(1);
    await expect(page.getByRole('button', { name: 'Pausa' })).toHaveAttribute('aria-pressed', 'false');
  });
});
