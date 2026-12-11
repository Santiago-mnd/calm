import type { Rgb } from './types';

export const palette = {
  paper: '#f0f1e5',
  paperGrain: '#e7e8da',
  washDeep: '#4d575d',
  washLight: '#a4acb1',
} as const;

export const warmShift: Rgb = [0.9, 0.96, 1.12];

function srgbChannelToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function hexToLinear(hex: string): Rgb {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) throw new Error(`Color inválido: ${hex}`);
  const [, r = '0', g = '0', b = '0'] = match;
  return [
    srgbChannelToLinear(Number.parseInt(r, 16)),
    srgbChannelToLinear(Number.parseInt(g, 16)),
    srgbChannelToLinear(Number.parseInt(b, 16)),
  ];
}

export function absorptionFor(wash: Rgb, paper: Rgb): Rgb {
  return [-Math.log(wash[0] / paper[0]), -Math.log(wash[1] / paper[1]), -Math.log(wash[2] / paper[2])];
}

export function scaleRgb(color: Rgb, factor: Rgb): Rgb {
  return [color[0] * factor[0], color[1] * factor[1], color[2] * factor[2]];
}
