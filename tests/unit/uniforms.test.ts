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

describe('packScene a lo largo del tramo', () => {
  const at = (progress: number) => packScene(composeActII({ seed: 3, progress, viewport: describeViewport(1440, 900) }));
  const start = at(0);
  const middle = at(0.5);
  const end = at(1);

  it('la forma, el papel y los pigmentos viajan idénticos: se reconoce el mismo pigmento', () => {
    const identity = [
      'uUnit',
      'uAspect',
      'uNoiseOffset',
      'uPaper',
      'uPaperTooth',
      'uPaperLight',
      'uPigmentDeep',
      'uPigmentLight',
      'uPigmentWarm',
      'uStoneFrame',
      'uStoneBounds',
      'uStoneOutline',
      'uPuddleBounds',
      'uPuddleLobes',
      'uPuddleIslets',
      'uSkyMasses',
      'uSkyOffset',
      'uReserves',
      'uReserveCount',
    ];
    identity.forEach((name) => {
      expect(end[name], name).toEqual(start[name]);
      expect(middle[name], name).toEqual(start[name]);
    });
  });

  it('cambian solo las densidades y la humedad', () => {
    const changing = ['uStoneTone', 'uPuddleTone', 'uPuddleEdge', 'uReflection', 'uStonePlanes', 'uStonePlaneStyle'];
    changing.forEach((name) => {
      expect(middle[name], name).not.toEqual(start[name]);
      expect(end[name], name).not.toEqual(middle[name]);
    });
    const unchanged = Object.keys(start).filter((name) => !changing.includes(name));
    unchanged.forEach((name) => expect(end[name], name).toEqual(start[name]));
  });

  it('todos los valores siguen siendo números finitos en cualquier punto del tramo', () => {
    [0, 0.01, 0.33, 0.5, 0.99, 1].forEach((progress) => {
      Object.entries(at(progress)).forEach(([name, value]) => {
        const values = typeof value === 'number' ? [value] : Array.from(value);
        expect(values.every(Number.isFinite), `${name} en ${progress}`).toBe(true);
      });
    });
  });

  it('las normales y los desplazamientos de los planos de la piedra no se mueven', () => {
    const planes = (values: typeof start) => values.uStonePlanes as number[];
    for (let index = 0; index < limits.stonePlanes; index += 1) {
      const base = index * 4;
      expect(planes(end).slice(base, base + 3)).toEqual(planes(start).slice(base, base + 3));
    }
  });
});
