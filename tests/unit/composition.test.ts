import { describe, expect, it } from 'vitest';
import { composeActII, describeViewport, liftAt, stillProgress, tramo } from '../../src/lib/paint/composition';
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

describe('tramo reversible', () => {
  const stops = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1];

  it('la misma posición y la misma semilla dan los mismos parámetros, sin importar el camino', () => {
    const reference = new Map(stops.map((progress) => [progress, composeActII(input({ progress, reserves: [controls] }))]));
    const walk = [0, 0.5, 1, 0.25, 0.9, 0.1, 0.75, 1, 0.5, 0];
    for (const progress of walk) {
      expect(composeActII(input({ progress, reserves: [controls] }))).toEqual(reference.get(progress));
    }
  });

  it('ida y vuelta al mismo punto devuelve la misma composición', () => {
    const forward = stops.map((progress) => composeActII(input({ progress })));
    const backward = [...stops].reverse().map((progress) => composeActII(input({ progress })));
    expect(backward.reverse()).toEqual(forward);
  });

  it('con avance 0 conserva la densidad aprobada de la pintura quieta', () => {
    const scene = composeActII(input({ progress: 0 }));
    expect(scene.puddle.shallowDensity).toBe(0.34);
    expect(scene.puddle.deepDensity).toBe(0.46);
    expect(scene.puddle.wetness).toBe(0.3);
    expect(scene.puddle.granulation).toBe(0.55);
    expect(scene.stone.baseDensity).toBe(0.2);
    expect(scene.reflection.skyLoad).toBe(1);
    expect(scene.reflection.stoneStrength).toBe(0.36);
  });

  it('con avance 1 llega a los valores del tramo', () => {
    const scene = composeActII(input({ progress: 1 }));
    expect(scene.puddle.shallowDensity).toBeCloseTo(0.34 * tramo.puddleShallow, 10);
    expect(scene.puddle.deepDensity).toBeCloseTo(0.46 * tramo.puddleDeep, 10);
    expect(scene.puddle.wetness).toBeCloseTo(tramo.puddleWetness[1], 10);
    expect(scene.stone.baseDensity).toBeCloseTo(0.2 * tramo.stonePigment, 10);
    expect(scene.reflection.skyLoad).toBeCloseTo(tramo.skyLoad, 10);
  });

  it('la humedad final no vuelve a difuminar toda la orilla del charco', () => {
    expect(tramo.puddleWetness[1]).toBeLessThanOrEqual(0.62);
    expect(tramo.puddleWetness[1]).toBeGreaterThan(tramo.puddleWetness[0]);
    expect(composeActII(input({ progress: 1 })).puddle.wetness).toBeLessThanOrEqual(0.62);
  });

  it('el agua profunda se aclara igual que la somera para leerse como la misma aguada', () => {
    expect(tramo.puddleDeep).toBe(tramo.puddleShallow);
    const start = composeActII(input({ progress: 0 }));
    const end = composeActII(input({ progress: 1 }));
    expect(end.puddle.deepDensity / start.puddle.deepDensity).toBeCloseTo(end.puddle.shallowDensity / start.puddle.shallowDensity, 10);
  });

  it('el pigmento se aclara y el papel se humedece de forma continua y monótona', () => {
    const scenes = stops.map((progress) => composeActII(input({ progress })));
    scenes.slice(1).forEach((scene, index) => {
      const before = scenes[index];
      if (!before) throw new Error('falta la composición anterior');
      expect(scene.puddle.shallowDensity).toBeLessThan(before.puddle.shallowDensity);
      expect(scene.puddle.deepDensity).toBeLessThan(before.puddle.deepDensity);
      expect(scene.puddle.wetness).toBeGreaterThan(before.puddle.wetness);
      expect(scene.stone.baseDensity).toBeLessThan(before.stone.baseDensity);
      expect(scene.reflection.skyLoad).toBeLessThan(before.reflection.skyLoad);
      expect(scene.reflection.stoneStrength).toBeLessThan(before.reflection.stoneStrength);
      scene.stone.planes.forEach((plane, index) => {
        expect(plane.density).toBeLessThan(before.stone.planes[index]?.density ?? 0);
        expect(plane.wetness).toBeGreaterThanOrEqual(before.stone.planes[index]?.wetness ?? 1);
      });
    });
  });

  it('se reconoce el mismo pigmento: solo cambian la densidad y la humedad, no la forma ni el color', () => {
    const start = composeActII(input({ progress: 0, reserves: [controls] }));
    const end = composeActII(input({ progress: 1, reserves: [controls] }));
    expect(end.pigments).toEqual(start.pigments);
    expect(end.paper).toEqual(start.paper);
    expect(end.sky).toEqual(start.sky);
    expect(end.noiseOffset).toEqual(start.noiseOffset);
    expect(end.reserves).toEqual(start.reserves);
    expect(end.stone.outline).toEqual(start.stone.outline);
    expect(end.stone.bounds).toEqual(start.stone.bounds);
    expect(end.puddle.lobes).toEqual(start.puddle.lobes);
    expect(end.puddle.islets).toEqual(start.puddle.islets);
    expect(end.puddle.bounds).toEqual(start.puddle.bounds);
    expect(end.puddle.waterline).toBe(start.puddle.waterline);
    end.stone.planes.forEach((plane, index) => {
      expect(plane.normal).toEqual(start.stone.planes[index]?.normal);
      expect(plane.offset).toBe(start.stone.planes[index]?.offset);
    });
  });

  it('la densidad que queda al final sigue siendo pigmento y no un velo', () => {
    const end = composeActII(input({ progress: 1 }));
    expect(end.puddle.shallowDensity).toBeGreaterThan(0.34 * 0.4);
    expect(end.stone.baseDensity).toBeGreaterThan(0.2 * 0.6);
    expect(end.reflection.stoneStrength).toBeGreaterThan(0);
  });

  it('la curva es suave en los extremos para que el reposo arriba y abajo no tiemble', () => {
    expect(liftAt(0)).toBe(0);
    expect(liftAt(1)).toBe(1);
    expect(liftAt(0.5)).toBe(0.5);
    expect(liftAt(0.02)).toBeLessThan(0.02);
    expect(liftAt(0.98)).toBeGreaterThan(0.98);
    expect(liftAt(-3)).toBe(0);
    expect(liftAt(7)).toBe(1);
  });

  it('el reparto de la escena no cambia con el avance: las gotas autónomas caen en los mismos lugares', () => {
    const start = composeActII(input({ progress: 0 }));
    const end = composeActII(input({ progress: 1 }));
    expect(end.aspect).toBe(start.aspect);
    expect(end.unit).toBe(start.unit);
    expect(end.puddle.lobes.map((lobe) => lobe.center)).toEqual(start.puddle.lobes.map((lobe) => lobe.center));
  });

  it('en vertical y en horizontal corto el tramo cambia lo mismo', () => {
    for (const viewport of [phone, describeViewport(844, 390)]) {
      const start = composeActII(input({ viewport, progress: 0 }));
      const end = composeActII(input({ viewport, progress: 1 }));
      expect(end.puddle.shallowDensity).toBeLessThan(start.puddle.shallowDensity);
      expect(end.puddle.wetness).toBeGreaterThan(start.puddle.wetness);
      expect(end.puddle.lobes).toEqual(start.puddle.lobes);
    }
  });
});
