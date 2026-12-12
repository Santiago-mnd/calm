import { dropLifeMs, packDrops, type DropEvent, type DropUniforms } from '../paint/drops';
import { limits } from '../paint/limits';

export type PaintDropStyle = 'expanding' | 'fixed';

export interface PaintDrop {
  readonly event: DropEvent;
  readonly style: PaintDropStyle;
  readonly bornMs: number;
}

export const fixedDrop = {
  ageS: 0.55,
  holdMs: 1500,
  fadeMs: 700,
} as const;

export const fixedLifeMs = fixedDrop.holdMs + fixedDrop.fadeMs;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function lifeOf(drop: PaintDrop): number {
  return drop.style === 'fixed' ? fixedLifeMs : dropLifeMs;
}

export function fixedEnvelope(ageMs: number): number {
  if (ageMs <= fixedDrop.holdMs) return 1;
  const t = clamp01((ageMs - fixedDrop.holdMs) / fixedDrop.fadeMs);
  return 1 - t * t * (3 - 2 * t);
}

export function livePaintDrops(drops: readonly PaintDrop[], paintMs: number, wallMs: number): PaintDrop[] {
  return drops
    .filter((drop) => (drop.style === 'fixed' ? wallMs : paintMs) - drop.bornMs < lifeOf(drop))
    .slice(-limits.drops);
}

export function hasFixedDrops(drops: readonly PaintDrop[], wallMs: number): boolean {
  return drops.some((drop) => drop.style === 'fixed' && wallMs - drop.bornMs < fixedLifeMs);
}

export function packPaintDrops(
  drops: readonly PaintDrop[],
  paintMs: number,
  wallMs: number,
  aspect: number,
): DropUniforms {
  const live = livePaintDrops(drops, paintMs, wallMs);
  const events = live.map((drop) =>
    drop.style === 'fixed'
      ? { ...drop.event, timeMs: paintMs - fixedDrop.ageS * 1000 }
      : { ...drop.event, timeMs: drop.bornMs },
  );
  const packed = packDrops(events, paintMs, aspect);
  live.forEach((drop, index) => {
    if (drop.style !== 'fixed') return;
    const envelope = fixedEnvelope(wallMs - drop.bornMs);
    const base = index * 4;
    packed.uDropAt[base + 3] = (packed.uDropAt[base + 3] ?? 0) * envelope;
    packed.uDropShape[base + 1] = (packed.uDropShape[base + 1] ?? 0) * envelope;
    packed.uDropShape[base + 3] = (packed.uDropShape[base + 3] ?? 0) * envelope;
  });
  return packed;
}

export function shiftDrops(drops: readonly PaintDrop[], shiftMs: number): PaintDrop[] {
  if (shiftMs === 0) return [...drops];
  return drops.map((drop) => (drop.style === 'fixed' ? drop : { ...drop, bornMs: drop.bornMs + shiftMs }));
}

export function withoutExpanding(drops: readonly PaintDrop[]): PaintDrop[] {
  return drops.filter((drop) => drop.style === 'fixed');
}
