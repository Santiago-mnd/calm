import { unit } from './dsp';
import type { AudioFailure, AudioState } from './types';
import { volumeToGain, volumeTuning } from './volume';

export interface LimiterSettings {
  threshold: number;
  knee: number;
  ratio: number;
  attack: number;
  release: number;
}

export const defaultLimiter: LimiterSettings = {
  threshold: -3,
  knee: 0,
  ratio: 20,
  attack: 0.002,
  release: 0.12,
};

export const engineTuning = {
  masterLevel: 0.8,
  fadeInSeconds: 0.35,
  fadeOutSeconds: 0.06,
  suspendDelayMs: 350,
  loadTimeoutMs: 10000,
} as const;

export interface VisibilitySource {
  readonly hidden: boolean;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export interface EngineOptions {
  prepare: (context: AudioContext) => Promise<void>;
  onContext?: (context: AudioContext, output: AudioNode) => void;
  onReady?: (context: AudioContext, output: AudioNode) => void;
  createContext?: () => AudioContext;
  visibility?: VisibilitySource | null;
  limiter?: Partial<LimiterSettings>;
  masterLevel?: number;
  loadTimeoutMs?: number;
  suspendDelayMs?: number;
}

export interface Engine {
  readonly state: AudioState;
  readonly failure: AudioFailure | null;
  readonly context: AudioContext | null;
  readonly volume: number;
  subscribe(listener: (state: AudioState) => void): () => void;
  setVolume(level: number): void;
  toggle(): void;
  destroy(): void;
}

type Listener = (state: AudioState) => void;

function defaultCreateContext(): AudioContext {
  const scope = globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Constructor = scope.AudioContext ?? scope.webkitAudioContext;
  if (!Constructor) throw new Error('Web Audio no está disponible');
  return new Constructor({ latencyHint: 'interactive' });
}

function defaultVisibility(): VisibilitySource | null {
  return typeof document === 'undefined' ? null : document;
}

function resumeContext(context: AudioContext): Promise<void> {
  try {
    return context.resume();
  } catch (error) {
    return Promise.reject(error);
  }
}

function unlock(context: AudioContext): void {
  try {
    const source = context.createBufferSource();
    source.buffer = context.createBuffer(1, 1, 22050);
    source.connect(context.destination);
    source.start(0);
  } catch {
    return;
  }
}

export function createEngine(options: EngineOptions): Engine {
  const listeners = new Set<Listener>();
  const visibility = options.visibility === undefined ? defaultVisibility() : options.visibility;
  const masterLevel = options.masterLevel ?? engineTuning.masterLevel;
  const loadTimeoutMs = options.loadTimeoutMs ?? engineTuning.loadTimeoutMs;
  const suspendDelayMs = options.suspendDelayMs ?? engineTuning.suspendDelayMs;

  let context: AudioContext | null = null;
  let master: GainNode | null = null;
  let state: AudioState = 'off';
  let volume = 1;
  let failure: AudioFailure | null = null;
  let wanted = false;
  let starting = false;
  let hidden = Boolean(visibility?.hidden);
  let retried = false;
  let epoch = 0;
  let announced = false;
  let destroyed = false;
  let preparing: Promise<void> | null = null;
  let suspendTimer: ReturnType<typeof setTimeout> | null = null;
  let loadTimer: ReturnType<typeof setTimeout> | null = null;

  function notify(): void {
    for (const listener of [...listeners]) listener(state);
  }

  function clearSuspendTimer(): void {
    if (suspendTimer !== null) clearTimeout(suspendTimer);
    suspendTimer = null;
  }

  function clearLoadTimer(): void {
    if (loadTimer !== null) clearTimeout(loadTimer);
    loadTimer = null;
  }

  function scheduleSuspend(): void {
    clearSuspendTimer();
    suspendTimer = setTimeout(() => {
      suspendTimer = null;
      if (context && context.state === 'running' && (!wanted || hidden)) quietly(() => context?.suspend());
    }, suspendDelayMs);
  }

  function quietly(action: () => Promise<void> | undefined): void {
    try {
      action()?.catch(() => undefined);
    } catch {
      return;
    }
  }

  function derive(): AudioState {
    if (!wanted) return 'off';
    if (starting) return 'loading';
    if (hidden || !context || context.state !== 'running') return 'interrupted';
    return 'on';
  }

  function targetLevel(): number {
    return masterLevel * volumeToGain(volume);
  }

  function glideMaster(): void {
    if (!context || !master) return;
    const param = master.gain;
    const now = context.currentTime;
    const current = param.value;
    param.cancelScheduledValues(now);
    param.setValueAtTime(current, now);
    param.linearRampToValueAtTime(targetLevel(), now + volumeTuning.glideSeconds);
  }

  function setLevel(previous: AudioState, next: AudioState): void {
    if (!context || !master) return;
    const now = context.currentTime;
    if (next === 'on') {
      clearSuspendTimer();
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(targetLevel(), now, engineTuning.fadeInSeconds);
      return;
    }
    if (previous === 'on') {
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0, now, engineTuning.fadeOutSeconds);
    }
    if (!wanted || hidden) scheduleSuspend();
  }

  function update(): void {
    const next = derive();
    if (next === state) return;
    const previous = state;
    state = next;
    if (next === 'interrupted') retried = false;
    setLevel(previous, next);
    notify();
  }

  function fail(): void {
    epoch += 1;
    wanted = false;
    starting = false;
    failure = 'unavailable';
    clearLoadTimer();
    const changed = derive() !== state;
    update();
    if (!changed) notify();
  }

  function ensureContext(): AudioContext {
    if (context) return context;
    const created = (options.createContext ?? defaultCreateContext)();
    const gain = created.createGain();
    gain.gain.value = 0;
    const limiter = created.createDynamicsCompressor();
    const settings = { ...defaultLimiter, ...options.limiter };
    limiter.threshold.value = settings.threshold;
    limiter.knee.value = settings.knee;
    limiter.ratio.value = settings.ratio;
    limiter.attack.value = settings.attack;
    limiter.release.value = settings.release;
    gain.connect(limiter);
    limiter.connect(created.destination);
    created.addEventListener('statechange', onStateChange);
    context = created;
    master = gain;
    options.onContext?.(created, gain);
    return created;
  }

  function turnOn(): void {
    epoch += 1;
    const mine = epoch;
    failure = null;
    let current: AudioContext;
    try {
      current = ensureContext();
    } catch {
      fail();
      return;
    }
    wanted = true;
    starting = true;
    retried = false;
    unlock(current);
    const resuming = resumeContext(current);
    if (!preparing) {
      preparing = options.prepare(current).catch((error: unknown) => {
        preparing = null;
        throw error;
      });
    }
    clearLoadTimer();
    loadTimer = setTimeout(() => {
      if (mine === epoch && starting) fail();
    }, loadTimeoutMs);
    update();
    Promise.all([resuming, preparing]).then(
      () => {
        if (mine !== epoch || destroyed) return;
        clearLoadTimer();
        starting = false;
        if (!announced && master) {
          announced = true;
          options.onReady?.(current, master);
        }
        update();
      },
      () => {
        if (mine === epoch && !destroyed) fail();
      },
    );
  }

  function turnOff(): void {
    epoch += 1;
    wanted = false;
    starting = false;
    clearLoadTimer();
    update();
  }

  function retry(): void {
    retried = true;
    if (!context) return;
    const current = context;
    resumeContext(current).then(update, update);
  }

  function onStateChange(): void {
    update();
    if (wanted && !starting && !hidden && context && context.state !== 'running' && context.state !== 'closed') {
      const current = context;
      resumeContext(current).then(update, () => undefined);
    }
  }

  function onVisibility(): void {
    hidden = Boolean(visibility?.hidden);
    if (!context) return;
    if (!hidden && wanted && !starting && context.state !== 'running') {
      const current = context;
      resumeContext(current).then(update, () => undefined);
    }
    update();
  }

  visibility?.addEventListener('visibilitychange', onVisibility);

  return {
    get state(): AudioState {
      return state;
    },
    get failure(): AudioFailure | null {
      return failure;
    },
    get context(): AudioContext | null {
      return context;
    },
    get volume(): number {
      return volume;
    },
    subscribe(listener: Listener): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setVolume(level: number): void {
      if (destroyed) return;
      const next = unit(level, volume);
      if (next === volume) return;
      volume = next;
      if (state === 'on') glideMaster();
    },
    toggle(): void {
      if (destroyed) return;
      if (!wanted) {
        turnOn();
        return;
      }
      if (state === 'interrupted' && !retried) {
        retry();
        return;
      }
      turnOff();
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      epoch += 1;
      wanted = false;
      starting = false;
      clearLoadTimer();
      clearSuspendTimer();
      visibility?.removeEventListener('visibilitychange', onVisibility);
      const closing = context;
      if (state !== 'off') {
        state = 'off';
        notify();
      }
      listeners.clear();
      if (closing) {
        closing.removeEventListener('statechange', onStateChange);
        quietly(() => closing.close());
      }
      context = null;
      master = null;
    },
  };
}
