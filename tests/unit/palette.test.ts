import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { absorptionFor, hexToLinear, palette } from '../../src/lib/paint/palette';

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
});
