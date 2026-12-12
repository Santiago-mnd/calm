export class FakeParam {
  value = 0;
  readonly calls: Array<[string, ...number[]]> = [];

  setValueAtTime(value: number, time: number): this {
    this.calls.push(['setValueAtTime', value, time]);
    this.value = value;
    return this;
  }

  linearRampToValueAtTime(value: number, time: number): this {
    this.calls.push(['linearRampToValueAtTime', value, time]);
    return this;
  }

  setTargetAtTime(target: number, time: number, constant: number): this {
    this.calls.push(['setTargetAtTime', target, time, constant]);
    return this;
  }

  cancelScheduledValues(time: number): this {
    this.calls.push(['cancelScheduledValues', time]);
    return this;
  }

  last(name: string): [string, ...number[]] | undefined {
    return [...this.calls].reverse().find((call) => call[0] === name);
  }
}

export class FakeNode {
  readonly outputs: FakeNode[] = [];
  disconnected = false;

  constructor(readonly kind: string) {}

  connect(target: FakeNode): FakeNode {
    this.outputs.push(target);
    return target;
  }

  disconnect(): void {
    this.disconnected = true;
    this.outputs.length = 0;
  }
}

export class FakeGain extends FakeNode {
  readonly gain = new FakeParam();

  constructor() {
    super('gain');
  }
}

export class FakeCompressor extends FakeNode {
  readonly threshold = new FakeParam();
  readonly knee = new FakeParam();
  readonly ratio = new FakeParam();
  readonly attack = new FakeParam();
  readonly release = new FakeParam();

  constructor() {
    super('compressor');
  }
}

export class FakePanner extends FakeNode {
  readonly pan = new FakeParam();

  constructor() {
    super('panner');
  }
}

export class FakeConvolver extends FakeNode {
  buffer: FakeBuffer | null = null;

  constructor() {
    super('convolver');
  }
}

export class FakeBuffer {
  readonly channels: Float32Array[];

  constructor(
    readonly numberOfChannels: number,
    readonly length: number,
    readonly sampleRate: number,
  ) {
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }

  get duration(): number {
    return this.length / this.sampleRate;
  }

  getChannelData(index: number): Float32Array {
    const channel = this.channels[index];
    if (!channel) throw new Error('canal inexistente');
    return channel;
  }
}

export class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  loop = false;
  onended: (() => void) | null = null;
  startedAt: number | null = null;
  stoppedAt: number | null = null;

  constructor() {
    super('source');
  }

  start(time = 0): void {
    this.startedAt = time;
  }

  stop(time = 0): void {
    this.stoppedAt = time;
  }
}

export type ResumeMode = 'resolve' | 'pending' | 'reject' | 'hold';

export type SuspendMode = 'resolve' | 'reject' | 'hold';

export class FakeAudioContext {
  state = 'suspended';
  currentTime = 0;
  sampleRate = 48000;
  readonly destination = new FakeNode('destination');
  readonly gains: FakeGain[] = [];
  readonly compressors: FakeCompressor[] = [];
  readonly panners: FakePanner[] = [];
  readonly convolvers: FakeConvolver[] = [];
  readonly buffers: FakeBuffer[] = [];
  readonly sources: FakeSource[] = [];
  readonly listeners = new Map<string, Set<() => void>>();
  resumeCalls = 0;
  suspendCalls = 0;
  closeCalls = 0;
  resumeMode: ResumeMode = 'resolve';
  suspendMode: SuspendMode = 'resolve';
  private readonly heldResumes: Array<() => void> = [];
  private readonly heldSuspends: Array<() => void> = [];
  decodeResult: FakeBuffer | null = null;

  addEventListener(type: string, listener: () => void): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  setState(next: string): void {
    this.state = next;
    for (const listener of [...(this.listeners.get('statechange') ?? [])]) listener();
  }

  resume(): Promise<void> {
    this.resumeCalls += 1;
    if (this.resumeMode === 'pending') return new Promise(() => undefined);
    if (this.resumeMode === 'reject') return Promise.reject(new Error('resume bloqueado'));
    if (this.resumeMode === 'hold') {
      return new Promise((resolve) => {
        this.heldResumes.push(() => {
          this.setState('running');
          resolve();
        });
      });
    }
    return Promise.resolve().then(() => this.setState('running'));
  }

  suspend(): Promise<void> {
    this.suspendCalls += 1;
    if (this.suspendMode === 'reject') return Promise.reject(new Error('suspend bloqueado'));
    if (this.suspendMode === 'hold') {
      return new Promise((resolve) => {
        this.heldSuspends.push(() => {
          this.setState('suspended');
          resolve();
        });
      });
    }
    return Promise.resolve().then(() => this.setState('suspended'));
  }

  releaseResumes(): void {
    for (const release of this.heldResumes.splice(0)) release();
  }

  releaseSuspends(): void {
    for (const release of this.heldSuspends.splice(0)) release();
  }

  close(): Promise<void> {
    this.closeCalls += 1;
    return Promise.resolve().then(() => this.setState('closed'));
  }

  createGain(): FakeGain {
    const node = new FakeGain();
    this.gains.push(node);
    return node;
  }

  createDynamicsCompressor(): FakeCompressor {
    const node = new FakeCompressor();
    this.compressors.push(node);
    return node;
  }

  createStereoPanner(): FakePanner {
    const node = new FakePanner();
    this.panners.push(node);
    return node;
  }

  createConvolver(): FakeConvolver {
    const node = new FakeConvolver();
    this.convolvers.push(node);
    return node;
  }

  createBuffer(channels: number, length: number, sampleRate: number): FakeBuffer {
    const buffer = new FakeBuffer(channels, length, sampleRate);
    this.buffers.push(buffer);
    return buffer;
  }

  createBufferSource(): FakeSource {
    const node = new FakeSource();
    this.sources.push(node);
    return node;
  }

  decodeAudioData(_data: ArrayBuffer, success?: (buffer: FakeBuffer) => void, failure?: (error: Error) => void): Promise<FakeBuffer> {
    if (!this.decodeResult) {
      const error = new Error('no se pudo decodificar');
      failure?.(error);
      return Promise.reject(error);
    }
    success?.(this.decodeResult);
    return Promise.resolve(this.decodeResult);
  }
}

export function asContext(fake: FakeAudioContext): AudioContext {
  return fake as unknown as AudioContext;
}

export class FakeVisibility {
  hidden = false;
  private readonly listeners = new Set<() => void>();

  addEventListener(_type: 'visibilitychange', listener: () => void): void {
    this.listeners.add(listener);
  }

  removeEventListener(_type: 'visibilitychange', listener: () => void): void {
    this.listeners.delete(listener);
  }

  set(hidden: boolean): void {
    this.hidden = hidden;
    for (const listener of [...this.listeners]) listener();
  }

  get listenerCount(): number {
    return this.listeners.size;
  }
}

export async function settle(): Promise<void> {
  for (let index = 0; index < 20; index += 1) await Promise.resolve();
}

export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export interface FetchProbe {
  fetch: typeof fetch;
  calls: string[];
  signals: Array<AbortSignal | undefined>;
  readonly waiting: number;
  respond(status?: number): void;
  fail(): void;
}

export function createFetchProbe(ignoreAbort = false): FetchProbe {
  const calls: string[] = [];
  const signals: Array<AbortSignal | undefined> = [];
  const queue: Array<{ resolve: (response: Response) => void; reject: (error: Error) => void }> = [];
  const probe: FetchProbe = {
    calls,
    signals,
    get waiting(): number {
      return queue.length;
    },
    fetch: ((input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(String(input));
      signals.push(init?.signal ?? undefined);
      return new Promise<Response>((resolve, reject) => {
        const entry = { resolve, reject };
        queue.push(entry);
        if (!ignoreAbort) init?.signal?.addEventListener('abort', () => {
          const position = queue.indexOf(entry);
          if (position >= 0) queue.splice(position, 1);
          reject(new Error('petición cancelada'));
        });
      });
    }) as typeof fetch,
    respond(status = 200): void {
      const entry = queue.shift();
      entry?.resolve({
        ok: status >= 200 && status < 300,
        status,
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
      } as unknown as Response);
    },
    fail(): void {
      queue.shift()?.reject(new Error('sin red'));
    },
  };
  return probe;
}
