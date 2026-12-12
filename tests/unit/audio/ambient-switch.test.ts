import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAudio } from '../../../src/lib/audio';
import type { AudioOptions } from '../../../src/lib/audio';
import { ambientTuning } from '../../../src/lib/audio/ambient';
import type { AmbientStatus, AudioState } from '../../../src/lib/audio/types';
import { FakeAudioContext, FakeBuffer, FakeGain, FakeSource, FakeVisibility, asContext, createFetchProbe, seeded, settle } from './fake-audio';

interface Entry {
  state: AudioState;
  ambient: AmbientStatus;
  fetches: number;
}

function recordingBuffer(seconds = 4, rate = 44100): FakeBuffer {
  const buffer = new FakeBuffer(2, Math.floor(seconds * rate), rate);
  const random = seeded(90);
  buffer.channels.forEach((channel) => channel.set(Float32Array.from({ length: channel.length }, () => (random() * 2 - 1) * 0.3)));
  return buffer;
}

function rig(options: AudioOptions = {}, ignoreAbort = false) {
  const fake = new FakeAudioContext();
  fake.decodeResult = recordingBuffer();
  const probe = createFetchProbe(ignoreAbort);
  const visibility = new FakeVisibility();
  const audio = createAudio({
    ambient: {
      procedural: { loopSeconds: 2, crossfadeSeconds: 0.4 },
      recording: { urls: ['/audio/a.m4a', '/audio/a.mp3'], crossfadeSeconds: 1 },
    },
    random: seeded(7),
    clock: () => 0,
    yieldToMain: () => Promise.resolve(),
    fetch: probe.fetch,
    voices: { minIntervalSeconds: 0.01 },
    ...options,
    engine: { createContext: () => asContext(fake), visibility, ...options.engine },
  });
  const log: Entry[] = [];
  audio.subscribe((state) => log.push({ state, ambient: audio.ambient, fetches: probe.calls.length }));
  return { audio, fake, probe, visibility, log };
}

type Rig = ReturnType<typeof rig>;

async function reach(audio: Rig['audio'], state: AudioState): Promise<void> {
  for (let turn = 0; turn < 60 && audio.state !== state; turn += 1) await settle();
}

async function turnOn(setup: Rig): Promise<void> {
  setup.audio.toggle();
  await reach(setup.audio, 'on');
  expect(setup.audio.state).toBe('on');
}

async function startRecording(setup: Rig): Promise<void> {
  setup.audio.setAmbient('recording');
  setup.probe.respond();
  await settle();
}

function loops(fake: FakeAudioContext): FakeSource[] {
  return fake.sources.filter((source) => source.loop);
}

function layerGain(fake: FakeAudioContext, index: number): FakeGain {
  return loops(fake)[index]?.outputs[0] as FakeGain;
}

interface Automation {
  from: { value: number; time: number };
  ramps: Array<{ value: number; time: number }>;
}

function automationOf(gain: FakeGain): Automation {
  const calls = gain.gain.calls;
  const cancel = calls.map((call) => call[0]).lastIndexOf('cancelScheduledValues');
  const events = calls.slice(cancel + 1);
  const first = events[0];
  return {
    from: { value: first?.[1] ?? Number.NaN, time: first?.[2] ?? Number.NaN },
    ramps: events
      .slice(1)
      .filter((event) => event[0] === 'linearRampToValueAtTime')
      .map((event) => ({ value: event[1] ?? Number.NaN, time: event[2] ?? Number.NaN })),
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('estado inicial del ambiente', () => {
  it('arranca elegido en procedural, sin sonar, sin pendientes y sin fallo', () => {
    const { audio, probe } = rig();
    expect(audio.ambient).toEqual({ selected: 'procedural', playing: null, pending: false, failed: false });
    expect(probe.calls).toEqual([]);
  });

  it('al encender suena el procedural y no se descarga nada', async () => {
    const setup = rig();
    await turnOn(setup);
    expect(setup.audio.ambient).toEqual({ selected: 'procedural', playing: 'procedural', pending: false, failed: false });
    expect(setup.probe.calls).toEqual([]);
    expect(loops(setup.fake)).toHaveLength(1);
  });

  it('el estado leído es el mismo objeto mientras nada cambia', async () => {
    const setup = rig();
    await turnOn(setup);
    const before = setup.audio.ambient;
    expect(setup.audio.ambient).toBe(before);
    setup.audio.setAmbient('procedural');
    expect(setup.audio.ambient).toBe(before);
  });

  it('sin opciones usa las URL por defecto de la grabación', async () => {
    const fake = new FakeAudioContext();
    const probe = createFetchProbe();
    const audio = createAudio({
      random: seeded(1),
      yieldToMain: () => Promise.resolve(),
      fetch: probe.fetch,
      engine: { createContext: () => asContext(fake), visibility: new FakeVisibility() },
    });
    audio.toggle();
    await reach(audio, 'on');
    audio.setAmbient('recording');
    expect(probe.calls).toEqual(['/audio/ambient-trickle.m4a']);
    audio.destroy();
  });
});

describe('elegir la grabación con el sonido encendido', () => {
  it('marca pendiente al instante, sigue sonando el procedural y el estado no vuelve a loading', async () => {
    const setup = rig();
    await turnOn(setup);
    const before = setup.log.length;
    setup.audio.setAmbient('recording');
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: 'procedural', pending: true, failed: false });
    expect(setup.audio.state).toBe('on');
    expect(setup.probe.calls).toEqual(['/audio/a.m4a']);
    expect(loops(setup.fake)).toHaveLength(1);
    await settle();
    expect(setup.log.slice(before).map((entry) => entry.state)).toEqual(['on']);
  });

  it('al decodificar cruza al instante: suena la grabación y deja de estar pendiente', async () => {
    const setup = rig();
    await turnOn(setup);
    await startRecording(setup);
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: 'recording', pending: false, failed: false });
    expect(setup.audio.state).toBe('on');
    expect(loops(setup.fake)).toHaveLength(2);
    expect(loops(setup.fake)[1]?.startedAt).toBe(0);
  });

  it('el fundido dura 1.5 s y mantiene la potencia constante', async () => {
    const setup = rig();
    await turnOn(setup);
    setup.fake.currentTime = 4;
    await startRecording(setup);
    const procedural = automationOf(layerGain(setup.fake, 0));
    const recording = automationOf(layerGain(setup.fake, 1));
    expect(procedural.from.time).toBe(4);
    expect(recording.from.time).toBe(4);
    expect(procedural.from.value).toBeCloseTo(1, 10);
    expect(recording.from.value).toBeCloseTo(0, 10);
    expect(procedural.ramps.at(-1)?.time).toBeCloseTo(4 + ambientTuning.blendSeconds, 10);
    expect(recording.ramps.at(-1)?.time).toBeCloseTo(4 + ambientTuning.blendSeconds, 10);
    expect(procedural.ramps.at(-1)?.value).toBeCloseTo(0, 10);
    expect(recording.ramps.at(-1)?.value).toBeCloseTo(1, 10);
    expect(procedural.ramps).toHaveLength(recording.ramps.length);
    expect(procedural.ramps.length).toBeGreaterThanOrEqual(16);
    procedural.ramps.forEach((ramp, index) => {
      const other = recording.ramps[index];
      expect(ramp.time).toBe(other?.time);
      expect(ramp.value ** 2 + (other?.value ?? 0) ** 2).toBeCloseTo(1, 6);
    });
    const times = procedural.ramps.map((ramp) => ramp.time);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(procedural.ramps.map((ramp) => ramp.value)).toEqual([...procedural.ramps.map((ramp) => ramp.value)].sort((a, b) => b - a));
    expect(recording.ramps.map((ramp) => ramp.value)).toEqual([...recording.ramps.map((ramp) => ramp.value)].sort((a, b) => a - b));
  });

  it('descarga primero el m4a y, si falla, el mp3', async () => {
    const setup = rig();
    await turnOn(setup);
    setup.audio.setAmbient('recording');
    setup.probe.respond(404);
    await settle();
    expect(setup.probe.calls).toEqual(['/audio/a.m4a', '/audio/a.mp3']);
    expect(setup.audio.ambient.pending).toBe(true);
    setup.probe.respond();
    await settle();
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: 'recording', pending: false, failed: false });
  });

  it('las gotas siguen sonando durante la descarga y durante el fundido', async () => {
    const setup = rig();
    await turnOn(setup);
    setup.audio.setAmbient('recording');
    expect(setup.audio.drop({ x: 0.3, y: 0.5, intensity: 0.5, timeMs: 0 })).toBe(true);
    setup.probe.respond();
    await settle();
    setup.fake.currentTime = 0.5;
    expect(setup.audio.drop({ x: 0.7, y: 0.5, intensity: 0.5, timeMs: 500 })).toBe(true);
  });
});

describe('fallo y reintento', () => {
  it('si fallan los dos formatos sigue el procedural, vuelve la elección y marca el fallo', async () => {
    const setup = rig();
    await turnOn(setup);
    setup.audio.setAmbient('recording');
    setup.probe.respond(404);
    await settle();
    setup.probe.respond(404);
    await settle();
    expect(setup.audio.ambient).toEqual({ selected: 'procedural', playing: 'procedural', pending: false, failed: true });
    expect(setup.audio.state).toBe('on');
    expect(loops(setup.fake)).toHaveLength(1);
    expect(setup.audio.failure).toBeNull();
  });

  it('un error de red cuenta como fallo igual', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    await turnOn(setup);
    setup.audio.setAmbient('recording');
    setup.probe.fail();
    await settle();
    expect(setup.audio.ambient).toEqual({ selected: 'procedural', playing: 'procedural', pending: false, failed: true });
  });

  it('elegir la grabación otra vez reintenta, limpia el fallo y, si sale, cruza', async () => {
    const setup = rig();
    await turnOn(setup);
    setup.audio.setAmbient('recording');
    setup.probe.respond(404);
    await settle();
    setup.probe.respond(404);
    await settle();
    expect(setup.audio.ambient.failed).toBe(true);
    setup.audio.setAmbient('recording');
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: 'procedural', pending: true, failed: false });
    expect(setup.probe.calls).toHaveLength(3);
    setup.probe.respond();
    await settle();
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: 'recording', pending: false, failed: false });
  });

  it('un reintento que vuelve a fallar deja otra vez el fallo', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    await turnOn(setup);
    for (let round = 0; round < 3; round += 1) {
      setup.audio.setAmbient('recording');
      expect(setup.audio.ambient.pending).toBe(true);
      setup.probe.respond(500);
      await settle();
      expect(setup.audio.ambient).toEqual({ selected: 'procedural', playing: 'procedural', pending: false, failed: true });
    }
    expect(setup.probe.calls).toHaveLength(3);
  });

  it('si no se puede decodificar es un fallo', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    setup.fake.decodeResult = null;
    await turnOn(setup);
    setup.audio.setAmbient('recording');
    setup.probe.respond();
    await settle();
    expect(setup.audio.ambient).toEqual({ selected: 'procedural', playing: 'procedural', pending: false, failed: true });
  });

  it('pasado el tope de espera falla, cancela la petición y sigue el procedural', async () => {
    vi.useFakeTimers();
    const setup = rig({ engine: { loadTimeoutMs: 500 } });
    setup.audio.toggle();
    await vi.advanceTimersByTimeAsync(50);
    expect(setup.audio.state).toBe('on');
    setup.audio.setAmbient('recording');
    await vi.advanceTimersByTimeAsync(499);
    expect(setup.audio.ambient.pending).toBe(true);
    expect(setup.probe.signals[0]?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(2);
    expect(setup.audio.ambient).toEqual({ selected: 'procedural', playing: 'procedural', pending: false, failed: true });
    expect(setup.probe.signals[0]?.aborted).toBe(true);
    expect(setup.audio.state).toBe('on');
    expect(loops(setup.fake)).toHaveLength(1);
  });

  it('una respuesta que llega después del tope no cambia nada', async () => {
    vi.useFakeTimers();
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } }, engine: { loadTimeoutMs: 300 } }, true);
    setup.audio.toggle();
    await vi.advanceTimersByTimeAsync(50);
    setup.audio.setAmbient('recording');
    await vi.advanceTimersByTimeAsync(400);
    expect(setup.audio.ambient.failed).toBe(true);
    const before = setup.log.length;
    setup.probe.respond();
    await vi.advanceTimersByTimeAsync(10);
    expect(setup.audio.ambient).toEqual({ selected: 'procedural', playing: 'procedural', pending: false, failed: true });
    expect(setup.log).toHaveLength(before);
    expect(loops(setup.fake)).toHaveLength(1);
    setup.audio.setAmbient('recording');
    expect(setup.probe.calls).toHaveLength(2);
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: 'procedural', pending: true, failed: false });
  });

  it('el tope por defecto es el mismo que ya tiene el arranque', async () => {
    vi.useFakeTimers();
    const setup = rig();
    setup.audio.toggle();
    await vi.advanceTimersByTimeAsync(50);
    setup.audio.setAmbient('recording');
    await vi.advanceTimersByTimeAsync(9990);
    expect(setup.audio.ambient.pending).toBe(true);
    await vi.advanceTimersByTimeAsync(20);
    expect(setup.audio.ambient.failed).toBe(true);
  });

  it('un reintento después del tope vuelve a descargar y puede salir bien', async () => {
    vi.useFakeTimers();
    const setup = rig({ engine: { loadTimeoutMs: 300 } });
    setup.audio.toggle();
    await vi.advanceTimersByTimeAsync(50);
    setup.audio.setAmbient('recording');
    await vi.advanceTimersByTimeAsync(400);
    expect(setup.audio.ambient.failed).toBe(true);
    setup.audio.setAmbient('recording');
    expect(setup.probe.calls).toHaveLength(2);
    setup.probe.respond();
    await vi.advanceTimersByTimeAsync(10);
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: 'recording', pending: false, failed: false });
  });
});

describe('volver al procedural y conservar los dos', () => {
  it('volver cruza otra vez, sin descargar y sin decodificar de nuevo', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    await turnOn(setup);
    await startRecording(setup);
    const buffers = setup.fake.buffers.length;
    setup.fake.currentTime = 10;
    setup.audio.setAmbient('procedural');
    expect(setup.audio.ambient).toEqual({ selected: 'procedural', playing: 'procedural', pending: false, failed: false });
    const procedural = automationOf(layerGain(setup.fake, 0));
    const recording = automationOf(layerGain(setup.fake, 1));
    expect(procedural.from.value).toBeCloseTo(0, 10);
    expect(recording.from.value).toBeCloseTo(1, 10);
    expect(procedural.ramps.at(-1)?.time).toBeCloseTo(10 + ambientTuning.blendSeconds, 10);
    expect(procedural.ramps.at(-1)?.value).toBeCloseTo(1, 10);
    expect(recording.ramps.at(-1)?.value).toBeCloseTo(0, 10);
    expect(setup.probe.calls).toHaveLength(1);
    expect(setup.fake.buffers).toHaveLength(buffers);
    expect(loops(setup.fake)).toHaveLength(2);
  });

  it('elegir la grabación otra vez usa el buffer que ya está', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    await turnOn(setup);
    await startRecording(setup);
    setup.audio.setAmbient('procedural');
    setup.fake.currentTime = 20;
    setup.audio.setAmbient('recording');
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: 'recording', pending: false, failed: false });
    expect(setup.probe.calls).toHaveLength(1);
    expect(loops(setup.fake)).toHaveLength(2);
    expect(automationOf(layerGain(setup.fake, 1)).ramps.at(-1)?.value).toBeCloseTo(1, 10);
  });

  it('invertir a la mitad del fundido parte de las ganancias de ese instante y dura la mitad restante', async () => {
    const setup = rig();
    await turnOn(setup);
    setup.fake.currentTime = 2;
    await startRecording(setup);
    setup.fake.currentTime = 2 + ambientTuning.blendSeconds / 2;
    setup.audio.setAmbient('procedural');
    const procedural = automationOf(layerGain(setup.fake, 0));
    const recording = automationOf(layerGain(setup.fake, 1));
    expect(procedural.from.value).toBeCloseTo(Math.SQRT1_2, 10);
    expect(recording.from.value).toBeCloseTo(Math.SQRT1_2, 10);
    expect(procedural.ramps.at(-1)?.time).toBeCloseTo(2 + ambientTuning.blendSeconds, 10);
    expect(procedural.ramps.at(-1)?.value).toBeCloseTo(1, 10);
    expect(recording.ramps.at(-1)?.value).toBeCloseTo(0, 10);
    procedural.ramps.forEach((ramp, index) => {
      expect(ramp.value ** 2 + (recording.ramps[index]?.value ?? 0) ** 2).toBeCloseTo(1, 6);
    });
  });

  it('elegir lo que ya está elegido no hace nada ni avisa', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    await turnOn(setup);
    const before = setup.log.length;
    setup.audio.setAmbient('procedural');
    expect(setup.log.length).toBe(before);
    await startRecording(setup);
    const after = setup.log.length;
    setup.audio.setAmbient('recording');
    expect(setup.log.length).toBe(after);
    expect(setup.probe.calls).toHaveLength(1);
  });

  it('la elección sobrevive a apagar y encender y no se vuelve a descargar', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    await turnOn(setup);
    await startRecording(setup);
    setup.audio.toggle();
    expect(setup.audio.state).toBe('off');
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: null, pending: false, failed: false });
    setup.audio.toggle();
    await reach(setup.audio, 'on');
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: 'recording', pending: false, failed: false });
    expect(setup.probe.calls).toHaveLength(1);
    expect(loops(setup.fake)).toHaveLength(2);
  });
});

describe('elegir sin sonido', () => {
  it('con el sonido apagado se guarda y no se descarga nada', async () => {
    const setup = rig();
    setup.audio.setAmbient('recording');
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: null, pending: false, failed: false });
    await settle();
    expect(setup.probe.calls).toEqual([]);
    expect(setup.fake.sources).toHaveLength(0);
  });

  it('apagado después de haber sonado, elegir la grabación tampoco descarga', async () => {
    const setup = rig();
    await turnOn(setup);
    setup.audio.toggle();
    expect(setup.audio.state).toBe('off');
    setup.audio.setAmbient('recording');
    await settle();
    expect(setup.probe.calls).toEqual([]);
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: null, pending: false, failed: false });
    setup.audio.toggle();
    await reach(setup.audio, 'on');
    expect(setup.probe.calls).toEqual(['/audio/a.m4a']);
  });

  it('al encender arranca el procedural, la descarga empieza con el sonido y la grabación entra después', async () => {
    const setup = rig();
    setup.audio.setAmbient('recording');
    setup.audio.toggle();
    expect(setup.audio.state).toBe('loading');
    expect(setup.probe.calls).toEqual([]);
    await reach(setup.audio, 'on');
    const loading = setup.log.filter((entry) => entry.state === 'loading');
    expect(loading.length).toBeGreaterThan(0);
    expect(loading.every((entry) => entry.fetches === 0)).toBe(true);
    const on = setup.log.find((entry) => entry.state === 'on');
    expect(on?.fetches).toBe(1);
    expect(on?.ambient).toEqual({ selected: 'recording', playing: 'procedural', pending: true, failed: false });
    expect(loops(setup.fake)).toHaveLength(1);
    setup.probe.respond();
    await settle();
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: 'recording', pending: false, failed: false });
  });

  it('elegir mientras carga el arranque se guarda y no descarga hasta que haya sonido', async () => {
    const setup = rig();
    setup.audio.toggle();
    expect(setup.audio.state).toBe('loading');
    setup.audio.setAmbient('recording');
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: null, pending: false, failed: false });
    expect(setup.probe.calls).toEqual([]);
    await reach(setup.audio, 'on');
    expect(setup.probe.calls).toEqual(['/audio/a.m4a']);
    expect(setup.audio.ambient.pending).toBe(true);
  });

  it('elegir interrumpido se guarda, no descarga y no suena nada; al volver, empieza', async () => {
    const setup = rig();
    await turnOn(setup);
    setup.visibility.set(true);
    expect(setup.audio.state).toBe('interrupted');
    expect(setup.audio.ambient.playing).toBeNull();
    setup.audio.setAmbient('recording');
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: null, pending: false, failed: false });
    await settle();
    expect(setup.probe.calls).toEqual([]);
    setup.visibility.set(false);
    await reach(setup.audio, 'on');
    expect(setup.audio.state).toBe('on');
    expect(setup.probe.calls).toEqual(['/audio/a.m4a']);
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: 'procedural', pending: true, failed: false });
  });

  it('interrumpido y de vuelta, vuelve a sonar lo mismo que sonaba', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    await turnOn(setup);
    await startRecording(setup);
    setup.visibility.set(true);
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: null, pending: false, failed: false });
    setup.visibility.set(false);
    await reach(setup.audio, 'on');
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: 'recording', pending: false, failed: false });
    expect(setup.probe.calls).toHaveLength(1);
  });
});

describe('apagar a media descarga', () => {
  it('la descarga termina, no suena nada y al encender suena lo que esté elegido', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    await turnOn(setup);
    setup.audio.setAmbient('recording');
    setup.audio.toggle();
    expect(setup.audio.state).toBe('off');
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: null, pending: true, failed: false });
    const sources = setup.fake.sources.length;
    setup.probe.respond();
    await settle();
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: null, pending: false, failed: false });
    expect(setup.fake.sources).toHaveLength(sources);
    expect(loops(setup.fake)).toHaveLength(1);
    setup.audio.toggle();
    await reach(setup.audio, 'on');
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: 'recording', pending: false, failed: false });
    expect(setup.probe.calls).toHaveLength(1);
    expect(loops(setup.fake)).toHaveLength(2);
  });

  it('si vuelve a encender antes de que termine, sigue la misma descarga', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    await turnOn(setup);
    setup.audio.setAmbient('recording');
    setup.audio.toggle();
    setup.audio.toggle();
    await reach(setup.audio, 'on');
    expect(setup.probe.calls).toHaveLength(1);
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: 'procedural', pending: true, failed: false });
    setup.probe.respond();
    await settle();
    expect(setup.audio.ambient.playing).toBe('recording');
  });

  it('si la descarga falla con el sonido apagado queda el procedural y el fallo', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    await turnOn(setup);
    setup.audio.setAmbient('recording');
    setup.audio.toggle();
    setup.probe.respond(404);
    await settle();
    expect(setup.audio.ambient).toEqual({ selected: 'procedural', playing: null, pending: false, failed: true });
    setup.audio.toggle();
    await reach(setup.audio, 'on');
    expect(setup.audio.ambient).toEqual({ selected: 'procedural', playing: 'procedural', pending: false, failed: true });
  });
});

describe('volver al procedural a media descarga', () => {
  it('la descarga sigue, pero el procedural es lo único que suena y no queda pendiente', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    await turnOn(setup);
    setup.audio.setAmbient('recording');
    setup.audio.setAmbient('procedural');
    expect(setup.audio.ambient).toEqual({ selected: 'procedural', playing: 'procedural', pending: false, failed: false });
    setup.probe.respond();
    await settle();
    expect(setup.audio.ambient).toEqual({ selected: 'procedural', playing: 'procedural', pending: false, failed: false });
    expect(loops(setup.fake)).toHaveLength(1);
    setup.audio.setAmbient('recording');
    expect(setup.audio.ambient).toEqual({ selected: 'recording', playing: 'recording', pending: false, failed: false });
    expect(setup.probe.calls).toHaveLength(1);
  });

  it('elegir la grabación de nuevo mientras sigue la descarga la reutiliza', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    await turnOn(setup);
    setup.audio.setAmbient('recording');
    setup.audio.setAmbient('procedural');
    setup.audio.setAmbient('recording');
    expect(setup.audio.ambient.pending).toBe(true);
    expect(setup.probe.calls).toHaveLength(1);
    setup.probe.respond();
    await settle();
    expect(setup.audio.ambient.playing).toBe('recording');
  });

  it('si esa descarga falla después, no marca fallo porque ya no estaba elegida', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    await turnOn(setup);
    setup.audio.setAmbient('recording');
    setup.audio.setAmbient('procedural');
    setup.probe.respond(404);
    await settle();
    expect(setup.audio.ambient).toEqual({ selected: 'procedural', playing: 'procedural', pending: false, failed: false });
  });
});

describe('avisos a los suscriptores', () => {
  it('cada cambio del ambiente avisa una sola vez, con el estado del audio', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    await turnOn(setup);
    const before = setup.log.length;
    setup.audio.setAmbient('recording');
    expect(setup.log).toHaveLength(before + 1);
    expect(setup.log.at(-1)).toMatchObject({ state: 'on', ambient: { selected: 'recording', pending: true } });
    setup.probe.respond();
    await settle();
    expect(setup.log).toHaveLength(before + 2);
    expect(setup.log.at(-1)).toMatchObject({ state: 'on', ambient: { playing: 'recording', pending: false } });
  });

  it('un cambio de estado que mueve el ambiente avisa una sola vez', async () => {
    const setup = rig();
    await turnOn(setup);
    expect(setup.log.map((entry) => entry.state)).toEqual(['loading', 'on']);
    expect(setup.log.at(-1)?.ambient.playing).toBe('procedural');
    setup.audio.toggle();
    expect(setup.log.map((entry) => entry.state)).toEqual(['loading', 'on', 'off']);
    expect(setup.log.at(-1)?.ambient.playing).toBeNull();
  });

  it('el fallo del ambiente avisa sin que cambie el estado', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    await turnOn(setup);
    setup.audio.setAmbient('recording');
    const before = setup.log.length;
    setup.probe.respond(404);
    await settle();
    expect(setup.log).toHaveLength(before + 1);
    expect(setup.log.at(-1)).toMatchObject({ state: 'on', ambient: { selected: 'procedural', failed: true, pending: false } });
  });

  it('cancelar la suscripción deja de avisar', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    await turnOn(setup);
    const calls: AmbientStatus[] = [];
    const stop = setup.audio.subscribe(() => calls.push(setup.audio.ambient));
    setup.audio.setAmbient('recording');
    expect(calls).toHaveLength(1);
    stop();
    setup.probe.respond();
    await settle();
    expect(calls).toHaveLength(1);
  });

  it('después de destroy() no avisa, no descarga y no cambia la elección', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    await turnOn(setup);
    setup.audio.setAmbient('recording');
    const before = setup.log.length;
    setup.audio.destroy();
    const afterDestroy = setup.log.length;
    expect(afterDestroy).toBeLessThanOrEqual(before + 1);
    setup.probe.respond();
    await settle();
    setup.audio.setAmbient('procedural');
    expect(setup.log).toHaveLength(afterDestroy);
    expect(setup.probe.signals[0]?.aborted).toBe(true);
    expect(setup.audio.ambient.selected).toBe('recording');
    expect(setup.audio.ambient.playing).toBeNull();
  });
});

describe('lo que no cambia', () => {
  it('el volumen sigue moviendo la ganancia maestra con el ambiente cruzando', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    await turnOn(setup);
    setup.audio.setAmbient('recording');
    setup.audio.setVolume(0.5);
    expect(setup.fake.gains[0]?.gain.last('linearRampToValueAtTime')?.[1]).toBeCloseTo(0.8 * 0.25);
    setup.probe.respond();
    await settle();
    expect(setup.audio.volume).toBe(0.5);
    expect(setup.fake.gains[0]?.gain.last('linearRampToValueAtTime')?.[1]).toBeCloseTo(0.8 * 0.25);
  });

  it('las dos capas entran a la ganancia maestra, antes del limitador', async () => {
    const setup = rig({ ambient: { recording: { urls: ['/audio/a.m4a'] } } });
    await turnOn(setup);
    await startRecording(setup);
    const master = setup.fake.gains[0];
    for (const source of loops(setup.fake)) expect((source.outputs[0] as FakeGain).outputs).toContain(master);
    expect(master?.outputs[0]).toBe(setup.fake.compressors[0]);
  });
});
