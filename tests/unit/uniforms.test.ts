import { describe, expect, it } from 'vitest';
import { composeActII, describeViewport } from '../../src/lib/paint/composition';
import { limits } from '../../src/lib/paint/limits';
import { packScene } from '../../src/lib/scene/uniforms';

describe('packScene', () => {
  const uniforms = packScene(composeActII({ seed: 3, progress: 0, viewport: describeViewport(1440, 900) }));

  it('entrega los arreglos como Array, que es lo que OGL sube como uniform array', () => {
    const arrays: Array<[string, number]> = [
      ['uStoneOutline', limits.stonePoints * 2],
      ['uStonePlanes', limits.stonePlanes * 4],
      ['uStonePlaneStyle', limits.stonePlanes * 4],
      ['uPuddleLobes', limits.puddleLobes * 4],
      ['uPuddleIslets', limits.puddleIslets * 4],
      ['uSkyMasses', limits.skyMasses * 4],
      ['uReserves', limits.reserves * 4],
    ];
    arrays.forEach(([name, length]) => {
      const value = uniforms[name];
      expect(Array.isArray(value), name).toBe(true);
      expect((value as number[]).length, name).toBe(length);
    });
  });

  it('no deja valores sin número', () => {
    Object.entries(uniforms).forEach(([name, value]) => {
      const values = typeof value === 'number' ? [value] : Array.from(value);
      expect(values.every(Number.isFinite), name).toBe(true);
    });
  });
});
