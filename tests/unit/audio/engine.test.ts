import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEngine, defaultLimiter, engineTuning } from '../../../src/lib/audio/engine';
import type { Engine, EngineOptions } from '../../../src/lib/audio/engine';
import type { AudioState } from '../../../src/lib/audio/types';
import { volumeToGain, volumeTuning } from '../../../src/lib/audio/volume';
import { FakeAudioContext, FakeVisibility, asContext, settle } from './fake-audio';

interface Harness {
  engine: Engine;
  fake: FakeAudioContext;
  visibility: FakeVisibility;
  states: AudioState[];
  created: () => number;
  prepared: () => number;
  ready: () => number;
  release: () => void;
  fail: (error: Error) => void;
}

function harness(overrides: Partial<EngineOptions> = {}, deferPrepare = false): Harness {
  const fake = new FakeAudioContext();
  const visibility = new FakeVisibility();
  const states: AudioState[] = [];
  let created = 0;
  let prepared = 0;
  let ready = 0;
  let release: () => void = () => undefined;
  let fail: (error: Error) => void = () => undefined;
  const engine = createEngine({
    createContext: () => {
      created += 1;
      return asContext(fake);
    },
    prepare: () => {
      prepared += 1;
      if (!deferPrepare) return Promise.resolve();
      return new Promise<void>((resolve, reject) => {
        release = resolve;
        fail = reject;
      });
    },
    onReady: () => {
      ready += 1;
    },
    visibility,
    ...overrides,
  });
  engine.subscribe((state) => states.push(state));
  return {
    engine,
    fake,
    visibility,
    states,
    created: () => created,
    prepared: () => prepared,
    ready: () => ready,
    release: () => release(),
    fail: (error) => fail(error),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('estados del motor', () => {
  it('arranca apagado y no crea contexto ni descarga nada', () => {
    const { engine, created, prepared } = harness();
    expect(engine.state).toBe('off');
    expect(engine.failure).toBeNull();
    expect(engine.context).toBeNull();
    expect(created()).toBe(0);
    expect(prepared()).toBe(0);
  });

  it('toggle() crea y reanuda el contexto antes de cualquier await', () => {
    const { engine, fake, created, prepared } = harness({}, true);
    engine.toggle();
    expect(created()).toBe(1);
    expect(fake.resumeCalls).toBe(1);
    expect(prepared()).toBe(1);
    expect(engine.state).toBe('loading');
  });

  it('en una segunda activación reanuda el mismo contexto dentro del clic', async () => {
    const { engine, fake, created } = harness();
    engine.toggle();
    await settle();
    engine.toggle();
    expect(engine.state).toBe('off');
    engine.toggle();
    expect(created()).toBe(1);
    expect(fake.resumeCalls).toBe(2);
    expect(engine.state).toBe('loading');
    await settle();
    expect(engine.state).toBe('on');
  });

  it('pasa de apagado a cargando y a sonando, y avisa a los suscriptores', async () => {
    const { engine, states, ready } = harness();
    engine.toggle();
    expect(states).toEqual(['loading']);
    await settle();
    expect(engine.state).toBe('on');
    expect(states).toEqual(['loading', 'on']);
    expect(ready()).toBe(1);
  });

  it('no sale de cargando hasta que el audio esté listo', async () => {
    const { engine, release } = harness({}, true);
    engine.toggle();
    await settle();
    expect(engine.state).toBe('loading');
    release();
    await settle();
    expect(engine.state).toBe('on');
  });

  it('dos clics seguidos dejan el sonido apagado y un tercero lo vuelve a encender', async () => {
    const { engine, created, prepared } = harness({}, true);
    engine.toggle();
    engine.toggle();
    expect(engine.state).toBe('off');
    engine.toggle();
    expect(engine.state).toBe('loading');
    expect(created()).toBe(1);
    expect(prepared()).toBe(1);
  });

  it('apagar mientras carga no vuelve a sonar cuando termina la descarga', async () => {
    const { engine, release, ready, states } = harness({}, true);
    engine.toggle();
    engine.toggle();
    release();
    await settle();
    expect(engine.state).toBe('off');
    expect(ready()).toBe(0);
    expect(states).toEqual(['loading', 'off']);
  });

  it('un encendido nuevo reutiliza la descarga que ya estaba en curso', async () => {
    const { engine, release, prepared } = harness({}, true);
    engine.toggle();
    engine.toggle();
    engine.toggle();
    release();
    await settle();
    expect(prepared()).toBe(1);
    expect(engine.state).toBe('on');
  });

  it('apagar baja la ganancia maestra y suspende el contexto después del fundido', async () => {
    vi.useFakeTimers();
    const { engine, fake } = harness();
    engine.toggle();
    await vi.advanceTimersByTimeAsync(0);
    expect(engine.state).toBe('on');
    engine.toggle();
    expect(engine.state).toBe('off');
    const master = fake.gains[0];
    expect(master?.gain.last('setTargetAtTime')?.[1]).toBe(0);
    expect(fake.suspendCalls).toBe(0);
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs + 1);
    expect(fake.suspendCalls).toBe(1);
  });

  it('no suspende si la persona vuelve a encender antes del fundido', async () => {
    vi.useFakeTimers();
    const { engine, fake } = harness();
    engine.toggle();
    await vi.advanceTimersByTimeAsync(0);
    engine.toggle();
    engine.toggle();
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs * 3);
    expect(fake.suspendCalls).toBe(0);
    expect(engine.state).toBe('on');
  });

  it('sonando sube la ganancia maestra con un fundido', async () => {
    const { engine, fake } = harness();
    engine.toggle();
    await settle();
    const master = fake.gains[0];
    expect(master?.gain.value).toBe(0);
    const ramp = master?.gain.last('setTargetAtTime');
    expect(ramp?.[1]).toBe(engineTuning.masterLevel);
    expect(ramp?.[3]).toBe(engineTuning.fadeInSeconds);
  });
});

describe('volumen', () => {
  it('arranca en 1 y sonando deja la ganancia maestra en el nivel de siempre', async () => {
    const { engine, fake } = harness();
    expect(engine.volume).toBe(1);
    engine.toggle();
    await settle();
    expect(fake.gains[0]?.gain.last('setTargetAtTime')?.[1]).toBe(engineTuning.masterLevel);
  });

  it('apagado se guarda sin crear contexto ni tocar la ganancia', () => {
    const { engine, fake, created } = harness();
    engine.setVolume(0.4);
    expect(engine.volume).toBe(0.4);
    expect(created()).toBe(0);
    expect(fake.gains).toHaveLength(0);
  });

  it('lo guardado con el sonido apagado se aplica al encender', async () => {
    const { engine, fake } = harness();
    engine.setVolume(0.5);
    engine.toggle();
    await settle();
    const ramp = fake.gains[0]?.gain.last('setTargetAtTime');
    expect(ramp?.[1]).toBeCloseTo(engineTuning.masterLevel * volumeToGain(0.5));
    expect(ramp?.[3]).toBe(engineTuning.fadeInSeconds);
  });

  it('mientras carga se guarda y la ganancia sigue en cero hasta que suena', async () => {
    const { engine, fake, release } = harness({}, true);
    engine.toggle();
    engine.setVolume(0.25);
    const master = fake.gains[0];
    expect(engine.state).toBe('loading');
    expect(master?.gain.last('linearRampToValueAtTime')).toBeUndefined();
    expect(master?.gain.last('setTargetAtTime')).toBeUndefined();
    release();
    await settle();
    expect(master?.gain.last('setTargetAtTime')?.[1]).toBeCloseTo(engineTuning.masterLevel * 0.0625);
  });

  it('sonando mueve la ganancia con una rampa corta que parte del valor actual', async () => {
    const { engine, fake } = harness();
    engine.toggle();
    await settle();
    const master = fake.gains[0];
    fake.currentTime = 2;
    if (master) master.gain.value = 0.31;
    engine.setVolume(0.5);
    const calls = master?.gain.calls.slice(-3);
    expect(calls?.[0]).toEqual(['cancelScheduledValues', 2]);
    expect(calls?.[1]).toEqual(['setValueAtTime', 0.31, 2]);
    expect(calls?.[2]?.[0]).toBe('linearRampToValueAtTime');
    expect(calls?.[2]?.[1]).toBeCloseTo(engineTuning.masterLevel * 0.25);
    expect(calls?.[2]?.[2]).toBeCloseTo(2 + volumeTuning.glideSeconds);
    expect(volumeTuning.glideSeconds).toBeLessThanOrEqual(0.1);
    expect(volumeTuning.glideSeconds).toBeGreaterThanOrEqual(0.02);
  });

  it('en cero la rampa termina en silencio exacto y al subir regresa', async () => {
    const { engine, fake } = harness();
    engine.toggle();
    await settle();
    const master = fake.gains[0];
    engine.setVolume(0);
    expect(master?.gain.last('linearRampToValueAtTime')?.[1]).toBe(0);
    engine.setVolume(1);
    expect(master?.gain.last('linearRampToValueAtTime')?.[1]).toBe(engineTuning.masterLevel);
  });

  it('cada movimiento del deslizador parte de donde iba el anterior', async () => {
    const { engine, fake } = harness();
    engine.toggle();
    await settle();
    const master = fake.gains[0];
    const before = master?.gain.calls.length ?? 0;
    for (const level of [0.9, 0.8, 0.7]) engine.setVolume(level);
    const added = master?.gain.calls.slice(before) ?? [];
    expect(added.map((call) => call[0])).toEqual([
      'cancelScheduledValues',
      'setValueAtTime',
      'linearRampToValueAtTime',
      'cancelScheduledValues',
      'setValueAtTime',
      'linearRampToValueAtTime',
      'cancelScheduledValues',
      'setValueAtTime',
      'linearRampToValueAtTime',
    ]);
  });

  it('acota lo que se salga de 0 a 1 e ignora lo que no es número', async () => {
    const { engine } = harness();
    engine.setVolume(2);
    expect(engine.volume).toBe(1);
    engine.setVolume(-1);
    expect(engine.volume).toBe(0);
    engine.setVolume(0.6);
    engine.setVolume(Number.NaN);
    expect(engine.volume).toBe(0.6);
    engine.setVolume(Number.POSITIVE_INFINITY);
    expect(engine.volume).toBe(0.6);
  });

  it('un valor repetido no programa nada nuevo', async () => {
    const { engine, fake } = harness();
    engine.toggle();
    await settle();
    engine.setVolume(0.7);
    const count = fake.gains[0]?.gain.calls.length;
    engine.setVolume(0.7);
    expect(fake.gains[0]?.gain.calls.length).toBe(count);
  });

  it('no avisa a los suscriptores: el estado no cambia', async () => {
    const { engine, states } = harness();
    engine.toggle();
    await settle();
    const seen = states.length;
    engine.setVolume(0.3);
    expect(states).toHaveLength(seen);
  });

  it('interrumpido se guarda y, al volver, suena con el nivel nuevo', async () => {
    const { engine, fake } = harness();
    engine.toggle();
    await settle();
    fake.resumeMode = 'reject';
    fake.setState('interrupted');
    await settle();
    expect(engine.state).toBe('interrupted');
    const master = fake.gains[0];
    const calls = master?.gain.calls.length;
    engine.setVolume(0.5);
    expect(master?.gain.calls.length).toBe(calls);
    fake.setState('running');
    expect(engine.state).toBe('on');
    expect(master?.gain.last('setTargetAtTime')?.[1]).toBeCloseTo(engineTuning.masterLevel * 0.25);
  });

  it('apagar baja a cero sin importar el volumen, y encender conserva el elegido', async () => {
    const { engine, fake } = harness();
    engine.toggle();
    await settle();
    engine.setVolume(0.5);
    engine.toggle();
    const master = fake.gains[0];
    expect(master?.gain.last('setTargetAtTime')?.[1]).toBe(0);
    engine.setVolume(0.75);
    expect(master?.gain.last('setTargetAtTime')?.[1]).toBe(0);
    engine.toggle();
    await settle();
    expect(engine.volume).toBe(0.75);
    expect(master?.gain.last('setTargetAtTime')?.[1]).toBeCloseTo(engineTuning.masterLevel * volumeToGain(0.75));
  });

  it('respeta un nivel maestro distinto como techo', async () => {
    const { engine, fake } = harness({ masterLevel: 0.5 });
    engine.toggle();
    await settle();
    engine.setVolume(0.5);
    expect(fake.gains[0]?.gain.last('linearRampToValueAtTime')?.[1]).toBeCloseTo(0.125);
  });

  it('el volumen mueve la ganancia maestra y deja el limitador en la cadena', async () => {
    const { engine, fake } = harness();
    engine.toggle();
    await settle();
    engine.setVolume(0.2);
    expect(fake.gains[0]?.outputs).toEqual([fake.compressors[0]]);
    expect(fake.compressors[0]?.outputs).toEqual([fake.destination]);
    expect(fake.compressors[0]?.threshold.value).toBe(defaultLimiter.threshold);
    expect(fake.compressors[0]?.threshold.calls).toEqual([]);
  });

  it('destruido no hace nada y no falla', async () => {
    const { engine } = harness();
    engine.toggle();
    await settle();
    engine.setVolume(0.4);
    engine.destroy();
    expect(() => engine.setVolume(0.9)).not.toThrow();
    expect(engine.volume).toBe(0.4);
  });
});

describe('cadena de salida', () => {
  it('conecta ganancia maestra, limitador y destino, en ese orden', () => {
    const { engine, fake } = harness();
    engine.toggle();
    const master = fake.gains[0];
    const limiter = fake.compressors[0];
    expect(master?.outputs).toEqual([limiter]);
    expect(limiter?.outputs).toEqual([fake.destination]);
  });

  it('configura el compresor como limitador', () => {
    const { engine, fake } = harness();
    engine.toggle();
    const limiter = fake.compressors[0];
    expect(limiter?.threshold.value).toBe(defaultLimiter.threshold);
    expect(limiter?.knee.value).toBe(0);
    expect(limiter?.ratio.value).toBe(20);
    expect(limiter?.attack.value).toBeLessThanOrEqual(0.005);
    expect(limiter?.release.value).toBeGreaterThan(0);
  });

  it('acepta otros ajustes del limitador', () => {
    const { engine, fake } = harness({ limiter: { threshold: -6, release: 0.3 } });
    engine.toggle();
    const limiter = fake.compressors[0];
    expect(limiter?.threshold.value).toBe(-6);
    expect(limiter?.release.value).toBe(0.3);
    expect(limiter?.ratio.value).toBe(20);
  });

  it('entrega la ganancia maestra a quien la pida como salida', () => {
    let output: unknown = null;
    const { engine, fake } = harness({
      onContext: (_context, node) => {
        output = node;
      },
    });
    engine.toggle();
    expect(output).toBe(fake.gains[0]);
  });
});

describe('interrupciones', () => {
  it('pasa a interrumpido cuando el sistema detiene el contexto y vuelve solo', async () => {
    const { engine, fake } = harness();
    engine.toggle();
    await settle();
    fake.setState('interrupted');
    expect(engine.state).toBe('interrupted');
    await settle();
    expect(fake.resumeCalls).toBeGreaterThan(1);
    expect(engine.state).toBe('on');
  });

  it('se queda interrumpido si el sistema no deja reanudar y vuelve con statechange', async () => {
    const { engine, fake } = harness();
    engine.toggle();
    await settle();
    fake.resumeMode = 'reject';
    fake.setState('interrupted');
    await settle();
    expect(engine.state).toBe('interrupted');
    fake.setState('running');
    expect(engine.state).toBe('on');
  });

  it('con la pestaña oculta pasa a interrumpido y suspende después del fundido', async () => {
    vi.useFakeTimers();
    const { engine, fake, visibility } = harness();
    engine.toggle();
    await vi.advanceTimersByTimeAsync(0);
    visibility.set(true);
    expect(engine.state).toBe('interrupted');
    expect(fake.gains[0]?.gain.last('setTargetAtTime')?.[1]).toBe(0);
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs + 1);
    expect(fake.suspendCalls).toBe(1);
    expect(fake.resumeCalls).toBe(1);
  });

  it('al volver a verse la pestaña reanuda y vuelve a sonar', async () => {
    vi.useFakeTimers();
    const { engine, fake, visibility } = harness();
    engine.toggle();
    await vi.advanceTimersByTimeAsync(0);
    visibility.set(true);
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs + 1);
    visibility.set(false);
    expect(fake.resumeCalls).toBe(2);
    await vi.advanceTimersByTimeAsync(0);
    expect(engine.state).toBe('on');
  });

  it('si la pestaña vuelve antes del fundido no suspende', async () => {
    vi.useFakeTimers();
    const { engine, fake, visibility } = harness();
    engine.toggle();
    await vi.advanceTimersByTimeAsync(0);
    visibility.set(true);
    visibility.set(false);
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs * 3);
    expect(fake.suspendCalls).toBe(0);
    expect(engine.state).toBe('on');
  });

  it('una pestaña oculta mientras carga termina en interrumpido, no en sonando', async () => {
    const { engine, release, visibility } = harness({}, true);
    engine.toggle();
    visibility.set(true);
    release();
    await settle();
    expect(engine.state).toBe('interrupted');
    visibility.set(false);
    await settle();
    expect(engine.state).toBe('on');
  });

  it('un toque estando interrumpido reintenta una vez y el siguiente apaga', async () => {
    const { engine, fake } = harness();
    engine.toggle();
    await settle();
    fake.resumeMode = 'reject';
    fake.setState('interrupted');
    await settle();
    const before = fake.resumeCalls;
    engine.toggle();
    expect(fake.resumeCalls).toBe(before + 1);
    await settle();
    expect(engine.state).toBe('interrupted');
    engine.toggle();
    expect(engine.state).toBe('off');
  });
});

describe('reanudación única', () => {
  it('volver a visible con suspend() en vuelo espera a que termine y reanuda una sola vez', async () => {
    vi.useFakeTimers();
    const { engine, fake, visibility } = harness();
    engine.toggle();
    await vi.advanceTimersByTimeAsync(0);
    expect(engine.state).toBe('on');
    fake.suspendMode = 'hold';
    visibility.set(true);
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs + 1);
    expect(fake.suspendCalls).toBe(1);
    expect(fake.state).toBe('running');
    visibility.set(false);
    expect(fake.resumeCalls).toBe(1);
    expect(engine.state).toBe('interrupted');
    fake.releaseSuspends();
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.resumeCalls).toBe(2);
    expect(fake.state).toBe('running');
    expect(engine.state).toBe('on');
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs * 3);
    expect(fake.suspendCalls).toBe(1);
    expect(engine.state).toBe('on');
  });

  it('si se vuelve a ocultar mientras suspend() sigue en vuelo, no reanuda al terminar', async () => {
    vi.useFakeTimers();
    const { engine, fake, visibility } = harness();
    engine.toggle();
    await vi.advanceTimersByTimeAsync(0);
    fake.suspendMode = 'hold';
    visibility.set(true);
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs + 1);
    visibility.set(false);
    visibility.set(true);
    fake.releaseSuspends();
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs * 3);
    expect(fake.resumeCalls).toBe(1);
    expect(fake.suspendCalls).toBe(1);
    expect(fake.state).toBe('suspended');
    expect(engine.state).toBe('interrupted');
  });

  it('apagar durante la carga deja el contexto suspendido cuando la reanudación termina tarde', async () => {
    vi.useFakeTimers();
    const { engine, fake, release, ready } = harness({}, true);
    fake.resumeMode = 'hold';
    engine.toggle();
    expect(engine.state).toBe('loading');
    expect(fake.resumeCalls).toBe(1);
    engine.toggle();
    expect(engine.state).toBe('off');
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs + 1);
    expect(fake.suspendCalls).toBe(0);
    fake.releaseResumes();
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.state).toBe('running');
    expect(engine.state).toBe('off');
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs + 1);
    expect(fake.suspendCalls).toBe(1);
    expect(fake.state).toBe('suspended');
    expect(ready()).toBe(0);
    expect(engine.state).toBe('off');
  });

  it('apagar y volver a encender durante la carga deja el contexto sonando y sin suspender', async () => {
    vi.useFakeTimers();
    const { engine, fake, release, ready } = harness({}, true);
    fake.resumeMode = 'hold';
    engine.toggle();
    engine.toggle();
    engine.toggle();
    expect(fake.resumeCalls).toBe(1);
    fake.releaseResumes();
    release();
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs * 3);
    expect(engine.state).toBe('on');
    expect(ready()).toBe(1);
    expect(fake.suspendCalls).toBe(0);
    expect(fake.state).toBe('running');
  });

  it('encender de nuevo con la primera reanudación pendiente reutiliza esa misma y termina sonando', async () => {
    vi.useFakeTimers();
    const { engine, fake, release, ready } = harness({}, true);
    fake.resumeMode = 'hold';
    engine.toggle();
    engine.toggle();
    engine.toggle();
    engine.toggle();
    engine.toggle();
    expect(fake.resumeCalls).toBe(1);
    expect(engine.state).toBe('loading');
    await vi.advanceTimersByTimeAsync(engineTuning.loadTimeoutMs - 2000);
    expect(fake.resumeCalls).toBe(1);
    expect(fake.suspendCalls).toBe(0);
    expect(engine.state).toBe('loading');
    fake.releaseResumes();
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.state).toBe('running');
    expect(engine.state).toBe('on');
    expect(ready()).toBe(1);
    expect(fake.gains[0]?.gain.last('setTargetAtTime')?.[1]).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs * 3);
    expect(fake.resumeCalls).toBe(1);
    expect(fake.suspendCalls).toBe(0);
    expect(engine.state).toBe('on');
  });

  it('encender mientras corre un suspend() espera a que termine y reanuda una sola vez', async () => {
    vi.useFakeTimers();
    const { engine, fake, ready } = harness();
    engine.toggle();
    await vi.advanceTimersByTimeAsync(0);
    expect(engine.state).toBe('on');
    fake.suspendMode = 'hold';
    engine.toggle();
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs + 1);
    expect(fake.suspendCalls).toBe(1);
    expect(fake.resumeCalls).toBe(1);
    engine.toggle();
    expect(fake.resumeCalls).toBe(1);
    expect(engine.state).toBe('loading');
    fake.releaseSuspends();
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.resumeCalls).toBe(2);
    expect(fake.state).toBe('running');
    expect(engine.state).toBe('on');
    expect(ready()).toBe(1);
    expect(fake.gains[0]?.gain.last('setTargetAtTime')?.[1]).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs * 3);
    expect(fake.suspendCalls).toBe(1);
    expect(fake.resumeCalls).toBe(2);
    expect(engine.state).toBe('on');
  });

  it('el reintento manual durante un suspend() del bloqueo espera a que termine y reanuda una sola vez', async () => {
    vi.useFakeTimers();
    const { engine, fake, visibility } = harness();
    engine.toggle();
    await vi.advanceTimersByTimeAsync(0);
    fake.suspendMode = 'hold';
    visibility.set(true);
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs + 1);
    expect(fake.suspendCalls).toBe(1);
    visibility.set(false);
    expect(engine.state).toBe('interrupted');
    expect(fake.resumeCalls).toBe(1);
    engine.toggle();
    expect(fake.resumeCalls).toBe(1);
    expect(engine.state).toBe('interrupted');
    fake.releaseSuspends();
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.resumeCalls).toBe(2);
    expect(fake.state).toBe('running');
    expect(engine.state).toBe('on');
    expect(fake.gains[0]?.gain.last('setTargetAtTime')?.[1]).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs * 3);
    expect(fake.suspendCalls).toBe(1);
    expect(fake.resumeCalls).toBe(2);
  });

  it('apagar mientras espera al suspend() no reanuda cuando este termina', async () => {
    vi.useFakeTimers();
    const { engine, fake } = harness();
    engine.toggle();
    await vi.advanceTimersByTimeAsync(0);
    fake.suspendMode = 'hold';
    engine.toggle();
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs + 1);
    engine.toggle();
    engine.toggle();
    fake.releaseSuspends();
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs * 3);
    expect(fake.resumeCalls).toBe(1);
    expect(fake.suspendCalls).toBe(1);
    expect(fake.state).toBe('suspended');
    expect(engine.state).toBe('off');
  });

  it('el cambio de estado del sistema y la visibilidad comparten una sola reanudación', async () => {
    const { engine, fake, visibility } = harness();
    engine.toggle();
    await settle();
    fake.resumeMode = 'hold';
    visibility.set(true);
    fake.setState('interrupted');
    expect(fake.resumeCalls).toBe(1);
    visibility.set(false);
    expect(fake.resumeCalls).toBe(2);
    fake.setState('suspended');
    fake.setState('interrupted');
    visibility.set(true);
    visibility.set(false);
    expect(fake.resumeCalls).toBe(2);
    fake.releaseResumes();
    await settle();
    expect(fake.resumeCalls).toBe(2);
    expect(engine.state).toBe('on');
  });

  it('bloquear y regresar reanuda una vez, aunque el sistema avise de nuevo', async () => {
    const { engine, fake, visibility } = harness();
    engine.toggle();
    await settle();
    visibility.set(true);
    fake.setState('interrupted');
    await settle();
    expect(fake.resumeCalls).toBe(1);
    expect(engine.state).toBe('interrupted');
    visibility.set(false);
    expect(fake.resumeCalls).toBe(2);
    await settle();
    expect(engine.state).toBe('on');
    fake.setState('running');
    await settle();
    expect(fake.resumeCalls).toBe(2);
    expect(engine.state).toBe('on');
  });

  it('una reanudación rechazada no se reintenta sola', async () => {
    const { engine, fake } = harness();
    engine.toggle();
    await settle();
    fake.resumeMode = 'reject';
    fake.setState('interrupted');
    await settle();
    await settle();
    expect(fake.resumeCalls).toBe(2);
    expect(engine.state).toBe('interrupted');
  });

  it('un suspend() rechazado no bloquea las reanudaciones siguientes', async () => {
    vi.useFakeTimers();
    const { engine, fake, visibility } = harness();
    engine.toggle();
    await vi.advanceTimersByTimeAsync(0);
    fake.suspendMode = 'reject';
    visibility.set(true);
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs + 1);
    expect(fake.suspendCalls).toBe(1);
    expect(fake.state).toBe('running');
    visibility.set(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(engine.state).toBe('on');
    fake.suspendMode = 'resolve';
    engine.toggle();
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs + 1);
    expect(fake.suspendCalls).toBe(2);
    expect(fake.state).toBe('suspended');
    engine.toggle();
    await vi.advanceTimersByTimeAsync(0);
    expect(engine.state).toBe('on');
  });

  it('el toque estando interrumpido llama resume() dentro del gesto aunque haya una reanudación pendiente', async () => {
    const { engine, fake } = harness();
    engine.toggle();
    await settle();
    fake.resumeMode = 'hold';
    fake.setState('interrupted');
    expect(fake.resumeCalls).toBe(2);
    engine.toggle();
    expect(fake.resumeCalls).toBe(3);
    fake.releaseResumes();
    await settle();
    expect(engine.state).toBe('on');
  });

  it('destruir con una reanudación pendiente no deja trabajo ni avisos', async () => {
    const { engine, fake, states } = harness();
    fake.resumeMode = 'hold';
    engine.toggle();
    engine.destroy();
    fake.releaseResumes();
    await settle();
    expect(fake.closeCalls).toBe(1);
    expect(fake.suspendCalls).toBe(0);
    expect(states.at(-1)).toBe('off');
  });
});

describe('fallos', () => {
  it('sin Web Audio se queda apagado y lo dice', () => {
    const { engine, states } = harness({
      createContext: () => {
        throw new Error('sin Web Audio');
      },
    });
    engine.toggle();
    expect(engine.state).toBe('off');
    expect(engine.failure).toBe('unavailable');
    expect(states).toEqual(['off']);
  });

  it('si el audio no carga vuelve a apagado con el fallo', async () => {
    const { engine, fail } = harness({}, true);
    engine.toggle();
    fail(new Error('red'));
    await settle();
    expect(engine.state).toBe('off');
    expect(engine.failure).toBe('unavailable');
  });

  it('si el contexto rechaza reanudar vuelve a apagado con el fallo', async () => {
    const fake = new FakeAudioContext();
    fake.resumeMode = 'reject';
    const engine = createEngine({ createContext: () => asContext(fake), prepare: () => Promise.resolve(), visibility: null });
    engine.toggle();
    await settle();
    expect(engine.state).toBe('off');
    expect(engine.failure).toBe('unavailable');
  });

  it('un nuevo intento limpia el fallo y reutiliza el contexto', async () => {
    let attempts = 0;
    const fake = new FakeAudioContext();
    const engine = createEngine({
      createContext: () => asContext(fake),
      visibility: null,
      prepare: () => {
        attempts += 1;
        return attempts === 1 ? Promise.reject(new Error('red')) : Promise.resolve();
      },
    });
    engine.toggle();
    await settle();
    expect(engine.failure).toBe('unavailable');
    engine.toggle();
    expect(engine.failure).toBeNull();
    await settle();
    expect(engine.state).toBe('on');
    expect(attempts).toBe(2);
  });

  it('un contexto que nunca arranca vence el tiempo de espera', async () => {
    vi.useFakeTimers();
    const { engine, fake } = harness({ loadTimeoutMs: 1000 });
    fake.resumeMode = 'pending';
    engine.toggle();
    expect(engine.state).toBe('loading');
    await vi.advanceTimersByTimeAsync(1001);
    expect(engine.state).toBe('off');
    expect(engine.failure).toBe('unavailable');
  });
});

describe('ciclo de vida', () => {
  it('no vuelve a avisar tras cancelar la suscripción', () => {
    const { engine, states } = harness();
    const seen: AudioState[] = [];
    const stop = engine.subscribe((state) => seen.push(state));
    stop();
    engine.toggle();
    expect(seen).toEqual([]);
    expect(states).toEqual(['loading']);
  });

  it('destroy() cierra el contexto, quita los oyentes y ya no responde', async () => {
    const { engine, fake, visibility, states } = harness();
    engine.toggle();
    await settle();
    engine.destroy();
    await settle();
    expect(fake.closeCalls).toBe(1);
    expect(visibility.listenerCount).toBe(0);
    expect(fake.listeners.get('statechange')?.size ?? 0).toBe(0);
    expect(engine.state).toBe('off');
    engine.toggle();
    expect(engine.state).toBe('off');
    expect(states.at(-1)).toBe('off');
  });
});
