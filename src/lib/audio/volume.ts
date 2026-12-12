import { unit } from './dsp';

export const volumeTuning = {
  exponent: 2,
  glideSeconds: 0.04,
} as const;

export function volumeToGain(level: number): number {
  return unit(level, 0) ** volumeTuning.exponent;
}

export function gainToDecibels(gain: number): number {
  return gain > 0 ? 20 * Math.log10(gain) : Number.NEGATIVE_INFINITY;
}
