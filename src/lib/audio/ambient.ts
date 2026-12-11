import { TAU, between, equalPowerPan, logBetween, lowpass, makeSeamlessLoop, normalizeChannels, onePole, rmsOf, spread } from './dsp';
import { bubbleDamping, describeDrop, synthesizeDrop } from './drops';
import type { Random } from './types';

export type AmbientConfig =
  | { kind: 'procedural'; loopSeconds?: number; crossfadeSeconds?: number }
  | { kind: 'recording'; urls: string[]; crossfadeSeconds?: number };

export type AmbientSource = 'procedural' | 'recording' | 'fallback';

export const ambientTuning = {
  bedSampleRate: 22050,
  loopSeconds: 16,
  crossfadeSeconds: 2.5,
  targetRms: 0.03,
  ceiling: 0.8,
  level: 1,
  murmurShare: 0.3,
  grainShare: 0.35,
  dropShare: 0.35,
  sliceSeconds: 0.5,
  grainsPerSlice: 160,
} as const;

export interface AmbientDeps {
  config: AmbientConfig;
  random: Random;
  fetch?: typeof fetch;
  yieldToMain?: () => Promise<void>;
}

export interface Ambient {
  readonly source: AmbientSource | null;
  load(context: AudioContext): Promise<void>;
  start(context: AudioContext, destination: AudioNode): void;
  destroy(): void;
}

function defaultYield(): Promise<void> {
  if (typeof MessageChannel !== 'function') return new Promise((resolve) => setTimeout(resolve, 0));
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(0);
  });
}

function smoothControl(random: Random, length: number, sampleRate: number, seconds: number): (index: number) => number {
  const points = Math.ceil(length / (sampleRate * seconds)) + 2;
  const values = Array.from({ length: points }, () => random());
  return (index) => {
    const position = index / (sampleRate * seconds);
    const base = Math.floor(position);
    const amount = (1 - Math.cos(Math.PI * (position - base))) / 2;
    const first = values[base] ?? 0;
    const second = values[base + 1] ?? first;
    return first + (second - first) * amount;
  };
}

function addGrain(
  left: Float32Array,
  right: Float32Array,
  start: number,
  hz: number,
  damping: number,
  rise: number,
  amplitude: number,
  pan: number,
  sampleRate: number,
): void {
  const length = Math.min(left.length - start, Math.ceil((5.5 / damping) * sampleRate));
  const [panLeft, panRight] = equalPowerPan(pan);
  const slope = rise * damping;
  const step = Math.exp(-damping / sampleRate);
  let envelope = amplitude;
  for (let index = 0; index < length; index += 1) {
    const time = index / sampleRate;
    const value = envelope * Math.min(1, time / 0.0006) * Math.sin(TAU * hz * (time + 0.5 * slope * time * time));
    left[start + index] = (left[start + index] ?? 0) + value * panLeft;
    right[start + index] = (right[start + index] ?? 0) + value * panRight;
    envelope *= step;
  }
}

async function renderMurmur(total: number, sampleRate: number, random: Random, yieldToMain: () => Promise<void>): Promise<Float32Array[]> {
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  const slow = smoothControl(random, total, sampleRate, 1.7);
  const swell = smoothControl(random, total, sampleRate, 5.3);
  const low = onePole(260, sampleRate);
  const high = onePole(1900, sampleRate);
  const slice = Math.floor(ambientTuning.sliceSeconds * sampleRate);
  for (const channel of [left, right]) {
    let floor = 0;
    let ceiling = 0;
    for (let index = 0; index < total; index += 1) {
      const noise = random() * 2 - 1;
      floor += low * (noise - floor);
      ceiling += high * (noise - ceiling);
      channel[index] = (ceiling - floor) * (0.25 + 0.75 * slow(index)) * (0.6 + 0.4 * swell(index));
      if (index % slice === slice - 1) await yieldToMain();
    }
  }
  return [left, right];
}

async function renderGrains(total: number, sampleRate: number, random: Random, yieldToMain: () => Promise<void>): Promise<Float32Array[]> {
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  const rate = smoothControl(random, total, sampleRate, 4.1);
  let cursor = 0;
  let count = 0;
  while (cursor < total) {
    const perSecond = 16 + 70 * rate(cursor);
    cursor += Math.max(1, Math.floor((-Math.log(1 - random()) / perSecond) * sampleRate));
    if (cursor >= total) break;
    const hz = logBetween(random, 700, 3600);
    addGrain(
      left,
      right,
      cursor,
      hz,
      bubbleDamping(hz) * between(random, 0.8, 1.5),
      between(random, 0.2, 0.45),
      0.02 + 0.5 * random() ** 3,
      spread(random, 0.9),
      sampleRate,
    );
    count += 1;
    if (count % ambientTuning.grainsPerSlice === 0) await yieldToMain();
  }
  return [left, right];
}

async function renderDistantDrops(total: number, sampleRate: number, random: Random, yieldToMain: () => Promise<void>): Promise<Float32Array[]> {
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  let cursor = Math.floor(sampleRate * between(random, 0.3, 1.2));
  while (cursor < total) {
    const sound = synthesizeDrop(describeDrop(between(random, 0.05, 0.45), random), sampleRate, random);
    lowpass(sound.samples, between(random, 1600, 2600), sampleRate);
    const gain = between(random, 0.35, 1);
    const [panLeft, panRight] = equalPowerPan(spread(random, 0.85));
    const length = Math.min(sound.samples.length, total - cursor);
    for (let index = 0; index < length; index += 1) {
      const value = (sound.samples[index] ?? 0) * gain;
      left[cursor + index] = (left[cursor + index] ?? 0) + value * panLeft;
      right[cursor + index] = (right[cursor + index] ?? 0) + value * panRight;
    }
    cursor += Math.floor(sampleRate * between(random, 1.1, 3.8));
    await yieldToMain();
  }
  return [left, right];
}

function mixInto(target: Float32Array[], layer: Float32Array[], share: number): void {
  const rms = rmsOf(layer);
  if (rms === 0) return;
  const factor = (ambientTuning.targetRms * Math.sqrt(share)) / rms;
  target.forEach((channel, index) => {
    const source = layer[index];
    if (!source) return;
    for (let sample = 0; sample < channel.length; sample += 1) channel[sample] = (channel[sample] ?? 0) + (source[sample] ?? 0) * factor;
  });
}

export async function renderProceduralBed(
  random: Random,
  yieldToMain: () => Promise<void> = defaultYield,
  loopSeconds: number = ambientTuning.loopSeconds,
  crossfadeSeconds: number = ambientTuning.crossfadeSeconds,
  sampleRate: number = ambientTuning.bedSampleRate,
): Promise<Float32Array[]> {
  const total = Math.floor((loopSeconds + crossfadeSeconds) * sampleRate);
  const mix = [new Float32Array(total), new Float32Array(total)];
  mixInto(mix, await renderMurmur(total, sampleRate, random, yieldToMain), ambientTuning.murmurShare);
  mixInto(mix, await renderGrains(total, sampleRate, random, yieldToMain), ambientTuning.grainShare);
  mixInto(mix, await renderDistantDrops(total, sampleRate, random, yieldToMain), ambientTuning.dropShare);
  const looped = makeSeamlessLoop(mix, Math.floor(crossfadeSeconds * sampleRate));
  normalizeChannels(looped, ambientTuning.targetRms, ambientTuning.ceiling);
  return looped;
}

function toBuffer(context: AudioContext, channels: Float32Array[], sampleRate: number): AudioBuffer {
  const buffer = context.createBuffer(channels.length, channels[0]?.length ?? 1, sampleRate);
  channels.forEach((channel, index) => buffer.getChannelData(index).set(channel));
  return buffer;
}

function stopQuietly(node: AudioScheduledSourceNode): void {
  try {
    node.stop();
  } catch {
    return;
  }
}

function decode(context: AudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    const pending = context.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
    pending?.catch?.(() => undefined);
  });
}

export function createAmbient(deps: AmbientDeps): Ambient {
  const yieldToMain = deps.yieldToMain ?? defaultYield;
  let buffer: AudioBuffer | null = null;
  let loading: Promise<void> | null = null;
  let node: AudioBufferSourceNode | null = null;
  let gain: GainNode | null = null;
  let source: AmbientSource | null = null;
  let aborter: AbortController | null = null;

  async function loadRecording(context: AudioContext, urls: string[], crossfadeSeconds: number): Promise<AudioBuffer | null> {
    const request = deps.fetch ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    if (!request) return null;
    aborter = typeof AbortController === 'function' ? new AbortController() : null;
    for (const url of urls) {
      try {
        const response = await request(url, aborter ? { signal: aborter.signal } : {});
        if (!response.ok) continue;
        const decoded = await decode(context, await response.arrayBuffer());
        const channels = Array.from({ length: decoded.numberOfChannels }, (_, index) => decoded.getChannelData(index).slice());
        const looped = makeSeamlessLoop(channels, Math.floor(crossfadeSeconds * decoded.sampleRate));
        normalizeChannels(looped, ambientTuning.targetRms, ambientTuning.ceiling);
        return toBuffer(context, looped, decoded.sampleRate);
      } catch {
        continue;
      }
    }
    return null;
  }

  async function build(context: AudioContext): Promise<void> {
    const config = deps.config;
    if (config.kind === 'recording') {
      const recorded = await loadRecording(context, config.urls, config.crossfadeSeconds ?? ambientTuning.crossfadeSeconds);
      if (recorded) {
        buffer = recorded;
        source = 'recording';
        return;
      }
    }
    const procedural = config.kind === 'procedural' ? config : null;
    const channels = await renderProceduralBed(
      deps.random,
      yieldToMain,
      procedural?.loopSeconds ?? ambientTuning.loopSeconds,
      procedural?.crossfadeSeconds ?? ambientTuning.crossfadeSeconds,
    );
    buffer = toBuffer(context, channels, ambientTuning.bedSampleRate);
    source = config.kind === 'procedural' ? 'procedural' : 'fallback';
  }

  return {
    get source(): AmbientSource | null {
      return source;
    },
    load(context: AudioContext): Promise<void> {
      if (!loading) {
        loading = build(context).catch((error: unknown) => {
          loading = null;
          throw error;
        });
      }
      return loading;
    },
    start(context: AudioContext, destination: AudioNode): void {
      if (!buffer || node) return;
      gain = context.createGain();
      gain.gain.value = ambientTuning.level;
      node = context.createBufferSource();
      node.buffer = buffer;
      node.loop = true;
      node.connect(gain);
      gain.connect(destination);
      node.start();
    },
    destroy(): void {
      aborter?.abort();
      if (node) {
        stopQuietly(node);
        node.disconnect();
      }
      gain?.disconnect();
      node = null;
      gain = null;
      buffer = null;
    },
  };
}
