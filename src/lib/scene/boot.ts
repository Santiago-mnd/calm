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
  const reserves = Array.from(document.querySelectorAll('[data-reserve]'));
  import('./mount')
    .then(({ mount }) => {
      const mounted = mount({ stage, canvas, reserves, onLive: () => setScene('live') });
      if (!mounted) setScene('static');
    })
    .catch(() => setScene('static'));
}
