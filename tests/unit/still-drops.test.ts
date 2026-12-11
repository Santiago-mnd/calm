import { describe, expect, it } from 'vitest';
import { createDrop, dropLifeMs, dropShape, packDrops } from '../../src/lib/paint/drops';
import {
  fixedDrop,
  fixedEnvelope,
  fixedLifeMs,
  hasFixedDrops,
  livePaintDrops,
  packPaintDrops,
  shiftDrops,
  withoutExpanding,
  type PaintDrop,
} from '../../src/lib/scene/still-drops';

function paintDrop(style: PaintDrop['style'], bornMs: number, x = 0.5): PaintDrop {
  return { event: createDrop(x, 0.7, 0.8, bornMs), style, bornMs };
}

describe('gotas fijas', () => {
  it('la envolvente sostiene el anillo y lo apaga con un fundido', () => {
    expect(fixedEnvelope(0)).toBe(1);
    expect(fixedEnvelope(fixedDrop.holdMs)).toBe(1);
    expect(fixedEnvelope(fixedLifeMs)).toBe(0);
    const middle = fixedEnvelope(fixedDrop.holdMs + fixedDrop.fadeMs / 2);
    expect(middle).toBeGreaterThan(0.4);
    expect(middle).toBeLessThan(0.6);
    let previous = 1;
    for (let age = fixedDrop.holdMs; age <= fixedLifeMs; age += 25) {
      const value = fixedEnvelope(age);
      expect(value).toBeLessThanOrEqual(previous);
      previous = value;
    }
  });

  it('una gota que se expande se empaca igual que en la pintura', () => {
    const drops = [paintDrop('expanding', 1000), paintDrop('expanding', 1600, 0.2)];
    const expected = packDrops(
      drops.map((drop) => drop.event),
      2000,
      1.6,
    );
    expect(packPaintDrops(drops, 2000, 2000, 1.6)).toEqual(expected);
  });

  it('la gota fija no cambia de radio mientras pasa el tiempo', () => {
    const drop = paintDrop('fixed', 5000);
    const early = packPaintDrops([drop], 5100, 5100, 1.6);
    const later = packPaintDrops([drop], 6400, 6400, 1.6);
    expect(early.uDropAt[2]).toBeGreaterThan(0);
    expect(later.uDropAt[2]).toBe(early.uDropAt[2]);
    expect(later.uDropAt[3]).toBe(early.uDropAt[3]);
    const shape = dropShape(fixedDrop.ageS, 0.8);
    expect(early.uDropAt[2]).toBe(shape.ring);
    expect(early.uDropAt[3]).toBe(shape.amplitude);
  });

  it('la gota fija se apaga sin cambiar su radio y desaparece al final', () => {
    const drop = paintDrop('fixed', 5000);
    const full = packPaintDrops([drop], 5100, 5100, 1.6);
    const fading = packPaintDrops([drop], 5000 + fixedDrop.holdMs + 350, 5000 + fixedDrop.holdMs + 350, 1.6);
    expect(fading.uDropAt[2]).toBe(full.uDropAt[2]);
    expect(fading.uDropAt[3]).toBeGreaterThan(0);
    expect(fading.uDropAt[3]).toBeLessThan(full.uDropAt[3] ?? 0);
    const gone = packPaintDrops([drop], 5000 + fixedLifeMs, 5000 + fixedLifeMs, 1.6);
    expect(gone.uDropCount).toBe(0);
  });

  it('la pausa congela las gotas que se expanden pero no las fijas', () => {
    const expanding = paintDrop('expanding', 1000);
    const fixed = paintDrop('fixed', 1000, 0.3);
    const frozenAt = 1500;
    const wall = 1000 + fixedDrop.holdMs + 400;
    const live = livePaintDrops([expanding, fixed], frozenAt, wall);
    expect(live).toHaveLength(2);
    const packed = packPaintDrops([expanding, fixed], frozenAt, wall, 1.6);
    const frozen = packPaintDrops([expanding], frozenAt, 90_000, 1.6);
    expect(packed.uDropAt.slice(0, 4)).toEqual(frozen.uDropAt.slice(0, 4));
    expect(packed.uDropAt[7]).toBeLessThan(dropShape(fixedDrop.ageS, 0.8).amplitude);
  });

  it('descarta por su propia vida y respeta el tope de ocho', () => {
    expect(livePaintDrops([paintDrop('expanding', 0)], dropLifeMs + 1, 0)).toHaveLength(0);
    expect(livePaintDrops([paintDrop('fixed', 0)], 99_999, fixedLifeMs - 1)).toHaveLength(1);
    expect(livePaintDrops([paintDrop('fixed', 0)], 0, fixedLifeMs)).toHaveLength(0);
    const many = Array.from({ length: 12 }, (_, index) => paintDrop('expanding', 100 + index));
    expect(livePaintDrops(many, 200, 200)).toHaveLength(8);
    expect(livePaintDrops(many, 200, 200)[0]?.bornMs).toBe(104);
  });

  it('detecta gotas fijas vivas', () => {
    expect(hasFixedDrops([paintDrop('expanding', 0)], 10)).toBe(false);
    expect(hasFixedDrops([paintDrop('fixed', 0)], 10)).toBe(true);
    expect(hasFixedDrops([paintDrop('fixed', 0)], fixedLifeMs)).toBe(false);
  });

  it('al reanudar solo se recorren las gotas que se expanden', () => {
    const shifted = shiftDrops([paintDrop('expanding', 1000), paintDrop('fixed', 1000)], 700);
    expect(shifted.map((drop) => drop.bornMs)).toEqual([1700, 1000]);
    expect(shiftDrops([paintDrop('expanding', 1000)], 0)[0]?.bornMs).toBe(1000);
  });

  it('al pedir movimiento reducido se quitan solo las que se expanden', () => {
    const kept = withoutExpanding([paintDrop('expanding', 1), paintDrop('fixed', 2)]);
    expect(kept.map((drop) => drop.style)).toEqual(['fixed']);
  });
});
