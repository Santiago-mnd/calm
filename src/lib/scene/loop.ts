export interface LoopOptions {
  readonly isActive: () => boolean;
}

export interface Loop {
  start(): void;
  stop(): void;
  invalidate(): void;
  destroy(): void;
}

export interface FrameScheduler {
  request(callback: (timeMs: number) => void): number;
  cancel(handle: number): void;
}

const browserScheduler: FrameScheduler = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle),
};

export function createLoop(draw: (timeMs: number) => void, options: LoopOptions, scheduler: FrameScheduler = browserScheduler): Loop {
  let running = false;
  let destroyed = false;
  let handle: number | null = null;

  function cancel(): void {
    if (handle === null) return;
    scheduler.cancel(handle);
    handle = null;
  }

  function frame(timeMs: number): void {
    handle = null;
    if (!running || destroyed || !options.isActive()) return;
    draw(timeMs);
  }

  function request(): void {
    if (handle !== null || !running || destroyed || !options.isActive()) return;
    handle = scheduler.request(frame);
  }

  return {
    start() {
      running = true;
      request();
    },
    stop() {
      running = false;
      cancel();
    },
    invalidate() {
      request();
    },
    destroy() {
      destroyed = true;
      running = false;
      cancel();
    },
  };
}
