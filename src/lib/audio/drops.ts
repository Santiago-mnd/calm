import { TAU, between, clamp, createImpulseResponse, logBetween, onePole, spread, unit } from './dsp';
import type { Clock, DropEvent, Random } from './types';
import { createVoicePool } from './voices';
import type { Voice, VoicePool } from './voices';

export const dropTuning = {
  minHz: 650,
  maxHz: 2400,
  echoChance: 0.45,
  maxPitchRatio: 1.9,
  minDamping: 14,
  maxDamping: 130,
  taperSeconds: 0.012,
  minSeconds: 0.06,
  maxSeconds: 0.6,
  silenceFloor: 0.001,
  maxPan: 0.88,
  maxSampleRate: 32000,
  maxLeadSeconds: 1.5,
  stealFadeSeconds: 0.03,
  busLevel: 0.9,
  reverbSeconds: 1.15,
  reverbSend: 0.2,
  reverbReturn: 0.9,
} as const;

export interface Bubble {
  hz: number;
  damping: number;
  rise: number;
  delay: number;
  gain: number;
}

export interface DropParams {
  peak: number;
  bubbles: Bubble[];
  body: { hz: number; decay: number; gain: number };
  click: { gain: number; decay: number; cutoffHz: number };
}

export interface DropSound {
  samples: Float32Array;
  peak: number;
  decaySeconds: number;
  durationSeconds: number;
}

export function bubbleDamping(hz: number): number {
  return 0.043 * hz + 0.0014 * hz ** 1.5;
}

export function expectedPeak(intensity: number): number {
  return 0.22 + 0.55 * unit(intensity, 0.5) ** 0.8;
}

function makeBubble(random: Random, hz: number, delay: number, gain: number, speed: number): Bubble {
  return {
    hz,
    damping: clamp(bubbleDamping(hz) * between(random, 0.3, 0.9) * speed, dropTuning.minDamping, dropTuning.maxDamping * speed),
    rise: between(random, 0.08, 0.22),
    delay,
    gain,
  };
}

export function describeDrop(intensity: number, random: Random): DropParams {
  const level = unit(intensity, 0.5);
  const size = clamp(0.55 * level + 0.45 * random(), 0, 1);
  const hz = dropTuning.maxHz * (dropTuning.minHz / dropTuning.maxHz) ** size * (1 + spread(random, 0.07));
  const bubbles = [makeBubble(random, hz, 0, 1, 1)];
  if (random() < dropTuning.echoChance) {
    bubbles.push(
      makeBubble(random, hz * between(random, 1.35, 2.3), between(random, 0.002, 0.018), between(random, 0.22, 0.5), between(random, 1.1, 1.8)),
    );
  }
  return {
    peak: expectedPeak(level) * between(random, 0.85, 1),
    bubbles,
    body: { hz: between(random, 130, 240), decay: between(random, 0.025, 0.05), gain: 0.5 * size * size * between(random, 0.4, 1) },
    click: {
      gain: between(random, 0.08, 0.2) * (0.4 + 0.6 * level),
      decay: between(random, 0.0012, 0.003),
      cutoffHz: logBetween(random, 2500, 5000),
    },
  };
}

function ramp(time: number, seconds: number): number {
  const amount = Math.min(1, time / seconds);
  return amount * amount * (3 - 2 * amount);
}

function addBubble(out: Float32Array, bubble: Bubble, sampleRate: number): void {
  const start = Math.round(bubble.delay * sampleRate);
  const slope = bubble.rise * bubble.damping;
  const capTime = (dropTuning.maxPitchRatio - 1) / slope;
  const capPhase = bubble.hz * (capTime + 0.5 * slope * capTime * capTime);
  const capHz = bubble.hz * (1 + slope * capTime);
  const step = Math.exp(-bubble.damping / sampleRate);
  const end = Math.min(out.length, start + Math.ceil((Math.log(1 / dropTuning.silenceFloor) / bubble.damping) * sampleRate));
  let envelope = 1;
  for (let index = start; index < end; index += 1) {
    const time = (index - start) / sampleRate;
    const cycles = time <= capTime ? bubble.hz * (time + 0.5 * slope * time * time) : capPhase + capHz * (time - capTime);
    out[index] = (out[index] ?? 0) + bubble.gain * envelope * ramp(time, 0.0004) * Math.sin(TAU * cycles);
    envelope *= step;
  }
}

function bodyRing(body: DropParams['body']): number {
  return body.gain > dropTuning.silenceFloor ? body.decay * Math.log(body.gain / dropTuning.silenceFloor) : 0;
}

function addBody(out: Float32Array, body: DropParams['body'], sampleRate: number): void {
  if (body.gain <= 0) return;
  const step = Math.exp(-1 / (body.decay * sampleRate));
  const end = Math.min(out.length, Math.ceil(bodyRing(body) * sampleRate));
  let envelope = 1;
  for (let index = 0; index < end; index += 1) {
    const time = index / sampleRate;
    out[index] = (out[index] ?? 0) + body.gain * envelope * ramp(time, 0.003) * Math.sin(TAU * body.hz * time);
    envelope *= step;
  }
}

function addClick(out: Float32Array, click: DropParams['click'], sampleRate: number, random: Random): void {
  const alpha = onePole(click.cutoffHz, sampleRate);
  const step = Math.exp(-1 / (click.decay * sampleRate));
  let envelope = 1;
  let state = 0;
  for (let index = 0; index < out.length; index += 1) {
    state += alpha * (random() * 2 - 1 - state);
    out[index] = (out[index] ?? 0) + click.gain * envelope * ramp(index / sampleRate, 0.0004) * state * 3;
    envelope *= step;
    if (envelope < 1e-3) break;
  }
}

export function dropDuration(params: DropParams): number {
  const ring = Math.log(1 / dropTuning.silenceFloor);
  const ends = params.bubbles.map((bubble) => bubble.delay + ring / bubble.damping);
  ends.push(bodyRing(params.body));
  return clamp(Math.max(...ends), dropTuning.minSeconds, dropTuning.maxSeconds);
}

export function synthesizeDrop(params: DropParams, sampleRate: number, random: Random): DropSound {
  const durationSeconds = dropDuration(params);
  const out = new Float32Array(Math.ceil(durationSeconds * sampleRate));
  for (const bubble of params.bubbles) addBubble(out, bubble, sampleRate);
  addBody(out, params.body, sampleRate);
  addClick(out, params.click, sampleRate, random);
  let top = 0;
  for (let index = 0; index < out.length; index += 1) top = Math.max(top, Math.abs(out[index] ?? 0));
  const scale = top > 0 ? params.peak / top : 0;
  const taper = Math.min(out.length, Math.floor(dropTuning.taperSeconds * sampleRate));
  for (let index = 0; index < out.length; index += 1) {
    const fromEnd = out.length - 1 - index;
    const fade = fromEnd < taper ? 0.5 * (1 + Math.cos(Math.PI * (1 - fromEnd / taper))) : 1;
    out[index] = (out[index] ?? 0) * scale * fade;
  }
  const principal = params.bubbles[0];
  return {
    samples: out,
    peak: params.peak,
    decaySeconds: principal ? 1 / principal.damping : 0.02,
    durationSeconds,
  };
}

export function panFor(x: number): number {
  const position = unit(x, 0.5);
  return clamp((position * 2 - 1) * dropTuning.maxPan, -1, 1);
}

export interface DropPlayerOptions {
  context: AudioContext;
  output: AudioNode;
  voices?: VoicePool;
  random: Random;
  clock: Clock;
}

export interface DropPlayer {
  play(event: DropEvent): boolean;
  silence(): void;
  destroy(): void;
}

function createReverb(context: AudioContext, output: AudioNode, random: Random): { send: GainNode; nodes: AudioNode[] } {
  const response = createImpulseResponseBuffer(context, random);
  const send = context.createGain();
  send.gain.value = dropTuning.reverbSend;
  const convolver = context.createConvolver();
  convolver.buffer = response;
  const wet = context.createGain();
  wet.gain.value = dropTuning.reverbReturn;
  send.connect(convolver);
  convolver.connect(wet);
  wet.connect(output);
  return { send, nodes: [send, convolver, wet] };
}

function createImpulseResponseBuffer(context: AudioContext, random: Random): AudioBuffer {
  const channels = createImpulseResponse(context.sampleRate, dropTuning.reverbSeconds, random);
  const buffer = context.createBuffer(channels.length, channels[0]?.length ?? 1, context.sampleRate);
  channels.forEach((channel, index) => buffer.getChannelData(index).set(channel));
  return buffer;
}

export function createDropPlayer(options: DropPlayerOptions): DropPlayer {
  const { context, random, clock } = options;
  const voices = options.voices ?? createVoicePool();
  const bus = context.createGain();
  bus.gain.value = dropTuning.busLevel;
  bus.connect(options.output);
  const reverb = createReverb(context, options.output, random);
  bus.connect(reverb.send);

  function play(event: DropEvent): boolean {
    const lead = Number.isFinite(event.timeMs) ? clamp((event.timeMs - clock()) / 1000, 0, dropTuning.maxLeadSeconds) : 0;
    const when = context.currentTime + lead;
    const decision = voices.request(when);
    if (!decision.play) return false;

    const params = describeDrop(event.intensity, random);
    const rate = Math.min(context.sampleRate, dropTuning.maxSampleRate);
    const sound = synthesizeDrop(params, rate, random);
    const buffer = context.createBuffer(1, sound.samples.length, rate);
    buffer.getChannelData(0).set(sound.samples);

    const source = context.createBufferSource();
    source.buffer = buffer;
    const gain = context.createGain();
    gain.gain.value = 1;
    const panner = typeof context.createStereoPanner === 'function' ? context.createStereoPanner() : null;
    if (panner) panner.pan.value = panFor(event.x);
    source.connect(gain);
    if (panner) {
      gain.connect(panner);
      panner.connect(bus);
    } else {
      gain.connect(bus);
    }

    const voice: Voice = {
      startTime: when,
      endTime: when + sound.durationSeconds,
      peak: sound.peak,
      decaySeconds: sound.decaySeconds,
      release(time: number): void {
        const at = Math.max(time, context.currentTime);
        gain.gain.cancelScheduledValues(at);
        gain.gain.setValueAtTime(1, at);
        gain.gain.linearRampToValueAtTime(0, at + dropTuning.stealFadeSeconds);
        try {
          source.stop(at + dropTuning.stealFadeSeconds + 0.01);
        } catch {
          return;
        }
      },
    };
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      panner?.disconnect();
    };
    source.start(when);
    voices.commit(voice);
    return true;
  }

  return {
    play,
    silence(): void {
      voices.clear(context.currentTime);
    },
    destroy(): void {
      voices.clear(context.currentTime);
      bus.disconnect();
      for (const node of reverb.nodes) node.disconnect();
    },
  };
}
