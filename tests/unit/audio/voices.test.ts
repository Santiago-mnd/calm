import { describe, expect, it } from 'vitest';
import { createVoicePool, defaultVoiceLimits, voiceLevel } from '../../../src/lib/audio/voices';
import type { Voice } from '../../../src/lib/audio/voices';

function voice(startTime: number, overrides: Partial<Voice> = {}): Voice & { released: number[] } {
  const released: number[] = [];
  return {
    startTime,
    endTime: startTime + 0.3,
    peak: 0.5,
    decaySeconds: 0.02,
    release: (time) => released.push(time),
    released,
    ...overrides,
  };
}

function admit(pool: ReturnType<typeof createVoicePool>, time: number, overrides: Partial<Voice> = {}) {
  const decision = pool.request(time);
  const next = voice(time, overrides);
  if (decision.play) pool.commit(next);
  return { decision, voice: next };
}

describe('valores iniciales', () => {
  it('son tres controles separados con valores razonables', () => {
    expect(defaultVoiceLimits.maxVoices).toBe(5);
    expect(defaultVoiceLimits.minIntervalSeconds).toBeCloseTo(0.09);
    expect(defaultVoiceLimits.steal).toBe('quietest');
  });
});

describe('intervalo mínimo entre gotas sonoras', () => {
  it('descarta lo que llega antes del intervalo y acepta lo que llega después', () => {
    const pool = createVoicePool({ minIntervalSeconds: 0.1 });
    expect(admit(pool, 1).decision.play).toBe(true);
    expect(admit(pool, 1.05).decision).toEqual({ play: false, reason: 'interval' });
    expect(admit(pool, 1.099).decision.play).toBe(false);
    expect(admit(pool, 1.1).decision.play).toBe(true);
  });

  it('mide contra la última gota que sí sonó, no contra la descartada', () => {
    const pool = createVoicePool({ minIntervalSeconds: 0.1 });
    admit(pool, 0);
    admit(pool, 0.06);
    expect(admit(pool, 0.11).decision.play).toBe(true);
  });

  it('una ráfaga de 100 gotas en un segundo no pasa de 1 / intervalo', () => {
    const pool = createVoicePool({ minIntervalSeconds: 0.09, maxVoices: 99 });
    let sounded = 0;
    for (let index = 0; index < 100; index += 1) {
      if (admit(pool, index / 100).decision.play) sounded += 1;
    }
    expect(sounded).toBeLessThanOrEqual(Math.ceil(1 / 0.09));
    expect(sounded).toBeGreaterThanOrEqual(9);
  });

  it('es independiente del máximo de voces', () => {
    const pool = createVoicePool({ minIntervalSeconds: 0.5, maxVoices: 10 });
    admit(pool, 0);
    expect(admit(pool, 0.1).decision).toEqual({ play: false, reason: 'interval' });
  });
});

describe('máximo de voces simultáneas', () => {
  it('nunca hay más voces vivas que el tope', () => {
    const pool = createVoicePool({ maxVoices: 3, minIntervalSeconds: 0.01 });
    for (let index = 0; index < 20; index += 1) admit(pool, index * 0.02);
    expect(pool.count(0.39)).toBeLessThanOrEqual(3);
  });

  it('una voz que terminó libera su lugar', () => {
    const pool = createVoicePool({ maxVoices: 1, minIntervalSeconds: 0.01, steal: 'reject' });
    expect(admit(pool, 0).decision.play).toBe(true);
    expect(admit(pool, 0.1).decision).toEqual({ play: false, reason: 'full' });
    expect(admit(pool, 0.4).decision.play).toBe(true);
  });

  it('es independiente del intervalo', () => {
    const pool = createVoicePool({ maxVoices: 2, minIntervalSeconds: 0, steal: 'reject' });
    admit(pool, 0);
    admit(pool, 0.001);
    expect(admit(pool, 0.002).decision).toEqual({ play: false, reason: 'full' });
  });
});

describe('robo de voz', () => {
  it('reject deja sonar a las que ya estaban y descarta la nueva', () => {
    const pool = createVoicePool({ maxVoices: 2, minIntervalSeconds: 0.01, steal: 'reject' });
    const first = admit(pool, 0);
    admit(pool, 0.05);
    const third = admit(pool, 0.1);
    expect(third.decision).toEqual({ play: false, reason: 'full' });
    expect(first.voice.released).toEqual([]);
  });

  it('oldest corta a la más antigua', () => {
    const pool = createVoicePool({ maxVoices: 2, minIntervalSeconds: 0.01, steal: 'oldest' });
    const first = admit(pool, 0);
    const second = admit(pool, 0.05);
    const third = admit(pool, 0.1);
    expect(third.decision).toEqual({ play: true, stolen: first.voice });
    expect(first.voice.released).toEqual([0.1]);
    expect(second.voice.released).toEqual([]);
    expect(pool.count(0.1)).toBe(2);
  });

  it('quietest corta a la que va más bajita en ese momento', () => {
    const pool = createVoicePool({ maxVoices: 2, minIntervalSeconds: 0.01, steal: 'quietest' });
    const loud = admit(pool, 0, { peak: 0.9, decaySeconds: 0.5 });
    const faded = admit(pool, 0.05, { peak: 0.2, decaySeconds: 0.01 });
    const third = admit(pool, 0.2);
    expect(voiceLevel(faded.voice, 0.2)).toBeLessThan(voiceLevel(loud.voice, 0.2));
    expect(third.decision).toEqual({ play: true, stolen: faded.voice });
    expect(faded.voice.released).toEqual([0.2]);
    expect(loud.voice.released).toEqual([]);
  });

  it('quietest no corta de más: solo cuando el tope se alcanza', () => {
    const pool = createVoicePool({ maxVoices: 3, minIntervalSeconds: 0.01 });
    const first = admit(pool, 0);
    const second = admit(pool, 0.05);
    expect(first.voice.released).toEqual([]);
    expect(second.decision).toEqual({ play: true, stolen: null });
  });

  it('clear() libera todas con el mismo tiempo y vacía el conjunto', () => {
    const pool = createVoicePool({ maxVoices: 3, minIntervalSeconds: 0.01 });
    const first = admit(pool, 0);
    const second = admit(pool, 0.05);
    pool.clear(0.08);
    expect(first.voice.released).toEqual([0.08]);
    expect(second.voice.released).toEqual([0.08]);
    expect(pool.count(0.08)).toBe(0);
  });
});
