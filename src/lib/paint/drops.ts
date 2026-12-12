import { limits } from './limits';
import { createRandom } from './random';
import type { ActIIScene, Lobe } from './types';

export interface DropEvent {
  readonly x: number;
  readonly y: number;
  readonly intensity: number;
  readonly timeMs: number;
}

export interface DropShape {
  readonly ring: number;
  readonly amplitude: number;
  readonly bloomRadius: number;
  readonly bloomStrength: number;
  readonly markRadius: number;
  readonly markStrength: number;
}

export interface DropUniforms {
  readonly uDropAt: number[];
  readonly uDropShape: number[];
  readonly uDropCount: number;
}

export const dropTiming = {
  lifeS: 2.8,
  ringSettleS: 0.85,
  ringReach: 0.46,
  waveDecayS: 0.85,
  waveTailFromS: 2.0,
  bloomSettleS: 0.4,
  bloomFadeFromS: 0.8,
  bloomFadeToS: 2.6,
  markSettleS: 0.45,
  markFadeFromS: 1.2,
  markFadeToS: 2.8,
  markMinIntensity: 0.6,
  markFullIntensity: 0.85,
} as const;

export const ambientTiming = {
  firstDelayMs: 3400,
  minGapMs: 7000,
  maxGapMs: 16000,
  minIntensity: 0.3,
  maxIntensity: 0.5,
  reach: 0.7,
  minLobeDepth: 0.03,
  margin: 0.03,
} as const;

export const dropLifeMs = dropTiming.lifeS * 1000;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function smoothstep(from: number, to: number, value: number): number {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}

export function createDrop(x: number, y: number, intensity: number, timeMs: number): DropEvent {
  return { x: clamp01(x), y: clamp01(y), intensity: clamp01(intensity), timeMs };
}

export function dropAge(drop: DropEvent, nowMs: number): number {
  return Math.max(0, (nowMs - drop.timeMs) / 1000);
}

export function dropShape(ageS: number, intensity: number): DropShape {
  const age = Math.max(0, ageS);
  const strength = clamp01(intensity);
  if (age >= dropTiming.lifeS || strength <= 0) {
    return { ring: 0, amplitude: 0, bloomRadius: 0, bloomStrength: 0, markRadius: 0, markStrength: 0 };
  }
  const size = 0.75 + 0.25 * strength;
  const ring = dropTiming.ringReach * size * (1 - Math.exp(-age / dropTiming.ringSettleS));
  const attack = smoothstep(0, 0.05, age);
  const tail = 1 - smoothstep(dropTiming.waveTailFromS, dropTiming.lifeS, age);
  const spreading = 1 / Math.sqrt(1 + 6 * ring);
  const amplitude = strength * attack * Math.exp(-age / dropTiming.waveDecayS) * tail * spreading;
  const bloomRadius = (0.012 + 0.05 * (1 - Math.exp(-age / dropTiming.bloomSettleS))) * size;
  const bloomStrength = strength * (1 - smoothstep(dropTiming.bloomFadeFromS, dropTiming.bloomFadeToS, age));
  const markRadius = (0.012 + 0.065 * (1 - Math.exp(-age / dropTiming.markSettleS))) * size;
  const marking = smoothstep(dropTiming.markMinIntensity, dropTiming.markFullIntensity, strength);
  const markStrength = strength * marking * (1 - smoothstep(dropTiming.markFadeFromS, dropTiming.markFadeToS, age));
  return { ring, amplitude, bloomRadius, bloomStrength, markRadius, markStrength };
}

export function activeDrops(drops: readonly DropEvent[], nowMs: number): DropEvent[] {
  return drops.filter((drop) => nowMs - drop.timeMs < dropLifeMs).slice(-limits.drops);
}

export function addDrop(drops: readonly DropEvent[], drop: DropEvent): DropEvent[] {
  return activeDrops([...drops, drop], drop.timeMs);
}

export function packDrops(drops: readonly DropEvent[], nowMs: number, aspect: number): DropUniforms {
  const live = activeDrops(drops, nowMs);
  const uDropAt = Array.from({ length: limits.drops * 4 }, () => 0);
  const uDropShape = Array.from({ length: limits.drops * 4 }, () => 0);
  live.forEach((drop, index) => {
    const shape = dropShape(dropAge(drop, nowMs), drop.intensity);
    const base = index * 4;
    uDropAt[base] = drop.x * aspect;
    uDropAt[base + 1] = drop.y;
    uDropAt[base + 2] = shape.ring;
    uDropAt[base + 3] = shape.amplitude;
    uDropShape[base] = shape.bloomRadius;
    uDropShape[base + 1] = shape.bloomStrength;
    uDropShape[base + 2] = shape.markRadius;
    uDropShape[base + 3] = shape.markStrength;
  });
  return { uDropAt, uDropShape, uDropCount: live.length };
}

export const noDrops: DropUniforms = packDrops([], 0, 1);

function ambientRandom(seed: number, index: number) {
  const random = createRandom((Math.floor(seed) + Math.imul(index + 1, 7919)) >>> 0);
  random();
  random();
  return random;
}

export function ambientDelayMs(seed: number, index: number): number {
  if (index <= 0) return ambientTiming.firstDelayMs;
  const random = ambientRandom(seed, index);
  return Math.round(ambientTiming.minGapMs + random() * (ambientTiming.maxGapMs - ambientTiming.minGapMs));
}

function usableLobes(scene: ActIIScene): Lobe[] {
  return scene.puddle.lobes.filter((lobe) => lobe.radius[1] >= ambientTiming.minLobeDepth);
}

export function ambientDrop(scene: ActIIScene, seed: number, index: number, timeMs: number): DropEvent {
  const random = ambientRandom(seed, index);
  const lobes = usableLobes(scene);
  const pool = lobes.length > 0 ? lobes : scene.puddle.lobes;
  const weights = pool.map((lobe) => lobe.radius[0] * lobe.radius[1]);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let pick = random() * total;
  let chosen = pool[0];
  for (const [position, candidate] of pool.entries()) {
    const weight = weights[position] ?? 0;
    if (pick < weight) {
      chosen = candidate;
      break;
    }
    pick -= weight;
  }
  const lobe = chosen ?? { center: [scene.aspect * 0.6, 0.8] as const, radius: [0.1, 0.05] as const };
  const angle = random() * Math.PI * 2;
  const reach = ambientTiming.reach * Math.sqrt(random());
  const x = (lobe.center[0] + Math.cos(angle) * lobe.radius[0] * reach) / scene.aspect;
  const y = lobe.center[1] + Math.sin(angle) * lobe.radius[1] * reach;
  const intensity = ambientTiming.minIntensity + random() * (ambientTiming.maxIntensity - ambientTiming.minIntensity);
  return createDrop(
    Math.min(1 - ambientTiming.margin, Math.max(ambientTiming.margin, x)),
    Math.min(1 - ambientTiming.margin, Math.max(ambientTiming.margin, y)),
    intensity,
    timeMs,
  );
}
