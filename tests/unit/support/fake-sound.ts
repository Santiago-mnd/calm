import type { AmbientKind, AmbientStatusLike, AudioStateLike } from '../../../src/lib/scene/ambient-picker';
import type { SoundAudio } from '../../../src/lib/scene/controls';

export class FakeSound implements SoundAudio {
  state: AudioStateLike = 'off';
  failure: string | null = null;
  ambient: AmbientStatusLike = { selected: 'procedural', playing: null, pending: false, failed: false };
  readonly listeners = new Set<(state: AudioStateLike) => void>();
  readonly chosen: AmbientKind[] = [];
  readonly drops: unknown[] = [];
  toggles = 0;

  subscribe(listener: (state: AudioStateLike) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  setAmbient(kind: AmbientKind): void {
    this.chosen.push(kind);
  }

  toggle(): void {
    this.toggles += 1;
  }

  drop(event: unknown): boolean {
    this.drops.push(event);
    return true;
  }

  set(patch: { state?: AudioStateLike; failure?: string | null; ambient?: Partial<AmbientStatusLike> }): void {
    if (patch.state !== undefined) this.state = patch.state;
    if (patch.failure !== undefined) this.failure = patch.failure;
    if (patch.ambient) this.ambient = { ...this.ambient, ...patch.ambient };
    for (const listener of [...this.listeners]) listener(this.state);
  }
}
