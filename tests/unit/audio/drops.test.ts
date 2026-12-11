import { describe, expect, it } from 'vitest';
import { describeDrop, dropTuning, createDropPlayer, expectedPeak, panFor, synthesizeDrop } from '../../../src/lib/audio/drops';
import type { DropParams } from '../../../src/lib/audio/drops';
import { createVoicePool } from '../../../src/lib/audio/voices';
import { FakeAudioContext, FakeBuffer, FakeGain, FakePanner, FakeSource, asContext, seeded } from './fake-audio';

const rate = 48000;

function crossings(samples: Float32Array, from: number, to: number): number {
  let count = 0;
  const start = Math.floor(from * rate);
  const end = Math.floor(to * rate);
  for (let index = start + 1; index < end; index += 1) {
    if ((samples[index - 1] ?? 0) < 0 !== (samples[index] ?? 0) < 0) count += 1;
  }
  return count / 2 / (to - from);
}

function pureBubble(overrides: Partial<DropParams['bubbles'][number]> = {}): DropParams {
  return {
    peak: 0.6,
    bubbles: [{ hz: 1000, damping: 40, rise: 0.2, delay: 0, gain: 1, ...overrides }],
    body: { hz: 180, decay: 0.03, gain: 0 },
    click: { gain: 0, decay: 0.002, cutoffHz: 3000 },
  };
}

describe('descripción de la gota', () => {
  it('con el mismo flujo aleatorio devuelve la misma gota', () => {
    expect(describeDrop(0.5, seeded(3))).toEqual(describeDrop(0.5, seeded(3)));
    expect(synthesizeDrop(describeDrop(0.5, seeded(3)), rate, seeded(4)).samples).toEqual(
      synthesizeDrop(describeDrop(0.5, seeded(3)), rate, seeded(4)).samples,
    );
  });

  it('dos gotas seguidas con el mismo evento no salen idénticas', () => {
    const random = seeded(11);
    const first = describeDrop(0.5, random);
    const second = describeDrop(0.5, random);
    expect(second.bubbles[0]?.hz).not.toBe(first.bubbles[0]?.hz);
    expect(second.bubbles[0]?.damping).not.toBe(first.bubbles[0]?.damping);
    const soundA = synthesizeDrop(first, rate, random);
    const soundB = synthesizeDrop(second, rate, random);
    expect(soundA.samples).not.toEqual(soundB.samples);
  });

  it('varía tono, caída y timbre a lo largo de muchas gotas', () => {
    const random = seeded(21);
    const drops = Array.from({ length: 80 }, () => describeDrop(0.5, random));
    const hz = drops.map((drop) => drop.bubbles[0]?.hz ?? 0);
    const damping = drops.map((drop) => drop.bubbles[0]?.damping ?? 0);
    expect(Math.max(...hz) / Math.min(...hz)).toBeGreaterThan(1.8);
    expect(Math.max(...damping) / Math.min(...damping)).toBeGreaterThan(2);
    const doubles = drops.filter((drop) => drop.bubbles.length > 1).length;
    expect(doubles).toBeGreaterThan(10);
    expect(doubles).toBeLessThan(70);
    expect(new Set(drops.map((drop) => drop.click.cutoffHz.toFixed(0))).size).toBeGreaterThan(40);
  });

  it('mantiene el tono dentro del rango de burbujas de un charco', () => {
    const random = seeded(5);
    for (let index = 0; index < 200; index += 1) {
      const drop = describeDrop(index / 199, random);
      const hz = drop.bubbles[0]?.hz ?? 0;
      expect(hz).toBeGreaterThan(dropTuning.minHz * 0.9);
      expect(hz).toBeLessThan(dropTuning.maxHz * 1.1);
    }
  });

  it('las gotas más intensas suenan más fuertes, más graves y más largas en promedio', () => {
    const random = seeded(8);
    const soft = Array.from({ length: 60 }, () => describeDrop(0.1, random));
    const hard = Array.from({ length: 60 }, () => describeDrop(0.95, random));
    const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    expect(mean(hard.map((drop) => drop.peak))).toBeGreaterThan(mean(soft.map((drop) => drop.peak)) + 0.2);
    expect(mean(hard.map((drop) => drop.bubbles[0]?.hz ?? 0))).toBeLessThan(mean(soft.map((drop) => drop.bubbles[0]?.hz ?? 0)));
    expect(mean(hard.map((drop) => drop.bubbles[0]?.damping ?? 0))).toBeLessThan(mean(soft.map((drop) => drop.bubbles[0]?.damping ?? 0)));
  });

  it('tolera intensidades fuera de rango o no numéricas', () => {
    for (const intensity of [-5, 7, Number.NaN, Number.POSITIVE_INFINITY]) {
      const drop = describeDrop(intensity, seeded(1));
      expect(Number.isFinite(drop.peak)).toBe(true);
      expect(drop.peak).toBeGreaterThan(0);
      expect(drop.peak).toBeLessThanOrEqual(expectedPeak(1) + 1e-9);
    }
  });
});

describe('síntesis de la gota', () => {
  it('la burbuja sube de tono mientras se apaga', () => {
    const { samples } = synthesizeDrop(pureBubble(), rate, seeded(1));
    const early = crossings(samples, 0.002, 0.012);
    const middle = crossings(samples, 0.03, 0.05);
    const late = crossings(samples, 0.07, 0.09);
    expect(early).toBeGreaterThan(900);
    expect(early).toBeLessThan(1200);
    expect(middle).toBeGreaterThan(early * 1.1);
    expect(late).toBeGreaterThan(middle);
  });

  it('el tono no sube sin límite', () => {
    const { samples } = synthesizeDrop(pureBubble({ damping: 14, rise: 0.22 }), rate, seeded(1));
    const late = crossings(samples, 0.3, 0.38);
    expect(late).toBeLessThan(1000 * dropTuning.maxPitchRatio * 1.08);
  });

  it('la envolvente cae de forma exponencial', () => {
    const { samples } = synthesizeDrop(pureBubble(), rate, seeded(1));
    const peakIn = (from: number, to: number) => {
      let top = 0;
      for (let index = Math.floor(from * rate); index < Math.floor(to * rate); index += 1) top = Math.max(top, Math.abs(samples[index] ?? 0));
      return top;
    };
    const first = peakIn(0.0, 0.01);
    const later = peakIn(0.05, 0.06);
    expect(later / first).toBeGreaterThan(Math.exp(-40 * 0.06) * 0.6);
    expect(later / first).toBeLessThan(Math.exp(-40 * 0.05) * 1.4);
  });

  it('el pico llega al nivel pedido y nunca pasa de 1', () => {
    const random = seeded(2);
    for (let index = 0; index < 30; index += 1) {
      const params = describeDrop(index / 29, random);
      const { samples } = synthesizeDrop(params, rate, random);
      let top = 0;
      for (const value of samples) top = Math.max(top, Math.abs(value));
      expect(top).toBeCloseTo(params.peak, 5);
      expect(top).toBeLessThan(1);
    }
  });

  it('todas las muestras son finitas y empieza y termina en silencio, sin clic', () => {
    const random = seeded(33);
    for (let index = 0; index < 40; index += 1) {
      const params = describeDrop(random(), random);
      const { samples } = synthesizeDrop(params, rate, random);
      expect(samples.every((value) => Number.isFinite(value))).toBe(true);
      expect(Math.abs(samples[0] ?? 1)).toBeLessThan(0.02 * params.peak);
      expect(Math.abs(samples.at(-1) ?? 1)).toBe(0);
      let jump = 0;
      for (let at = 1; at < samples.length; at += 1) jump = Math.max(jump, Math.abs((samples[at] ?? 0) - (samples[at - 1] ?? 0)));
      expect(jump).toBeLessThan(params.peak * 0.75);
    }
  });

  it('el final se apaga antes de cortar: las últimas 4 ms van por debajo del 3 % del pico', () => {
    const random = seeded(44);
    const params = describeDrop(0.8, random);
    const { samples } = synthesizeDrop(params, rate, random);
    const tail = samples.slice(samples.length - Math.floor(0.004 * rate));
    expect(Math.max(...tail.map(Math.abs))).toBeLessThan(params.peak * 0.03);
  });

  it('dura entre 60 ms y 0.6 s y reporta su caída dominante', () => {
    const random = seeded(55);
    for (let index = 0; index < 40; index += 1) {
      const sound = synthesizeDrop(describeDrop(random(), random), rate, random);
      expect(sound.durationSeconds).toBeGreaterThanOrEqual(dropTuning.minSeconds);
      expect(sound.durationSeconds).toBeLessThanOrEqual(dropTuning.maxSeconds);
      expect(sound.samples.length).toBe(Math.ceil(sound.durationSeconds * rate));
      expect(sound.decaySeconds).toBeGreaterThan(0.003);
      expect(sound.decaySeconds).toBeLessThan(0.08);
    }
  });

  it('la segunda burbuja entra con retraso', () => {
    const params: DropParams = {
      ...pureBubble(),
      bubbles: [
        { hz: 900, damping: 60, rise: 0.1, delay: 0, gain: 1 },
        { hz: 2000, damping: 200, rise: 0.1, delay: 0.015, gain: 0.5 },
      ],
    };
    const { samples } = synthesizeDrop(params, rate, seeded(1));
    const single = synthesizeDrop({ ...params, bubbles: [params.bubbles[0] as DropParams['bubbles'][number]] }, rate, seeded(1)).samples;
    const before = Math.floor(0.014 * rate);
    let identicalBefore = true;
    for (let index = 0; index < before; index += 1) {
      if (Math.abs((samples[index] ?? 0) - (single[index] ?? 0)) > 0.05) identicalBefore = false;
    }
    expect(identicalBefore).toBe(true);
  });
});

describe('paneo', () => {
  it('x de 0 a 1 va de izquierda a derecha con un margen en los extremos', () => {
    expect(panFor(0)).toBeCloseTo(-dropTuning.maxPan);
    expect(panFor(0.5)).toBeCloseTo(0);
    expect(panFor(1)).toBeCloseTo(dropTuning.maxPan);
    expect(panFor(0.25)).toBeLessThan(panFor(0.75));
  });

  it('acota lo que sale de pantalla y tolera valores inválidos', () => {
    expect(panFor(-3)).toBeCloseTo(-dropTuning.maxPan);
    expect(panFor(9)).toBeCloseTo(dropTuning.maxPan);
    expect(panFor(Number.NaN)).toBe(0);
  });
});

interface Rig {
  fake: FakeAudioContext;
  output: FakeGain;
  now: { value: number };
  player: ReturnType<typeof createDropPlayer>;
}

function rig(options: { voices?: Parameters<typeof createVoicePool>[0]; sampleRate?: number } = {}): Rig {
  const fake = new FakeAudioContext();
  if (options.sampleRate) fake.sampleRate = options.sampleRate;
  const output = fake.createGain();
  const now = { value: 1000 };
  const player = createDropPlayer({
    context: asContext(fake),
    output: output as unknown as AudioNode,
    voices: createVoicePool(options.voices),
    random: seeded(99),
    clock: () => now.value,
  });
  return { fake, output, now, player };
}

function drop(overrides: Partial<{ x: number; y: number; intensity: number; timeMs: number }> = {}) {
  return { x: 0.5, y: 0.7, intensity: 0.6, timeMs: 1000, ...overrides };
}

function voiceSources(fake: FakeAudioContext): FakeSource[] {
  return fake.sources.filter((source) => source.buffer !== null);
}

describe('reproductor de gotas', () => {
  it('programa la gota en el tiempo del contexto, desde el evento', () => {
    const { fake, player, now } = rig();
    fake.currentTime = 12;
    now.value = 5000;
    expect(player.play(drop({ timeMs: 5000 }))).toBe(true);
    expect(voiceSources(fake)[0]?.startedAt).toBeCloseTo(12);
  });

  it('un evento con tiempo futuro suena en ese instante', () => {
    const { fake, player, now } = rig();
    fake.currentTime = 3;
    now.value = 5000;
    player.play(drop({ timeMs: 5250 }));
    expect(voiceSources(fake)[0]?.startedAt).toBeCloseTo(3.25);
  });

  it('un evento con tiempo pasado suena de inmediato', () => {
    const { fake, player, now } = rig();
    fake.currentTime = 4;
    now.value = 5000;
    player.play(drop({ timeMs: 100 }));
    expect(voiceSources(fake)[0]?.startedAt).toBeCloseTo(4);
  });

  it('acota los tiempos absurdos y tolera un tiempo no numérico', () => {
    const { fake, player, now } = rig({ voices: { minIntervalSeconds: 0 } });
    now.value = 0;
    player.play(drop({ timeMs: 9e9 }));
    player.play(drop({ timeMs: Number.NaN }));
    const [far, bad] = voiceSources(fake);
    expect(far?.startedAt).toBeCloseTo(dropTuning.maxLeadSeconds);
    expect(bad?.startedAt).toBe(0);
  });

  it('manda la posición x al estéreo', () => {
    const { fake, player, now } = rig({ voices: { minIntervalSeconds: 0, maxVoices: 9 } });
    for (const x of [0, 0.25, 0.5, 0.75, 1]) {
      now.value += 1000;
      fake.currentTime += 1;
      player.play(drop({ x, timeMs: now.value }));
    }
    const pans = fake.panners.map((panner: FakePanner) => panner.pan.value);
    expect(pans).toHaveLength(5);
    expect(pans[0]).toBeLessThan(-0.8);
    expect(pans[2]).toBeCloseTo(0);
    expect(pans[4]).toBeGreaterThan(0.8);
    expect([...pans].sort((a, b) => a - b)).toEqual(pans);
  });

  it('la gota sigue sonando si el navegador no tiene StereoPannerNode', () => {
    const { fake, player } = rig();
    (fake as { createStereoPanner?: unknown }).createStereoPanner = undefined;
    expect(player.play(drop())).toBe(true);
    expect(fake.panners).toHaveLength(0);
    expect(voiceSources(fake)).toHaveLength(1);
  });

  it('conecta fuente, ganancia, panner y bus, y manda una parte a la reverberación', () => {
    const { fake, player, output } = rig();
    player.play(drop());
    const source = voiceSources(fake)[0];
    const voiceGain = source?.outputs[0] as FakeGain;
    const panner = voiceGain.outputs[0] as FakePanner;
    const bus = panner.outputs[0] as FakeGain;
    expect(voiceGain.kind).toBe('gain');
    expect(panner.kind).toBe('panner');
    expect(bus.outputs).toContain(output);
    const send = bus.outputs.find((node) => node !== output) as FakeGain;
    const convolver = fake.convolvers[0];
    expect(send.outputs).toContain(convolver);
    expect(convolver?.buffer?.numberOfChannels).toBe(2);
    expect(convolver?.outputs[0]?.outputs).toContain(output);
  });

  it('dos gotas seguidas con el mismo evento generan audio distinto', () => {
    const { fake, player } = rig();
    player.play(drop({ timeMs: 1000 }));
    fake.currentTime += 1;
    player.play(drop({ timeMs: 1000 }));
    const [first, second] = voiceSources(fake).map((source) => source.buffer as FakeBuffer);
    expect(first?.length).toBeGreaterThan(0);
    expect(first?.getChannelData(0)).not.toEqual(second?.getChannelData(0));
  });

  it('sintetiza a lo más a 32 kHz y deja que el contexto remuestree', () => {
    const high = rig({ sampleRate: 48000 });
    high.player.play(drop());
    expect(voiceSources(high.fake)[0]?.buffer?.sampleRate).toBe(dropTuning.maxSampleRate);
    const low = rig({ sampleRate: 22050 });
    low.player.play(drop());
    expect(voiceSources(low.fake)[0]?.buffer?.sampleRate).toBe(22050);
  });

  it('respeta el intervalo mínimo entre gotas sonoras', () => {
    const { fake, player } = rig({ voices: { minIntervalSeconds: 0.09 } });
    const results = [0, 0.02, 0.05, 0.1, 0.12].map((offset) => {
      fake.currentTime = offset;
      return player.play(drop({ timeMs: 1000 }));
    });
    expect(results).toEqual([true, false, false, true, false]);
    expect(voiceSources(fake)).toHaveLength(2);
  });

  it('respeta el tope de voces y roba la más baja con un fundido corto', () => {
    const { fake, player } = rig({ voices: { maxVoices: 2, minIntervalSeconds: 0.01, steal: 'quietest' } });
    const times = [0, 0.02, 0.04];
    const results = times.map((time) => {
      fake.currentTime = time;
      return player.play(drop({ timeMs: 1000, intensity: 0.7 }));
    });
    expect(results).toEqual([true, true, true]);
    const sources = voiceSources(fake);
    expect(sources).toHaveLength(3);
    const stolen = sources.filter((source) => source.stoppedAt !== null);
    expect(stolen).toHaveLength(1);
    const gain = stolen[0]?.outputs[0] as FakeGain;
    expect(gain.gain.last('linearRampToValueAtTime')?.[1]).toBe(0);
    expect(gain.gain.last('linearRampToValueAtTime')?.[2]).toBeCloseTo(0.04 + dropTuning.stealFadeSeconds);
  });

  it('con la política reject descarta la gota nueva cuando no hay lugar', () => {
    const { fake, player } = rig({ voices: { maxVoices: 1, minIntervalSeconds: 0.01, steal: 'reject' } });
    fake.currentTime = 0;
    expect(player.play(drop())).toBe(true);
    fake.currentTime = 0.05;
    expect(player.play(drop())).toBe(false);
    expect(voiceSources(fake)).toHaveLength(1);
  });

  it('desconecta los nodos cuando la gota termina', () => {
    const { fake, player } = rig();
    player.play(drop());
    const source = voiceSources(fake)[0];
    const voiceGain = source?.outputs[0] as FakeGain;
    source?.onended?.();
    expect(source?.disconnected).toBe(true);
    expect(voiceGain.disconnected).toBe(true);
  });

  it('silence() baja todas las voces vivas y destroy() desconecta el bus', () => {
    const { fake, player } = rig({ voices: { minIntervalSeconds: 0.01 } });
    player.play(drop());
    fake.currentTime = 0.02;
    player.play(drop());
    fake.currentTime = 0.03;
    player.silence();
    const stopped = voiceSources(fake).filter((source) => source.stoppedAt !== null);
    expect(stopped).toHaveLength(2);
    player.destroy();
    expect(fake.convolvers[0]?.disconnected).toBe(true);
  });
});
