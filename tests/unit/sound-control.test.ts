import { describe, expect, it } from 'vitest';
import { createSoundControl, type SoundAudio, type SoundView } from '../../src/lib/scene/controls';
import { FakeSound } from './support/fake-sound';

function setup(load: () => Promise<SoundAudio>) {
  const view = { pressed: false, busy: false, unavailable: false };
  const calls = { loads: 0, onAudio: 0, soundOn: [] as boolean[] };
  const soundView: SoundView = {
    setPressed: (value) => (view.pressed = value),
    setBusy: (value) => (view.busy = value),
    showUnavailable: (value) => (view.unavailable = value),
  };
  const control = createSoundControl({
    view: soundView,
    prefs: { setSoundOn: (value) => calls.soundOn.push(value) },
    loadAudio: () => {
      calls.loads += 1;
      return load();
    },
    onAudio: () => (calls.onAudio += 1),
  });
  return { view, calls, control };
}

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('control de sonido', () => {
  it('carga el audio una sola vez, con la intención o con el primer clic', async () => {
    const audio = new FakeSound();
    const { control, calls } = setup(() => Promise.resolve(audio));
    control.intent();
    control.intent();
    control.click();
    await flush();
    expect(calls.loads).toBe(1);
    expect(calls.onAudio).toBe(1);
    expect(audio.toggles).toBe(1);
    control.click();
    expect(audio.toggles).toBe(2);
    expect(calls.loads).toBe(1);
  });

  it('con el audio ya cargado, el clic llama a toggle de forma síncrona', async () => {
    const audio = new FakeSound();
    const { control } = setup(() => Promise.resolve(audio));
    control.intent();
    await flush();
    control.click();
    expect(audio.toggles).toBe(1);
  });

  it('refleja el estado en aria-pressed, aria-busy y las preferencias', async () => {
    const audio = new FakeSound();
    const { control, view, calls } = setup(() => Promise.resolve(audio));
    control.click();
    await flush();
    audio.set({ state: 'loading' });
    expect(view).toMatchObject({ pressed: true, busy: true, unavailable: false });
    audio.set({ state: 'on' });
    expect(view).toMatchObject({ pressed: true, busy: false });
    audio.set({ state: 'interrupted' });
    expect(view.pressed).toBe(true);
    audio.set({ state: 'off' });
    expect(view).toMatchObject({ pressed: false, busy: false });
    expect(calls.soundOn).toEqual([true, true, true, false]);
  });

  it('si el audio no está disponible, lo dice hasta el siguiente clic', async () => {
    const audio = new FakeSound();
    const { control, view } = setup(() => Promise.resolve(audio));
    control.click();
    await flush();
    audio.set({ state: 'loading' });
    audio.set({ state: 'off', failure: 'unavailable' });
    expect(view.unavailable).toBe(true);
    expect(view.pressed).toBe(false);
    control.click();
    expect(view.unavailable).toBe(false);
  });

  it('desde el clic marca «cargando» y presionado, aunque el módulo siga en camino', async () => {
    const audio = new FakeSound();
    let arrive: (audio: SoundAudio) => void = () => undefined;
    const { control, view } = setup(() => new Promise<SoundAudio>((resolve) => (arrive = resolve)));
    control.click();
    expect(view).toMatchObject({ pressed: true, busy: true, unavailable: false });
    arrive(audio);
    await flush();
    expect(audio.toggles).toBe(1);
    expect(view).toMatchObject({ pressed: true, busy: true });
  });

  it('si el módulo no carga, quita «cargando» y presionado y lo dice', async () => {
    const { control, view } = setup(() => Promise.reject(new Error('sin red')));
    control.click();
    expect(view).toMatchObject({ pressed: true, busy: true });
    await flush();
    expect(view).toMatchObject({ pressed: false, busy: false, unavailable: true });
  });

  it('con el audio ya cargado, el clic no marca «cargando» por su cuenta', async () => {
    const audio = new FakeSound();
    const { control, view } = setup(() => Promise.resolve(audio));
    control.intent();
    await flush();
    control.click();
    expect(view).toMatchObject({ pressed: false, busy: false });
  });

  it('si el módulo no carga, lo dice y deja reintentar', async () => {
    const audio = new FakeSound();
    let attempts = 0;
    const { control, view, calls } = setup(() => {
      attempts += 1;
      return attempts === 1 ? Promise.reject(new Error('sin red')) : Promise.resolve(audio);
    });
    control.click();
    await flush();
    expect(view.unavailable).toBe(true);
    control.click();
    await flush();
    expect(view.unavailable).toBe(false);
    expect(calls.loads).toBe(2);
    expect(audio.toggles).toBe(1);
  });
});
