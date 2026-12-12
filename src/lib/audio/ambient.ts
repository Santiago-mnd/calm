import { TAU, between, clamp, equalPowerPan, logBetween, lowpass, makeSeamlessLoop, normalizeChannels, onePole, rmsOf, spread } from './dsp';
import { bubbleDamping, describeDrop, synthesizeDrop } from './drops';
import type { AmbientKind, AmbientStatus, Random } from './types';

export interface ProceduralConfig {
  loopSeconds?: number;
  crossfadeSeconds?: number;
}

export interface RecordingConfig {
  urls?: readonly string[];
  crossfadeSeconds?: number;
}

export interface AmbientConfig {
  procedural?: ProceduralConfig;
  recording?: RecordingConfig;
  blendSeconds?: number;
}

export const defaultRecordingUrls: readonly string[] = ['/audio/ambient-trickle.m4a', '/audio/ambient-trickle.mp3'];

export const ambientTuning = {
  bedSampleRate: 22050,
  loopSeconds: 16,
  crossfadeSeconds: 2.5,
  blendSeconds: 1.5,
  blendSteps: 32,
  recordingTimeoutMs: 10000,
  targetRms: 0.03,
  ceiling: 0.8,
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
  recordingTimeoutMs?: number;
  onChange?: () => void;
}

export interface Ambient {
  readonly status: AmbientStatus;
  load(context: AudioContext): Promise<void>;
  start(context: AudioContext, destination: AudioNode): void;
  setSounding(sounding: boolean): void;
  select(kind: AmbientKind): void;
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

interface Layer {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

interface Blend {
  start: number;
  duration: number;
  from: number;
  to: number;
}

const layerCurves: Record<AmbientKind, (position: number) => number> = {
  procedural: (position) => Math.cos((position * Math.PI) / 2),
  recording: (position) => Math.sin((position * Math.PI) / 2),
};

const positions: Record<AmbientKind, number> = { procedural: 0, recording: 1 };

export function createAmbient(deps: AmbientDeps): Ambient {
  const yieldToMain = deps.yieldToMain ?? defaultYield;
  const proceduralConfig = deps.config.procedural ?? {};
  const recordingConfig = deps.config.recording ?? {};
  const urls = recordingConfig.urls ?? defaultRecordingUrls;
  const blendSeconds = Math.max(0, deps.config.blendSeconds ?? ambientTuning.blendSeconds);
  const timeoutMs = deps.recordingTimeoutMs ?? ambientTuning.recordingTimeoutMs;

  const buffers: Record<AmbientKind, AudioBuffer | null> = { procedural: null, recording: null };
  const layers: Record<AmbientKind, Layer | null> = { procedural: null, recording: null };
  let context: AudioContext | null = null;
  let destination: AudioNode | null = null;
  let loading: Promise<void> | null = null;
  let status: AmbientStatus = { selected: 'procedural', playing: null, pending: false, failed: false };
  let selected: AmbientKind = 'procedural';
  let target: AmbientKind = 'procedural';
  let blend: Blend = { start: 0, duration: 0, from: 0, to: 0 };
  let started = false;
  let sounding = false;
  let failed = false;
  let inFlight = false;
  let attempt = 0;
  let aborter: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let destroyed = false;

  function refresh(): void {
    const playing = sounding && started ? target : null;
    const pending = selected === 'recording' && inFlight;
    if (status.selected === selected && status.playing === playing && status.pending === pending && status.failed === failed) return;
    status = { selected, playing, pending, failed };
    deps.onChange?.();
  }

  function clearTimer(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  function positionAt(time: number): number {
    if (blend.duration <= 0) return blend.to;
    const progress = clamp((time - blend.start) / blend.duration, 0, 1);
    return blend.from + (blend.to - blend.from) * progress;
  }

  function createLayer(kind: AmbientKind, current: AudioContext, output: AudioNode, level: number): Layer | null {
    const buffer = buffers[kind];
    if (!buffer) return null;
    const gain = current.createGain();
    gain.gain.value = level;
    const source = current.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gain);
    gain.connect(output);
    source.start();
    const layer = { source, gain };
    layers[kind] = layer;
    return layer;
  }

  function shapeGain(param: AudioParam, kind: AmbientKind, from: number, to: number, now: number, duration: number): void {
    const curve = layerCurves[kind];
    param.cancelScheduledValues(now);
    param.setValueAtTime(curve(from), now);
    if (duration <= 0) {
      param.setValueAtTime(curve(to), now);
      return;
    }
    const steps = Math.max(4, Math.ceil(ambientTuning.blendSteps * Math.abs(to - from)));
    for (let step = 1; step <= steps; step += 1) {
      const amount = step / steps;
      param.linearRampToValueAtTime(curve(from + (to - from) * amount), now + duration * amount);
    }
  }

  function blendTo(kind: AmbientKind): void {
    if (!context || !destination) return;
    const now = context.currentTime;
    const from = positionAt(now);
    const to = positions[kind];
    const duration = blendSeconds * Math.abs(to - from);
    const incoming = layers[kind] ?? createLayer(kind, context, destination, layerCurves[kind](from));
    const outgoingKind: AmbientKind = kind === 'recording' ? 'procedural' : 'recording';
    const outgoing = layers[outgoingKind];
    if (!incoming) return;
    shapeGain(incoming.gain.gain, kind, from, to, now, duration);
    if (outgoing) shapeGain(outgoing.gain.gain, outgoingKind, from, to, now, duration);
    blend = { start: now, duration, from, to };
    target = kind;
  }

  function retarget(): void {
    if (!started || !sounding) return;
    const desired: AmbientKind = selected === 'recording' && buffers.recording ? 'recording' : 'procedural';
    if (desired !== target) blendTo(desired);
  }

  async function loadRecording(current: AudioContext, signal: AbortSignal | null): Promise<AudioBuffer | null> {
    const request = deps.fetch ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    if (!request) return null;
    for (const url of urls) {
      if (signal?.aborted) return null;
      try {
        const response = await request(url, signal ? { signal } : {});
        if (!response.ok) continue;
        const decoded = await decode(current, await response.arrayBuffer());
        const channels = Array.from({ length: decoded.numberOfChannels }, (_, index) => decoded.getChannelData(index).slice());
        const looped = makeSeamlessLoop(channels, Math.floor((recordingConfig.crossfadeSeconds ?? ambientTuning.crossfadeSeconds) * decoded.sampleRate));
        normalizeChannels(looped, ambientTuning.targetRms, ambientTuning.ceiling);
        return toBuffer(current, looped, decoded.sampleRate);
      } catch {
        continue;
      }
    }
    return null;
  }

  function conclude(mine: number, buffer: AudioBuffer | null): void {
    if (destroyed || mine !== attempt || !inFlight) return;
    clearTimer();
    inFlight = false;
    aborter = null;
    if (buffer) {
      buffers.recording = buffer;
    } else if (selected === 'recording') {
      selected = 'procedural';
      failed = true;
    }
    retarget();
    refresh();
  }

  function ensureDownload(): void {
    if (destroyed || !sounding || !context || selected !== 'recording' || buffers.recording || inFlight) return;
    attempt += 1;
    const mine = attempt;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    inFlight = true;
    aborter = controller;
    timer = setTimeout(() => {
      controller?.abort();
      conclude(mine, null);
    }, timeoutMs);
    loadRecording(context, controller?.signal ?? null).then(
      (buffer) => conclude(mine, buffer),
      () => conclude(mine, null),
    );
  }

  async function renderBed(current: AudioContext): Promise<void> {
    const channels = await renderProceduralBed(
      deps.random,
      yieldToMain,
      proceduralConfig.loopSeconds ?? ambientTuning.loopSeconds,
      proceduralConfig.crossfadeSeconds ?? ambientTuning.crossfadeSeconds,
    );
    buffers.procedural = toBuffer(current, channels, ambientTuning.bedSampleRate);
  }

  return {
    get status(): AmbientStatus {
      return status;
    },
    load(current: AudioContext): Promise<void> {
      context = current;
      if (!loading) {
        loading = renderBed(current).catch((error: unknown) => {
          loading = null;
          throw error;
        });
      }
      return loading;
    },
    start(current: AudioContext, output: AudioNode): void {
      if (destroyed || started || !buffers.procedural) return;
      context = current;
      destination = output;
      createLayer('procedural', current, output, 1);
      blend = { start: current.currentTime, duration: 0, from: 0, to: 0 };
      target = 'procedural';
      started = true;
      refresh();
    },
    setSounding(next: boolean): void {
      if (destroyed || next === sounding) return;
      sounding = next;
      if (sounding) {
        ensureDownload();
        retarget();
      }
      refresh();
    },
    select(kind: AmbientKind): void {
      if (destroyed || (kind !== 'procedural' && kind !== 'recording') || kind === selected) return;
      selected = kind;
      if (kind === 'recording') failed = false;
      ensureDownload();
      retarget();
      refresh();
    },
    destroy(): void {
      destroyed = true;
      clearTimer();
      aborter?.abort();
      aborter = null;
      for (const kind of ['procedural', 'recording'] as const) {
        const layer = layers[kind];
        if (layer) {
          stopQuietly(layer.source);
          layer.source.disconnect();
          layer.gain.disconnect();
        }
        layers[kind] = null;
        buffers[kind] = null;
      }
      inFlight = false;
    },
  };
}
