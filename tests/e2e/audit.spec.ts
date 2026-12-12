import { expect, test, type Page } from '@playwright/test';
import { counters, installCounters, openLive, scrollAndSettle, untilQuiet } from './support';

test.use({ viewport: { width: 1440, height: 900 }, hasTouch: true });

const sound = (page: Page) => page.getByRole('button', { name: 'Sonido' });
const audioChunk = '**/_astro/audio.*.js';

async function turnOn(page: Page): Promise<void> {
  await sound(page).click();
  await expect(sound(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(sound(page)).not.toHaveAttribute('aria-busy', 'true', { timeout: 30_000 });
}

async function openPanel(page: Page): Promise<void> {
  const toggle = page.getByRole('button', { name: 'Ambiente' });
  if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
}

test('con el módulo de audio retrasado, Sonido marca «cargando» desde el toque', async ({ page }) => {
  await page.route(audioChunk, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await route.continue();
  });
  await openLive(page);
  await sound(page).tap();
  await expect(sound(page)).toHaveAttribute('aria-busy', 'true', { timeout: 500 });
  await expect(sound(page)).toHaveAttribute('aria-pressed', 'true', { timeout: 500 });
  await page.waitForTimeout(1200);
  await expect(sound(page)).toHaveAttribute('aria-busy', 'true');
  await expect(sound(page)).not.toHaveAttribute('aria-busy', 'true', { timeout: 30_000 });
  await expect(sound(page)).toHaveAttribute('aria-pressed', 'true');
});

test('si el módulo de audio no llega, quita «cargando» y el aviso es una región de estado', async ({ page }) => {
  await page.route(audioChunk, (route) => route.abort());
  await openLive(page);
  const note = page.locator('[data-sound-note]');
  await expect(note).toHaveAttribute('role', 'status');
  await expect(note).toHaveText('');
  await sound(page).tap();
  await expect(note).toHaveText('Sonido no disponible', { timeout: 30_000 });
  await expect(sound(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(sound(page)).not.toHaveAttribute('aria-busy');
  await expect(page.getByRole('status').filter({ hasText: 'Sonido no disponible' })).toHaveCount(1);
  await sound(page).tap();
  await expect(note).toHaveText('Sonido no disponible', { timeout: 30_000 });
  await expect(sound(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(sound(page)).not.toHaveAttribute('aria-busy');
});

test('los controles: región con nombre, idioma accesible, subrayado con transición y sin zoom por doble toque', async ({ page }) => {
  await openLive(page);
  const bar = page.getByRole('region', { name: 'Controles' });
  await expect(bar).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Sonido' })).toBeVisible();
  await expect(bar.getByRole('button', { name: 'Pausa' })).toBeVisible();
  const language = bar.getByRole('link');
  await expect(language).toHaveAccessibleName(/^ES \/ EN\b.*English$/);
  await expect(language).toHaveAttribute('hreflang', 'en');
  await expect(language.locator('[lang="en"]')).toHaveText('English');
  await expect(language.locator('[aria-hidden]')).toHaveCount(0);

  for (const name of ['Sonido', 'Pausa']) {
    const timing = await page.getByRole('button', { name }).evaluate((element) => {
      const style = getComputedStyle(element);
      return { property: style.transitionProperty, duration: style.transitionDuration };
    });
    expect(timing.property).toBe('text-decoration-color');
    const milliseconds = Number.parseFloat(timing.duration) * 1000;
    expect(milliseconds).toBeGreaterThanOrEqual(150);
    expect(milliseconds).toBeLessThanOrEqual(250);
  }
  const decoration = () =>
    page.getByRole('button', { name: 'Pausa' }).evaluate((element) => getComputedStyle(element).textDecorationColor);
  expect(await decoration()).toBe('rgba(0, 0, 0, 0)');
  await page.getByRole('button', { name: 'Pausa' }).click();
  await expect.poll(decoration).toBe('rgb(39, 47, 52)');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  const reduced = await sound(page).evaluate((element) => getComputedStyle(element).transitionProperty);
  expect(reduced).toBe('none');

  expect(await page.evaluate(() => getComputedStyle(document.body).touchAction)).toBe('manipulation');
});

test.describe('las descripciones del ambiente sin viudas', () => {
  for (const [width, height] of [
    [390, 844],
    [1440, 900],
  ] as const) {
    test(`en español a ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openLive(page);
      await turnOn(page);
      await openPanel(page);
      const lines = await page.evaluate(() =>
        ['procedural', 'recording'].map((kind) => {
          const element = document.getElementById(`ambient-${kind}-description`);
          if (!element) return null;
          const tops: number[] = [];
          const words: number[] = [];
          const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            for (const match of (node.nodeValue ?? '').matchAll(/\S+/g)) {
              const range = document.createRange();
              range.setStart(node, match.index ?? 0);
              range.setEnd(node, (match.index ?? 0) + match[0].length);
              const top = Math.round(range.getBoundingClientRect().top);
              const last = tops.length - 1;
              if (last >= 0 && Math.abs((tops[last] ?? 0) - top) < 4) words[last] = (words[last] ?? 0) + 1;
              else {
                tops.push(top);
                words.push(1);
              }
            }
          }
          return { textWrap: getComputedStyle(element).textWrap, lines: words.length, lastLineWords: words.at(-1) ?? 0 };
        }),
      );
      for (const entry of lines) {
        expect(entry?.textWrap).toBe('balance');
        expect(entry?.lines).toBeGreaterThan(1);
        expect(entry?.lastLineWords).toBeGreaterThan(1);
      }
    });
  }
});

test.describe('panel de ambiente con texto al 200 %', () => {
  test('en 320×568 el panel se queda sobre los controles y se desplaza solo', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await openLive(page);
    await page.addStyleTag({ content: 'html{font-size:200%}' });
    await turnOn(page);
    await openPanel(page);
    const geometry = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('[data-ambient-panel]');
      const bar = document.querySelector('section[aria-label]');
      if (!panel || !bar) return null;
      return {
        panelBottom: panel.getBoundingClientRect().bottom,
        barTop: bar.getBoundingClientRect().top,
        overflowY: getComputedStyle(panel).overflowY,
        scrolls: panel.scrollHeight > panel.clientHeight,
        optionsClipped: Array.from(panel.querySelectorAll<HTMLElement>('[data-ambient-option]')).filter(
          (option) => option.scrollHeight > option.clientHeight,
        ).length,
        horizontalScroll: panel.scrollWidth > panel.clientWidth,
      };
    });
    expect(geometry).not.toBeNull();
    expect(geometry?.overflowY).toBe('auto');
    expect(geometry?.scrolls).toBe(true);
    expect(geometry?.optionsClipped).toBe(0);
    expect(geometry?.horizontalScroll).toBe(false);
    expect(geometry?.panelBottom ?? 1e9).toBeLessThanOrEqual(geometry?.barTop ?? 0);
  });

  test('con texto normal el panel no se desplaza y deja lugar al anillo de foco', async ({ page }) => {
    await openLive(page);
    await turnOn(page);
    await openPanel(page);
    const state = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('[data-ambient-panel]');
      return panel ? { scrolls: panel.scrollHeight > panel.clientHeight } : null;
    });
    expect(state?.scrolls).toBe(false);
    const room = await page.evaluate(() => {
      const panel = document.querySelector<HTMLElement>('[data-ambient-panel]');
      const label = document.querySelector<HTMLElement>('[data-ambient-option="procedural"]');
      if (!panel || !label) return null;
      const outer = panel.getBoundingClientRect();
      const inner = label.getBoundingClientRect();
      return { left: inner.left - outer.left, top: inner.top - outer.top, right: outer.right - inner.right };
    });
    expect(room?.left ?? 0).toBeGreaterThanOrEqual(4);
    expect(room?.top ?? 0).toBeGreaterThanOrEqual(4);
    expect(room?.right ?? 0).toBeGreaterThanOrEqual(4);
  });
});

test.describe('sin JavaScript', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 }, isMobile: true });

  test('el enlace de idioma conserva su ancho y queda a la izquierda', async ({ page }) => {
    await page.goto('/');
    const box = await page.locator('a[hreflang]').boundingBox();
    expect(box?.x).toBeCloseTo(20, 0);
    expect(box?.width ?? 1e9).toBeLessThan(120);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  });
});

test.describe('sin WebGL2 con JavaScript', () => {
  test('la sección nace a una altura de pantalla y no se acorta después', async ({ page }) => {
    await page.addInitScript(() => {
      Reflect.deleteProperty(window, 'WebGL2RenderingContext');
      document.addEventListener('DOMContentLoaded', () => {
        const section = document.querySelector<HTMLElement>('[data-tramo]');
        Object.assign(window, {
          __born: { scene: document.documentElement.dataset.scene, height: section?.offsetHeight, inner: window.innerHeight },
        });
      });
    });
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('data-scene', 'static');
    const born = await page.evaluate(() => (window as unknown as { __born: { scene: string; height: number; inner: number } }).__born);
    expect(born.scene).toBe('static');
    expect(born.height).toBe(born.inner);
  });
});

test.describe('?perf&quality', () => {
  test('fija el nivel pedido, lo marca como fijo y baja la resolución', async ({ page }) => {
    await openLive(page, '/?perf&quality=3');
    const panel = page.locator('[data-perf-panel]');
    await expect(panel).toContainText('3 (mínima, fija)', { timeout: 30_000 });
    await expect(panel).toContainText('escala 0.60', { timeout: 30_000 });
  });
});

test.describe('gotas autónomas', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const live = new Set<number>();
      Object.assign(window, { __ambientTimers: live });
      const set = window.setTimeout.bind(window);
      const clear = window.clearTimeout.bind(window);
      window.setTimeout = ((callback: TimerHandler, delay?: number, ...args: unknown[]) => {
        const id: number = set(
          (...inner: unknown[]) => {
            live.delete(id);
            if (typeof callback === 'function') callback(...inner);
          },
          delay,
          ...args,
        );
        if ((delay ?? 0) >= 3000 && (delay ?? 0) <= 16000) live.add(id);
        return id;
      }) as typeof window.setTimeout;
      window.clearTimeout = ((id?: number) => {
        if (id !== undefined) live.delete(id);
        clear(id);
      }) as typeof window.clearTimeout;
    });
  });

  const pending = (page: Page) =>
    page.evaluate(() => (window as unknown as { __ambientTimers: Set<number> }).__ambientTimers.size);

  test('no queda temporizador con la pausa ni con la pestaña oculta, y vuelve al reanudar', async ({ page }) => {
    await openLive(page);
    await expect.poll(() => pending(page)).toBe(1);
    await page.getByRole('button', { name: 'Pausa' }).click();
    await expect.poll(() => pending(page)).toBe(0);
    await page.getByRole('button', { name: 'Pausa' }).click();
    await expect.poll(() => pending(page)).toBe(1);
    const visibility = (state: 'hidden' | 'visible') =>
      page.evaluate((next) => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => next });
        document.dispatchEvent(new Event('visibilitychange'));
      }, state);
    await visibility('hidden');
    await expect.poll(() => pending(page)).toBe(0);
    await visibility('visible');
    await expect.poll(() => pending(page)).toBe(1);
  });

  test('con movimiento reducido no se arma ninguno', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openLive(page);
    await page.waitForTimeout(1500);
    expect(await pending(page)).toBe(0);
  });
});

test('un cambio de scroll pide un solo cuadro y dibuja uno', async ({ page }) => {
  await installCounters(page);
  await openLive(page);
  await page.getByRole('button', { name: 'Pausa' }).click();
  await expect(page.getByRole('button', { name: 'Pausa' })).toHaveAttribute('aria-pressed', 'true');
  await untilQuiet(page);
  for (const progress of [0.5, 1, 0.5, 0]) {
    const before = await counters(page);
    const { draws } = await scrollAndSettle(page, progress);
    const after = await counters(page);
    expect(draws).toBe(1);
    expect(after.rafRequests - before.rafRequests).toBe(1);
  }
});
