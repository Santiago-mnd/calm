import { isMotionFrozen, type Prefs } from './prefs';

export interface RunGate {
  isActive(): boolean;
  subscribe(listener: () => void): () => void;
  destroy(): void;
}

export interface GateDocument {
  readonly visibilityState: string;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export interface ObserverEntryLike {
  readonly isIntersecting: boolean;
}

export interface ObserverLike {
  observe(target: Element): void;
  disconnect(): void;
}

export interface ObserverOptions {
  readonly rootMargin?: string;
  readonly threshold?: number;
}

export type ObserverConstructor = new (
  callback: (entries: readonly ObserverEntryLike[]) => void,
  init?: ObserverOptions,
) => ObserverLike;

export interface RunGateOptions {
  readonly prefs: Pick<Prefs, 'getState' | 'subscribe'>;
  readonly document?: GateDocument;
  readonly IntersectionObserver?: ObserverConstructor;
  readonly rootMargin?: string;
}

export function createRunGate(target: Element, options: RunGateOptions): RunGate {
  const doc = options.document ?? (typeof document === 'undefined' ? null : document);
  const Observer =
    options.IntersectionObserver ??
    (typeof IntersectionObserver === 'undefined' ? null : IntersectionObserver);
  const listeners = new Set<() => void>();
  let inView = Observer === null;
  let destroyed = false;
  let last = false;

  function compute(): boolean {
    if (destroyed) return false;
    const visible = doc === null || doc.visibilityState === 'visible';
    return visible && inView && !isMotionFrozen(options.prefs.getState());
  }

  function refresh(): void {
    const next = compute();
    if (next === last) return;
    last = next;
    for (const listener of [...listeners]) listener();
  }

  function onVisibility(): void {
    refresh();
  }

  const observer =
    Observer === null
      ? null
      : new Observer(
          (entries) => {
            const latest = entries[entries.length - 1];
            if (!latest) return;
            inView = latest.isIntersecting;
            refresh();
          },
          { threshold: 0, ...(options.rootMargin === undefined ? {} : { rootMargin: options.rootMargin }) },
        );

  doc?.addEventListener('visibilitychange', onVisibility);
  const unsubscribePrefs = options.prefs.subscribe(refresh);
  observer?.observe(target);
  last = compute();

  return {
    isActive: compute,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      doc?.removeEventListener('visibilitychange', onVisibility);
      unsubscribePrefs();
      observer?.disconnect();
      listeners.clear();
    },
  };
}
