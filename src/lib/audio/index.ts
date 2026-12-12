import { createAmbient } from './ambient';
import type { AmbientConfig } from './ambient';
import { createDropPlayer } from './drops';
import type { DropPlayer } from './drops';
import { createEngine, engineTuning } from './engine';
import type { EngineOptions } from './engine';
import type { AmbientKind, AmbientStatus, AudioApi, AudioFailure, AudioState, Clock, DropEvent, Random } from './types';
import { createVoicePool } from './voices';
import type { VoiceLimits } from './voices';

export interface AudioOptions {
  ambient?: AmbientConfig;
  voices?: Partial<VoiceLimits>;
  random?: Random;
  clock?: Clock;
  fetch?: typeof fetch;
  yieldToMain?: () => Promise<void>;
  engine?: Partial<Pick<EngineOptions, 'createContext' | 'visibility' | 'limiter' | 'masterLevel' | 'loadTimeoutMs' | 'suspendDelayMs'>>;
}

type Listener = (state: AudioState) => void;

export function createAudio(options: AudioOptions = {}): AudioApi {
  const random = options.random ?? Math.random;
  const clock = options.clock ?? (() => performance.now());
  const listeners = new Set<Listener>();
  let announced: AmbientStatus | null = null;
  let syncing = false;
  let player: DropPlayer | null = null;

  function emit(state: AudioState): void {
    announced = ambient.status;
    for (const listener of [...listeners]) listener(state);
  }

  const ambient = createAmbient({
    config: options.ambient ?? {},
    random,
    recordingTimeoutMs: options.engine?.loadTimeoutMs ?? engineTuning.loadTimeoutMs,
    onChange: () => {
      if (!syncing && ambient.status !== announced) emit(engine.state);
    },
    ...(options.fetch ? { fetch: options.fetch } : {}),
    ...(options.yieldToMain ? { yieldToMain: options.yieldToMain } : {}),
  });
  announced = ambient.status;

  const engine = createEngine({
    ...options.engine,
    prepare: (context) => ambient.load(context),
    onContext: (context, output) => {
      player = createDropPlayer({ context, output, voices: createVoicePool(options.voices), random, clock });
    },
    onReady: (context, output) => ambient.start(context, output),
  });

  engine.subscribe((state) => {
    if (state !== 'on') player?.silence();
    syncing = true;
    ambient.setSounding(state === 'on');
    syncing = false;
    emit(state);
  });

  return {
    get state(): AudioState {
      return engine.state;
    },
    get failure(): AudioFailure | null {
      return engine.failure;
    },
    get volume(): number {
      return engine.volume;
    },
    get ambient(): AmbientStatus {
      return ambient.status;
    },
    subscribe(listener: Listener): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setVolume: engine.setVolume,
    setAmbient(kind: AmbientKind): void {
      ambient.select(kind);
    },
    toggle: engine.toggle,
    drop(event: DropEvent): boolean {
      if (engine.state !== 'on' || !player) return false;
      return player.play(event);
    },
    destroy(): void {
      engine.destroy();
      player?.destroy();
      player = null;
      ambient.destroy();
      listeners.clear();
    },
  };
}

export type { AmbientConfig, ProceduralConfig, RecordingConfig } from './ambient';
export type { LimiterSettings } from './engine';
export type { AmbientKind, AmbientStatus, AudioApi, AudioFailure, AudioState, DropEvent } from './types';
export type { StealPolicy, VoiceLimits } from './voices';
export { defaultRecordingUrls } from './ambient';
export { defaultVoiceLimits } from './voices';
export { volumeToGain } from './volume';
