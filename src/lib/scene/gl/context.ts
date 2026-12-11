export type ContextState = 'idle' | 'building' | 'live' | 'lost' | 'failed';

type BuildResult = 'live' | 'failed' | 'interrupted';

export interface ContextEventLike {
  preventDefault(): void;
}

export type ContextEventType = 'webglcontextlost' | 'webglcontextrestored';

export interface ContextTarget {
  addEventListener(type: ContextEventType, listener: (event: ContextEventLike) => void): void;
  removeEventListener(type: ContextEventType, listener: (event: ContextEventLike) => void): void;
}

export interface LoopControl {
  start(): void;
  stop(): void;
}

export interface ContextGuardOptions<P> {
  readonly target: ContextTarget;
  readonly loop: LoopControl;
  readonly createPainter: () => P | null;
  readonly destroyPainter: (painter: P) => void;
  readonly restore: (painter: P) => void;
  readonly showPoster: () => void;
  readonly hidePoster: () => void;
  readonly countTextures: (painter: P) => number;
}

export interface ContextStats {
  readonly state: ContextState;
  readonly losses: number;
  readonly restores: number;
  readonly failedRebuilds: number;
  readonly destroyErrors: number;
  readonly liveTextures: number;
  readonly retainedTextures: number;
}

export interface ContextGuard<P> {
  attach(): boolean;
  painter(): P | null;
  state(): ContextState;
  liveTextures(): number;
  stats(): ContextStats;
  destroy(): void;
}

export function createContextGuard<P>(options: ContextGuardOptions<P>): ContextGuard<P> {
  const { target, loop } = options;
  let state: ContextState = 'idle';
  let painter: P | null = null;
  let loopRunning = false;
  let listening = false;
  let losses = 0;
  let restores = 0;
  let failedRebuilds = 0;
  let destroyErrors = 0;
  let retained = 0;

  function countOf(candidate: P): number {
    try {
      return Math.max(0, options.countTextures(candidate));
    } catch {
      return 0;
    }
  }

  function release(candidate: P): void {
    try {
      options.destroyPainter(candidate);
    } catch {
      destroyErrors += 1;
    }
    retained += countOf(candidate);
  }

  function startLoop(): void {
    if (loopRunning) return;
    loopRunning = true;
    loop.start();
  }

  function stopLoop(): void {
    if (!loopRunning) return;
    loopRunning = false;
    loop.stop();
  }

  function build(): BuildResult {
    const previous = state;
    const epoch = losses;
    state = 'building';
    try {
      const next = options.createPainter();
      if (!next) {
        state = previous;
        return 'failed';
      }
      if (losses !== epoch) {
        release(next);
        return 'interrupted';
      }
      painter = next;
      options.restore(next);
      if (losses !== epoch) return 'interrupted';
      options.hidePoster();
    } catch (error) {
      if (painter !== null) release(painter);
      painter = null;
      state = previous;
      throw error;
    }
    state = 'live';
    startLoop();
    return 'live';
  }

  function onLost(event: ContextEventLike): void {
    event.preventDefault();
    if (state !== 'live' && state !== 'building') return;
    state = 'lost';
    losses += 1;
    stopLoop();
    options.showPoster();
    const old = painter;
    painter = null;
    if (old !== null) release(old);
  }

  function onRestored(): void {
    if (state !== 'lost') return;
    const result = build();
    if (result === 'live') restores += 1;
    else if (result === 'failed') failedRebuilds += 1;
  }

  function detach(): void {
    if (!listening) return;
    listening = false;
    target.removeEventListener('webglcontextlost', onLost);
    target.removeEventListener('webglcontextrestored', onRestored);
  }

  return {
    attach() {
      if (state !== 'idle' && state !== 'failed') return state === 'live';
      target.addEventListener('webglcontextlost', onLost);
      target.addEventListener('webglcontextrestored', onRestored);
      listening = true;
      let result: BuildResult;
      try {
        result = build();
      } catch (error) {
        detach();
        state = 'failed';
        throw error;
      }
      if (result === 'live') return true;
      detach();
      state = 'failed';
      return false;
    },
    painter() {
      return painter;
    },
    state() {
      return state;
    },
    liveTextures() {
      return (painter === null ? 0 : countOf(painter)) + retained;
    },
    stats() {
      return {
        state,
        losses,
        restores,
        failedRebuilds,
        destroyErrors,
        liveTextures: painter === null ? 0 : countOf(painter),
        retainedTextures: retained,
      };
    },
    destroy() {
      detach();
      stopLoop();
      const old = painter;
      painter = null;
      state = 'idle';
      if (old !== null) release(old);
    },
  };
}
