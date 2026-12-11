export type AudioState = 'off' | 'loading' | 'on' | 'interrupted';

export type AudioFailure = 'unavailable';

export type Random = () => number;

export type Clock = () => number;

export interface DropEvent {
  x: number;
  y: number;
  intensity: number;
  timeMs: number;
}

export interface AudioApi {
  readonly state: AudioState;
  readonly failure: AudioFailure | null;
  readonly volume: number;
  subscribe(listener: (state: AudioState) => void): () => void;
  setVolume(level: number): void;
  toggle(): void;
  drop(event: DropEvent): boolean;
  destroy(): void;
}
