import { describe, expect, it } from 'vitest';
import { createInput, inputLimits, type DropRequest, type InputBounds, type InputTarget } from '../../src/lib/scene/input';

type Handler = (event: never) => void;

interface FakePointer {
  readonly pointerId?: number;
  readonly pointerType: string;
  readonly clientX: number;
  readonly clientY: number;
  readonly target?: EventTarget | null;
}

function setup(overrides: { active?: boolean; ignored?: boolean; bounds?: InputBounds } = {}) {
  const handlers = new Map<string, Handler[]>();
  const target = {
    addEventListener(type: string, handler: Handler) {
      handlers.set(type, [...(handlers.get(type) ?? []), handler]);
    },
    removeEventListener(type: string, handler: Handler) {
      handlers.set(type, (handlers.get(type) ?? []).filter((item) => item !== handler));
    },
  } as unknown as InputTarget;
  const state = { time: 0, active: overrides.active ?? true, ignored: overrides.ignored ?? false };
  const drops: DropRequest[] = [];
  const input = createInput({
    target,
    bounds: () => overrides.bounds ?? { left: 0, top: 0, width: 1000, height: 500 },
    isActive: () => state.active,
    now: () => state.time,
    ignores: () => state.ignored,
    onDrop: (drop) => drops.push(drop),
  });
  const fire = (type: string, event: FakePointer | Record<string, never> = {}) => {
    const withDefaults = { pointerId: 1, target: null, ...event };
    (handlers.get(type) ?? []).forEach((handler) => handler(withDefaults as never));
  };
  return { state, drops, fire, input, handlers };
}

const mouse = (x: number, y: number): FakePointer => ({ pointerType: 'mouse', clientX: x, clientY: y });
const finger = (x: number, y: number, pointerId = 1): FakePointer => ({ pointerType: 'touch', clientX: x, clientY: y, pointerId });

describe('cursor', () => {
  it('deja caer una gota donde pasa, con la posición en 0 a 1', () => {
    const { drops, fire } = setup();
    fire('pointermove', mouse(250, 100));
    expect(drops).toHaveLength(1);
    expect(drops[0]?.x).toBeCloseTo(0.25, 9);
    expect(drops[0]?.y).toBeCloseTo(0.2, 9);
  });

  it('respeta el intervalo mínimo entre gotas', () => {
    const { state, drops, fire } = setup();
    for (let step = 0; step < 50; step += 1) {
      state.time = step * 10;
      fire('pointermove', mouse(100 + step * 15, 100));
    }
    const elapsed = 49 * 10;
    expect(drops.length).toBeLessThanOrEqual(Math.floor(elapsed / inputLimits.cursorIntervalMs) + 1);
    expect(drops.length).toBeGreaterThan(1);
  });

  it('no suelta gotas si solo tiembla en el mismo lugar', () => {
    const { state, drops, fire } = setup();
    fire('pointermove', mouse(300, 200));
    for (let step = 1; step < 30; step += 1) {
      state.time = step * 100;
      fire('pointermove', mouse(300 + (step % 3), 200));
    }
    expect(drops).toHaveLength(1);
  });

  it('una pasada rápida da más intensidad que una lenta', () => {
    const slow = setup();
    slow.fire('pointermove', mouse(100, 100));
    slow.state.time = 1000;
    slow.fire('pointermove', mouse(200, 100));
    const fast = setup();
    fast.fire('pointermove', mouse(100, 100));
    fast.state.time = inputLimits.cursorIntervalMs + 40;
    fast.fire('pointermove', mouse(900, 100));
    expect(fast.drops[1]?.intensity).toBeGreaterThan(slow.drops[1]?.intensity ?? 1);
    expect(fast.drops[1]?.intensity).toBeLessThanOrEqual(1);
  });

  it('no hace nada si la escena no está activa o el cursor está sobre un control', () => {
    const inactive = setup({ active: false });
    inactive.fire('pointermove', mouse(100, 100));
    expect(inactive.drops).toHaveLength(0);
    const ignored = setup({ ignored: true });
    ignored.fire('pointermove', mouse(100, 100));
    expect(ignored.drops).toHaveLength(0);
  });
});

describe('tacto', () => {
  it('un toque deliberado crea una gota en el punto del toque', () => {
    const { state, drops, fire } = setup();
    fire('pointerdown', finger(500, 250));
    state.time = 90;
    fire('pointerup', finger(502, 251));
    expect(drops).toHaveLength(1);
    expect(drops[0]?.x).toBeCloseTo(0.5, 9);
    expect(drops[0]?.y).toBeCloseTo(0.5, 9);
    expect(drops[0]?.intensity).toBe(inputLimits.tapIntensity);
  });

  it('deslizar y soltar no crea gota, ni siquiera de regreso al punto de partida', () => {
    const { state, drops, fire } = setup();
    fire('pointerdown', finger(500, 250));
    state.time = 40;
    fire('pointermove', finger(500, 330));
    state.time = 120;
    fire('pointermove', finger(500, 250));
    fire('pointerup', finger(500, 250));
    expect(drops).toHaveLength(0);
  });

  it('el toque no cuenta como cursor: mover el dedo no deja gotas', () => {
    const { state, drops, fire } = setup();
    fire('pointerdown', finger(100, 100));
    for (let step = 1; step < 10; step += 1) {
      state.time = step * 300;
      fire('pointermove', finger(100 + step * 60, 100));
    }
    expect(drops).toHaveLength(0);
  });

  it('si el navegador toma el gesto para hacer scroll, no hay gota', () => {
    const { drops, fire } = setup();
    fire('pointerdown', finger(500, 250));
    fire('pointercancel', finger(500, 250));
    fire('pointerup', finger(500, 250));
    expect(drops).toHaveLength(0);
  });

  it('un scroll durante el toque o justo antes lo descarta', () => {
    const during = setup();
    during.fire('pointerdown', finger(500, 250));
    during.state.time = 50;
    during.fire('scroll');
    during.state.time = 80;
    during.fire('pointerup', finger(500, 250));
    expect(during.drops).toHaveLength(0);

    const inertia = setup();
    inertia.state.time = 1000;
    inertia.fire('scroll');
    inertia.state.time = 1000 + inputLimits.scrollSettleMs - 20;
    inertia.fire('pointerdown', finger(500, 250));
    inertia.state.time += 40;
    inertia.fire('pointerup', finger(500, 250));
    expect(inertia.drops).toHaveLength(0);

    const settled = setup();
    settled.state.time = 1000;
    settled.fire('scroll');
    settled.state.time = 1000 + inputLimits.scrollSettleMs + 50;
    settled.fire('pointerdown', finger(500, 250));
    settled.state.time += 40;
    settled.fire('pointerup', finger(500, 250));
    expect(settled.drops).toHaveLength(1);
  });

  it('una pulsación larga no es un toque', () => {
    const { state, drops, fire } = setup();
    fire('pointerdown', finger(500, 250));
    state.time = inputLimits.tapMaxMs + 100;
    fire('pointerup', finger(500, 250));
    expect(drops).toHaveLength(0);
  });

  it('dos dedos (pellizco) no crean gota', () => {
    const { drops, fire } = setup();
    fire('pointerdown', finger(400, 250, 1));
    fire('pointerdown', finger(600, 250, 2));
    fire('pointerup', finger(400, 250, 1));
    fire('pointerup', finger(600, 250, 2));
    expect(drops).toHaveLength(0);
  });

  it('un toque sobre un control o con la escena inactiva no crea gota', () => {
    const control = setup({ ignored: true });
    control.fire('pointerdown', finger(500, 250));
    control.fire('pointerup', finger(500, 250));
    expect(control.drops).toHaveLength(0);
    const inactive = setup({ active: false });
    inactive.fire('pointerdown', finger(500, 250));
    inactive.fire('pointerup', finger(500, 250));
    expect(inactive.drops).toHaveLength(0);
  });
});

describe('destroy', () => {
  it('retira todos sus oyentes', () => {
    const { input, handlers } = setup();
    input.destroy();
    expect([...handlers.values()].every((list) => list.length === 0)).toBe(true);
  });
});

describe('franja entre el stage y el lienzo', () => {
  const bounds: InputBounds = { left: 10, top: 20, width: 400, height: 700, paintedHeight: 844 };

  it('un toque bajo el borde del stage cae donde se tocó y no se pega a y = 1', () => {
    const { state, drops, fire } = setup({ bounds });
    for (const clientY of [740, 790, 840]) {
      state.time += 1000;
      fire('pointerdown', finger(210, clientY));
      state.time += 50;
      fire('pointerup', finger(210, clientY));
    }
    expect(drops.map((drop) => drop.y)).toEqual([(740 - 20) / 700, (790 - 20) / 700, (840 - 20) / 700]);
    expect(new Set(drops.map((drop) => drop.y)).size).toBe(3);
    expect(drops.every((drop) => drop.y > 1)).toBe(true);
  });

  it('el borde del stage sigue siendo 1 y el borde del lienzo es el tope', () => {
    const { state, drops, fire } = setup({ bounds });
    fire('pointerdown', finger(210, 720));
    state.time += 50;
    fire('pointerup', finger(210, 720));
    state.time += 1000;
    fire('pointerdown', finger(210, 5000));
    state.time += 50;
    fire('pointerup', finger(210, 5000));
    expect(drops[0]?.y).toBe(1);
    expect(drops[1]?.y).toBeCloseTo((844 - 0) / 700, 9);
  });

  it('por arriba y por los lados sigue acotado a 0 y 1', () => {
    const { drops, fire, state } = setup({ bounds });
    fire('pointerdown', finger(-50, -50));
    state.time += 50;
    fire('pointerup', finger(-50, -50));
    expect(drops[0]).toMatchObject({ x: 0, y: 0 });
    state.time += 1000;
    fire('pointerdown', finger(900, 100));
    state.time += 50;
    fire('pointerup', finger(900, 100));
    expect(drops[1]?.x).toBe(1);
  });

  it('sin alto pintado, o con uno menor al del stage, no pasa de 1', () => {
    const plain = setup({ bounds: { left: 0, top: 0, width: 400, height: 700 } });
    plain.fire('pointerdown', finger(100, 900));
    plain.state.time += 50;
    plain.fire('pointerup', finger(100, 900));
    expect(plain.drops[0]?.y).toBe(1);
    const short = setup({ bounds: { left: 0, top: 0, width: 400, height: 700, paintedHeight: 600 } });
    short.fire('pointerdown', finger(100, 900));
    short.state.time += 50;
    short.fire('pointerup', finger(100, 900));
    expect(short.drops[0]?.y).toBe(1);
  });
});
