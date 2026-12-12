import { describe, expect, it } from 'vitest';
import { composeActII, describeViewport } from '../../src/lib/paint/composition';
import {
  activeDrops,
  addDrop,
  ambientDelayMs,
  ambientDrop,
  ambientTiming,
  createDrop,
  dropLifeMs,
  dropShape,
  noDrops,
  packDrops,
  type DropEvent,
} from '../../src/lib/paint/drops';
import { limits } from '../../src/lib/paint/limits';
import { inputLimits } from '../../src/lib/scene/input';

const scene = composeActII({ seed: 20261211, progress: 0, viewport: describeViewport(1440, 900) });

function drop(timeMs: number, x = 0.5, y = 0.8, intensity = 0.8): DropEvent {
  return createDrop(x, y, intensity, timeMs);
}

describe('dropShape', () => {
  it('es determinista: la misma edad y la misma intensidad dan la misma forma', () => {
    expect(dropShape(0.6, 0.8)).toEqual(dropShape(0.6, 0.8));
  });

  it('el anillo solo crece y no pasa de su alcance', () => {
    let previous = -1;
    for (let age = 0; age < dropLifeMs / 1000; age += 0.05) {
      const { ring } = dropShape(age, 1);
      expect(ring).toBeGreaterThanOrEqual(previous);
      expect(ring).toBeLessThan(0.5);
      previous = ring;
    }
  });

  it('la onda se amortigua: desde que llega a su máximo, cada paso tiene menos amplitud', () => {
    const ages = [0.12, 0.3, 0.6, 1.2, 2.5];
    const amplitudes = ages.map((age) => dropShape(age, 0.8).amplitude);
    amplitudes.slice(1).forEach((amplitude, index) => {
      expect(amplitude).toBeLessThan(amplitudes[index] ?? 0);
    });
    expect(amplitudes[amplitudes.length - 1]).toBeLessThan(0.15 * (amplitudes[0] ?? 1));
  });

  it('empieza sin onda, con la gota ya marcada, y todo vuelve a cero al terminar su vida', () => {
    const start = dropShape(0, 0.8);
    expect(start.amplitude).toBe(0);
    expect(start.bloomStrength).toBeGreaterThan(0.7);
    expect(start.bloomRadius).toBeGreaterThan(0);
    const end = dropShape(dropLifeMs / 1000, 0.8);
    expect(Object.values(end).every((value) => value === 0)).toBe(true);
  });

  it('la amplitud llega a cero sin saltos hacia el final de su vida', () => {
    const late = dropShape(dropLifeMs / 1000 - 0.01, 1);
    expect(late.amplitude).toBeLessThan(0.002);
    expect(late.bloomStrength).toBeLessThan(0.01);
  });

  it('una gota más fuerte abre un anillo más ancho y con más amplitud', () => {
    const soft = dropShape(0.6, 0.3);
    const hard = dropShape(0.6, 1);
    expect(hard.ring).toBeGreaterThan(soft.ring);
    expect(hard.amplitude).toBeGreaterThan(soft.amplitude);
  });

  it('el centro empieza a apagarse pronto y no queda nada cuando la onda aún se mueve', () => {
    expect(dropShape(0.8, 0.85).bloomStrength).toBeCloseTo(0.85, 9);
    expect(dropShape(1.8, 0.85).bloomStrength).toBeLessThan(0.6 * dropShape(0.8, 0.85).bloomStrength);
    expect(dropShape(2.6, 0.85).bloomStrength).toBe(0);
    expect(dropShape(2.6, 0.85).amplitude).toBeGreaterThan(0);
  });

  it('la marca sobre el papel solo queda con un toque, no con el cursor ni con las gotas propias', () => {
    expect(dropShape(0.3, 0.42).markStrength).toBe(0);
    expect(dropShape(0.3, 0.68).markStrength).toBeLessThan(0.2);
    expect(dropShape(0.3, ambientTiming.maxIntensity).markStrength).toBe(0);
    expect(dropShape(0.3, 0.85).markStrength).toBeGreaterThan(0.8);
    expect(dropShape(0.3, 1).markStrength).toBeGreaterThan(0.99);
  });

  it('la marca aguanta hasta 1.2 s y se apaga sin saltos antes del fin de la vida de la gota', () => {
    expect(dropShape(1.2, 0.85).markStrength).toBeCloseTo(0.85, 9);
    let previous = dropShape(1.2, 0.85).markStrength;
    for (let age = 1.25; age < dropLifeMs / 1000; age += 0.05) {
      const { markStrength } = dropShape(age, 0.85);
      expect(markStrength).toBeLessThanOrEqual(previous);
      expect(previous - markStrength).toBeLessThan(0.12);
      previous = markStrength;
    }
    expect(dropShape(dropLifeMs / 1000 - 0.01, 0.85).markStrength).toBeLessThan(0.01);
  });

  it('la vida de la gota y el ritmo del cursor encajan: la gota más vieja no se corta antes de apagarse', () => {
    expect(inputLimits.cursorIntervalMs * limits.drops).toBeGreaterThanOrEqual(dropLifeMs);
  });
});

describe('gotas activas', () => {
  it('descarta las gotas que ya cumplieron su vida', () => {
    const drops = [drop(0), drop(2000), drop(3000)];
    expect(activeDrops(drops, dropLifeMs + 1)).toEqual([drop(2000), drop(3000)]);
    expect(activeDrops(drops, dropLifeMs + 3000)).toEqual([]);
  });

  it('nunca pasa del tope: al llegar la novena sale la más vieja', () => {
    let drops: DropEvent[] = [];
    for (let index = 0; index < limits.drops + 3; index += 1) drops = addDrop(drops, drop(index * 10, index / 20));
    expect(drops).toHaveLength(limits.drops);
    expect(drops[0]?.x).toBeCloseTo(3 / 20, 9);
    expect(drops[drops.length - 1]?.x).toBeCloseTo((limits.drops + 2) / 20, 9);
  });

  it('al ritmo máximo del cursor, el tope de gotas nunca saca una que todavía se ve', () => {
    let drops: DropEvent[] = [];
    for (let index = 0; index < 60; index += 1) {
      const now = index * inputLimits.cursorIntervalMs;
      const alive = activeDrops(drops, now);
      drops = addDrop(drops, drop(now, 0.5, 0.8, 0.68));
      alive.forEach((old) => expect(drops).toContain(old));
    }
  });

  it('no muta la lista de entrada', () => {
    const original: readonly DropEvent[] = [drop(0)];
    const next = addDrop(original, drop(100));
    expect(original).toHaveLength(1);
    expect(next).toHaveLength(2);
  });

  it('acota posición e intensidad al crear una gota', () => {
    expect(createDrop(-2, 4, 9, 5)).toEqual({ x: 0, y: 1, intensity: 1, timeMs: 5 });
  });
});

describe('packDrops', () => {
  it('entrega arreglos de números del tamaño que compila el shader', () => {
    const packed = packDrops([drop(0), drop(500)], 1000, 1.6);
    expect(Array.isArray(packed.uDropAt)).toBe(true);
    expect(Array.isArray(packed.uDropShape)).toBe(true);
    expect(packed.uDropAt).toHaveLength(limits.drops * 4);
    expect(packed.uDropShape).toHaveLength(limits.drops * 4);
    expect(packed.uDropCount).toBe(2);
    expect([...packed.uDropAt, ...packed.uDropShape].every(Number.isFinite)).toBe(true);
  });

  it('misma entrada, misma salida', () => {
    const drops = [drop(0, 0.2, 0.7, 0.5), drop(400, 0.6, 0.85, 0.9)];
    expect(packDrops(drops, 1500, 1.6)).toEqual(packDrops(drops, 1500, 1.6));
  });

  it('lleva la posición al espacio del shader, con el alto como unidad', () => {
    const packed = packDrops([drop(0, 0.5, 0.75)], 100, 1.6);
    expect(packed.uDropAt[0]).toBeCloseTo(0.8, 9);
    expect(packed.uDropAt[1]).toBeCloseTo(0.75, 9);
  });

  it('deja en cero las ranuras sin gota y cuenta solo las vivas', () => {
    const packed = packDrops([drop(0)], dropLifeMs + 10, 1.6);
    expect(packed.uDropCount).toBe(0);
    expect(packed).toEqual(noDrops);
    const one = packDrops([drop(0)], 200, 1.6);
    expect(one.uDropAt.slice(4)).toEqual(Array.from({ length: limits.drops * 4 - 4 }, () => 0));
  });

  it('no se adelanta si el cuadro llega unos milisegundos antes de la gota', () => {
    const packed = packDrops([drop(1000)], 995, 1.6);
    expect(packed.uDropCount).toBe(1);
    expect(packed.uDropAt[2]).toBe(0);
    expect(packed.uDropShape[1]).toBeGreaterThan(0);
  });
});

describe('gotas propias de la escena', () => {
  it('el primer retraso es fijo y los demás son repetibles y acotados', () => {
    expect(ambientDelayMs(7, 0)).toBe(ambientTiming.firstDelayMs);
    for (let index = 1; index < 40; index += 1) {
      const delay = ambientDelayMs(7, index);
      expect(delay).toBe(ambientDelayMs(7, index));
      expect(delay).toBeGreaterThanOrEqual(ambientTiming.minGapMs);
      expect(delay).toBeLessThanOrEqual(ambientTiming.maxGapMs);
    }
    expect(ambientDelayMs(7, 5)).not.toBe(ambientDelayMs(8, 5));
  });

  it('caen dentro del charco y dentro de la pantalla', () => {
    for (let index = 0; index < 60; index += 1) {
      const event = ambientDrop(scene, 20261211, index, 0);
      expect(event).toEqual(ambientDrop(scene, 20261211, index, 0));
      expect(event.x).toBeGreaterThan(0);
      expect(event.x).toBeLessThan(1);
      expect(event.y).toBeGreaterThan(0);
      expect(event.y).toBeLessThan(1);
      expect(event.intensity).toBeGreaterThanOrEqual(ambientTiming.minIntensity);
      expect(event.intensity).toBeLessThanOrEqual(ambientTiming.maxIntensity);
      const px = event.x * scene.aspect;
      const inside = scene.puddle.lobes.some((lobe) => {
        const dx = (px - lobe.center[0]) / lobe.radius[0];
        const dy = (event.y - lobe.center[1]) / lobe.radius[1];
        return dx * dx + dy * dy <= 1;
      });
      expect(inside, `gota ${index}`).toBe(true);
    }
  });

  it('se reparten por el charco y no siempre en el mismo lugar', () => {
    const xs = Array.from({ length: 30 }, (_, index) => ambientDrop(scene, 20261211, index, 0).x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(0.15);
  });

  it('se ajustan a otra composición, como la vertical', () => {
    const phone = composeActII({ seed: 20261211, progress: 0, viewport: describeViewport(390, 844) });
    const event = ambientDrop(phone, 20261211, 3, 0);
    expect(event.x * phone.aspect).toBeGreaterThan(0);
    expect(event.y).toBeGreaterThan(phone.puddle.bounds.min[1]);
    expect(event.y).toBeLessThan(phone.puddle.bounds.max[1]);
  });
});
