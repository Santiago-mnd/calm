import { describe, expect, it } from 'vitest';
import { actProgress, createScrollTracker, type ScrollWindow } from '../../src/lib/scroll';
import { FakeEventTarget, FakeFrames } from './support/fakes';

class FakeWindow extends FakeEventTarget {
  innerHeight = 800;
  readonly frames = new FakeFrames();

  requestAnimationFrame(callback: () => void): number {
    return this.frames.request(callback);
  }

  cancelAnimationFrame(handle: number): void {
    this.frames.cancel(handle);
  }
}

function setup(options: { height?: number; mode?: 'pinned' | 'crossing' } = {}) {
  const host = new FakeWindow();
  const box = { top: 0, height: options.height ?? 2000 };
  const tracker = createScrollTracker(
    { getBoundingClientRect: () => ({ top: box.top, height: box.height }) },
    { window: host as unknown as ScrollWindow, ...(options.mode ? { mode: options.mode } : {}) },
  );
  const seen: number[] = [];
  tracker.subscribe((value) => seen.push(value));
  return { host, box, tracker, seen };
}

describe('actProgress', () => {
  it('modo fijo: 0 al llegar arriba, 1 cuando el pie del acto toca el pie de la ventana', () => {
    expect(actProgress({ top: 0, height: 2000 }, 800)).toBe(0);
    expect(actProgress({ top: -600, height: 2000 }, 800)).toBe(0.5);
    expect(actProgress({ top: -1200, height: 2000 }, 800)).toBe(1);
  });

  it('modo fijo: acota antes y después del acto', () => {
    expect(actProgress({ top: 300, height: 2000 }, 800)).toBe(0);
    expect(actProgress({ top: -5000, height: 2000 }, 800)).toBe(1);
  });

  it('modo fijo: un acto que no pasa de la altura de la ventana no tiene recorrido', () => {
    expect(actProgress({ top: 0, height: 800 }, 800)).toBe(0);
    expect(actProgress({ top: -100, height: 800 }, 800)).toBe(0);
    expect(actProgress({ top: -100, height: 500 }, 800)).toBe(0);
  });

  it('modo cruce: 0 cuando el acto asoma abajo y 1 cuando sale por arriba', () => {
    expect(actProgress({ top: 800, height: 1000 }, 800, 'crossing')).toBe(0);
    expect(actProgress({ top: -1000, height: 1000 }, 800, 'crossing')).toBe(1);
    expect(actProgress({ top: -100, height: 1000 }, 800, 'crossing')).toBeCloseTo(0.5, 10);
  });

  it('devuelve 0 con medidas inválidas', () => {
    expect(actProgress({ top: 0, height: 0 }, 800)).toBe(0);
    expect(actProgress({ top: 0, height: 2000 }, 0)).toBe(0);
    expect(actProgress({ top: Number.NaN, height: 2000 }, 800)).toBe(0);
    expect(actProgress({ top: 0, height: Number.NaN }, 800)).toBe(0);
  });

  it('es determinista: la misma posición da el mismo progreso, vengas de donde vengas', () => {
    const at = (top: number) => actProgress({ top, height: 3000 }, 900);
    const first = at(-700);
    at(-2000);
    at(0);
    expect(at(-700)).toBe(first);
  });
});

describe('createScrollTracker', () => {
  it('registra scroll y resize como pasivos', () => {
    const { host } = setup();
    expect(host.optionsOf('scroll')).toEqual({ passive: true });
    expect(host.optionsOf('resize')).toEqual({ passive: true });
  });

  it('agrupa por cuadro: muchos eventos de scroll son un solo aviso con la última posición', () => {
    const { host, box, seen } = setup();
    for (const top of [-100, -200, -300, -400, -500]) {
      box.top = top;
      host.dispatch('scroll');
    }
    expect(host.frames.requested).toBe(1);
    expect(seen).toEqual([]);
    host.frames.flush();
    expect(seen).toEqual([500 / 1200]);
  });

  it('no avisa si la posición no cambió el progreso', () => {
    const { host, box, seen } = setup();
    box.top = -100;
    host.dispatch('scroll');
    host.frames.flush();
    host.dispatch('scroll');
    host.frames.flush();
    expect(seen).toHaveLength(1);
  });

  it('no suaviza: el progreso es exactamente la función de la posición actual', () => {
    const { host, box, tracker } = setup();
    box.top = -300;
    expect(tracker.progress()).toBe(actProgress({ top: -300, height: 2000 }, 800));
    box.top = -1200;
    host.dispatch('scroll');
    host.frames.flush();
    expect(tracker.progress()).toBe(1);
  });

  it('avanzar y retroceder a la misma posición devuelve el mismo valor', () => {
    const { host, box, seen } = setup();
    const visit = (top: number) => {
      box.top = top;
      host.dispatch('scroll');
      host.frames.flush();
    };
    visit(-400);
    visit(-1000);
    visit(-400);
    expect(seen).toHaveLength(3);
    expect(seen[2]).toBe(seen[0]);
  });

  it('recalcula con resize cuando cambia la medida del acto', () => {
    const { host, box, seen } = setup();
    box.top = -600;
    host.dispatch('scroll');
    host.frames.flush();
    box.height = 1400;
    host.dispatch('resize');
    host.frames.flush();
    expect(seen).toEqual([0.5, 1]);
  });

  it('refresh pide un cuadro aunque no haya scroll', () => {
    const { host, tracker, box, seen } = setup();
    box.top = -600;
    tracker.refresh();
    tracker.refresh();
    expect(host.frames.requested).toBe(1);
    host.frames.flush();
    expect(seen).toEqual([0.5]);
  });

  it('un acto de una sola altura de ventana se queda en 0', () => {
    const { host, box, seen, tracker } = setup({ height: 800 });
    box.top = -400;
    host.dispatch('scroll');
    host.frames.flush();
    expect(tracker.progress()).toBe(0);
    expect(seen).toEqual([]);
  });

  it('con el modo cruce usa la geometría de cruce', () => {
    const { tracker, box } = setup({ mode: 'crossing', height: 1000 });
    box.top = 800;
    expect(tracker.progress()).toBe(0);
    box.top = -1000;
    expect(tracker.progress()).toBe(1);
  });

  it('al destruir quita escuchas, cancela el cuadro pendiente y no avisa más', () => {
    const { host, box, tracker, seen } = setup();
    box.top = -600;
    host.dispatch('scroll');
    tracker.destroy();
    expect(host.listenerCount()).toBe(0);
    expect(host.frames.cancelled).toBe(1);
    host.frames.flush();
    expect(seen).toEqual([]);
    expect(() => tracker.destroy()).not.toThrow();
  });
});
