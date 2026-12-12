import { afterEach, describe, expect, it, vi } from 'vitest';
import { dropEarlyIntent, releasePrimedContext, takeEarlyIntent, takePrimedContext } from '../../src/lib/audio/context';
import { createPrefs } from '../../src/lib/prefs';
import { bindEarlySound } from '../../src/lib/scene/boot';
import { bindControls, type SoundAudio } from '../../src/lib/scene/controls';
import { FakeAudioContext, settle } from './audio/fake-audio';
import { FakeElement } from './support/fake-dom';
import { FakeSound } from './support/fake-sound';

function stubWebAudio(): FakeAudioContext[] {
  const fakes: FakeAudioContext[] = [];
  vi.stubGlobal('AudioContext', function Constructor(): FakeAudioContext {
    const fake = new FakeAudioContext();
    fakes.push(fake);
    return fake;
  });
  return fakes;
}

function stubPage(): { sound: FakeElement; pause: FakeElement } {
  const sound = new FakeElement('button');
  sound.setAttribute('aria-pressed', 'false');
  const pause = new FakeElement('button');
  pause.setAttribute('aria-pressed', 'false');
  const found: Record<string, FakeElement> = { '[data-control="sound"]': sound, '[data-control="pause"]': pause };
  vi.stubGlobal('document', { querySelector: (selector: string) => found[selector] ?? null });
  return { sound, pause };
}

const quietMedia = () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined });

afterEach(() => {
  dropEarlyIntent();
  releasePrimedContext();
  vi.unstubAllGlobals();
});

describe('clic de Sonido antes de que cargue la escena', () => {
  it('crea el contexto y lo reanuda dentro del clic, y marca presionado y cargando', () => {
    const fakes = stubWebAudio();
    const button = new FakeElement('button');
    bindEarlySound(button);
    expect(fakes).toHaveLength(0);
    button.click();
    expect(fakes).toHaveLength(1);
    expect(fakes[0]?.resumeCalls).toBe(1);
    expect(fakes[0]?.sources).toHaveLength(1);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.getAttribute('aria-busy')).toBe('true');
  });

  it('un segundo clic apaga: cierra el contexto y quita presionado y cargando', async () => {
    const fakes = stubWebAudio();
    const button = new FakeElement('button');
    bindEarlySound(button);
    button.click();
    button.click();
    await settle();
    expect(fakes).toHaveLength(1);
    expect(fakes[0]?.closeCalls).toBe(1);
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.getAttribute('aria-busy')).toBeNull();
    expect(takeEarlyIntent()).toBe(false);
    expect(takePrimedContext()).toBeNull();
  });

  it('un tercer clic vuelve a encender con un contexto nuevo', () => {
    const fakes = stubWebAudio();
    const button = new FakeElement('button');
    bindEarlySound(button);
    button.click();
    button.click();
    button.click();
    expect(fakes).toHaveLength(2);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(takeEarlyIntent()).toBe(true);
  });

  it('al quitar el enlace los clics ya no cuentan', () => {
    const fakes = stubWebAudio();
    const button = new FakeElement('button');
    const unbind = bindEarlySound(button);
    unbind();
    button.click();
    expect(fakes).toHaveLength(0);
    expect(button.getAttribute('aria-pressed')).toBeNull();
    expect(takeEarlyIntent()).toBe(false);
  });

  it('sin Web Audio el clic no lanza y la intención se conserva para el aviso al montar', () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
    const button = new FakeElement('button');
    bindEarlySound(button);
    expect(() => button.click()).not.toThrow();
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(takeEarlyIntent()).toBe(true);
  });

  it('soltar la intención cierra el contexto y no deja nada para el montaje', async () => {
    const fakes = stubWebAudio();
    const button = new FakeElement('button');
    bindEarlySound(button);
    button.click();
    dropEarlyIntent();
    await settle();
    expect(fakes[0]?.closeCalls).toBe(1);
    expect(takeEarlyIntent()).toBe(false);
  });
});

describe('montaje de los controles con un clic anticipado', () => {
  function mountControls(load: () => Promise<SoundAudio>): { loads: () => number; onAudio: () => number } {
    let loads = 0;
    let onAudio = 0;
    bindControls(
      createPrefs({ matchMedia: quietMedia }),
      () => {
        loads += 1;
        return load();
      },
      () => {
        onAudio += 1;
      },
    );
    return { loads: () => loads, onAudio: () => onAudio };
  }

  it('el clic hecho antes enciende el sonido al montar, con el mismo contexto y sin crear otro', async () => {
    const fakes = stubWebAudio();
    const { sound } = stubPage();
    const unbind = bindEarlySound(sound);
    sound.click();
    expect(fakes).toHaveLength(1);
    unbind();
    const audio = new FakeSound();
    const mounted = mountControls(() => Promise.resolve(audio));
    expect(mounted.loads()).toBe(1);
    expect(sound.getAttribute('aria-pressed')).toBe('true');
    expect(sound.getAttribute('aria-busy')).toBe('true');
    await settle();
    expect(audio.toggles).toBe(1);
    expect(mounted.onAudio()).toBe(1);
    expect(fakes).toHaveLength(1);
    expect(takeEarlyIntent()).toBe(false);
  });

  it('la intención se entrega una sola vez', async () => {
    stubWebAudio();
    const { sound } = stubPage();
    const unbind = bindEarlySound(sound);
    sound.click();
    unbind();
    const audio = new FakeSound();
    const mounted = mountControls(() => Promise.resolve(audio));
    await settle();
    expect(mounted.loads()).toBe(1);
    expect(audio.toggles).toBe(1);
    sound.click();
    expect(audio.toggles).toBe(2);
    expect(mounted.loads()).toBe(1);
  });

  it('sin clic anticipado, montar no carga el audio ni crea un contexto', async () => {
    const fakes = stubWebAudio();
    const { sound } = stubPage();
    const audio = new FakeSound();
    const mounted = mountControls(() => Promise.resolve(audio));
    await settle();
    expect(mounted.loads()).toBe(0);
    expect(fakes).toHaveLength(0);
    expect(sound.getAttribute('aria-pressed')).toBe('false');
  });

  it('dos clics anticipados dejan el sonido apagado al montar', async () => {
    const fakes = stubWebAudio();
    const { sound } = stubPage();
    const unbind = bindEarlySound(sound);
    sound.click();
    sound.click();
    unbind();
    const audio = new FakeSound();
    const mounted = mountControls(() => Promise.resolve(audio));
    await settle();
    expect(mounted.loads()).toBe(0);
    expect(audio.toggles).toBe(0);
    expect(fakes[0]?.closeCalls).toBe(1);
    expect(sound.getAttribute('aria-pressed')).toBe('false');
  });

  it('si el módulo de audio no carga, al montar suelta el contexto y deja «Sonido» sin presionar', async () => {
    const fakes = stubWebAudio();
    const { sound } = stubPage();
    const unbind = bindEarlySound(sound);
    sound.click();
    unbind();
    mountControls(() => Promise.reject(new Error('sin red')));
    await settle();
    expect(fakes[0]?.closeCalls).toBe(1);
    expect(sound.getAttribute('aria-pressed')).toBe('false');
    expect(sound.getAttribute('aria-busy')).toBeNull();
  });
});
