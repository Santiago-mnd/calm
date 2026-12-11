import { describe, expect, it } from 'vitest';
import { composeActII, describeViewport, stillProgress } from '../../src/lib/paint/composition';
import { limits } from '../../src/lib/paint/limits';
import type { PaintInput, Rect } from '../../src/lib/paint/types';

const desktop = describeViewport(1440, 900);
const phone = describeViewport(390, 844);
const controls: Rect = { x0: 44, y0: 728, x1: 172, y1: 856 };

function input(overrides: Partial<PaintInput> = {}): PaintInput {
  return { seed: 7, progress: stillProgress, viewport: desktop, ...overrides };
}

describe('composeActII', () => {
  it('devuelve lo mismo con la misma entrada', () => {
    expect(composeActII(input({ reserves: [controls] }))).toEqual(composeActII(input({ reserves: [controls] })));
  });

  it('cambia con la semilla pero conserva la estructura', () => {
    const first = composeActII(input({ seed: 1 }));
    const second = composeActII(input({ seed: 2 }));
    expect(first.stone.outline).not.toEqual(second.stone.outline);
    expect(first.stone.outline).toHaveLength(second.stone.outline.length);
    expect(first.puddle.lobes).toHaveLength(second.puddle.lobes.length);
  });

  it('acota el avance entre 0 y 1 y lo lleva al reflejo', () => {
    expect(composeActII(input({ progress: -3 })).progress).toBe(0);
    expect(composeActII(input({ progress: 9 })).progress).toBe(1);
    const dry = composeActII(input({ progress: 0 }));
    const wet = composeActII(input({ progress: 1 }));
    expect(wet.puddle.wetness).toBeGreaterThan(dry.puddle.wetness);
    expect(wet.reflection.skyLoad).not.toBe(dry.reflection.skyLoad);
  });

  it('respeta los límites que compila el shader', () => {
    const scene = composeActII(input({ reserves: [controls, controls, controls, controls, controls, controls] }));
    expect(scene.stone.outline.length).toBeLessThanOrEqual(limits.stonePoints);
    expect(scene.stone.planes.length).toBeLessThanOrEqual(limits.stonePlanes);
    expect(scene.puddle.lobes.length).toBeLessThanOrEqual(limits.puddleLobes);
    expect(scene.puddle.islets.length).toBeLessThanOrEqual(limits.puddleIslets);
    expect(scene.sky.masses.length).toBeLessThanOrEqual(limits.skyMasses);
    expect(scene.reserves).toHaveLength(limits.reserves);
  });

  it('en horizontal deja la piedra a la derecha y el papel vacío arriba a la izquierda', () => {
    const scene = composeActII(input());
    expect(scene.stone.bounds.min[0]).toBeGreaterThan(scene.aspect * 0.6);
    expect(scene.stone.bounds.min[1]).toBeGreaterThan(0.25);
    expect(scene.puddle.bounds.min[1]).toBeGreaterThan(0.55);
  });

  it('en vertical recompone en lugar de recortar', () => {
    const scene = composeActII(input({ viewport: phone }));
    expect(scene.viewport.orientation).toBe('portrait');
    expect(scene.stone.bounds.min[0]).toBeGreaterThan(scene.aspect * 0.3);
    expect(scene.stone.bounds.min[0]).toBeLessThan(scene.aspect);
    expect(scene.stone.bounds.min[1]).toBeGreaterThan(0.3);
    expect(scene.puddle.bounds.max[1]).toBeLessThan(0.95);
  });

  it('aleja el charco de la interfaz que comparte su franja', () => {
    const free = composeActII(input());
    const reserved = composeActII(input({ reserves: [{ x0: 44, y0: 600, x1: 400, y1: 760 }] }));
    const leftmost = (scene: typeof free) => Math.min(...scene.puddle.lobes.map((lobe) => lobe.center[0] - lobe.radius[0]));
    expect(leftmost(reserved)).toBeGreaterThan(leftmost(free));
    expect(leftmost(reserved) * desktop.height).toBeGreaterThan(400);
  });
});
