export type StealPolicy = 'oldest' | 'quietest' | 'reject';

export interface VoiceLimits {
  maxVoices: number;
  minIntervalSeconds: number;
  steal: StealPolicy;
}

export const defaultVoiceLimits: VoiceLimits = {
  maxVoices: 5,
  minIntervalSeconds: 0.09,
  steal: 'quietest',
};

export interface Voice {
  startTime: number;
  endTime: number;
  peak: number;
  decaySeconds: number;
  release(time: number): void;
}

export type VoiceDecision = { play: true; stolen: Voice | null } | { play: false; reason: 'interval' | 'full' };

export interface VoicePool {
  request(time: number): VoiceDecision;
  commit(voice: Voice): void;
  clear(time: number): void;
  count(time: number): number;
}

export function voiceLevel(voice: Voice, time: number): number {
  return voice.peak * Math.exp(-Math.max(0, time - voice.startTime) / voice.decaySeconds);
}

function pick(voices: Voice[], policy: StealPolicy, time: number): Voice | null {
  if (policy === 'reject') return null;
  let chosen: Voice | null = null;
  for (const voice of voices) {
    if (!chosen) {
      chosen = voice;
    } else if (policy === 'oldest' ? voice.startTime < chosen.startTime : voiceLevel(voice, time) < voiceLevel(chosen, time)) {
      chosen = voice;
    }
  }
  return chosen;
}

export function createVoicePool(overrides: Partial<VoiceLimits> = {}): VoicePool {
  const limits: VoiceLimits = { ...defaultVoiceLimits, ...overrides };
  let active: Voice[] = [];
  let lastStart = Number.NEGATIVE_INFINITY;

  function prune(time: number): void {
    active = active.filter((voice) => voice.endTime > time);
  }

  return {
    request(time: number): VoiceDecision {
      prune(time);
      if (Math.abs(time - lastStart) < limits.minIntervalSeconds) return { play: false, reason: 'interval' };
      let stolen: Voice | null = null;
      if (active.length >= limits.maxVoices) {
        stolen = pick(active, limits.steal, time);
        if (!stolen) return { play: false, reason: 'full' };
        stolen.release(time);
        active = active.filter((voice) => voice !== stolen);
      }
      lastStart = time;
      return { play: true, stolen };
    },
    commit(voice: Voice): void {
      active.push(voice);
    },
    clear(time: number): void {
      for (const voice of active) voice.release(time);
      active = [];
    },
    count(time: number): number {
      prune(time);
      return active.length;
    },
  };
}
