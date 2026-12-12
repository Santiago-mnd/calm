import { primeContext, releasePrimedContext, takeEarlyIntent } from '../audio/context';
import type { DropEvent } from '../paint/drops';
import type { Prefs } from '../prefs';
import { bindPicker, type AudioStateLike, type PickerAudio } from './ambient-picker';

export interface SoundAudio extends PickerAudio {
  toggle(): void;
  drop(event: DropEvent): boolean;
}

export interface SoundView {
  setPressed(pressed: boolean): void;
  setBusy(busy: boolean): void;
  showUnavailable(shown: boolean): void;
}

export interface GestureContext {
  prime(): void;
  release(): void;
}

export interface SoundOptions {
  readonly view: SoundView;
  readonly prefs: Pick<Prefs, 'setSoundOn'>;
  readonly loadAudio: () => Promise<SoundAudio>;
  readonly onAudio: (audio: SoundAudio) => void;
  readonly gesture: GestureContext;
}

const gestureContext: GestureContext = { prime: primeContext, release: releasePrimedContext };

export interface SoundControl {
  click(): void;
  intent(): void;
  audio(): SoundAudio | null;
}

export function createSoundControl({ view, prefs, loadAudio, onAudio, gesture }: SoundOptions): SoundControl {
  let audio: SoundAudio | null = null;
  let loading: Promise<SoundAudio> | null = null;

  function render(state: AudioStateLike, failure: string | null): void {
    view.setPressed(state !== 'off');
    view.setBusy(state === 'loading');
    view.showUnavailable(state === 'off' && failure === 'unavailable');
    prefs.setSoundOn(state !== 'off');
  }

  function load(): Promise<SoundAudio> {
    if (loading) return loading;
    const pending = loadAudio().then((loaded) => {
      audio = loaded;
      loaded.subscribe((state) => render(state, loaded.failure));
      onAudio(loaded);
      return loaded;
    });
    pending.catch(() => {
      if (loading === pending) loading = null;
    });
    loading = pending;
    return pending;
  }

  return {
    click() {
      view.showUnavailable(false);
      if (audio) {
        audio.toggle();
        return;
      }
      gesture.prime();
      view.setPressed(true);
      view.setBusy(true);
      load().then(
        (loaded) => loaded.toggle(),
        () => {
          gesture.release();
          view.setBusy(false);
          view.setPressed(false);
          view.showUnavailable(true);
        },
      );
    },
    intent() {
      load().catch(() => undefined);
    },
    audio: () => audio,
  };
}

function bindSound(prefs: Prefs, loadAudio: SoundOptions['loadAudio'], onAudio: SoundOptions['onAudio']): void {
  const button = document.querySelector<HTMLButtonElement>('[data-control="sound"]');
  const note = document.querySelector<HTMLElement>('[data-sound-note]');
  if (!button) return;
  const control = createSoundControl({
    view: {
      setPressed: (pressed) => button.setAttribute('aria-pressed', String(pressed)),
      setBusy: (busy) => {
        if (busy) button.setAttribute('aria-busy', 'true');
        else button.removeAttribute('aria-busy');
      },
      showUnavailable: (shown) => {
        if (!note) return;
        const text = shown ? (note.dataset.text ?? '') : '';
        if (note.textContent !== text) note.textContent = text;
      },
    },
    prefs,
    loadAudio,
    onAudio: (audio) => {
      bindPicker(audio, () => button.focus());
      onAudio(audio);
    },
    gesture: gestureContext,
  });
  button.addEventListener('click', () => control.click());
  button.addEventListener('pointerenter', () => control.intent(), { once: true });
  button.addEventListener('pointerdown', () => control.intent(), { once: true });
  button.addEventListener('focus', () => control.intent(), { once: true });
  if (takeEarlyIntent()) control.click();
}

function bindPause(prefs: Prefs): void {
  const button = document.querySelector<HTMLButtonElement>('[data-control="pause"]');
  if (!button) return;
  const render = (): void => button.setAttribute('aria-pressed', String(prefs.getState().paused));
  button.addEventListener('click', () => prefs.setPaused(!prefs.getState().paused));
  prefs.subscribe(render);
  render();
}

export function bindControls(prefs: Prefs, loadAudio: SoundOptions['loadAudio'], onAudio: SoundOptions['onAudio']): void {
  bindSound(prefs, loadAudio, onAudio);
  bindPause(prefs);
}
