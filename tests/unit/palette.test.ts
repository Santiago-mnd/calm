import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { absorptionFor, hexToLinear, neutralize, palette, pigmentNeutrality } from '../../src/lib/paint/palette';

const css = readFileSync(new URL('../../src/styles/global.css', import.meta.url), 'utf8');

function token(name: string): string | undefined {
  return css.match(new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`, 'i'))?.[1]?.toLowerCase();
}

describe('palette', () => {
  it('usa los mismos colores que los tokens de global.css', () => {
    expect(token('paper')).toBe(palette.paper);
    expect(token('paper-grain')).toBe(palette.paperGrain);
    expect(token('wash-deep')).toBe(palette.washDeep);
    expect(token('wash-light')).toBe(palette.washLight);
  });

  it('reproduce el lavado sobre el papel con la absorción calculada', () => {
    const paper = hexToLinear(palette.paper);
    const wash = hexToLinear(palette.washDeep);
    const absorption = absorptionFor(wash, paper);
    absorption.forEach((value, channel) => {
      expect(value).toBeGreaterThan(0);
      expect(paper[channel]! * Math.exp(-value)).toBeCloseTo(wash[channel]!, 6);
    });
  });

  it('acerca el pigmento al gris neutro sin cambiar su densidad media ni invertir su sesgo frío', () => {
    const absorption = absorptionFor(hexToLinear(palette.washDeep), hexToLinear(palette.paper));
    const neutral = neutralize(absorption, pigmentNeutrality);
    const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    const spread = (values: readonly number[]) => Math.max(...values) - Math.min(...values);
    expect(mean(neutral)).toBeCloseTo(mean(absorption), 9);
    expect(spread(neutral)).toBeLessThan(spread(absorption));
    expect(neutral[0]).toBeGreaterThan(neutral[2]);
    expect(neutralize(absorption, 0)).toEqual(absorption);
    expect(spread(neutralize(absorption, 1))).toBeCloseTo(0, 9);
  });
});
