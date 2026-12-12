import { describe, expect, it } from 'vitest';
import { createLoop, type FrameScheduler } from '../../src/lib/scene/loop';

function fakeScheduler() {
  let next = 1;
  const pending = new Map<number, (timeMs: number) => void>();
  let requested = 0;
  const scheduler: FrameScheduler = {
    request(callback) {
      const handle = next;
      next += 1;
      requested += 1;
      pending.set(handle, callback);
      return handle;
    },
    cancel(handle) {
      pending.delete(handle);
    },
  };
  return {
    scheduler,
    get pending() {
      return pending.size;
    },
    get requested() {
      return requested;
    },
    tick(timeMs: number) {
      const callbacks = [...pending.values()];
      pending.clear();
      callbacks.forEach((callback) => callback(timeMs));
    },
  };
}

describe('createLoop', () => {
  it('pide un solo cuadro por vez sin importar cuántas veces se invalide', () => {
    const fake = fakeScheduler();
    const frames: number[] = [];
    const loop = createLoop((time) => frames.push(time), { isActive: () => true }, fake.scheduler);
    loop.start();
    loop.invalidate();
    loop.invalidate();
    expect(fake.pending).toBe(1);
    fake.tick(16);
    expect(frames).toEqual([16]);
    expect(fake.pending).toBe(0);
  });

  it('en reposo no pide cuadros: solo sigue si el dibujo vuelve a invalidar', () => {
    const fake = fakeScheduler();
    let remaining = 3;
    const loop = createLoop(
      () => {
        remaining -= 1;
        if (remaining > 0) loop.invalidate();
      },
      { isActive: () => true },
      fake.scheduler,
    );
    loop.start();
    for (let time = 16; time <= 160; time += 16) fake.tick(time);
    expect(remaining).toBe(0);
    expect(fake.requested).toBe(3);
    expect(fake.pending).toBe(0);
  });

  it('no pide cuadros mientras isActive sea falso y los retoma al invalidar', () => {
    const fake = fakeScheduler();
    let active = false;
    let drawn = 0;
    const loop = createLoop(() => (drawn += 1), { isActive: () => active }, fake.scheduler);
    loop.start();
    loop.invalidate();
    expect(fake.requested).toBe(0);
    active = true;
    loop.invalidate();
    expect(fake.requested).toBe(1);
    fake.tick(16);
    expect(drawn).toBe(1);
  });

  it('si deja de estar activo entre el pedido y el cuadro, no dibuja ni vuelve a pedir', () => {
    const fake = fakeScheduler();
    let active = true;
    let drawn = 0;
    const loop = createLoop(
      () => {
        drawn += 1;
        loop.invalidate();
      },
      { isActive: () => active },
      fake.scheduler,
    );
    loop.start();
    active = false;
    fake.tick(16);
    expect(drawn).toBe(0);
    expect(fake.pending).toBe(0);
  });

  it('stop cancela el cuadro pendiente y start lo reanuda', () => {
    const fake = fakeScheduler();
    let drawn = 0;
    const loop = createLoop(() => (drawn += 1), { isActive: () => true }, fake.scheduler);
    loop.start();
    loop.stop();
    expect(fake.pending).toBe(0);
    loop.invalidate();
    expect(fake.pending).toBe(0);
    loop.start();
    fake.tick(16);
    expect(drawn).toBe(1);
  });

  it('destroy deja el bucle inerte para siempre', () => {
    const fake = fakeScheduler();
    const loop = createLoop(() => undefined, { isActive: () => true }, fake.scheduler);
    loop.start();
    loop.destroy();
    loop.start();
    loop.invalidate();
    expect(fake.pending).toBe(0);
  });
});
