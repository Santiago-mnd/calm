import { describe, expect, it } from 'vitest';
import { createContextGuard, type ContextGuardOptions } from '../../src/lib/scene/gl/context';
import { FakeEventTarget } from './support/fakes';

class FakeCanvas extends FakeEventTarget {
  prevented = 0;

  lose(): void {
    this.dispatch('webglcontextlost', {
      preventDefault: () => {
        this.prevented += 1;
      },
    });
  }

  restore(): void {
    this.dispatch('webglcontextrestored', { preventDefault: () => {} });
  }
}

class FakePainter {
  static created = 0;
  static destroyed = 0;
  readonly id: number;
  textures: number;
  destroyedFlag = false;

  constructor(textures: number) {
    this.id = ++FakePainter.created;
    this.textures = textures;
  }
}

interface Setup {
  readonly canvas: FakeCanvas;
  readonly calls: string[];
  readonly restored: FakePainter[];
  readonly painters: FakePainter[];
  readonly guard: ReturnType<typeof createContextGuard<FakePainter>>;
  readonly errors: unknown[];
  failNextCreate(): void;
  throwNextCreate(error: Error): void;
  onRestore(handler: (painter: FakePainter) => void): void;
  alive(): number;
}

function setup(
  options: { textures?: number; leakOnDestroy?: boolean; overrides?: Partial<ContextGuardOptions<FakePainter>> } = {},
): Setup {
  FakePainter.created = 0;
  FakePainter.destroyed = 0;
  const canvas = new FakeCanvas();
  const calls: string[] = [];
  const restored: FakePainter[] = [];
  const painters: FakePainter[] = [];
  let failNext = false;
  let throwNext: Error | null = null;
  let restoreHandler: ((painter: FakePainter) => void) | null = null;
  const errors: unknown[] = [];
  const guard = createContextGuard<FakePainter>({
    target: canvas,
    loop: {
      start: () => calls.push('loop:start'),
      stop: () => calls.push('loop:stop'),
    },
    createPainter: () => {
      if (throwNext) {
        const error = throwNext;
        throwNext = null;
        calls.push('create:throw');
        throw error;
      }
      if (failNext) {
        failNext = false;
        calls.push('create:null');
        return null;
      }
      const painter = new FakePainter(options.textures ?? 2);
      painters.push(painter);
      calls.push(`create:${painter.id}`);
      return painter;
    },
    destroyPainter: (painter) => {
      painter.destroyedFlag = true;
      FakePainter.destroyed += 1;
      if (!options.leakOnDestroy) painter.textures = 0;
      calls.push(`destroy:${painter.id}`);
    },
    restore: (painter) => {
      restored.push(painter);
      calls.push(`restore:${painter.id}`);
      restoreHandler?.(painter);
    },
    showPoster: () => calls.push('poster:show'),
    hidePoster: () => calls.push('poster:hide'),
    countTextures: (painter) => painter.textures,
    onLive: () => calls.push('hook:live'),
    onLost: () => calls.push('hook:lost'),
    onError: (error) => {
      errors.push(error);
      calls.push('hook:error');
    },
    ...options.overrides,
  });
  return {
    canvas,
    calls,
    restored,
    painters,
    guard,
    failNextCreate: () => {
      failNext = true;
    },
    throwNextCreate: (error) => {
      throwNext = error;
    },
    errors,
    onRestore: (handler) => {
      restoreHandler = handler;
    },
    alive: () => FakePainter.created - FakePainter.destroyed,
  };
}

describe('attach', () => {
  it('crea un painter, lo reconstruye con la misma ruta que la recuperación, quita el póster y arranca el bucle', () => {
    const { guard, calls, canvas } = setup();
    expect(guard.attach()).toBe(true);
    expect(calls).toEqual(['create:1', 'restore:1', 'poster:hide', 'loop:start', 'hook:live']);
    expect(guard.state()).toBe('live');
    expect(guard.painter()?.id).toBe(1);
    expect(canvas.listenerCount('webglcontextlost')).toBe(1);
    expect(canvas.listenerCount('webglcontextrestored')).toBe(1);
  });

  it('si no se puede crear el painter, falla y no deja escuchas ni bucle', () => {
    const { guard, calls, canvas, failNextCreate } = setup();
    failNextCreate();
    expect(guard.attach()).toBe(false);
    expect(guard.state()).toBe('failed');
    expect(guard.painter()).toBeNull();
    expect(canvas.listenerCount()).toBe(0);
    expect(calls).toEqual(['create:null']);
  });

  it('una segunda llamada no crea otro painter', () => {
    const { guard, painters } = setup();
    guard.attach();
    expect(guard.attach()).toBe(true);
    expect(painters).toHaveLength(1);
  });

  it('si la pérdida llega mientras se reconstruye por primera vez, queda en pérdida con la escucha viva y sin bucle', () => {
    const { guard, calls, canvas, onRestore, alive } = setup();
    onRestore(() => canvas.lose());
    expect(guard.attach()).toBe(true);
    expect(guard.state()).toBe('lost');
    expect(guard.painter()).toBeNull();
    expect(calls).not.toContain('loop:start');
    expect(calls).not.toContain('poster:hide');
    expect(calls).not.toContain('hook:live');
    expect(alive()).toBe(0);
    expect(canvas.listenerCount('webglcontextlost')).toBe(1);
    expect(canvas.listenerCount('webglcontextrestored')).toBe(1);
  });

  it('esa pérdida de arranque se recupera con el aviso de restauración', () => {
    const { guard, calls, canvas, onRestore, alive } = setup();
    onRestore(() => canvas.lose());
    guard.attach();
    onRestore(() => {});
    calls.length = 0;
    canvas.restore();
    expect(guard.state()).toBe('live');
    expect(guard.painter()).not.toBeNull();
    expect(alive()).toBe(1);
    expect(calls).toEqual(['create:2', 'restore:2', 'poster:hide', 'loop:start', 'hook:live']);
  });

  it('un attach que lanza no deja escuchas ni painter, y el error sale', () => {
    const { guard, canvas, alive, throwNextCreate } = setup();
    throwNextCreate(new Error('sin WebGL2'));
    expect(() => guard.attach()).toThrow('sin WebGL2');
    expect(guard.state()).toBe('failed');
    expect(guard.painter()).toBeNull();
    expect(canvas.listenerCount()).toBe(0);
    expect(alive()).toBe(0);
  });

  it('un restore que lanza durante el arranque tampoco deja escuchas ni painter', () => {
    const { guard, canvas, alive, onRestore } = setup();
    onRestore(() => {
      throw new Error('falla al dibujar');
    });
    expect(() => guard.attach()).toThrow('falla al dibujar');
    expect(guard.state()).toBe('failed');
    expect(canvas.listenerCount()).toBe(0);
    expect(alive()).toBe(0);
  });
});

describe('pérdida', () => {
  it('cancela el evento, muestra el póster, detiene el bucle y suelta el painter', () => {
    const { guard, calls, canvas } = setup();
    guard.attach();
    calls.length = 0;
    canvas.lose();
    expect(canvas.prevented).toBe(1);
    expect(calls).toEqual(['loop:stop', 'poster:show', 'destroy:1', 'hook:lost']);
    expect(guard.state()).toBe('lost');
    expect(guard.painter()).toBeNull();
  });

  it('pérdidas repetidas sin restauración cancelan cada evento pero hacen el trabajo una sola vez', () => {
    const { guard, calls, canvas } = setup();
    guard.attach();
    calls.length = 0;
    canvas.lose();
    canvas.lose();
    canvas.lose();
    expect(canvas.prevented).toBe(3);
    expect(calls).toEqual(['loop:stop', 'poster:show', 'destroy:1', 'hook:lost']);
    expect(guard.stats().losses).toBe(1);
  });

  it('una pérdida antes de adjuntar no hace nada, pero tampoco rompe', () => {
    const { guard } = setup();
    expect(guard.state()).toBe('idle');
    expect(guard.painter()).toBeNull();
  });
});

describe('restauración', () => {
  it('crea un painter nuevo, reconstruye, quita el póster y reanuda el bucle, en ese orden', () => {
    const { guard, calls, canvas } = setup();
    guard.attach();
    canvas.lose();
    calls.length = 0;
    canvas.restore();
    expect(calls).toEqual(['create:2', 'restore:2', 'poster:hide', 'loop:start', 'hook:live']);
    expect(guard.state()).toBe('live');
    expect(guard.painter()?.id).toBe(2);
  });

  it('un aviso de restauración sin pérdida previa se ignora', () => {
    const { guard, calls, canvas } = setup();
    guard.attach();
    calls.length = 0;
    canvas.restore();
    expect(calls).toEqual([]);
    expect(guard.painter()?.id).toBe(1);
  });

  it('tres pérdidas seguidas dejan un solo painter vivo y un solo bucle', () => {
    const { guard, calls, canvas, alive } = setup();
    guard.attach();
    for (let index = 0; index < 3; index += 1) {
      canvas.lose();
      canvas.restore();
    }
    expect(alive()).toBe(1);
    expect(guard.painter()?.id).toBe(4);
    const loopCalls = calls.filter((call) => call.startsWith('loop:'));
    expect(loopCalls).toEqual([
      'loop:start',
      'loop:stop',
      'loop:start',
      'loop:stop',
      'loop:start',
      'loop:stop',
      'loop:start',
    ]);
    expect(guard.stats()).toMatchObject({ state: 'live', losses: 3, restores: 3, failedRebuilds: 0 });
  });

  it('tres pérdidas y tres restauraciones disparadas de golpe también terminan con un solo bucle', () => {
    const { guard, calls, canvas, alive } = setup();
    guard.attach();
    canvas.lose();
    canvas.lose();
    canvas.lose();
    canvas.restore();
    canvas.restore();
    canvas.restore();
    expect(alive()).toBe(1);
    const starts = calls.filter((call) => call === 'loop:start').length;
    const stops = calls.filter((call) => call === 'loop:stop').length;
    expect(starts - stops).toBe(1);
    expect(guard.stats().restores).toBe(1);
  });

  it('el painter nuevo se ve desde restore, para que el anfitrión dibuje con el estado de la pintura', () => {
    const { guard, canvas, onRestore } = setup();
    const seen: Array<number | undefined> = [];
    onRestore(() => seen.push(guard.painter()?.id));
    guard.attach();
    canvas.lose();
    canvas.restore();
    expect(seen).toEqual([1, 2]);
  });

  it('si no se puede crear el painter, el póster se queda y se cuenta el fallo; otra restauración reintenta', () => {
    const { guard, calls, canvas, failNextCreate } = setup();
    guard.attach();
    canvas.lose();
    calls.length = 0;
    failNextCreate();
    canvas.restore();
    expect(guard.state()).toBe('lost');
    expect(calls).toEqual(['create:null', 'hook:error']);
    expect(guard.stats().failedRebuilds).toBe(1);
    expect(guard.stats().lastError).toBe('no se pudo crear el painter');
    canvas.restore();
    expect(guard.state()).toBe('live');
    expect(calls.slice(2)).toEqual(['create:2', 'restore:2', 'poster:hide', 'loop:start', 'hook:live']);
  });

  it('una pérdida que llega mientras se reconstruye suelta el painter nuevo y no arranca el bucle', () => {
    const { guard, calls, canvas, onRestore, alive } = setup();
    guard.attach();
    canvas.lose();
    calls.length = 0;
    onRestore(() => canvas.lose());
    canvas.restore();
    expect(guard.state()).toBe('lost');
    expect(guard.painter()).toBeNull();
    expect(calls).not.toContain('loop:start');
    expect(calls).not.toContain('poster:hide');
    expect(alive()).toBe(0);
    expect(guard.stats().failedRebuilds).toBe(0);
    onRestore(() => {});
    canvas.restore();
    expect(guard.state()).toBe('live');
    expect(alive()).toBe(1);
  });

  it('si reconstruir lanza un error, el guard lo maneja: queda en pérdida con el póster, el painter soltado y la causa anotada', () => {
    const { guard, calls, canvas, onRestore, alive, errors } = setup();
    guard.attach();
    canvas.lose();
    calls.length = 0;
    onRestore(() => {
      throw new Error('falla al dibujar');
    });
    expect(() => canvas.restore()).not.toThrow();
    expect(guard.state()).toBe('lost');
    expect(guard.painter()).toBeNull();
    expect(alive()).toBe(0);
    expect(calls).not.toContain('poster:hide');
    expect(calls).not.toContain('loop:start');
    expect(guard.stats()).toMatchObject({ failedRebuilds: 1, lastError: 'falla al dibujar' });
    expect(errors).toHaveLength(1);
    expect(canvas.listenerCount('webglcontextrestored')).toBe(1);
    onRestore(() => {});
    canvas.restore();
    expect(guard.state()).toBe('live');
    expect(alive()).toBe(1);
  });

  it('si crear el painter lanza al restaurar, pasa lo mismo y otra restauración reintenta', () => {
    const { guard, calls, canvas, alive, errors, throwNextCreate } = setup();
    guard.attach();
    canvas.lose();
    calls.length = 0;
    throwNextCreate(new Error('contexto sin recursos'));
    expect(() => canvas.restore()).not.toThrow();
    expect(guard.state()).toBe('lost');
    expect(calls).toEqual(['create:throw', 'hook:error']);
    expect(guard.stats()).toMatchObject({ failedRebuilds: 1, lastError: 'contexto sin recursos' });
    expect(errors).toEqual([new Error('contexto sin recursos')]);
    expect(alive()).toBe(0);
    canvas.restore();
    expect(guard.state()).toBe('live');
    expect(alive()).toBe(1);
  });

  it('un onError que falla no rompe la recuperación', () => {
    const { guard, canvas, throwNextCreate } = setup({
      overrides: {
        onError: () => {
          throw new Error('el registro falló');
        },
      },
    });
    guard.attach();
    canvas.lose();
    throwNextCreate(new Error('contexto sin recursos'));
    expect(() => canvas.restore()).not.toThrow();
    expect(guard.stats().lastError).toBe('contexto sin recursos');
    canvas.restore();
    expect(guard.state()).toBe('live');
  });
});

describe('avisos de ciclo de vida', () => {
  it('onLive llega con el bucle ya arrancado y onLost, con el póster ya mostrado', () => {
    const { guard, calls, canvas } = setup();
    guard.attach();
    canvas.lose();
    canvas.restore();
    const hooks = calls.filter((call) => call.startsWith('hook:') || call.startsWith('loop:') || call.startsWith('poster:'));
    expect(hooks).toEqual([
      'poster:hide',
      'loop:start',
      'hook:live',
      'loop:stop',
      'poster:show',
      'hook:lost',
      'poster:hide',
      'loop:start',
      'hook:live',
    ]);
  });

  it('desde onLive y onLost el estado del guard ya es el definitivo', () => {
    const seen: string[] = [];
    let guard: ReturnType<typeof setup>['guard'] | null = null;
    const made = setup({
      overrides: {
        onLive: () => seen.push(`live:${guard?.state()}:${guard?.painter() ? 'painter' : 'sin painter'}`),
        onLost: () => seen.push(`lost:${guard?.state()}:${guard?.painter() ? 'painter' : 'sin painter'}`),
      },
    });
    guard = made.guard;
    made.guard.attach();
    made.canvas.lose();
    made.canvas.restore();
    expect(seen).toEqual(['live:live:painter', 'lost:lost:sin painter', 'live:live:painter']);
  });

  it('un aviso que lanza queda anotado y no rompe el guard', () => {
    const { guard, canvas } = setup({
      overrides: {
        onLive: () => {
          throw new Error('aviso roto');
        },
      },
    });
    expect(guard.attach()).toBe(true);
    expect(guard.state()).toBe('live');
    expect(guard.stats().lastError).toBe('aviso roto');
    canvas.lose();
    canvas.restore();
    expect(guard.state()).toBe('live');
  });

  it('destroy no avisa de nada', () => {
    const { guard, calls } = setup();
    guard.attach();
    calls.length = 0;
    guard.destroy();
    expect(calls).not.toContain('hook:lost');
    expect(calls).not.toContain('hook:live');
  });
});

describe('texturas vivas (O4)', () => {
  it('cuenta las del painter actual', () => {
    const { guard } = setup({ textures: 3 });
    guard.attach();
    expect(guard.liveTextures()).toBe(3);
    expect(guard.stats().liveTextures).toBe(3);
  });

  it('diez pérdidas y restauraciones seguidas no hacen crecer la cuenta', () => {
    const { guard, canvas } = setup({ textures: 3 });
    guard.attach();
    const before = guard.liveTextures();
    for (let index = 0; index < 10; index += 1) {
      canvas.lose();
      expect(guard.liveTextures()).toBe(0);
      canvas.restore();
    }
    expect(guard.liveTextures()).toBe(before);
    expect(guard.stats().retainedTextures).toBe(0);
  });

  it('si un painter soltado se deja texturas, la cuenta crece y lo delata', () => {
    const { guard, canvas } = setup({ textures: 3, leakOnDestroy: true });
    guard.attach();
    const before = guard.liveTextures();
    for (let index = 0; index < 10; index += 1) {
      canvas.lose();
      canvas.restore();
    }
    expect(guard.liveTextures()).toBe(before + 30);
    expect(guard.stats().retainedTextures).toBe(30);
  });

  it('un error al destruir se cuenta y no impide la recuperación', () => {
    const { guard, canvas } = setup({
      overrides: {
        destroyPainter: () => {
          throw new Error('contexto perdido');
        },
      },
    });
    guard.attach();
    canvas.lose();
    canvas.restore();
    expect(guard.state()).toBe('live');
    expect(guard.stats().destroyErrors).toBe(1);
  });

  it('un contador que falla cuenta como cero', () => {
    const { guard } = setup({
      overrides: {
        countTextures: () => {
          throw new Error('sin contexto');
        },
      },
    });
    guard.attach();
    expect(guard.liveTextures()).toBe(0);
  });
});

describe('destroy', () => {
  it('quita las escuchas, detiene el bucle y suelta el painter', () => {
    const { guard, calls, canvas, alive } = setup();
    guard.attach();
    calls.length = 0;
    guard.destroy();
    expect(calls).toEqual(['loop:stop', 'destroy:1']);
    expect(canvas.listenerCount()).toBe(0);
    expect(alive()).toBe(0);
    expect(guard.state()).toBe('idle');
    canvas.lose();
    canvas.restore();
    expect(guard.painter()).toBeNull();
    expect(calls).toEqual(['loop:stop', 'destroy:1']);
  });

  it('después de una pérdida no detiene dos veces un bucle ya detenido', () => {
    const { guard, calls, canvas } = setup();
    guard.attach();
    canvas.lose();
    calls.length = 0;
    guard.destroy();
    expect(calls).toEqual([]);
  });
});
