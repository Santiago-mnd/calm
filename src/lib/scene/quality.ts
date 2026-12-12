import { maxFrameGapMs, percentile, slowFrameMs } from '../perf';

export interface QualityLevel {
  readonly index: number;
  readonly name: string;
  readonly label: string;
  readonly resolutionScale: number;
  readonly dprCap: number;
}

export const qualityLevels = [
  { index: 0, name: 'high', label: 'alta', resolutionScale: 1, dprCap: 2 },
  { index: 1, name: 'medium', label: 'media', resolutionScale: 0.85, dprCap: 1.5 },
  { index: 2, name: 'low', label: 'baja', resolutionScale: 0.7, dprCap: 1.25 },
  { index: 3, name: 'lowest', label: 'mínima', resolutionScale: 0.6, dprCap: 1 },
] as const satisfies readonly QualityLevel[];

export const highestQualityLevel: QualityLevel = qualityLevels[0];
export const lowestQualityLevel: QualityLevel = qualityLevels[3];

export interface QualityTuning {
  readonly downMs: number;
  readonly downWindow: number;
  readonly downShare: number;
  readonly upMs: number;
  readonly upWindow: number;
  readonly upShare: number;
  readonly settleFrames: number;
  readonly probationFrames: number;
  readonly retryFrames: number;
  readonly maxRetryFactor: number;
  readonly cadenceGain: number;
  readonly reprobeGain: number;
  readonly reprobeBlocks: number;
}

export const defaultQualityTuning: QualityTuning = {
  downMs: slowFrameMs,
  downWindow: 30,
  downShare: 0.25,
  upMs: 18,
  upWindow: 240,
  upShare: 0.05,
  settleFrames: 8,
  probationFrames: 600,
  retryFrames: 1800,
  maxRetryFactor: 8,
  cadenceGain: 0.1,
  reprobeGain: 0.25,
  reprobeBlocks: 3,
};

export interface QualityOptions {
  readonly tuning?: Partial<QualityTuning>;
  readonly initialLevel?: number;
}

export type QualityListener = (level: QualityLevel, previous: QualityLevel) => void;

export interface Quality {
  level(): QualityLevel;
  record(frameMs: number): void;
  frame(timeMs: number): void;
  interrupt(): void;
  lock(index: number | null): void;
  isLocked(): boolean;
  subscribe(listener: QualityListener): () => void;
}

export function effectiveDpr(level: QualityLevel, baseDpr: number): number {
  return Math.min(baseDpr, level.dprCap) * level.resolutionScale;
}

export function qualityText(level: QualityLevel, locked = false): string {
  return locked ? `${level.index} (${level.label}, fija)` : `${level.index} (${level.label})`;
}

export function qualityFromSearch(search: string): number | null {
  const raw = new URLSearchParams(search).get('quality');
  return raw !== null && /^[0-3]$/.test(raw) ? Number(raw) : null;
}

interface BlockStats {
  readonly median: number;
  readonly p90: number;
  readonly slowShare: number;
}

function statsOf(times: readonly number[], slowCount: number): BlockStats {
  if (times.length === 0) return { median: 0, p90: 0, slowShare: 0 };
  const sorted = [...times].sort((a, b) => a - b);
  return {
    median: sorted[Math.floor((sorted.length - 1) / 2)] ?? 0,
    p90: percentile(sorted, 90),
    slowShare: slowCount / times.length,
  };
}

function improved(next: BlockStats, before: BlockStats, gain: number): boolean {
  const keep = 1 - gain;
  return next.median <= before.median * keep || next.p90 <= before.p90 * keep || next.slowShare <= before.slowShare * keep;
}

function worsened(next: BlockStats, before: BlockStats, gain: number): boolean {
  const grow = 1 + gain;
  return next.median >= before.median * grow || next.p90 >= before.p90 * grow || next.slowShare >= before.slowShare * grow;
}

function levelAt(index: number): QualityLevel {
  const clamped = Math.min(qualityLevels.length - 1, Math.max(0, Math.round(index)));
  return qualityLevels[clamped] ?? highestQualityLevel;
}

export function createQuality(options: QualityOptions = {}): Quality {
  const tuning: QualityTuning = { ...defaultQualityTuning, ...options.tuning };
  const lastIndex = qualityLevels.length - 1;
  const listeners = new Set<QualityListener>();
  let current = levelAt(options.initialLevel ?? 0);
  let lockedAt: number | null = null;
  let lastFrameMs: number | null = null;
  let settle = tuning.settleFrames;
  let downSeen = 0;
  let downSlow = 0;
  let downTimes: number[] = [];
  let upSeen = 0;
  let upSlow = 0;
  let sinceChange = 0;
  let lastChange: 'up' | 'down' | null = null;
  let failedUpgrades = 0;
  let upBlocked = 0;
  let cadenceBefore: BlockStats | null = null;
  let cadenceLimited = false;
  let limitedAt: BlockStats | null = null;
  let worseBlocks = 0;

  function resetBlocks(): void {
    downSeen = 0;
    downSlow = 0;
    downTimes = [];
    upSeen = 0;
    upSlow = 0;
  }

  function move(index: number, direction: 'up' | 'down' | null): void {
    const next = levelAt(index);
    if (next === current) return;
    const previous = current;
    current = next;
    lastChange = direction;
    sinceChange = 0;
    settle = tuning.settleFrames;
    resetBlocks();
    if (direction === 'up') releaseLimit();
    for (const listener of [...listeners]) listener(next, previous);
  }

  function releaseLimit(): void {
    cadenceBefore = null;
    cadenceLimited = false;
    limitedAt = null;
    worseBlocks = 0;
  }

  function degrade(block: BlockStats): void {
    cadenceBefore = block;
    if (lastChange === 'up' && sinceChange < tuning.probationFrames) {
      failedUpgrades += 1;
      upBlocked = tuning.retryFrames * Math.min(2 ** (failedUpgrades - 1), tuning.maxRetryFactor);
    } else {
      failedUpgrades = 0;
    }
    move(current.index + 1, 'down');
  }

  function record(frameMs: number): void {
    if (lockedAt !== null || !(frameMs > 0)) return;
    if (settle > 0) {
      settle -= 1;
      return;
    }
    sinceChange += 1;
    if (upBlocked > 0) upBlocked -= 1;
    downSeen += 1;
    downTimes.push(frameMs);
    if (frameMs > tuning.downMs) downSlow += 1;
    upSeen += 1;
    if (frameMs > tuning.upMs) upSlow += 1;
    if (downSeen >= tuning.downWindow) {
      const block = statsOf(downTimes, downSlow);
      const slow = block.slowShare > tuning.downShare;
      const reference = cadenceBefore;
      cadenceBefore = null;
      downSeen = 0;
      downSlow = 0;
      downTimes = [];
      if (cadenceLimited && limitedAt !== null) {
        worseBlocks = slow && worsened(block, limitedAt, tuning.reprobeGain) ? worseBlocks + 1 : 0;
        if (worseBlocks >= tuning.reprobeBlocks) releaseLimit();
      }
      if (slow && current.index < lastIndex && !cadenceLimited) {
        if (reference !== null && !improved(block, reference, tuning.cadenceGain)) {
          cadenceLimited = true;
          limitedAt = block;
          worseBlocks = 0;
        } else {
          degrade(block);
          return;
        }
      }
    }
    if (upSeen >= tuning.upWindow) {
      const calm = upSlow / upSeen <= tuning.upShare;
      upSeen = 0;
      upSlow = 0;
      if (calm && current.index > 0 && upBlocked === 0) move(current.index - 1, 'up');
    }
  }

  function interrupt(): void {
    lastFrameMs = null;
  }

  return {
    level() {
      return current;
    },
    record,
    frame(timeMs) {
      if (lastFrameMs === null) {
        lastFrameMs = timeMs;
        return;
      }
      const delta = timeMs - lastFrameMs;
      lastFrameMs = timeMs;
      if (delta > maxFrameGapMs) return;
      record(delta);
    },
    interrupt,
    lock(index) {
      if (index === null) {
        lockedAt = null;
        settle = tuning.settleFrames;
        resetBlocks();
        releaseLimit();
        return;
      }
      lockedAt = levelAt(index).index;
      move(lockedAt, null);
    },
    isLocked() {
      return lockedAt !== null;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
