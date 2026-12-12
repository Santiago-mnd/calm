import { dropEarlyIntent, toggleEarlyIntent } from '../audio/context';

type SceneState = 'pending' | 'static' | 'live';

function setScene(state: SceneState): void {
  document.documentElement.dataset.scene = state;
}

export interface PressTarget {
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  addEventListener(type: 'click', listener: () => void): void;
  removeEventListener(type: 'click', listener: () => void): void;
}

export function bindEarlySound(button: PressTarget): () => void {
  const onClick = (): void => {
    const on = toggleEarlyIntent();
    button.setAttribute('aria-pressed', String(on));
    if (on) button.setAttribute('aria-busy', 'true');
    else button.removeAttribute('aria-busy');
  };
  button.addEventListener('click', onClick);
  return () => button.removeEventListener('click', onClick);
}

export function boot(): void {
  const stage = document.querySelector<HTMLElement>('[data-stage]');
  const canvas = stage?.querySelector<HTMLCanvasElement>('canvas');
  if (!stage || !canvas || !('WebGL2RenderingContext' in window)) {
    setScene('static');
    return;
  }
  const tramo = document.querySelector<HTMLElement>('[data-tramo]');
  const sound = document.querySelector<HTMLElement>('[data-control="sound"]');
  const unbind = sound ? bindEarlySound(sound) : () => undefined;
  const scene = (state: SceneState): void => {
    if (state === 'static') {
      unbind();
      dropEarlyIntent();
    }
    setScene(state);
  };
  import('./app')
    .then(({ start }) => {
      unbind();
      start({ stage, canvas, tramo, setScene: scene });
    })
    .catch(() => scene('static'));
}
