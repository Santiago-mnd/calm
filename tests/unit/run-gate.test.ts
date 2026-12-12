import { describe, expect, it } from 'vitest';
import { createPrefs } from '../../src/lib/prefs';
import { createRunGate, type ObserverConstructor, type ObserverEntryLike } from '../../src/lib/run-gate';
import { FakeDocument, FakeMediaQuery } from './support/fakes';

class FakeObserver {
  static instances: FakeObserver[] = [];
  readonly observed: unknown[] = [];
  disconnected = false;

  constructor(
    readonly callback: (entries: readonly ObserverEntryLike[]) => void,
    readonly init: unknown,
  ) {
    FakeObserver.instances.push(this);
  }

  observe(target: unknown): void {
    this.observed.push(target);
  }

  disconnect(): void {
    this.disconnected = true;
  }

  report(isIntersecting: boolean): void {
    this.callback([{ isIntersecting }]);
  }
}

const target = {} as Element;

function setup(options: { observer?: boolean; reduced?: boolean } = {}) {
  FakeObserver.instances = [];
  const media = new FakeMediaQuery(options.reduced ?? false);
  const prefs = createPrefs({ matchMedia: () => media });
  const doc = new FakeDocument();
  const gate = createRunGate(target, {
    prefs,
    document: doc,
    ...(options.observer === false ? {} : { IntersectionObserver: FakeObserver as unknown as ObserverConstructor }),
  });
  const observer = FakeObserver.instances[0];
  const transitions: boolean[] = [];
  gate.subscribe(() => transitions.push(gate.isActive()));
  return { gate, prefs, media, doc, observer, transitions };
}

describe('createRunGate', () => {
  it('queda cerrada hasta que el elemento entra en vista', () => {
    const { gate, observer, transitions } = setup();
    expect(observer?.observed).toEqual([target]);
    expect(gate.isActive()).toBe(false);
    observer?.report(true);
    expect(gate.isActive()).toBe(true);
    observer?.report(false);
    expect(gate.isActive()).toBe(false);
    expect(transitions).toEqual([true, false]);
  });

  it('usa solo la última entrada cuando el observador manda varias', () => {
    const { gate, observer } = setup();
    observer?.callback([{ isIntersecting: false }, { isIntersecting: true }]);
    expect(gate.isActive()).toBe(true);
  });

  it('sin IntersectionObserver considera el elemento en vista', () => {
    const { gate } = setup({ observer: false });
    expect(gate.isActive()).toBe(true);
  });

  it('se cierra con la pestaña oculta y se abre al volver', () => {
    const { gate, observer, doc, transitions } = setup();
    observer?.report(true);
    doc.setVisibility('hidden');
    expect(gate.isActive()).toBe(false);
    doc.setVisibility('visible');
    expect(gate.isActive()).toBe(true);
    expect(transitions).toEqual([true, false, true]);
  });

  it('se cierra con la pausa y se abre al reanudar', () => {
    const { gate, observer, prefs, transitions } = setup();
    observer?.report(true);
    prefs.setPaused(true);
    expect(gate.isActive()).toBe(false);
    prefs.setPaused(false);
    expect(gate.isActive()).toBe(true);
    expect(transitions).toEqual([true, false, true]);
  });

  it('se cierra con movimiento reducido y lo aplica en vivo', () => {
    const { gate, observer, media } = setup();
    observer?.report(true);
    expect(gate.isActive()).toBe(true);
    media.change(true);
    expect(gate.isActive()).toBe(false);
    media.change(false);
    expect(gate.isActive()).toBe(true);
  });

  it('arranca cerrada si la persona ya pidió movimiento reducido', () => {
    const { gate, observer } = setup({ reduced: true });
    observer?.report(true);
    expect(gate.isActive()).toBe(false);
  });

  it('con cualquier causa de cierre activa, quitar una sola no la abre', () => {
    const { gate, observer, prefs, doc } = setup();
    observer?.report(true);
    prefs.setPaused(true);
    doc.setVisibility('hidden');
    prefs.setPaused(false);
    expect(gate.isActive()).toBe(false);
    doc.setVisibility('visible');
    expect(gate.isActive()).toBe(true);
  });

  it('avisa solo cuando cambia el resultado, no cada vez que cambia una causa', () => {
    const { observer, prefs, doc, transitions } = setup();
    observer?.report(true);
    prefs.setPaused(true);
    doc.setVisibility('hidden');
    prefs.setSoundOn(true);
    observer?.report(false);
    expect(transitions).toEqual([true, false]);
  });

  it('al destruir suelta todo y se queda cerrada', () => {
    const { gate, observer, prefs, doc, transitions } = setup();
    observer?.report(true);
    gate.destroy();
    expect(observer?.disconnected).toBe(true);
    expect(doc.listenerCount('visibilitychange')).toBe(0);
    expect(gate.isActive()).toBe(false);
    prefs.setPaused(true);
    prefs.setPaused(false);
    doc.setVisibility('hidden');
    doc.setVisibility('visible');
    expect(transitions).toEqual([true]);
    expect(() => gate.destroy()).not.toThrow();
  });

  it('pasa el margen de raíz al observador cuando se pide', () => {
    FakeObserver.instances = [];
    const prefs = createPrefs({ matchMedia: () => new FakeMediaQuery() });
    createRunGate(target, {
      prefs,
      document: new FakeDocument(),
      IntersectionObserver: FakeObserver as unknown as ObserverConstructor,
      rootMargin: '10% 0px',
    });
    expect(FakeObserver.instances[0]?.init).toEqual({ threshold: 0, rootMargin: '10% 0px' });
  });
});
