export type AmbientKind = 'procedural' | 'recording';

export interface AmbientStatusLike {
  readonly selected: AmbientKind;
  readonly playing: AmbientKind | null;
  readonly pending: boolean;
  readonly failed: boolean;
}

export type AudioStateLike = 'off' | 'loading' | 'on' | 'interrupted';

export interface PickerAudio {
  readonly state: AudioStateLike;
  readonly failure: string | null;
  readonly ambient: AmbientStatusLike;
  subscribe(listener: (state: AudioStateLike) => void): () => void;
  setAmbient(kind: AmbientKind): void;
}

export interface PickerTexts {
  readonly downloading: string;
  readonly failed: string;
  readonly announceFirstOpen: string;
  readonly announceDownloading: string;
  readonly announcePlayingProcedural: string;
  readonly announcePlayingRecording: string;
  readonly announceFailed: string;
}

export interface PickerView {
  setBlockVisible(visible: boolean): void;
  setPanelOpen(open: boolean): void;
  setSelected(kind: AmbientKind): void;
  setStatus(kind: AmbientKind, text: string): void;
  announce(text: string): void;
  focusToggle(): void;
  focusIsInside(): boolean;
  contains(target: EventTarget | null): boolean;
}

export interface PickerOptions {
  readonly audio: PickerAudio;
  readonly view: PickerView;
  readonly texts: PickerTexts;
  readonly focusSound: () => void;
}

export interface Picker {
  isOpen(): boolean;
  toggle(): void;
  choose(kind: AmbientKind): void;
  pressedOutside(target: EventTarget | null): void;
  escape(): void;
  destroy(): void;
}

export function createPicker({ audio, view, texts, focusSound }: PickerOptions): Picker {
  let visible = false;
  let open = false;
  let firstOpenArmed = true;
  let openedAsFirst = false;
  let previous: AmbientStatusLike = audio.ambient;

  function setOpen(next: boolean): void {
    if (open === next) return;
    open = next;
    view.setPanelOpen(open);
  }

  function showBlock(): void {
    visible = true;
    view.setBlockVisible(true);
    if (!firstOpenArmed) return;
    firstOpenArmed = false;
    openedAsFirst = true;
    setOpen(true);
    view.announce(texts.announceFirstOpen);
  }

  function hideBlock(): void {
    const hadFocus = view.focusIsInside();
    visible = false;
    setOpen(false);
    view.setBlockVisible(false);
    if (hadFocus) focusSound();
    if (openedAsFirst && audio.failure !== null) firstOpenArmed = true;
    openedAsFirst = false;
  }

  function statusFor(status: AmbientStatusLike): string {
    if (status.pending) return texts.downloading;
    if (status.failed) return texts.failed;
    return '';
  }

  function announceChanges(status: AmbientStatusLike): void {
    if (status.failed && !previous.failed) view.announce(texts.announceFailed);
    else if (status.pending && !previous.pending) view.announce(texts.announceDownloading);
    else if (status.playing !== null && previous.playing !== null && status.playing !== previous.playing) {
      view.announce(status.playing === 'recording' ? texts.announcePlayingRecording : texts.announcePlayingProcedural);
    }
  }

  function sync(): void {
    const wanted = audio.state !== 'off';
    if (wanted && !visible) showBlock();
    else if (!wanted && visible) hideBlock();
    const status = audio.ambient;
    view.setSelected(status.selected);
    view.setStatus('recording', statusFor(status));
    view.setStatus('procedural', '');
    if (visible) announceChanges(status);
    previous = status;
  }

  const unsubscribe = audio.subscribe(sync);
  sync();

  return {
    isOpen: () => open,
    toggle() {
      if (visible) setOpen(!open);
    },
    choose(kind) {
      audio.setAmbient(kind);
    },
    pressedOutside(target) {
      if (open && !view.contains(target)) setOpen(false);
    },
    escape() {
      if (!open) return;
      const hadFocus = view.focusIsInside();
      setOpen(false);
      if (hadFocus) view.focusToggle();
    },
    destroy() {
      unsubscribe();
    },
  };
}

function elementOf<T extends Element>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`Falta ${selector} en el selector de ambiente`);
  return found;
}

export function readTexts(root: HTMLElement): PickerTexts {
  const text = (name: string): string => root.getAttribute(name) ?? '';
  return {
    downloading: text('data-downloading'),
    failed: text('data-failed'),
    announceFirstOpen: text('data-announce-first-open'),
    announceDownloading: text('data-announce-downloading'),
    announcePlayingProcedural: text('data-announce-playing-procedural'),
    announcePlayingRecording: text('data-announce-playing-recording'),
    announceFailed: text('data-announce-failed'),
  };
}

export function createPickerView(root: HTMLElement, live: HTMLElement): PickerView & { readonly toggle: HTMLButtonElement; readonly radios: HTMLInputElement[] } {
  const toggle = elementOf<HTMLButtonElement>(root, '[data-ambient-toggle]');
  const panel = elementOf<HTMLElement>(root, '[data-ambient-panel]');
  const radios = Array.from(root.querySelectorAll<HTMLInputElement>('input[name="ambient"]'));
  let echo = false;

  function reveal(element: HTMLElement): void {
    element.hidden = false;
    void element.offsetWidth;
    element.setAttribute('data-shown', '');
  }

  return {
    toggle,
    radios,
    setBlockVisible(visible) {
      if (visible) reveal(root);
      else {
        root.removeAttribute('data-shown');
        root.hidden = true;
      }
    },
    setPanelOpen(open) {
      toggle.setAttribute('aria-expanded', String(open));
      if (open) reveal(panel);
      else {
        panel.removeAttribute('data-shown');
        panel.hidden = true;
      }
    },
    setSelected(kind) {
      for (const radio of radios) radio.checked = radio.value === kind;
    },
    setStatus(kind, text) {
      const target = root.querySelector(`[data-ambient-option="${kind}"] [data-ambient-status]`);
      if (target && target.textContent !== text) target.textContent = text;
    },
    announce(text) {
      echo = !echo;
      live.textContent = echo ? text : `${text}​`;
    },
    focusToggle() {
      toggle.focus();
    },
    focusIsInside() {
      return root.contains(document.activeElement);
    },
    contains(target) {
      return target instanceof Node && root.contains(target);
    },
  };
}

export function bindPicker(audio: PickerAudio, focusSound: () => void): (() => void) | null {
  const root = document.querySelector<HTMLElement>('[data-ambient]');
  const live = document.querySelector<HTMLElement>('[data-ambient-live]');
  if (!root || !live) return null;
  const view = createPickerView(root, live);
  const picker = createPicker({ audio, view, texts: readTexts(root), focusSound });
  const onToggle = (): void => picker.toggle();
  const onChange = (event: Event): void => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.checked) picker.choose(target.value as AmbientKind);
  };
  const onPress = (event: Event): void => picker.pressedOutside(event.target);
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') picker.escape();
  };
  view.toggle.addEventListener('click', onToggle);
  for (const radio of view.radios) radio.addEventListener('change', onChange);
  document.addEventListener('pointerdown', onPress, { passive: true });
  document.addEventListener('keydown', onKey);
  return () => {
    view.toggle.removeEventListener('click', onToggle);
    for (const radio of view.radios) radio.removeEventListener('change', onChange);
    document.removeEventListener('pointerdown', onPress);
    document.removeEventListener('keydown', onKey);
    picker.destroy();
  };
}
