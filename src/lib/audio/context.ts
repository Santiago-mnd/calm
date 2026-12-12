let primed: AudioContext | null = null;
let early = false;

export function createContext(): AudioContext {
  const scope = globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Constructor = scope.AudioContext ?? scope.webkitAudioContext;
  if (!Constructor) throw new Error('Web Audio no está disponible');
  return new Constructor({ latencyHint: 'interactive' });
}

export function resumeContext(context: AudioContext): Promise<void> {
  try {
    return context.resume();
  } catch (error) {
    return Promise.reject(error);
  }
}

export function suspendContext(context: AudioContext): Promise<void> {
  try {
    return context.suspend();
  } catch (error) {
    return Promise.reject(error);
  }
}

export function unlock(context: AudioContext): void {
  try {
    const source = context.createBufferSource();
    source.buffer = context.createBuffer(1, 1, 22050);
    source.connect(context.destination);
    source.start(0);
  } catch {
    return;
  }
}

export function primeContext(): void {
  try {
    if (!primed || primed.state === 'closed') {
      primed = createContext();
      unlock(primed);
    }
    resumeContext(primed).catch(() => undefined);
  } catch {
    primed = null;
  }
}

export function takePrimedContext(): AudioContext | null {
  const taken = primed;
  primed = null;
  return taken && taken.state !== 'closed' ? taken : null;
}

export function releasePrimedContext(): void {
  const stale = primed;
  primed = null;
  if (!stale) return;
  try {
    stale.close().catch(() => undefined);
  } catch {
    return;
  }
}

export function toggleEarlyIntent(): boolean {
  early = !early;
  if (early) primeContext();
  else releasePrimedContext();
  return early;
}

export function takeEarlyIntent(): boolean {
  const taken = early;
  early = false;
  return taken;
}

export function dropEarlyIntent(): void {
  early = false;
  releasePrimedContext();
}
