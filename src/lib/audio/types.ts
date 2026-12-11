export type AudioState = 'off' | 'loading' | 'on' | 'interrupted';

export type AudioFailure = 'unavailable';

export type AmbientKind = 'procedural' | 'recording';

export interface AmbientStatus {
  readonly selected: AmbientKind;
  readonly playing: AmbientKind | null;
  readonly pending: boolean;
  readonly failed: boolean;
}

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
  readonly ambient: AmbientStatus;
  subscribe(listener: (state: AudioState) => void): () => void;
  setVolume(level: number): void;
  setAmbient(kind: AmbientKind): void;
  toggle(): void;
  drop(event: DropEvent): boolean;
  destroy(): void;
}
