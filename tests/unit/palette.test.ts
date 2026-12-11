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

  it('neutralize conserva la densidad media y reparte la absorción entre canales según la cantidad', () => {
    const absorption = absorptionFor(hexToLinear(palette.washDeep), hexToLinear(palette.paper));
    const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    const spread = (values: readonly number[]) => Math.max(...values) - Math.min(...values);
    const half = neutralize(absorption, 0.5);
    expect(mean(half)).toBeCloseTo(mean(absorption), 9);
    expect(spread(half)).toBeLessThan(spread(absorption));
    expect(neutralize(absorption, 0)).toEqual(absorption);
    expect(spread(neutralize(absorption, 1))).toBeCloseTo(0, 9);
  });

  it('la neutralidad elegida deja el pigmento tan frío como los tokens y sin invertir su sesgo', () => {
    const absorption = absorptionFor(hexToLinear(palette.washDeep), hexToLinear(palette.paper));
    const applied = neutralize(absorption, pigmentNeutrality);
    expect(pigmentNeutrality).toBeGreaterThanOrEqual(0);
    expect(pigmentNeutrality).toBeLessThanOrEqual(1);
    expect(applied[0]).toBeGreaterThan(applied[2]);
  });
});
