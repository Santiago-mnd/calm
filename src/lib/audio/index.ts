import { createAmbient } from './ambient';
import type { AmbientConfig } from './ambient';
import { createDropPlayer } from './drops';
import type { DropPlayer } from './drops';
import { createEngine } from './engine';
import type { EngineOptions } from './engine';
import type { AudioApi, AudioFailure, AudioState, Clock, DropEvent, Random } from './types';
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

export function createAudio(options: AudioOptions = {}): AudioApi {
  const random = options.random ?? Math.random;
  const clock = options.clock ?? (() => performance.now());
  const ambient = createAmbient({
    config: options.ambient ?? { kind: 'procedural' },
    random,
    ...(options.fetch ? { fetch: options.fetch } : {}),
    ...(options.yieldToMain ? { yieldToMain: options.yieldToMain } : {}),
  });
  let player: DropPlayer | null = null;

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
    subscribe: engine.subscribe,
    setVolume: engine.setVolume,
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
    },
  };
}

export type { AmbientConfig, AmbientSource } from './ambient';
export type { LimiterSettings } from './engine';
export type { AudioApi, AudioFailure, AudioState, DropEvent } from './types';
export type { StealPolicy, VoiceLimits } from './voices';
export { defaultVoiceLimits } from './voices';
export { volumeToGain } from './volume';
