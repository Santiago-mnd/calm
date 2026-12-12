import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DropEvent } from '../../src/lib/paint/drops';
import type { ActIIScene } from '../../src/lib/paint/types';
import { mount, type Instruments, type Mounted } from '../../src/lib/scene/mount';
import type { Painter } from '../../src/lib/scene/gl/painter';
import type { PrefsState } from '../../src/lib/prefs';
import { FakeEventTarget, FakeFrames } from './support/fakes';

class FakePainter implements Painter {
  readonly painted: ActIIScene[] = [];
  destroyed = false;
  resizes = 0;

  paint(scene: ActIIScene): void {
    this.painted.push(scene);
  }

  resize(): void {
    this.resizes += 1;
  }

  stats() {
    return {
      frames: this.painted.length,
      drawCallsPerFrame: 1,
      fullscreenPasses: 1,
      renderTargets: 0,
      liveTextures: 0,
      drawingBuffer: [800, 1400] as const,
    };
  }

  destroy(): void {
    this.destroyed = true;
  }
}

const factory = vi.hoisted(() => ({ create: (): unknown => null }));

vi.mock('../../src/lib/scene/gl/painter', () => ({ createPainter: () => factory.create() }));

class FakeCanvas extends FakeEventTarget {
  clientHeight = 700;
  height = 700;

  getBoundingClientRect() {
    return { left: 0, top: 0, right: 400, bottom: this.height, width: 400, height: this.height };
  }

  lose(): void {
    this.dispatch('webglcontextlost', { preventDefault: () => {} });
  }

  restore(): void {
    this.dispatch('webglcontextrestored', { preventDefault: () => {} });
  }
}

class FakeStage extends EventTarget {
  clientWidth = 400;
  clientHeight = 700;

  getBoundingClientRect() {
    return { left: 0, top: 0, right: 400, bottom: this.clientHeight, width: 400, height: this.clientHeight };
  }
}

class FakeReserve {
  rect = { left: 20, top: 600, right: 220, bottom: 650 };

  getBoundingClientRect() {
    return { ...this.rect };
  }
}

class FakeWindow extends FakeEventTarget {
  devicePixelRatio = 1;
  readonly visualViewport = new FakeEventTarget();

  matchMedia() {
    return { matches: false };
  }

  setTimeout(callback: () => void, delayMs: number): number {
    return globalThis.setTimeout(callback, delayMs) as unknown as number;
  }

  clearTimeout(handle: number): void {
    globalThis.clearTimeout(handle);
  }
}

class FakePrefs {
  state: PrefsState = { reducedMotion: false, paused: false, soundOn: false };
  readonly listeners = new Set<(state: PrefsState, previous: PrefsState) => void>();

  getState(): PrefsState {
    return this.state;
  }

  subscribe(listener: (state: PrefsState, previous: PrefsState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  setPaused(): void {}

  setSoundOn(): void {}

  destroy(): void {}
}

class FakeObserver {
  static latest: FakeObserver | null = null;
  disconnected = false;

  constructor(readonly callback: (entries: Array<{ isIntersecting: boolean }>) => void) {
    FakeObserver.latest = this;
  }

  observe(): void {}

  disconnect(): void {
    this.disconnected = true;
  }

  report(isIntersecting: boolean): void {
    this.callback([{ isIntersecting }]);
  }
}

interface Rig {
  readonly win: FakeWindow;
  readonly canvas: FakeCanvas;
  readonly stage: FakeStage;
  readonly frames: FakeFrames;
  readonly prefs: FakePrefs;
  readonly reserve: FakeReserve;
  readonly painters: FakePainter[];
  readonly states: string[];
  readonly drops: DropEvent[];
  readonly warn: ReturnType<typeof vi.spyOn>;
  readonly tramo: { top: number; getBoundingClientRect(): { top: number; height: number } };
  readonly instruments: Instruments;
  mounted: Mounted | null;
  open(options?: { withTramo?: boolean }): Mounted | null;
  tap(x: number, y: number): void;
  frame(timeMs?: number): void;
  settle(): void;
  last(): FakePainter;
}

function makeRig(): Rig {
  const win = new FakeWindow();
  const canvas = new FakeCanvas();
  const stage = new FakeStage();
  const frames = new FakeFrames();
  const prefs = new FakePrefs();
  const reserve = new FakeReserve();
  const painters: FakePainter[] = [];
  const states: string[] = [];
  const drops: DropEvent[] = [];
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const tramo = {
    top: 0,
    getBoundingClientRect() {
      return { top: this.top, height: 2000 };
    },
  };
  vi.stubGlobal('window', win);
  vi.stubGlobal('Element', class {});
  vi.stubGlobal('requestAnimationFrame', frames.request);
  vi.stubGlobal('cancelAnimationFrame', frames.cancel);
  factory.create = () => {
    const painter = new FakePainter();
    painters.push(painter);
    return painter;
  };
  stage.addEventListener('calm:drop', (event) => drops.push((event as CustomEvent<DropEvent>).detail));
  const instruments: Instruments = { quality: null, perf: null, dpr: null };
  let clock = 100;
  const rig: Rig = {
    win,
    canvas,
    stage,
    frames,
    prefs,
    reserve,
    painters,
    states,
    drops,
    warn,
    tramo,
    instruments,
    mounted: null,
    open({ withTramo = false } = {}) {
      rig.mounted = mount({
        stage: stage as unknown as HTMLElement,
        canvas: canvas as unknown as HTMLCanvasElement,
        tramo: withTramo ? (tramo as unknown as Element) : null,
        reserves: [reserve as unknown as Element],
        prefs,
        instruments,
        setScene: (state) => states.push(state),
      });
      return rig.mounted;
    },
    tap(x, y) {
      const finger = { pointerType: 'touch', pointerId: 1, clientX: x, clientY: y, target: null };
      win.dispatch('pointerdown', finger);
      win.dispatch('pointerup', finger);
    },
    frame(timeMs) {
      clock += 16;
      frames.flush(timeMs ?? clock);
    },
    settle() {
      rig.frame();
      rig.frame();
      rig.frame();
    },
    last() {
      const painter = painters[painters.length - 1];
      if (!painter) throw new Error('no hay painter');
      return painter;
    },
  };
  return rig;
}

let rig: Rig;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  FakeObserver.latest = null;
  rig = makeRig();
});

afterEach(() => {
  rig.mounted?.destroy();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  factory.create = () => null;
});

describe('arranque', () => {
  it('si crear el painter devuelve null, mount devuelve null y no deja escuchas, observador ni cuadros', () => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    factory.create = () => null;
    expect(rig.open({ withTramo: true })).toBeNull();
    expect(rig.win.listenerCount()).toBe(0);
    expect(rig.canvas.listenerCount()).toBe(0);
    expect(FakeObserver.latest?.disconnected).toBe(true);
    expect(rig.frames.pending.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('si el attach lanza, recorre la misma limpieza: sin escuchas, observador ni cuadros, y la causa queda en la consola', () => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    factory.create = () => {
      throw new Error('sin WebGL2');
    };
    expect(rig.open({ withTramo: true })).toBeNull();
    expect(rig.win.listenerCount()).toBe(0);
    expect(rig.canvas.listenerCount()).toBe(0);
    expect(FakeObserver.latest?.disconnected).toBe(true);
    expect(rig.frames.pending.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(rig.warn).toHaveBeenCalledTimes(1);
    expect(String(rig.warn.mock.calls[0]?.[1])).toContain('sin WebGL2');
  });

  it('si el contexto se pierde durante el arranque sigue vivo el aviso de restauración y la escena se recupera', () => {
    factory.create = () => {
      rig.canvas.lose();
      const painter = new FakePainter();
      rig.painters.push(painter);
      return painter;
    };
    expect(rig.open()).not.toBeNull();
    expect(rig.canvas.listenerCount('webglcontextrestored')).toBe(1);
    expect(rig.frames.pending.size).toBe(0);
    expect(rig.win.listenerCount('pointerdown')).toBe(0);
    expect(rig.states.at(-1)).toBe('pending');
    factory.create = () => {
      const painter = new FakePainter();
      rig.painters.push(painter);
      return painter;
    };
    rig.canvas.restore();
    rig.settle();
    expect(rig.last().painted.length).toBeGreaterThan(0);
    expect(rig.states.at(-1)).toBe('live');
    expect(rig.win.listenerCount('pointerdown')).toBe(1);
  });
});

describe('pérdida de contexto', () => {
  it('desarma la entrada y el temporizador al perder el contexto, y los rearma al recuperarlo', () => {
    rig.open();
    rig.settle();
    expect(rig.win.listenerCount('pointerdown')).toBe(1);
    expect(vi.getTimerCount()).toBe(1);
    rig.canvas.lose();
    expect(rig.win.listenerCount('pointerdown')).toBe(0);
    expect(rig.win.listenerCount('pointermove')).toBe(0);
    expect(rig.win.listenerCount('scroll')).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    rig.canvas.restore();
    expect(rig.win.listenerCount('pointerdown')).toBe(1);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('durante la pérdida los toques y el temporizador no crean gotas ni eventos', () => {
    rig.open();
    rig.settle();
    rig.canvas.lose();
    rig.tap(200, 300);
    rig.tap(100, 200);
    vi.advanceTimersByTime(120_000);
    expect(rig.drops).toEqual([]);
    rig.canvas.restore();
    rig.settle();
    expect(rig.drops).toEqual([]);
    rig.tap(200, 300);
    expect(rig.drops).toHaveLength(1);
    vi.advanceTimersByTime(20_000);
    expect(rig.drops.length).toBeGreaterThan(1);
  });

  it('el temporizador de gotas autónomas sigue naciendo con el contexto vivo', () => {
    rig.open();
    rig.settle();
    vi.advanceTimersByTime(3_500);
    expect(rig.drops).toHaveLength(1);
  });

  it('el dibujo de restore pasa por el bucle y respeta la compuerta de visibilidad', () => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    rig.open();
    rig.settle();
    FakeObserver.latest?.report(false);
    rig.canvas.lose();
    rig.canvas.restore();
    const restored = rig.last();
    rig.settle();
    expect(restored.painted).toHaveLength(0);
    expect(rig.states.at(-1)).toBe('pending');
    FakeObserver.latest?.report(true);
    rig.settle();
    expect(restored.painted.length).toBeGreaterThan(0);
    expect(rig.states.at(-1)).toBe('live');
  });

  it('con la escena visible, restore no dibuja de golpe: el primer cuadro llega con el bucle', () => {
    rig.open();
    rig.settle();
    rig.canvas.lose();
    rig.canvas.restore();
    const restored = rig.last();
    expect(restored.painted).toHaveLength(0);
    expect(rig.frames.pending.size).toBe(1);
    rig.frame();
    expect(restored.painted).toHaveLength(1);
  });

  it('si crear el painter lanza al restaurar, el póster se queda, la causa se registra y otra restauración recupera', () => {
    rig.open();
    rig.settle();
    rig.canvas.lose();
    factory.create = () => {
      throw new Error('contexto sin recursos');
    };
    expect(() => rig.canvas.restore()).not.toThrow();
    expect(rig.states.at(-1)).toBe('pending');
    expect(rig.frames.pending.size).toBe(0);
    expect(rig.warn).toHaveBeenCalledTimes(1);
    expect(rig.canvas.listenerCount('webglcontextrestored')).toBe(1);
    expect(rig.win.listenerCount('pointerdown')).toBe(0);
    factory.create = () => {
      const painter = new FakePainter();
      rig.painters.push(painter);
      return painter;
    };
    rig.canvas.restore();
    rig.settle();
    expect(rig.states.at(-1)).toBe('live');
    expect(rig.win.listenerCount('pointerdown')).toBe(1);
  });

  it('destroy suelta todo lo armado, también después de una pérdida', () => {
    const mounted = rig.open({ withTramo: true });
    rig.settle();
    rig.canvas.lose();
    rig.canvas.restore();
    mounted?.destroy();
    rig.mounted = null;
    expect(rig.win.listenerCount()).toBe(0);
    expect(rig.win.visualViewport.listenerCount()).toBe(0);
    expect(rig.canvas.listenerCount()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(rig.frames.pending.size).toBe(0);
  });
});

describe('toques en la franja entre el stage y el lienzo', () => {
  beforeEach(() => {
    rig.stage.clientHeight = 700;
    rig.canvas.height = 844;
    rig.canvas.clientHeight = 844;
  });

  it('un toque bajo el borde del stage cae donde se tocó, con coordenadas comunes del stage y el lienzo', () => {
    rig.open();
    rig.settle();
    rig.tap(200, 760);
    rig.tap(200, 820);
    expect(rig.drops.map((drop) => drop.y)).toEqual([760 / 700, 820 / 700]);
    expect(rig.drops.every((drop) => drop.y > 1)).toBe(true);
    expect(rig.drops[0]?.y).not.toBe(rig.drops[1]?.y);
  });

  it('dentro del stage la fila sigue siendo la de siempre', () => {
    rig.open();
    rig.settle();
    rig.tap(200, 350);
    expect(rig.drops[0]?.y).toBeCloseTo(0.5, 9);
  });

  it('la gota de la franja llega a los uniforms con su fila, sin saturar a 1', () => {
    rig.open();
    rig.settle();
    rig.tap(200, 800);
    expect(rig.drops).toHaveLength(1);
    expect(rig.drops[0]?.y).toBeGreaterThan(1.1);
    expect(rig.drops[0]?.y).toBeLessThanOrEqual(844 / 700);
  });
});

describe('reservas', () => {
  it('una reserva que cambia de lugar sin cambiar de tamaño recompone la escena', () => {
    rig.open();
    rig.settle();
    const before = rig.last().painted.at(-1);
    const start = before?.reserves[0]?.y0 ?? 0;
    rig.reserve.rect = { left: 20, top: 640, right: 220, bottom: 690 };
    rig.win.dispatch('resize');
    rig.frame();
    const after = rig.last().painted.at(-1);
    expect(after).not.toBe(before);
    expect(after?.reserves[0]?.y0).toBe(start + 40);
  });

  it('el cambio del visualViewport también marca las reservas', () => {
    rig.open();
    rig.settle();
    const before = rig.last().painted.at(-1);
    const start = before?.reserves[0]?.y0 ?? 0;
    rig.reserve.rect = { left: 20, top: 560, right: 220, bottom: 610 };
    rig.win.visualViewport.dispatch('resize');
    rig.frame();
    expect(rig.last().painted.at(-1)).not.toBe(before);
    expect(rig.last().painted.at(-1)?.reserves[0]?.y0).toBe(start - 40);
  });

  it('si los rectángulos no cambiaron, el resize repinta pero no recompone', () => {
    rig.open();
    rig.settle();
    const painter = rig.last();
    const before = painter.painted.at(-1);
    const count = painter.painted.length;
    rig.win.dispatch('resize');
    rig.frame();
    expect(painter.painted.length).toBe(count + 1);
    expect(painter.painted.at(-1)).toBe(before);
  });

  it('remeasure sin cambios tampoco recompone y con cambios sí', () => {
    const mounted = rig.open();
    rig.settle();
    const painter = rig.last();
    const before = painter.painted.at(-1);
    mounted?.remeasure();
    rig.frame();
    expect(painter.painted.at(-1)).toBe(before);
    rig.reserve.rect = { left: 30, top: 600, right: 230, bottom: 650 };
    mounted?.remeasure();
    rig.frame();
    expect(painter.painted.at(-1)).not.toBe(before);
  });
});

describe('instrumentos', () => {
  function instrumented() {
    const calls: string[] = [];
    rig.instruments.perf = {
      frame: (timeMs) => {
        calls.push(`perf:frame:${Math.round(timeMs)}`);
        return null;
      },
      interrupt: () => calls.push('perf:interrupt'),
      input: (timeMs) => calls.push(`perf:input:${Math.round(timeMs)}`),
      liveDrop: (_timeMs, lifeMs) => calls.push(`perf:live:${lifeMs}`),
      ambientDrop: () => calls.push('perf:ambient'),
      posterShown: () => calls.push('perf:poster'),
      setInfo: () => {},
    };
    rig.instruments.quality = {
      frame: () => calls.push('quality:frame'),
      interrupt: () => calls.push('quality:interrupt'),
    };
    return calls;
  }

  it('un scroll continuo no corta el medidor entre cuadros, pero sí avisa a la calidad al acabar cada ráfaga', () => {
    const calls = instrumented();
    rig.open({ withTramo: true });
    rig.settle();
    calls.length = 0;
    for (let step = 0; step < 20; step += 1) {
      rig.tramo.top -= 25;
      rig.win.dispatch('scroll');
      rig.frame();
    }
    expect(calls.filter((call) => call === 'perf:interrupt')).toHaveLength(0);
    expect(calls.filter((call) => call.startsWith('perf:frame'))).toHaveLength(20);
    expect(calls.filter((call) => call === 'quality:interrupt')).toHaveLength(20);
  });

  it('pausar sí corta el medidor y la calidad', () => {
    const calls = instrumented();
    rig.open();
    rig.settle();
    calls.length = 0;
    const previous = rig.prefs.state;
    rig.prefs.state = { ...previous, paused: true };
    for (const listener of rig.prefs.listeners) listener(rig.prefs.state, previous);
    expect(calls).toContain('perf:interrupt');
    expect(calls).toContain('quality:interrupt');
  });

  it('cada gota autónoma se avisa al medidor con su vida', () => {
    const calls = instrumented();
    rig.open();
    rig.settle();
    calls.length = 0;
    vi.advanceTimersByTime(3_500);
    expect(calls.filter((call) => call === 'perf:ambient')).toHaveLength(1);
  });

  it('el scroll, la rueda y el movimiento del puntero se marcan como entrada para el medidor', () => {
    const calls = instrumented();
    rig.open({ withTramo: true });
    rig.settle();
    calls.length = 0;
    for (const type of ['scroll', 'wheel', 'pointermove']) rig.win.dispatch(type, {});
    expect(calls.filter((call) => call.startsWith('perf:input'))).toHaveLength(3);
  });

  it('con la pérdida del contexto deja de marcar la entrada y al restaurar vuelve a marcarla', () => {
    const calls = instrumented();
    rig.open({ withTramo: true });
    rig.settle();
    rig.canvas.lose();
    calls.length = 0;
    rig.win.dispatch('scroll', {});
    expect(calls.filter((call) => call.startsWith('perf:input'))).toHaveLength(0);
    rig.canvas.restore();
    rig.settle();
    rig.win.dispatch('scroll', {});
    expect(calls.filter((call) => call.startsWith('perf:input'))).toHaveLength(1);
  });

  it('sin medidor, la entrada no hace nada', () => {
    rig.open({ withTramo: true });
    rig.settle();
    expect(() => rig.win.dispatch('scroll', {})).not.toThrow();
  });

  it('al destruir quita las escuchas de entrada', () => {
    const calls = instrumented();
    const mounted = rig.open({ withTramo: true });
    rig.settle();
    mounted?.destroy();
    rig.mounted = null;
    calls.length = 0;
    rig.win.dispatch('scroll', {});
    rig.win.dispatch('pointermove', {});
    expect(calls.filter((call) => call.startsWith('perf:input'))).toHaveLength(0);
    expect(rig.win.listenerCount()).toBe(0);
  });

  it('cada gota, del usuario o autónoma, avisa al medidor cuánto vive para no tomar su animación por un hueco', () => {
    const calls = instrumented();
    rig.open();
    rig.settle();
    calls.length = 0;
    rig.tap(200, 300);
    expect(calls.filter((call) => call.startsWith('perf:live'))).toEqual(['perf:live:2800']);
    vi.advanceTimersByTime(3_500);
    expect(calls.filter((call) => call.startsWith('perf:live'))).toEqual(['perf:live:2800', 'perf:live:2800']);
  });

  it('una gota del usuario no se cuenta como autónoma', () => {
    const calls = instrumented();
    rig.open();
    rig.settle();
    calls.length = 0;
    rig.tap(200, 300);
    expect(rig.drops).toHaveLength(1);
    expect(calls.filter((call) => call === 'perf:ambient')).toHaveLength(0);
  });
});
