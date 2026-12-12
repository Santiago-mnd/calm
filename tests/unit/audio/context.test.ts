import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  dropEarlyIntent,
  primeContext,
  releasePrimedContext,
  takeEarlyIntent,
  takePrimedContext,
  toggleEarlyIntent,
} from '../../../src/lib/audio/context';
import { createEngine } from '../../../src/lib/audio/engine';
import { FakeAudioContext, settle } from './fake-audio';

function stubWebAudio(): { fakes: FakeAudioContext[]; options: unknown[] } {
  const fakes: FakeAudioContext[] = [];
  const options: unknown[] = [];
  function Constructor(this: unknown, constructorOptions?: unknown): FakeAudioContext {
    const fake = new FakeAudioContext();
    fakes.push(fake);
    options.push(constructorOptions);
    return fake;
  }
  vi.stubGlobal('AudioContext', Constructor);
  return { fakes, options };
}

afterEach(() => {
  dropEarlyIntent();
  releasePrimedContext();
  vi.unstubAllGlobals();
});

describe('contexto preparado dentro del gesto', () => {
  it('crea el contexto, reproduce el buffer silencioso y llama resume() en la misma llamada', () => {
    const { fakes, options } = stubWebAudio();
    primeContext();
    expect(fakes).toHaveLength(1);
    expect(options).toEqual([{ latencyHint: 'interactive' }]);
    const fake = fakes[0];
    expect(fake?.resumeCalls).toBe(1);
    expect(fake?.sources).toHaveLength(1);
    expect(fake?.sources[0]?.startedAt).toBe(0);
    expect(fake?.sources[0]?.outputs).toEqual([fake?.destination]);
  });

  it('un segundo gesto reanuda el mismo contexto sin crear otro', () => {
    const { fakes } = stubWebAudio();
    primeContext();
    primeContext();
    expect(fakes).toHaveLength(1);
    expect(fakes[0]?.resumeCalls).toBe(2);
    expect(fakes[0]?.sources).toHaveLength(1);
  });

  it('sin Web Audio no lanza y no deja contexto', () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
    expect(() => primeContext()).not.toThrow();
    expect(takePrimedContext()).toBeNull();
  });

  it('usa webkitAudioContext cuando no hay AudioContext', () => {
    vi.stubGlobal('AudioContext', undefined);
    const fake = new FakeAudioContext();
    vi.stubGlobal('webkitAudioContext', function Webkit() {
      return fake;
    });
    primeContext();
    expect(fake.resumeCalls).toBe(1);
    expect(takePrimedContext()).toBe(fake);
  });

  it('un resume() rechazado no lanza ni deja el contexto sin recoger', async () => {
    const { fakes } = stubWebAudio();
    primeContext();
    const fake = fakes[0];
    if (fake) fake.resumeMode = 'reject';
    expect(() => primeContext()).not.toThrow();
    await settle();
    expect(takePrimedContext()).toBe(fake);
  });

  it('el contexto se entrega una sola vez', () => {
    const { fakes } = stubWebAudio();
    primeContext();
    expect(takePrimedContext()).toBe(fakes[0]);
    expect(takePrimedContext()).toBeNull();
  });

  it('un contexto cerrado no se entrega y el siguiente gesto crea otro', async () => {
    const { fakes } = stubWebAudio();
    primeContext();
    await fakes[0]?.close();
    expect(takePrimedContext()).toBeNull();
    primeContext();
    primeContext();
    expect(fakes).toHaveLength(2);
  });

  it('soltarlo cierra el contexto que nadie recogió', async () => {
    const { fakes } = stubWebAudio();
    primeContext();
    releasePrimedContext();
    await settle();
    expect(fakes[0]?.closeCalls).toBe(1);
    expect(takePrimedContext()).toBeNull();
    releasePrimedContext();
    expect(fakes[0]?.closeCalls).toBe(1);
  });
});

describe('intención de encender antes de que cargue la escena', () => {
  it('el primer clic prepara el contexto y deja la intención; el siguiente la quita y lo suelta', async () => {
    const { fakes } = stubWebAudio();
    expect(toggleEarlyIntent()).toBe(true);
    expect(fakes).toHaveLength(1);
    expect(fakes[0]?.resumeCalls).toBe(1);
    expect(toggleEarlyIntent()).toBe(false);
    await settle();
    expect(fakes[0]?.closeCalls).toBe(1);
    expect(takeEarlyIntent()).toBe(false);
  });

  it('la intención se entrega una sola vez y el contexto sigue disponible para el motor', () => {
    const { fakes } = stubWebAudio();
    toggleEarlyIntent();
    expect(takeEarlyIntent()).toBe(true);
    expect(takeEarlyIntent()).toBe(false);
    expect(takePrimedContext()).toBe(fakes[0]);
  });

  it('el gesto posterior reanuda el mismo contexto y el motor lo adopta sin crear otro', async () => {
    const { fakes } = stubWebAudio();
    toggleEarlyIntent();
    takeEarlyIntent();
    primeContext();
    const engine = createEngine({ prepare: () => Promise.resolve(), visibility: null });
    engine.toggle();
    expect(fakes).toHaveLength(1);
    expect(engine.context).toBe(fakes[0] as unknown);
    await settle();
    expect(engine.state).toBe('on');
    engine.destroy();
  });

  it('soltar la intención cierra el contexto y no deja nada pendiente', async () => {
    const { fakes } = stubWebAudio();
    toggleEarlyIntent();
    dropEarlyIntent();
    await settle();
    expect(fakes[0]?.closeCalls).toBe(1);
    expect(takeEarlyIntent()).toBe(false);
    expect(takePrimedContext()).toBeNull();
  });
});

describe('el motor adopta el contexto preparado', () => {
  it('toggle() usa el contexto del gesto y no crea otro', async () => {
    const { fakes } = stubWebAudio();
    primeContext();
    const engine = createEngine({ prepare: () => Promise.resolve(), visibility: null });
    engine.toggle();
    expect(fakes).toHaveLength(1);
    expect(engine.context).toBe(fakes[0] as unknown);
    expect(fakes[0]?.resumeCalls).toBe(2);
    expect(fakes[0]?.gains).toHaveLength(1);
    await settle();
    expect(engine.state).toBe('on');
    engine.destroy();
  });

  it('sin contexto preparado crea el suyo dentro de toggle()', () => {
    const { fakes } = stubWebAudio();
    const engine = createEngine({ prepare: () => Promise.resolve(), visibility: null });
    expect(fakes).toHaveLength(0);
    engine.toggle();
    expect(fakes).toHaveLength(1);
    expect(fakes[0]?.resumeCalls).toBe(1);
    engine.destroy();
  });

  it('un contexto preparado cerrado se ignora y el motor crea el suyo', async () => {
    const { fakes } = stubWebAudio();
    primeContext();
    await fakes[0]?.close();
    const engine = createEngine({ prepare: () => Promise.resolve(), visibility: null });
    engine.toggle();
    expect(fakes).toHaveLength(2);
    expect(engine.context).toBe(fakes[1] as unknown);
    engine.destroy();
  });

  it('una opción createContext explícita manda sobre el contexto preparado', () => {
    const { fakes } = stubWebAudio();
    primeContext();
    const own = new FakeAudioContext();
    const engine = createEngine({
      createContext: () => own as unknown as AudioContext,
      prepare: () => Promise.resolve(),
      visibility: null,
    });
    engine.toggle();
    expect(engine.context).toBe(own as unknown);
    expect(fakes[0]?.resumeCalls).toBe(1);
    engine.destroy();
  });
});
