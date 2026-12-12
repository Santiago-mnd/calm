import { describe, expect, it, vi } from 'vitest';
import { ambientTuning, createAmbient, defaultRecordingUrls, renderProceduralBed } from '../../../src/lib/audio/ambient';
import { makeSeamlessLoop, rmsOf } from '../../../src/lib/audio/dsp';
import { FakeAudioContext, FakeBuffer, FakeGain, FakeSource, asContext, createFetchProbe, seeded, settle } from './fake-audio';

const noYield = () => Promise.resolve();
const shortBed = { procedural: { loopSeconds: 3, crossfadeSeconds: 0.5 } } as const;

function noise(length: number, seed: number): Float32Array {
  const random = seeded(seed);
  return Float32Array.from({ length }, () => random() * 2 - 1);
}

function stepRms(samples: Float32Array): number {
  let sum = 0;
  for (let index = 1; index < samples.length; index += 1) sum += ((samples[index] ?? 0) - (samples[index - 1] ?? 0)) ** 2;
  return Math.sqrt(sum / (samples.length - 1));
}

function decoded(seconds: number, rate = 44100): FakeBuffer {
  const buffer = new FakeBuffer(2, Math.floor(seconds * rate), rate);
  buffer.channels.forEach((channel, index) => channel.set(noise(channel.length, 40 + index).map((value) => value * 0.3)));
  return buffer;
}

describe('bucle sin costura', () => {
  it('acorta el audio por el largo del fundido y empalma la cola con la cabeza', () => {
    const source = noise(1000, 1);
    const [looped] = makeSeamlessLoop([source], 200);
    expect(looped?.length).toBe(800);
    expect(looped?.[0]).toBe(source[800]);
    expect(looped?.[799]).toBe(source[799]);
    expect(looped?.[300]).toBe(source[300]);
  });

  it('el salto en el empalme es el de dos muestras vecinas del original', () => {
    const source = noise(4000, 2);
    const [looped] = makeSeamlessLoop([source], 800);
    const seam = Math.abs((looped?.[0] ?? 0) - (looped?.[looped.length - 1] ?? 0));
    expect(seam).toBeLessThanOrEqual(Math.abs((source[3200] ?? 0) - (source[3199] ?? 0)) + 1e-6);
  });

  it('mantiene el nivel durante el fundido con material sin correlación', () => {
    const source = noise(48000, 3);
    const [looped] = makeSeamlessLoop([source], 12000);
    const inside = looped?.slice(0, 12000) ?? new Float32Array();
    const outside = looped?.slice(12000) ?? new Float32Array();
    const ratio = rmsOf([inside]) / rmsOf([outside]);
    expect(ratio).toBeGreaterThan(0.9);
    expect(ratio).toBeLessThan(1.1);
  });

  it('no falla con un fundido mayor que el audio o con audio vacío', () => {
    expect(makeSeamlessLoop([noise(100, 1)], 900)[0]?.length).toBe(50);
    expect(makeSeamlessLoop([new Float32Array(0)], 10)[0]?.length).toBe(0);
    expect(makeSeamlessLoop([], 10)).toEqual([]);
  });
});

describe('ambiente procedural', () => {
  it('rinde un bucle estéreo del largo pedido, finito y al nivel de diseño', async () => {
    const bed = await renderProceduralBed(seeded(1), noYield, 3, 0.5, 22050);
    expect(bed).toHaveLength(2);
    expect(bed[0]?.length).toBe(3 * 22050);
    expect(bed[1]?.length).toBe(3 * 22050);
    expect(bed.every((channel) => channel.every((value) => Number.isFinite(value)))).toBe(true);
    expect(rmsOf(bed)).toBeGreaterThan(ambientTuning.targetRms * 0.7);
    expect(rmsOf(bed)).toBeLessThan(ambientTuning.targetRms * 1.3);
    expect(Math.max(...bed.map((channel) => channel.reduce((top, value) => Math.max(top, Math.abs(value)), 0)))).toBeLessThanOrEqual(
      ambientTuning.ceiling + 1e-6,
    );
  });

  it('con la misma semilla da lo mismo y con otra, algo distinto', async () => {
    const first = await renderProceduralBed(seeded(4), noYield, 2, 0.4, 22050);
    const again = await renderProceduralBed(seeded(4), noYield, 2, 0.4, 22050);
    const other = await renderProceduralBed(seeded(5), noYield, 2, 0.4, 22050);
    expect(first[0]).toEqual(again[0]);
    expect(first[0]).not.toEqual(other[0]);
  });

  it('los dos canales no son iguales', async () => {
    const bed = await renderProceduralBed(seeded(6), noYield, 2, 0.4, 22050);
    expect(bed[0]).not.toEqual(bed[1]);
  });

  it('el empalme no tiene un salto mayor que el resto de la señal', async () => {
    for (const seed of [1, 2, 3]) {
      const [left] = await renderProceduralBed(seeded(seed), noYield, 3, 0.5, 22050);
      const channel = left ?? new Float32Array();
      const seam = Math.abs((channel[0] ?? 0) - (channel[channel.length - 1] ?? 0));
      expect(seam).toBeLessThan(stepRms(channel) * 8);
    }
  });

  it('cede el hilo entre rebanadas para no congelar la página', async () => {
    let yields = 0;
    await renderProceduralBed(seeded(1), () => {
      yields += 1;
      return Promise.resolve();
    }, 2, 0.4, 22050);
    expect(yields).toBeGreaterThanOrEqual(8);
  });

  it('el bucle procedural de 16 s a 22 kHz estéreo ocupa menos de 3 MB en memoria', () => {
    const bytes = (ambientTuning.loopSeconds * ambientTuning.bedSampleRate * 2 * 4) / 1024 / 1024;
    expect(bytes).toBeLessThan(3);
  });
});

const recordingUrls = ['/audio/a.m4a', '/audio/a.mp3'];

function loops(fake: FakeAudioContext): FakeSource[] {
  return fake.sources.filter((source) => source.loop);
}

describe('createAmbient', () => {
  it('no hace nada hasta que se pide la carga', () => {
    const fake = new FakeAudioContext();
    const probe = createFetchProbe();
    createAmbient({ config: shortBed, random: seeded(1), yieldToMain: noYield, fetch: probe.fetch });
    expect(probe.calls).toEqual([]);
    expect(fake.buffers).toHaveLength(0);
  });

  it('carga el procedural una sola vez y lo toca en bucle', async () => {
    const fake = new FakeAudioContext();
    const ambient = createAmbient({ config: shortBed, random: seeded(1), yieldToMain: noYield });
    const context = asContext(fake);
    await Promise.all([ambient.load(context), ambient.load(context)]);
    expect(fake.buffers).toHaveLength(1);
    expect(fake.buffers[0]?.numberOfChannels).toBe(2);
    expect(fake.buffers[0]?.sampleRate).toBe(ambientTuning.bedSampleRate);
    const destination = fake.createGain();
    ambient.start(context, destination as unknown as AudioNode);
    ambient.start(context, destination as unknown as AudioNode);
    const sources = loops(fake);
    expect(sources).toHaveLength(1);
    expect(sources[0]?.startedAt).toBe(0);
    expect(sources[0]?.buffer).toBe(fake.buffers[0]);
    const gain = sources[0]?.outputs[0] as FakeGain;
    expect(gain.outputs).toContain(destination);
    expect(gain.gain.value).toBe(1);
  });

  it('start() antes de cargar no toca nada', () => {
    const fake = new FakeAudioContext();
    const ambient = createAmbient({ config: shortBed, random: seeded(1), yieldToMain: noYield });
    ambient.start(asContext(fake), fake.createGain() as unknown as AudioNode);
    expect(fake.sources).toHaveLength(0);
  });

  it('arranca siempre con el procedural y sin nada elegido ni pendiente', async () => {
    const fake = new FakeAudioContext();
    const ambient = createAmbient({ config: shortBed, random: seeded(1), yieldToMain: noYield });
    expect(ambient.status).toEqual({ selected: 'procedural', playing: null, pending: false, failed: false });
    const context = asContext(fake);
    await ambient.load(context);
    ambient.start(context, fake.createGain() as unknown as AudioNode);
    expect(ambient.status.playing).toBeNull();
    ambient.setSounding(true);
    expect(ambient.status).toEqual({ selected: 'procedural', playing: 'procedural', pending: false, failed: false });
  });

  it('las URL de la grabación son una opción y tienen un valor por defecto', async () => {
    expect(defaultRecordingUrls).toEqual(['/audio/ambient-trickle.m4a', '/audio/ambient-trickle.mp3']);
    const fake = new FakeAudioContext();
    fake.decodeResult = decoded(4);
    const probe = createFetchProbe();
    const ambient = createAmbient({ config: shortBed, random: seeded(1), yieldToMain: noYield, fetch: probe.fetch });
    const context = asContext(fake);
    await ambient.load(context);
    ambient.start(context, fake.createGain() as unknown as AudioNode);
    ambient.setSounding(true);
    ambient.select('recording');
    expect(probe.calls).toEqual(['/audio/ambient-trickle.m4a']);
  });

  it('elegir la grabación sin sonido se guarda y no descarga nada', async () => {
    const fake = new FakeAudioContext();
    const probe = createFetchProbe();
    const ambient = createAmbient({
      config: { ...shortBed, recording: { urls: recordingUrls } },
      random: seeded(1),
      yieldToMain: noYield,
      fetch: probe.fetch,
    });
    const context = asContext(fake);
    ambient.select('recording');
    expect(ambient.status).toEqual({ selected: 'recording', playing: null, pending: false, failed: false });
    await ambient.load(context);
    ambient.start(context, fake.createGain() as unknown as AudioNode);
    await settle();
    expect(probe.calls).toEqual([]);
    expect(loops(fake)).toHaveLength(1);
  });

  it('con sonido descarga la grabación, la decodifica y la deja en bucle con fundido y nivel', async () => {
    const fake = new FakeAudioContext();
    fake.decodeResult = decoded(6);
    const probe = createFetchProbe();
    const ambient = createAmbient({
      config: { ...shortBed, recording: { urls: recordingUrls, crossfadeSeconds: 1 } },
      random: seeded(1),
      yieldToMain: noYield,
      fetch: probe.fetch,
    });
    const context = asContext(fake);
    await ambient.load(context);
    ambient.start(context, fake.createGain() as unknown as AudioNode);
    ambient.setSounding(true);
    ambient.select('recording');
    expect(ambient.status).toEqual({ selected: 'recording', playing: 'procedural', pending: true, failed: false });
    expect(probe.calls).toEqual(['/audio/a.m4a']);
    probe.respond();
    await settle();
    expect(ambient.status).toEqual({ selected: 'recording', playing: 'recording', pending: false, failed: false });
    const buffer = fake.buffers.at(-1);
    expect(buffer?.sampleRate).toBe(44100);
    expect(buffer?.length).toBe(5 * 44100);
    expect(rmsOf(buffer?.channels ?? [])).toBeCloseTo(ambientTuning.targetRms, 2);
    const sources = loops(fake);
    expect(sources).toHaveLength(2);
    expect(sources[1]?.buffer).toBe(buffer);
  });

  it('si el primer formato falla prueba el siguiente', async () => {
    const fake = new FakeAudioContext();
    fake.decodeResult = decoded(4);
    const probe = createFetchProbe();
    const ambient = createAmbient({
      config: { ...shortBed, recording: { urls: recordingUrls } },
      random: seeded(1),
      yieldToMain: noYield,
      fetch: probe.fetch,
    });
    const context = asContext(fake);
    await ambient.load(context);
    ambient.start(context, fake.createGain() as unknown as AudioNode);
    ambient.setSounding(true);
    ambient.select('recording');
    probe.respond(404);
    await settle();
    expect(probe.calls).toEqual(['/audio/a.m4a', '/audio/a.mp3']);
    probe.respond();
    await settle();
    expect(ambient.status.playing).toBe('recording');
    expect(ambient.status.failed).toBe(false);
  });

  it('si ninguna grabación sirve vuelve a lo procedural y marca el fallo', async () => {
    const fake = new FakeAudioContext();
    const probe = createFetchProbe();
    const ambient = createAmbient({
      config: { ...shortBed, recording: { urls: ['/audio/a.m4a'] } },
      random: seeded(1),
      yieldToMain: noYield,
      fetch: probe.fetch,
    });
    const context = asContext(fake);
    await ambient.load(context);
    ambient.start(context, fake.createGain() as unknown as AudioNode);
    ambient.setSounding(true);
    ambient.select('recording');
    probe.fail();
    await settle();
    expect(ambient.status).toEqual({ selected: 'procedural', playing: 'procedural', pending: false, failed: true });
    expect(loops(fake)).toHaveLength(1);
  });

  it('si la grabación no se decodifica falla igual', async () => {
    const fake = new FakeAudioContext();
    const probe = createFetchProbe();
    const ambient = createAmbient({
      config: { ...shortBed, recording: { urls: ['/audio/a.m4a'] } },
      random: seeded(1),
      yieldToMain: noYield,
      fetch: probe.fetch,
    });
    const context = asContext(fake);
    await ambient.load(context);
    ambient.start(context, fake.createGain() as unknown as AudioNode);
    ambient.setSounding(true);
    ambient.select('recording');
    probe.respond();
    await settle();
    expect(ambient.status).toEqual({ selected: 'procedural', playing: 'procedural', pending: false, failed: true });
  });

  it('sin fetch en el entorno la grabación falla sin romper nada', async () => {
    vi.stubGlobal('fetch', undefined);
    try {
      const fake = new FakeAudioContext();
      const ambient = createAmbient({ config: shortBed, random: seeded(1), yieldToMain: noYield });
      const context = asContext(fake);
      await ambient.load(context);
      ambient.start(context, fake.createGain() as unknown as AudioNode);
      ambient.setSounding(true);
      ambient.select('recording');
      await settle();
      expect(ambient.status.failed).toBe(true);
      expect(ambient.status.playing).toBe('procedural');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('ignora un tipo de ambiente que no existe', async () => {
    const ambient = createAmbient({ config: shortBed, random: seeded(1), yieldToMain: noYield });
    ambient.select('rain' as never);
    expect(ambient.status.selected).toBe('procedural');
  });

  it('destroy() detiene y desconecta las capas y cancela la descarga', async () => {
    const fake = new FakeAudioContext();
    const probe = createFetchProbe();
    const ambient = createAmbient({
      config: { ...shortBed, recording: { urls: ['/audio/a.m4a'] } },
      random: seeded(1),
      yieldToMain: noYield,
      fetch: probe.fetch,
    });
    const context = asContext(fake);
    await ambient.load(context);
    ambient.start(context, fake.createGain() as unknown as AudioNode);
    ambient.setSounding(true);
    ambient.select('recording');
    ambient.destroy();
    await settle();
    const looping = loops(fake)[0];
    expect(looping?.stoppedAt).not.toBeNull();
    expect(looping?.disconnected).toBe(true);
    expect(probe.signals[0]?.aborted).toBe(true);
    ambient.select('procedural');
    expect(ambient.status.selected).toBe('recording');
  });
});
