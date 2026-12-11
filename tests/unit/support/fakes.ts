export type Listener = (event: never) => void;

export class FakeEventTarget {
  readonly registrations: Array<{ type: string; listener: Listener; options: unknown }> = [];

  addEventListener(type: string, listener: Listener, options?: unknown): void {
    this.registrations.push({ type, listener, options });
  }

  removeEventListener(type: string, listener: Listener): void {
    const index = this.registrations.findIndex((entry) => entry.type === type && entry.listener === listener);
    if (index >= 0) this.registrations.splice(index, 1);
  }

  listenerCount(type?: string): number {
    return this.registrations.filter((entry) => type === undefined || entry.type === type).length;
  }

  optionsOf(type: string): unknown {
    return this.registrations.find((entry) => entry.type === type)?.options;
  }

  dispatch<E extends object>(type: string, event: E = {} as E): E {
    for (const entry of [...this.registrations]) {
      if (entry.type === type) (entry.listener as (event: E) => void)(event);
    }
    return event;
  }
}

export class FakeMediaQuery extends FakeEventTarget {
  matches: boolean;

  constructor(matches = false) {
    super();
    this.matches = matches;
  }

  change(matches: boolean): void {
    this.matches = matches;
    this.dispatch('change', { matches });
  }
}

export class FakeDocument extends FakeEventTarget {
  visibilityState: 'visible' | 'hidden' = 'visible';

  setVisibility(state: 'visible' | 'hidden'): void {
    this.visibilityState = state;
    this.dispatch('visibilitychange');
  }
}

export class FakeFrames {
  #next = 1;
  readonly pending = new Map<number, (timeMs: number) => void>();
  requested = 0;
  cancelled = 0;

  request = (callback: (timeMs: number) => void): number => {
    const id = this.#next++;
    this.requested += 1;
    this.pending.set(id, callback);
    return id;
  };

  cancel = (id: number): void => {
    if (this.pending.delete(id)) this.cancelled += 1;
  };

  flush(timeMs = 0): void {
    const callbacks = [...this.pending.values()];
    this.pending.clear();
    for (const callback of callbacks) callback(timeMs);
  }
}
