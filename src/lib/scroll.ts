export type ScrollMode = 'pinned' | 'crossing';

export interface ActBox {
  readonly top: number;
  readonly height: number;
}

export interface ScrollTracker {
  progress(): number;
  subscribe(listener: (progress: number) => void): () => void;
  refresh(): void;
  destroy(): void;
}

export interface ScrollTarget {
  getBoundingClientRect(): ActBox;
}

export interface ScrollWindow {
  readonly innerHeight: number;
  addEventListener(type: 'scroll' | 'resize', listener: () => void, options: { readonly passive: boolean }): void;
  removeEventListener(type: 'scroll' | 'resize', listener: () => void): void;
}

export interface ScrollTrackerOptions {
  readonly mode?: ScrollMode;
  readonly window?: ScrollWindow;
  readonly viewportHeight?: () => number;
}

function clamp01(value: number): number {
  if (!(value > 0)) return 0;
  return value > 1 ? 1 : value;
}

export function actProgress(box: ActBox, viewportHeight: number, mode: ScrollMode = 'pinned'): number {
  if (!(viewportHeight > 0) || !(box.height > 0)) return 0;
  if (mode === 'crossing') return clamp01((viewportHeight - box.top) / (viewportHeight + box.height));
  const travel = box.height - viewportHeight;
  return travel > 0 ? clamp01(-box.top / travel) : 0;
}

export function createScrollTracker(target: ScrollTarget, options: ScrollTrackerOptions = {}): ScrollTracker {
  const found = options.window ?? (typeof window === 'undefined' ? null : window);
  if (found === null) throw new Error('createScrollTracker necesita una ventana');
  const host: ScrollWindow = found;
  const mode = options.mode ?? 'pinned';
  const measureViewport = options.viewportHeight ?? (() => host.innerHeight);
  const listeners = new Set<(progress: number) => void>();
  let destroyed = false;

  function read(): number {
    return actProgress(target.getBoundingClientRect(), measureViewport(), mode);
  }

  let last = read();

  function flush(): void {
    if (destroyed) return;
    const next = read();
    if (next === last) return;
    last = next;
    for (const listener of [...listeners]) listener(next);
  }

  host.addEventListener('scroll', flush, { passive: true });
  host.addEventListener('resize', flush, { passive: true });

  return {
    progress: read,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    refresh: flush,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      host.removeEventListener('scroll', flush);
      host.removeEventListener('resize', flush);
      listeners.clear();
    },
  };
}
