export interface PrefsState {
  readonly reducedMotion: boolean;
  readonly paused: boolean;
  readonly soundOn: boolean;
}

export type PrefsListener = (state: PrefsState, previous: PrefsState) => void;

export interface MediaQueryLike {
  readonly matches: boolean;
  addEventListener(type: 'change', listener: (event: { readonly matches: boolean }) => void): void;
  removeEventListener(type: 'change', listener: (event: { readonly matches: boolean }) => void): void;
}

export type MatchMedia = (query: string) => MediaQueryLike;

export interface PrefsOptions {
  readonly matchMedia?: MatchMedia;
}

export interface Prefs {
  getState(): PrefsState;
  subscribe(listener: PrefsListener): () => void;
  setPaused(paused: boolean): void;
  setSoundOn(soundOn: boolean): void;
  destroy(): void;
}

export type DropStyle = 'none' | 'expanding' | 'fixed';

export const reducedMotionQuery = '(prefers-reduced-motion: reduce)';

export function isMotionFrozen(state: PrefsState): boolean {
  return state.paused || state.reducedMotion;
}

export function canSpawnAutonomousDrop(state: PrefsState): boolean {
  return !isMotionFrozen(state);
}

export function canSpawnUserDrop(state: PrefsState): boolean {
  return !state.paused;
}

export function dropStyle(state: PrefsState): DropStyle {
  if (state.paused) return 'none';
  return state.reducedMotion ? 'fixed' : 'expanding';
}

export function dropShouldSound(state: PrefsState): boolean {
  return state.soundOn && dropStyle(state) !== 'none';
}

export function ambientShouldPlay(state: PrefsState): boolean {
  return state.soundOn;
}

function browserMatchMedia(): MatchMedia | null {
  if (typeof globalThis.matchMedia !== 'function') return null;
  return (query) => globalThis.matchMedia(query);
}

export function createPrefs(options: PrefsOptions = {}): Prefs {
  const matchMedia = options.matchMedia ?? browserMatchMedia();
  const media = matchMedia ? matchMedia(reducedMotionQuery) : null;
  const listeners = new Set<PrefsListener>();
  let state: PrefsState = { reducedMotion: media?.matches ?? false, paused: false, soundOn: false };

  function update(patch: Partial<PrefsState>): void {
    const next: PrefsState = { ...state, ...patch };
    if (
      next.reducedMotion === state.reducedMotion &&
      next.paused === state.paused &&
      next.soundOn === state.soundOn
    ) {
      return;
    }
    const previous = state;
    state = next;
    for (const listener of [...listeners]) listener(next, previous);
  }

  function onMotionChange(event: { readonly matches: boolean }): void {
    update({ reducedMotion: event.matches });
  }

  media?.addEventListener('change', onMotionChange);

  return {
    getState() {
      return state;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setPaused(paused) {
      update({ paused });
    },
    setSoundOn(soundOn) {
      update({ soundOn });
    },
    destroy() {
      media?.removeEventListener('change', onMotionChange);
      listeners.clear();
    },
  };
}
