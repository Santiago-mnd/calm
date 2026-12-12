import { describe, expect, it } from 'vitest';
import { createPicker, type AmbientKind, type PickerTexts, type PickerView } from '../../src/lib/scene/ambient-picker';
import { FakeSound } from './support/fake-sound';

const texts: PickerTexts = {
  downloading: 'Descargando',
  failed: 'No se pudo descargar',
  announceFirstOpen: 'primera vez',
  announceDownloading: 'descargando grabación',
  announcePlayingProcedural: 'suena generado',
  announcePlayingRecording: 'suena grabado',
  announceFailed: 'falló',
};

class FakeView implements PickerView {
  blockVisible = false;
  panelOpen = false;
  selected: AmbientKind = 'procedural';
  statuses: Record<AmbientKind, string> = { procedural: '', recording: '' };
  announcements: string[] = [];
  focusInside = false;
  toggleFocused = 0;
  inside = new Set<unknown>();

  setBlockVisible(visible: boolean): void {
    this.blockVisible = visible;
  }
  setPanelOpen(open: boolean): void {
    this.panelOpen = open;
  }
  setSelected(kind: AmbientKind): void {
    this.selected = kind;
  }
  setStatus(kind: AmbientKind, text: string): void {
    this.statuses[kind] = text;
  }
  announce(text: string): void {
    this.announcements.push(text);
  }
  focusToggle(): void {
    this.toggleFocused += 1;
    this.focusInside = true;
  }
  focusIsInside(): boolean {
    return this.focusInside;
  }
  contains(target: EventTarget | null): boolean {
    return this.inside.has(target);
  }
}

function setup() {
  const audio = new FakeSound();
  const view = new FakeView();
  let soundFocused = 0;
  const picker = createPicker({ audio, view, texts, focusSound: () => (soundFocused += 1) });
  return { audio, view, picker, soundFocused: () => soundFocused };
}

describe('selector de ambiente', () => {
  it('con el sonido apagado el bloque está oculto y sin avisos', () => {
    const { view } = setup();
    expect(view.blockVisible).toBe(false);
    expect(view.panelOpen).toBe(false);
    expect(view.announcements).toEqual([]);
  });

  it('la primera vez que se enciende el sonido el panel se abre solo y avisa, sin mover el foco', () => {
    const { audio, view, soundFocused } = setup();
    audio.set({ state: 'loading' });
    expect(view.blockVisible).toBe(true);
    expect(view.panelOpen).toBe(true);
    expect(view.announcements).toEqual([texts.announceFirstOpen]);
    expect(view.toggleFocused).toBe(0);
    expect(soundFocused()).toBe(0);
  });

  it('después de la primera vez el panel arranca cerrado', () => {
    const { audio, view, picker } = setup();
    audio.set({ state: 'loading' });
    audio.set({ state: 'on' });
    picker.toggle();
    expect(view.panelOpen).toBe(false);
    audio.set({ state: 'off' });
    expect(view.blockVisible).toBe(false);
    expect(view.panelOpen).toBe(false);
    audio.set({ state: 'loading' });
    expect(view.blockVisible).toBe(true);
    expect(view.panelOpen).toBe(false);
    expect(view.announcements).toEqual([texts.announceFirstOpen]);
  });

  it('si el primer intento falla, la apertura de la primera vez se conserva', () => {
    const { audio, view } = setup();
    audio.set({ state: 'loading' });
    audio.set({ state: 'off', failure: 'unavailable' });
    expect(view.blockVisible).toBe(false);
    audio.set({ state: 'loading', failure: null });
    expect(view.panelOpen).toBe(true);
    expect(view.announcements).toEqual([texts.announceFirstOpen, texts.announceFirstOpen]);
  });

  it('el botón abre y cierra el panel, y no hace nada con el bloque oculto', () => {
    const { audio, view, picker } = setup();
    picker.toggle();
    expect(view.panelOpen).toBe(false);
    audio.set({ state: 'on' });
    expect(view.panelOpen).toBe(true);
    picker.toggle();
    expect(view.panelOpen).toBe(false);
    picker.toggle();
    expect(picker.isOpen()).toBe(true);
  });

  it('Escape cierra y devuelve el foco al botón solo si estaba dentro', () => {
    const { audio, view, picker } = setup();
    audio.set({ state: 'on' });
    picker.escape();
    expect(view.panelOpen).toBe(false);
    expect(view.toggleFocused).toBe(0);
    picker.toggle();
    view.focusInside = true;
    picker.escape();
    expect(view.panelOpen).toBe(false);
    expect(view.toggleFocused).toBe(1);
  });

  it('un toque fuera cierra el panel y un toque dentro lo deja abierto', () => {
    const { audio, view, picker } = setup();
    const inside = {};
    const outside = {};
    view.inside.add(inside);
    audio.set({ state: 'on' });
    expect(picker.isOpen()).toBe(true);
    picker.pressedOutside(inside as EventTarget);
    expect(view.panelOpen).toBe(true);
    picker.pressedOutside(outside as EventTarget);
    expect(view.panelOpen).toBe(false);
    picker.pressedOutside(outside as EventTarget);
    expect(view.panelOpen).toBe(false);
  });

  it('elegir una opción llama al motor y no cierra el panel', () => {
    const { audio, view, picker } = setup();
    audio.set({ state: 'on' });
    picker.choose('recording');
    expect(audio.chosen).toEqual(['recording']);
    expect(view.panelOpen).toBe(true);
  });

  it('refleja la selección, la descarga y el fallo de la grabación', () => {
    const { audio, view } = setup();
    audio.set({ state: 'on', ambient: { selected: 'recording', pending: true } });
    expect(view.selected).toBe('recording');
    expect(view.statuses.recording).toBe(texts.downloading);
    expect(view.announcements).toEqual([texts.announceFirstOpen, texts.announceDownloading]);
    audio.set({ ambient: { selected: 'procedural', pending: false, failed: true } });
    expect(view.selected).toBe('procedural');
    expect(view.statuses.recording).toBe(texts.failed);
    expect(view.announcements.at(-1)).toBe(texts.announceFailed);
    audio.set({ ambient: { selected: 'recording', pending: true, failed: false } });
    expect(view.statuses.recording).toBe(texts.downloading);
    expect(view.announcements.at(-1)).toBe(texts.announceDownloading);
  });

  it('avisa qué ambiente suena solo cuando cambia, no al empezar', () => {
    const { audio, view } = setup();
    audio.set({ state: 'on', ambient: { playing: 'procedural' } });
    expect(view.announcements).toEqual([texts.announceFirstOpen]);
    audio.set({ ambient: { selected: 'recording', pending: true } });
    audio.set({ ambient: { playing: 'recording', pending: false } });
    expect(view.announcements.at(-1)).toBe(texts.announcePlayingRecording);
    audio.set({ ambient: { selected: 'procedural', playing: 'procedural' } });
    expect(view.announcements.at(-1)).toBe(texts.announcePlayingProcedural);
    expect(view.statuses.recording).toBe('');
  });

  it('al apagar el sonido con el foco dentro, el foco pasa a Sonido', () => {
    const { audio, view, soundFocused } = setup();
    audio.set({ state: 'on' });
    view.focusInside = true;
    audio.set({ state: 'off' });
    expect(view.blockVisible).toBe(false);
    expect(view.panelOpen).toBe(false);
    expect(soundFocused()).toBe(1);
  });

  it('interrumpido mantiene el bloque a la vista', () => {
    const { audio, view } = setup();
    audio.set({ state: 'interrupted' });
    expect(view.blockVisible).toBe(true);
  });
});
