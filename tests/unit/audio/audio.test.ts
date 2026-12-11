import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAudio } from '../../../src/lib/audio';
import type { AudioOptions } from '../../../src/lib/audio';
import { engineTuning } from '../../../src/lib/audio/engine';
import { volumeToGain } from '../../../src/lib/audio/volume';
import type { AudioState } from '../../../src/lib/audio/types';
import { FakeAudioContext, FakeSource, FakeVisibility, asContext, seeded, settle } from './fake-audio';

const bed = { kind: 'procedural', loopSeconds: 2, crossfadeSeconds: 0.4 } as const;

function setup(options: AudioOptions = {}) {
  const fake = new FakeAudioContext();
  const visibility = new FakeVisibility();
  const now = { value: 0 };
  let created = 0;
  const audio = createAudio({
    ambient: bed,
    random: seeded(7),
    clock: () => now.value,
    yieldToMain: () => Promise.resolve(),
    ...options,
    engine: {
      createContext: () => {
        created += 1;
        return asContext(fake);
      },
      visibility,
      ...options.engine,
    },
  });
  const states: AudioState[] = [];
  audio.subscribe((state) => states.push(state));
  return { audio, fake, visibility, now, states, created: () => created };
}

function dropEvent(overrides: Partial<{ x: number; y: number; intensity: number; timeMs: number }> = {}) {
  return { x: 0.5, y: 0.7, intensity: 0.6, timeMs: 0, ...overrides };
}

function oneShots(fake: FakeAudioContext): FakeSource[] {
  return fake.sources.filter((source) => source.buffer !== null && !source.loop && source.buffer.length > 1);
}

afterEach(() => {
  vi.useRealTimers();
});

describe('createAudio', () => {
  it('arranca apagado y sin tocar el contexto ni la red', () => {
    const { audio, created, fake } = setup();
    expect(audio.state).toBe('off');
    expect(audio.failure).toBeNull();
    expect(created()).toBe(0);
    expect(fake.sources).toHaveLength(0);
  });

  it('las gotas no suenan mientras está apagado ni mientras carga', async () => {
    const { audio, fake } = setup();
    expect(audio.drop(dropEvent())).toBe(false);
    audio.toggle();
    expect(audio.state).toBe('loading');
    expect(audio.drop(dropEvent())).toBe(false);
    await settle();
    expect(oneShots(fake)).toHaveLength(0);
  });

  it('al encender carga el ambiente, lo toca en bucle y pasa a sonando', async () => {
    const { audio, fake, states } = setup();
    audio.toggle();
    expect(fake.resumeCalls).toBe(1);
    for (let turn = 0; turn < 40 && audio.state !== 'on'; turn += 1) await settle();
    expect(audio.state).toBe('on');
    expect(states).toEqual(['loading', 'on']);
    const loops = fake.sources.filter((source) => source.loop);
    expect(loops).toHaveLength(1);
    expect(loops[0]?.startedAt).toBe(0);
  });

  it('con el sonido encendido, cada gota se programa con su posición en el estéreo', async () => {
    const { audio, fake, now } = setup({ voices: { minIntervalSeconds: 0.05 } });
    audio.toggle();
    for (let turn = 0; turn < 40 && audio.state !== 'on'; turn += 1) await settle();
    now.value = 100;
    expect(audio.drop(dropEvent({ x: 0.1 }))).toBe(true);
    fake.currentTime = 1;
    now.value = 1100;
    expect(audio.drop(dropEvent({ x: 0.9, timeMs: 1100 }))).toBe(true);
    expect(oneShots(fake)).toHaveLength(2);
    const pans = fake.panners.map((panner) => panner.pan.value);
    expect(pans[0]).toBeLessThan(0);
    expect(pans[1]).toBeGreaterThan(0);
  });

  it('una ráfaga respeta el intervalo mínimo y el tope de voces', async () => {
    const { audio, fake, now } = setup({ voices: { minIntervalSeconds: 0.09, maxVoices: 3, steal: 'reject' } });
    audio.toggle();
    for (let turn = 0; turn < 40 && audio.state !== 'on'; turn += 1) await settle();
    let played = 0;
    for (let index = 0; index < 60; index += 1) {
      fake.currentTime = index * 0.01;
      now.value = fake.currentTime * 1000;
      if (audio.drop(dropEvent({ timeMs: now.value, x: index / 59 }))) played += 1;
    }
    expect(played).toBeLessThanOrEqual(Math.ceil(0.6 / 0.09));
    expect(oneShots(fake)).toHaveLength(played);
    const shots = oneShots(fake);
    const peak = Math.max(
      ...shots.map((probe) => {
        const at = probe.startedAt ?? 0;
        return shots.filter((source) => {
          const start = source.startedAt ?? 0;
          const end = start + (source.buffer?.duration ?? 0);
          return start <= at && at < end;
        }).length;
      }),
    );
    expect(peak).toBeLessThanOrEqual(3);
  });

  it('al apagar corta las gotas en vuelo y deja de aceptar nuevas', async () => {
    const { audio, fake } = setup({ voices: { minIntervalSeconds: 0.01 } });
    audio.toggle();
    for (let turn = 0; turn < 40 && audio.state !== 'on'; turn += 1) await settle();
    audio.drop(dropEvent());
    fake.currentTime = 0.02;
    audio.drop(dropEvent());
    fake.currentTime = 0.03;
    audio.toggle();
    expect(audio.state).toBe('off');
    expect(oneShots(fake).every((source) => source.stoppedAt !== null)).toBe(true);
    expect(audio.drop(dropEvent())).toBe(false);
  });

  it('el ambiente se crea una sola vez aunque se encienda y apague varias veces', async () => {
    const { audio, fake } = setup();
    for (let round = 0; round < 3; round += 1) {
      audio.toggle();
      for (let turn = 0; turn < 40 && audio.state !== 'on'; turn += 1) await settle();
      audio.toggle();
    }
    expect(fake.sources.filter((source) => source.loop)).toHaveLength(1);
  });

  it('apagar mientras carga el ambiente no lo deja sonar', async () => {
    const { audio, fake } = setup();
    audio.toggle();
    audio.toggle();
    for (let turn = 0; turn < 40; turn += 1) await settle();
    expect(audio.state).toBe('off');
    expect(fake.sources.filter((source) => source.loop)).toHaveLength(0);
  });

  it('el ambiente sigue sonando aunque no caigan gotas', async () => {
    vi.useFakeTimers();
    const { audio, fake } = setup();
    audio.toggle();
    await vi.advanceTimersByTimeAsync(50);
    expect(audio.state).toBe('on');
    await vi.advanceTimersByTimeAsync(engineTuning.suspendDelayMs * 5);
    expect(fake.suspendCalls).toBe(0);
    expect(fake.sources.find((source) => source.loop)?.stoppedAt).toBeNull();
  });

  it('destroy() cierra el contexto, detiene el ambiente y ya no suena nada', async () => {
    const { audio, fake } = setup();
    audio.toggle();
    for (let turn = 0; turn < 40 && audio.state !== 'on'; turn += 1) await settle();
    audio.destroy();
    await settle();
    expect(fake.closeCalls).toBe(1);
    expect(fake.sources.find((source) => source.loop)?.stoppedAt).not.toBeNull();
    expect(audio.drop(dropEvent())).toBe(false);
    audio.toggle();
    expect(audio.state).toBe('off');
  });

  it('sin Web Audio queda apagado y marca el fallo', () => {
    const { audio, states } = setup({
      engine: {
        createContext: () => {
          throw new Error('sin Web Audio');
        },
      },
    });
    audio.toggle();
    expect(audio.state).toBe('off');
    expect(audio.failure).toBe('unavailable');
    expect(states).toEqual(['off']);
  });

  it('expone el volumen: arranca en 1, se guarda apagado y se aplica al encender', async () => {
    const { audio, fake } = setup();
    expect(audio.volume).toBe(1);
    audio.setVolume(0.5);
    expect(audio.volume).toBe(0.5);
    expect(fake.gains).toHaveLength(0);
    audio.toggle();
    for (let turn = 0; turn < 40 && audio.state !== 'on'; turn += 1) await settle();
    expect(audio.state).toBe('on');
    expect(fake.gains[0]?.gain.last('setTargetAtTime')?.[1]).toBeCloseTo(engineTuning.masterLevel * 0.25);
  });

  it('sonando, el volumen mueve la ganancia maestra y las gotas siguen sonando', async () => {
    const { audio, fake, now } = setup({ voices: { minIntervalSeconds: 0.01 } });
    audio.toggle();
    for (let turn = 0; turn < 40 && audio.state !== 'on'; turn += 1) await settle();
    audio.setVolume(0.3);
    expect(fake.gains[0]?.gain.last('linearRampToValueAtTime')?.[1]).toBeCloseTo(engineTuning.masterLevel * 0.09);
    now.value = 100;
    expect(audio.drop(dropEvent({ timeMs: 100 }))).toBe(true);
    audio.setVolume(0);
    expect(fake.gains[0]?.gain.last('linearRampToValueAtTime')?.[1]).toBe(0);
    expect(audio.state).toBe('on');
  });

  it('un audio nuevo puede recibir el volumen de otro antes de encender', async () => {
    const first = setup();
    first.audio.setVolume(0.35);
    first.audio.destroy();
    const second = setup();
    second.audio.setVolume(first.audio.volume);
    expect(second.audio.volume).toBe(0.35);
    second.audio.toggle();
    for (let turn = 0; turn < 40 && second.audio.state !== 'on'; turn += 1) await settle();
    expect(second.fake.gains[0]?.gain.last('setTargetAtTime')?.[1]).toBeCloseTo(engineTuning.masterLevel * volumeToGain(0.35));
  });

  it('con las dependencias por defecto usa AudioContext, el reloj y el hilo del navegador', async () => {
    const instances: StubContext[] = [];
    class StubContext extends FakeAudioContext {
      constructor(readonly options?: { latencyHint?: string }) {
        super();
        instances.push(this);
      }
    }
    vi.stubGlobal('AudioContext', StubContext);
    try {
      const audio = createAudio();
      expect(instances).toHaveLength(0);
      audio.toggle();
      expect(instances).toHaveLength(1);
      expect(instances[0]?.options?.latencyHint).toBe('interactive');
      expect(instances[0]?.resumeCalls).toBe(1);
      const started = Date.now();
      while (audio.state !== 'on' && Date.now() - started < 8000) await new Promise((resolve) => setTimeout(resolve, 10));
      expect(audio.state).toBe('on');
      expect(audio.drop({ x: 0.3, y: 0.6, intensity: 0.5, timeMs: performance.now() })).toBe(true);
      expect(instances[0]?.buffers.some((buffer) => buffer.numberOfChannels === 2 && buffer.sampleRate === 22050)).toBe(true);
      audio.destroy();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
