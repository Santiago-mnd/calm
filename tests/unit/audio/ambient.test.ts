import { describe, expect, it } from 'vitest';
import { ambientTuning, createAmbient, renderProceduralBed } from '../../../src/lib/audio/ambient';
import { makeSeamlessLoop, rmsOf } from '../../../src/lib/audio/dsp';
import { FakeAudioContext, FakeBuffer, FakeGain, FakeSource, asContext, seeded, settle } from './fake-audio';

const noYield = () => Promise.resolve();
const shortBed = { kind: 'procedural', loopSeconds: 3, crossfadeSeconds: 0.5 } as const;

function noise(length: number, seed: number): Float32Array {
  const random = seeded(seed);
  return Float32Array.from({ length }, () => random() * 2 - 1);
}

function stepRms(samples: Float32Array): number {
  let sum = 0;
  for (let index = 1; index < samples.length; index += 1) sum += ((samples[index] ?? 0) - (samples[index - 1] ?? 0)) ** 2;
  return Math.sqrt(sum / (samples.length - 1));
}

function response(ok: boolean) {
  return { ok, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) } as unknown as Response;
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

describe('createAmbient', () => {
  it('no hace nada hasta que se pide la carga', () => {
    const fake = new FakeAudioContext();
    let requests = 0;
    createAmbient({
      config: shortBed,
      random: seeded(1),
      yieldToMain: noYield,
      fetch: () => {
        requests += 1;
        return Promise.resolve(response(true));
      },
    });
    expect(requests).toBe(0);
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
    expect(ambient.source).toBe('procedural');
    const destination = fake.createGain();
    ambient.start(context, destination as unknown as AudioNode);
    ambient.start(context, destination as unknown as AudioNode);
    const sources = fake.sources.filter((source: FakeSource) => source.loop);
    expect(sources).toHaveLength(1);
    expect(sources[0]?.startedAt).toBe(0);
    expect(sources[0]?.buffer).toBe(fake.buffers[0]);
    const gain = sources[0]?.outputs[0] as FakeGain;
    expect(gain.outputs).toContain(destination);
  });

  it('start() antes de cargar no toca nada', () => {
    const fake = new FakeAudioContext();
    const ambient = createAmbient({ config: shortBed, random: seeded(1), yieldToMain: noYield });
    ambient.start(asContext(fake), fake.createGain() as unknown as AudioNode);
    expect(fake.sources).toHaveLength(0);
  });

  it('con una grabación la descarga, la decodifica y la deja en bucle con fundido', async () => {
    const fake = new FakeAudioContext();
    fake.decodeResult = decoded(6);
    const urls: string[] = [];
    const ambient = createAmbient({
      config: { kind: 'recording', urls: ['/audio/a.m4a', '/audio/a.mp3'], crossfadeSeconds: 1 },
      random: seeded(1),
      yieldToMain: noYield,
      fetch: (input) => {
        urls.push(String(input));
        return Promise.resolve(response(true));
      },
    });
    await ambient.load(asContext(fake));
    expect(urls).toEqual(['/audio/a.m4a']);
    expect(ambient.source).toBe('recording');
    const buffer = fake.buffers.at(-1);
    expect(buffer?.sampleRate).toBe(44100);
    expect(buffer?.length).toBe(5 * 44100);
    expect(rmsOf(buffer?.channels ?? [])).toBeCloseTo(ambientTuning.targetRms, 2);
  });

  it('si el primer formato falla prueba el siguiente', async () => {
    const fake = new FakeAudioContext();
    fake.decodeResult = decoded(4);
    const urls: string[] = [];
    const ambient = createAmbient({
      config: { kind: 'recording', urls: ['/audio/a.m4a', '/audio/a.mp3'] },
      random: seeded(1),
      yieldToMain: noYield,
      fetch: (input) => {
        urls.push(String(input));
        return Promise.resolve(response(urls.length > 1));
      },
    });
    await ambient.load(asContext(fake));
    expect(urls).toEqual(['/audio/a.m4a', '/audio/a.mp3']);
    expect(ambient.source).toBe('recording');
  });

  it('si ninguna grabación sirve cae al ambiente procedural', async () => {
    const fake = new FakeAudioContext();
    const ambient = createAmbient({
      config: { kind: 'recording', urls: ['/audio/a.m4a'] },
      random: seeded(1),
      yieldToMain: noYield,
      fetch: () => Promise.reject(new Error('sin red')),
    });
    await ambient.load(asContext(fake));
    expect(ambient.source).toBe('fallback');
    expect(fake.buffers.at(-1)?.numberOfChannels).toBe(2);
  });

  it('si la grabación no se decodifica cae al procedural', async () => {
    const fake = new FakeAudioContext();
    const ambient = createAmbient({
      config: { kind: 'recording', urls: ['/audio/a.m4a'] },
      random: seeded(1),
      yieldToMain: noYield,
      fetch: () => Promise.resolve(response(true)),
    });
    await ambient.load(asContext(fake));
    expect(ambient.source).toBe('fallback');
  });

  it('destroy() detiene y desconecta el bucle', async () => {
    const fake = new FakeAudioContext();
    const ambient = createAmbient({ config: shortBed, random: seeded(1), yieldToMain: noYield });
    const context = asContext(fake);
    await ambient.load(context);
    ambient.start(context, fake.createGain() as unknown as AudioNode);
    ambient.destroy();
    await settle();
    const looping = fake.sources.find((source) => source.loop);
    expect(looping?.stoppedAt).not.toBeNull();
    expect(looping?.disconnected).toBe(true);
  });
});
