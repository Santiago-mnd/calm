import { describe, expect, it } from 'vitest';
import { createPerf, type Perf } from '../../src/lib/perf';
import { isPerfEnabled, mountPerfPanel, type PanelClipboard, type PanelTimers } from '../../src/lib/perf-panel';
import { byText, FakeElement, FakePageDocument } from './support/fake-dom';

interface Timer {
  readonly id: number;
  readonly callback: () => void;
  readonly delayMs: number;
}

function setup(options: { search?: string; clipboard?: PanelClipboard | null } = {}) {
  const page = new FakePageDocument();
  const perf: Perf = createPerf({ userAgent: '', dpr: 2, posterMs: 0 });
  let clock = 0;
  let nextTimer = 1;
  const timers: Timer[] = [];
  const cleared: number[] = [];
  const timerApi: PanelTimers = {
    set(callback, delayMs) {
      const timer = { id: nextTimer++, callback, delayMs };
      timers.push(timer);
      return timer.id;
    },
    clear(handle) {
      cleared.push(handle as number);
      const index = timers.findIndex((timer) => timer.id === handle);
      if (index >= 0) timers.splice(index, 1);
    },
  };
  const panel = mountPerfPanel(perf, {
    document: page.asDocument(),
    search: options.search ?? '?perf',
    now: () => clock,
    timers: timerApi,
    ...(options.clipboard === undefined ? { clipboard: null } : { clipboard: options.clipboard }),
  });
  return {
    page,
    perf,
    panel,
    timers,
    cleared,
    at(time: number) {
      clock = time;
    },
    root: page.body.children[0] as FakeElement | undefined,
  };
}

function part(root: FakeElement | undefined, attribute: string): FakeElement {
  const found = root?.find((node) => node.attributes.has(attribute));
  if (!found) throw new Error(`Falta ${attribute}`);
  return found;
}

describe('isPerfEnabled', () => {
  it('solo con el parámetro perf', () => {
    expect(isPerfEnabled('?perf')).toBe(true);
    expect(isPerfEnabled('?perf=1')).toBe(true);
    expect(isPerfEnabled('?a=1&perf')).toBe(true);
    expect(isPerfEnabled('')).toBe(false);
    expect(isPerfEnabled('?performance')).toBe(false);
    expect(isPerfEnabled('?a=perf')).toBe(false);
  });
});

describe('mountPerfPanel', () => {
  it('no crea nada sin ?perf', () => {
    const { page, panel } = setup({ search: '?otra=1' });
    expect(panel).toBeNull();
    expect(page.body.children).toHaveLength(0);
  });

  it('con ?perf crea el panel con botones reales, un campo para el modelo y el resultado', () => {
    const { root, panel } = setup();
    expect(panel).not.toBeNull();
    expect(root?.tagName).toBe('aside');
    expect(root?.getAttribute('aria-label')).toBe('Medidor de rendimiento');
    const labels = root?.findAll((node) => node.tagName === 'button').map((node) => node.textContent);
    expect(labels).toEqual(['Reposo 20 s', 'Scroll 20 s', 'Toques 20 s', 'Recorrido largo', 'Detener', 'Copiar']);
    expect(root?.findAll((node) => node.tagName === 'button').every((node) => node.type === 'button')).toBe(true);
    expect(root?.find((node) => node.tagName === 'input')?.getAttribute('aria-label')).toBe('Modelo del dispositivo');
    expect(part(root, 'data-perf-output').textContent).toContain('Sin ventanas medidas todavía');
  });

  it('anota el modelo del dispositivo mientras se escribe', () => {
    const { root, perf } = setup();
    const input = root?.find((node) => node.tagName === 'input');
    if (!input) throw new Error('sin campo');
    input.value = 'iPhone 15';
    input.dispatch('input');
    expect(perf.report(0).info['device']).toBe('iPhone 15');
    expect(part(root, 'data-perf-output').textContent).toContain('Dispositivo: iPhone 15');
  });

  it('empezar una ventana de 20 s la arranca, esconde los controles y programa su cierre', () => {
    const { root, perf, timers, at } = setup();
    at(1000);
    byText(root as FakeElement, 'Reposo 20 s').click();
    expect(perf.live(1000)?.name).toBe('rest');
    expect(root?.getAttribute('data-perf-state')).toBe('running');
    expect(part(root, 'data-perf-output').hidden).toBe(true);
    expect(byText(root as FakeElement, 'Detener').hidden).toBe(false);
    expect(byText(root as FakeElement, 'Copiar').hidden).toBe(true);
    expect(timers).toHaveLength(1);
    expect(timers[0]?.delayMs).toBe(20250);
  });

  it('muestra el avance en vivo con los cuadros que llegan', () => {
    const { root, perf, at } = setup();
    at(0);
    byText(root as FakeElement, 'Reposo 20 s').click();
    expect(part(root, 'data-perf-status').textContent).toBe(
      'Reposo: 0.0 s de 20.0 s · 0.0 fps · activo: 0.0 s · cuadros: 0 · cortes: 0 · lentos: 0',
    );
    for (let index = 0; index <= 120; index += 1) {
      const time = (index * 1000) / 60;
      at(time);
      perf.frame(time);
    }
    expect(part(root, 'data-perf-status').textContent).toMatch(
      /^Reposo: (1|2)\.\d s de 20\.0 s · 60\.0 fps · activo: (1|2)\.\d s · cuadros: \d+ · cortes: 0 · lentos: 0$/,
    );
  });

  it('el temporizador cierra la ventana aunque no lleguen cuadros', () => {
    const { root, perf, timers, at } = setup();
    at(0);
    byText(root as FakeElement, 'Scroll 20 s').click();
    at(20250);
    timers[0]?.callback();
    expect(perf.live(20250)).toBeNull();
    expect(root?.getAttribute('data-perf-state')).toBe('idle');
    expect(part(root, 'data-perf-output').textContent).toContain('Scroll · 20.3 s');
    expect(part(root, 'data-perf-output').textContent).toContain('sin cuadros medidos');
    expect(part(root, 'data-perf-output').textContent).toContain('tiempo activo: 0.0 s · cuadros dibujados: 0 · cortes: 0');
  });

  it('el reporte junto al p95 trae tiempo activo, cuadros dibujados y cortes', () => {
    const { root, perf, at } = setup();
    at(0);
    byText(root as FakeElement, 'Scroll 20 s').click();
    for (let index = 0; index <= 120; index += 1) {
      const time = (index * 1000) / 60;
      at(time);
      perf.frame(time);
    }
    at(5000);
    byText(root as FakeElement, 'Detener').click();
    const text = part(root, 'data-perf-output').textContent;
    expect(text).toMatch(/tiempo activo: 2\.0 s · cuadros dibujados: 121 · cortes: 0/);
    expect(text).toMatch(/fps: 60\.0 · p50: 16\.7 ms · p95: 16\.7 ms/);
  });

  it('Detener cierra la ventana y cancela el temporizador', () => {
    const { root, perf, timers, cleared, at } = setup();
    at(0);
    byText(root as FakeElement, 'Toques 20 s').click();
    for (let index = 0; index < 40; index += 1) perf.frame(index * 16.7);
    at(700);
    byText(root as FakeElement, 'Detener').click();
    expect(timers).toHaveLength(0);
    expect(cleared).toHaveLength(1);
    expect(perf.live(700)).toBeNull();
    expect(part(root, 'data-perf-output').textContent).toContain('Toques · 0.7 s');
  });

  it('empezar otra ventana cancela el temporizador de la anterior', () => {
    const { root, timers, cleared, at } = setup();
    at(0);
    byText(root as FakeElement, 'Reposo 20 s').click();
    at(500);
    byText(root as FakeElement, 'Scroll 20 s').click();
    expect(cleared).toHaveLength(1);
    expect(timers).toHaveLength(1);
  });

  it('el recorrido largo no programa cierre', () => {
    const { root, timers, at } = setup();
    at(0);
    byText(root as FakeElement, 'Recorrido largo').click();
    expect(timers).toHaveLength(0);
    expect(part(root, 'data-perf-status').textContent).toContain('Recorrido largo: 0.0 s ·');
  });
});

describe('copiar', () => {
  it('llama al portapapeles dentro del clic, con el texto ya armado y sin esperar nada', () => {
    const calls: string[] = [];
    const clipboard: PanelClipboard = {
      writeText(text) {
        calls.push(text);
        return Promise.resolve();
      },
    };
    const { root, perf } = setup({ clipboard });
    perf.setInfo('device', 'iPhone 15');
    byText(root as FakeElement, 'Copiar').click();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('Dispositivo: iPhone 15');
    expect(calls[0]).toContain('Calm · medidor ?perf');
  });

  it('confirma cuando el portapapeles acepta el texto', async () => {
    const { root } = setup({ clipboard: { writeText: () => Promise.resolve() } });
    byText(root as FakeElement, 'Copiar').click();
    await Promise.resolve();
    await Promise.resolve();
    expect(part(root, 'data-perf-message').textContent).toBe('Copiado.');
    expect(part(root, 'data-perf-copy').hidden).toBe(true);
  });

  it('sin portapapeles (contexto no seguro) deja el texto seleccionado y copia con el comando clásico', () => {
    const { root, page } = setup({ clipboard: null });
    byText(root as FakeElement, 'Copiar').click();
    const area = part(root, 'data-perf-copy');
    expect(area.hidden).toBe(false);
    expect(area.selected).toBe(true);
    expect(area.selection).toEqual([0, area.value.length]);
    expect(area.value).toContain('Calm · medidor ?perf');
    expect(page.commands).toEqual([{ command: 'copy', selectedValue: area.value }]);
    expect(part(root, 'data-perf-message').textContent).toBe('Copiado.');
  });

  it('si el comando clásico tampoco copia, pide copiar a mano', () => {
    const { root, page } = setup({ clipboard: null });
    page.copyWorks = false;
    byText(root as FakeElement, 'Copiar').click();
    expect(part(root, 'data-perf-message').textContent).toBe('Selecciona el texto y cópialo.');
    expect(part(root, 'data-perf-copy').hidden).toBe(false);
  });

  it('si el portapapeles rechaza, cae al texto seleccionado', async () => {
    const { root } = setup({ clipboard: { writeText: () => Promise.reject(new Error('denegado')) } });
    byText(root as FakeElement, 'Copiar').click();
    await Promise.resolve();
    await Promise.resolve();
    const area = part(root, 'data-perf-copy');
    expect(area.hidden).toBe(false);
    expect(area.selected).toBe(true);
  });
});

describe('destroy', () => {
  it('quita el panel, cancela el temporizador y deja de escuchar al medidor', () => {
    const { root, panel, perf, timers, page, at } = setup();
    at(0);
    byText(root as FakeElement, 'Reposo 20 s').click();
    panel?.destroy();
    expect(page.body.children).toHaveLength(0);
    expect(timers).toHaveLength(0);
    const text = part(root, 'data-perf-status').textContent;
    perf.setInfo('device', 'otro');
    perf.stop(1000);
    expect(part(root, 'data-perf-status').textContent).toBe(text);
    expect(() => panel?.destroy()).not.toThrow();
  });
});
