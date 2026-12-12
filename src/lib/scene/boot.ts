type SceneState = 'pending' | 'static' | 'live';

function setScene(state: SceneState): void {
  document.documentElement.dataset.scene = state;
}

export function boot(): void {
  const stage = document.querySelector<HTMLElement>('[data-stage]');
  const canvas = stage?.querySelector<HTMLCanvasElement>('canvas');
  if (!stage || !canvas || !('WebGL2RenderingContext' in window)) {
    setScene('static');
    return;
  }
  const tramo = document.querySelector<HTMLElement>('[data-tramo]');
  import('./app')
    .then(({ start }) => start({ stage, canvas, tramo, setScene }))
    .catch(() => setScene('static'));
}
