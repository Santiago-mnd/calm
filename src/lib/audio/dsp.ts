import type { Random } from './types';

export const TAU = Math.PI * 2;

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function unit(value: number, fallback: number): number {
  return Number.isFinite(value) ? clamp(value, 0, 1) : fallback;
}

export function lerp(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

export function between(random: Random, min: number, max: number): number {
  return min + (max - min) * random();
}

export function logBetween(random: Random, min: number, max: number): number {
  return min * Math.exp(Math.log(max / min) * random());
}

export function spread(random: Random, amount: number): number {
  return (random() * 2 - 1) * amount;
}

export function onePole(cutoffHz: number, sampleRate: number): number {
  return 1 - Math.exp((-TAU * cutoffHz) / sampleRate);
}

export function lowpass(samples: Float32Array, cutoffHz: number, sampleRate: number): void {
  const alpha = onePole(cutoffHz, sampleRate);
  let state = 0;
  for (let index = 0; index < samples.length; index += 1) {
    state += alpha * ((samples[index] ?? 0) - state);
    samples[index] = state;
  }
}

export function peakOf(samples: Float32Array): number {
  let peak = 0;
  for (let index = 0; index < samples.length; index += 1) {
    const value = Math.abs(samples[index] ?? 0);
    if (value > peak) peak = value;
  }
  return peak;
}

export function rmsOf(channels: Float32Array[]): number {
  let sum = 0;
  let count = 0;
  for (const channel of channels) {
    for (let index = 0; index < channel.length; index += 1) {
      const value = channel[index] ?? 0;
      sum += value * value;
    }
    count += channel.length;
  }
  return count === 0 ? 0 : Math.sqrt(sum / count);
}

export function scaleChannels(channels: Float32Array[], factor: number): void {
  for (const channel of channels) {
    for (let index = 0; index < channel.length; index += 1) channel[index] = (channel[index] ?? 0) * factor;
  }
}

export function normalizeChannels(channels: Float32Array[], targetRms: number, ceiling: number): void {
  const rms = rmsOf(channels);
  if (rms === 0) return;
  scaleChannels(channels, targetRms / rms);
  const peak = Math.max(...channels.map(peakOf));
  if (peak > ceiling) scaleChannels(channels, ceiling / peak);
}

export function equalPowerPan(pan: number): [number, number] {
  const angle = ((clamp(pan, -1, 1) + 1) * Math.PI) / 4;
  return [Math.cos(angle), Math.sin(angle)];
}

export function makeSeamlessLoop(channels: Float32Array[], crossfadeSamples: number): Float32Array[] {
  const length = channels[0]?.length ?? 0;
  const fade = Math.max(0, Math.min(Math.floor(crossfadeSamples), Math.floor(length / 2)));
  const loopLength = length - fade;
  return channels.map((channel) => {
    const looped = channel.slice(0, loopLength);
    for (let index = 0; index < fade; index += 1) {
      const angle = (Math.PI / 2) * (index / fade);
      looped[index] = (channel[loopLength + index] ?? 0) * Math.cos(angle) + (channel[index] ?? 0) * Math.sin(angle);
    }
    return looped;
  });
}

export function createImpulseResponse(sampleRate: number, seconds: number, random: Random): Float32Array[] {
  const length = Math.max(1, Math.floor(sampleRate * seconds));
  const predelay = Math.floor(sampleRate * 0.006);
  const decay = 6.9 / (seconds * 0.85);
  return [0, 1].map(() => {
    const response = new Float32Array(length);
    let state = 0;
    for (let index = predelay; index < length; index += 1) {
      const time = index / sampleRate;
      const alpha = onePole(lerp(7000, 1100, Math.min(1, time / seconds)), sampleRate);
      state += alpha * (random() * 2 - 1 - state);
      const onset = Math.min(1, (index - predelay) / (sampleRate * 0.004));
      response[index] = state * Math.exp(-decay * time) * onset;
    }
    return response;
  });
}
