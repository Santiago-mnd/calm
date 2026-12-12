import { describe, expect, it } from 'vitest';
import { gainToDecibels, volumeToGain, volumeTuning } from '../../../src/lib/audio/volume';

describe('curva de volumen', () => {
  it('0 es silencio exacto y 1 es la ganancia plena', () => {
    expect(volumeToGain(0)).toBe(0);
    expect(volumeToGain(1)).toBe(1);
  });

  it('es cuadrática: la mitad del recorrido baja unos 12 dB y un cuarto unos 24 dB', () => {
    expect(volumeTuning.exponent).toBe(2);
    expect(volumeToGain(0.5)).toBe(0.25);
    expect(volumeToGain(0.25)).toBe(0.0625);
    expect(gainToDecibels(volumeToGain(0.5))).toBeCloseTo(-12.04, 2);
    expect(gainToDecibels(volumeToGain(0.25))).toBeCloseTo(-24.08, 2);
  });

  it('crece sin retrocesos y nunca pasa de 1', () => {
    let previous = -1;
    for (let step = 0; step <= 100; step += 1) {
      const gain = volumeToGain(step / 100);
      expect(gain).toBeGreaterThanOrEqual(previous);
      expect(gain).toBeLessThanOrEqual(1);
      previous = gain;
    }
  });

  it('acota lo que se salga del rango y trata lo que no es número como silencio', () => {
    expect(volumeToGain(-0.5)).toBe(0);
    expect(volumeToGain(3)).toBe(1);
    expect(volumeToGain(Number.NaN)).toBe(0);
    expect(volumeToGain(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('la ganancia cero da menos infinito decibeles', () => {
    expect(gainToDecibels(0)).toBe(Number.NEGATIVE_INFINITY);
    expect(gainToDecibels(1)).toBe(0);
  });
});
