import { describe, expect, it } from 'vitest';
import {
  ambientShouldPlay,
  canSpawnAutonomousDrop,
  canSpawnUserDrop,
  createPrefs,
  dropShouldSound,
  dropStyle,
  isMotionFrozen,
  reducedMotionQuery,
  type PrefsState,
} from '../../src/lib/prefs';
import { FakeMediaQuery } from './support/fakes';

function setup(reduced = false) {
  const media = new FakeMediaQuery(reduced);
  const queries: string[] = [];
  const prefs = createPrefs({
    matchMedia: (query) => {
      queries.push(query);
      return media;
    },
  });
  return { media, prefs, queries };
}

function state(overrides: Partial<PrefsState> = {}): PrefsState {
  return { reducedMotion: false, paused: false, soundOn: false, ...overrides };
}

describe('createPrefs', () => {
  it('arranca sin pausa, con el sonido apagado y con la preferencia del sistema', () => {
    const { prefs, queries } = setup(true);
    expect(prefs.getState()).toEqual({ reducedMotion: true, paused: false, soundOn: false });
    expect(queries).toEqual([reducedMotionQuery]);
  });

  it('sin matchMedia asume movimiento normal', () => {
    const prefs = createPrefs();
    expect(prefs.getState().reducedMotion).toBe(false);
  });

  it('aplica en vivo un cambio de la preferencia de movimiento y avisa con el estado anterior', () => {
    const { media, prefs } = setup(false);
    const seen: Array<[PrefsState, PrefsState]> = [];
    prefs.subscribe((next, previous) => seen.push([next, previous]));
    media.change(true);
    expect(prefs.getState().reducedMotion).toBe(true);
    expect(seen).toHaveLength(1);
    expect(seen[0]?.[0].reducedMotion).toBe(true);
    expect(seen[0]?.[1].reducedMotion).toBe(false);
    media.change(false);
    expect(prefs.getState().reducedMotion).toBe(false);
  });

  it('guarda pausa y sonido, y no avisa si el valor no cambia', () => {
    const { prefs } = setup();
    let calls = 0;
    prefs.subscribe(() => {
      calls += 1;
    });
    prefs.setPaused(true);
    prefs.setPaused(true);
    prefs.setSoundOn(true);
    prefs.setSoundOn(true);
    expect(prefs.getState()).toEqual({ reducedMotion: false, paused: true, soundOn: true });
    expect(calls).toBe(2);
  });

  it('entrega un estado nuevo en cada cambio y deja el anterior intacto', () => {
    const { prefs } = setup();
    const before = prefs.getState();
    prefs.setPaused(true);
    expect(before.paused).toBe(false);
    expect(prefs.getState()).not.toBe(before);
  });

  it('deja de avisar a quien se da de baja, aunque lo haga durante el aviso', () => {
    const { prefs } = setup();
    const calls: string[] = [];
    const stopFirst = prefs.subscribe(() => {
      calls.push('first');
      stopFirst();
    });
    prefs.subscribe(() => calls.push('second'));
    prefs.setPaused(true);
    prefs.setPaused(false);
    expect(calls).toEqual(['first', 'second', 'second']);
  });

  it('al destruir suelta la escucha del sistema y a los suscriptores', () => {
    const { media, prefs } = setup();
    let calls = 0;
    prefs.subscribe(() => {
      calls += 1;
    });
    expect(media.listenerCount('change')).toBe(1);
    prefs.destroy();
    expect(media.listenerCount('change')).toBe(0);
    media.change(true);
    prefs.setPaused(true);
    expect(calls).toBe(0);
  });
});

describe('reglas de pausa y movimiento reducido', () => {
  it('en pausa no caen gotas, ni autónomas ni de la persona, y no suenan', () => {
    const paused = state({ paused: true, soundOn: true });
    expect(canSpawnAutonomousDrop(paused)).toBe(false);
    expect(canSpawnUserDrop(paused)).toBe(false);
    expect(dropStyle(paused)).toBe('none');
    expect(dropShouldSound(paused)).toBe(false);
  });

  it('en pausa el ambiente sigue si el sonido está encendido', () => {
    expect(ambientShouldPlay(state({ paused: true, soundOn: true }))).toBe(true);
    expect(ambientShouldPlay(state({ paused: true, soundOn: false }))).toBe(false);
  });

  it('con movimiento reducido no hay gotas autónomas, pero un toque deja el anillo fijo y suena', () => {
    const reduced = state({ reducedMotion: true, soundOn: true });
    expect(canSpawnAutonomousDrop(reduced)).toBe(false);
    expect(canSpawnUserDrop(reduced)).toBe(true);
    expect(dropStyle(reduced)).toBe('fixed');
    expect(dropShouldSound(reduced)).toBe(true);
  });

  it('con movimiento reducido el ambiente sigue si el sonido está encendido', () => {
    expect(ambientShouldPlay(state({ reducedMotion: true, soundOn: true }))).toBe(true);
  });

  it('con movimiento normal las gotas caen solas y el anillo se expande', () => {
    const normal = state({ soundOn: true });
    expect(canSpawnAutonomousDrop(normal)).toBe(true);
    expect(canSpawnUserDrop(normal)).toBe(true);
    expect(dropStyle(normal)).toBe('expanding');
    expect(dropShouldSound(normal)).toBe(true);
  });

  it('con el sonido apagado ninguna gota suena ni hay ambiente', () => {
    for (const reducedMotion of [false, true]) {
      const silent = state({ reducedMotion, soundOn: false });
      expect(dropShouldSound(silent)).toBe(false);
      expect(ambientShouldPlay(silent)).toBe(false);
    }
  });

  it('los cuadros continuos se cierran con pausa o con movimiento reducido', () => {
    expect(isMotionFrozen(state())).toBe(false);
    expect(isMotionFrozen(state({ paused: true }))).toBe(true);
    expect(isMotionFrozen(state({ reducedMotion: true }))).toBe(true);
    expect(isMotionFrozen(state({ paused: true, reducedMotion: true }))).toBe(true);
  });

  it('cubre las ocho combinaciones sin que las reglas se contradigan', () => {
    for (const reducedMotion of [false, true]) {
      for (const paused of [false, true]) {
        for (const soundOn of [false, true]) {
          const combo = state({ reducedMotion, paused, soundOn });
          if (canSpawnAutonomousDrop(combo)) expect(canSpawnUserDrop(combo)).toBe(true);
          if (dropShouldSound(combo)) expect(canSpawnUserDrop(combo)).toBe(true);
          expect(dropStyle(combo) === 'none').toBe(!canSpawnUserDrop(combo));
        }
      }
    }
  });
});
