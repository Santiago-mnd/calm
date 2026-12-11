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
  requestAnimationFrame(callback: () => void): number;
  cancelAnimationFrame(handle: number): void;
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
  let frame: number | null = null;
  let destroyed = false;

  function read(): number {
    return actProgress(target.getBoundingClientRect(), measureViewport(), mode);
  }

  let last = read();

  function flush(): void {
    frame = null;
    if (destroyed) return;
    const next = read();
    if (next === last) return;
    last = next;
    for (const listener of [...listeners]) listener(next);
  }

  function schedule(): void {
    if (destroyed || frame !== null) return;
    frame = host.requestAnimationFrame(flush);
  }

  host.addEventListener('scroll', schedule, { passive: true });
  host.addEventListener('resize', schedule, { passive: true });

  return {
    progress: read,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    refresh: schedule,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      host.removeEventListener('scroll', schedule);
      host.removeEventListener('resize', schedule);
      if (frame !== null) host.cancelAnimationFrame(frame);
      frame = null;
      listeners.clear();
    },
  };
}
