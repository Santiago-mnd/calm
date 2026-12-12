export const slowFrameMs = 22;
export const dropRunLength = 3;
export const maxFrameGapMs = 1000;
export const holeToleranceMs = 300;
export const segmentLengthMs = 20_000;

export type PerfWindowName = 'rest' | 'scroll' | 'touch' | 'long';

export interface PerfWindowSpec {
  readonly label: string;
  readonly durationMs: number | null;
}

export const perfWindowSpecs: Readonly<Record<PerfWindowName, PerfWindowSpec>> = {
  rest: { label: 'Reposo', durationMs: 20_000 },
  scroll: { label: 'Scroll', durationMs: 20_000 },
  touch: { label: 'Toques', durationMs: 20_000 },
  long: { label: 'Recorrido largo', durationMs: null },
};

export const perfWindowOrder: readonly PerfWindowName[] = ['rest', 'scroll', 'touch', 'long'];

export interface FrameStats {
  readonly samples: number;
  readonly fps: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly maxMs: number;
}

export interface PerfSegment extends FrameStats {
  readonly startMs: number;
  readonly activeMs: number;
  readonly holes: number;
  readonly holeMs: number;
}

export interface PerfWindowReport extends FrameStats {
  readonly name: PerfWindowName;
  readonly label: string;
  readonly running: boolean;
  readonly startedAtMs: number;
  readonly wallMs: number;
  readonly frames: number;
  readonly activeMs: number;
  readonly slowFrames: number;
  readonly drops: number;
  readonly droppedFrames: number;
  readonly gaps: number;
  readonly holes: number;
  readonly holeMs: number;
  readonly ambientDrops: number;
  readonly ambientFrames: number;
  readonly truncated: boolean;
  readonly quality: { readonly start: string | null; readonly end: string | null };
  readonly segments: readonly PerfSegment[];
}

export interface PerfReport {
  readonly info: Readonly<Record<string, string>>;
  readonly posterReference: string;
  readonly posterToLiveMs: readonly number[];
  readonly windows: readonly PerfWindowReport[];
}

export interface PerfLive {
  readonly name: PerfWindowName;
  readonly label: string;
  readonly elapsedMs: number;
  readonly durationMs: number | null;
  readonly frames: number;
  readonly activeMs: number;
  readonly gaps: number;
  readonly holes: number;
  readonly fps: number;
  readonly slowFrames: number;
}

export interface Perf {
  frame(timeMs: number): number | null;
  interrupt(): void;
  input(timeMs: number): void;
  liveDrop(timeMs: number, lifeMs: number): void;
  ambientDrop(timeMs: number, lifeMs: number): void;
  posterShown(timeMs: number): void;
  setInfo(key: string, value: string | number): void;
  start(name: PerfWindowName, nowMs: number): void;
  stop(nowMs: number): void;
  live(nowMs: number): PerfLive | null;
  report(nowMs: number): PerfReport;
  subscribe(listener: () => void): () => void;
}

export interface PaintSource {
  getEntriesByName(name: string): ReadonlyArray<{ readonly startTime: number }>;
}

export interface PerfOptions {
  readonly userAgent?: string;
  readonly dpr?: number;
  readonly posterMs?: number;
  readonly paintSource?: PaintSource;
  readonly notifyEveryMs?: number;
  readonly segmentMs?: number;
  readonly maxSamples?: number;
}

export interface AgentDescription {
  readonly system: string;
  readonly browser: string;
}

export function percentile(sorted: readonly number[], percent: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.ceil((percent / 100) * sorted.length) - 1;
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank))] ?? 0;
}

export function summarize(deltas: readonly number[]): FrameStats {
  if (deltas.length === 0) return { samples: 0, fps: 0, p50Ms: 0, p95Ms: 0, maxMs: 0 };
  const sorted = [...deltas].sort((a, b) => a - b);
  const total = deltas.reduce((sum, delta) => sum + delta, 0);
  return {
    samples: deltas.length,
    fps: total > 0 ? (deltas.length * 1000) / total : 0,
    p50Ms: percentile(sorted, 50),
    p95Ms: percentile(sorted, 95),
    maxMs: sorted[sorted.length - 1] ?? 0,
  };
}

export interface DropCount {
  readonly drops: number;
  readonly droppedFrames: number;
  readonly slowFrames: number;
}

export function groupDrops(deltas: readonly number[], breaks: readonly number[] = []): DropCount {
  const cuts = new Set(breaks);
  let run = 0;
  let drops = 0;
  let droppedFrames = 0;
  let slowFrames = 0;
  const flush = (): void => {
    if (run >= dropRunLength) {
      drops += 1;
      droppedFrames += run;
    }
    run = 0;
  };
  deltas.forEach((delta, index) => {
    if (cuts.has(index)) flush();
    if (delta > slowFrameMs) {
      run += 1;
      slowFrames += 1;
    } else {
      flush();
    }
  });
  flush();
  return { drops, droppedFrames, slowFrames };
}

export function firstContentfulPaintMs(source?: PaintSource): number | null {
  const reader = source ?? (typeof performance === 'undefined' ? undefined : performance);
  const entry = reader?.getEntriesByName('first-contentful-paint')[0];
  return entry ? entry.startTime : null;
}

export function describeAgent(userAgent: string): AgentDescription {
  const system = (() => {
    const ios = /(?:iPhone|iPad|iPod).*? OS (\d+)[_.](\d+)/.exec(userAgent);
    if (ios) return `iOS ${ios[1]}.${ios[2]}`;
    const android = /Android (\d+(?:\.\d+)*)/.exec(userAgent);
    if (android) return `Android ${android[1]}`;
    const windows = /Windows NT (\d+\.\d+)/.exec(userAgent);
    if (windows) return `Windows NT ${windows[1]}`;
    if (/Mac OS X/.test(userAgent)) return 'macOS';
    if (/Linux/.test(userAgent)) return 'Linux';
    return 'desconocido';
  })();
  const browser = (() => {
    const versioned = (pattern: RegExp, name: string): string | null => {
      const match = pattern.exec(userAgent);
      return match ? `${name} ${match[1]}` : null;
    };
    return (
      versioned(/Edg\/(\d+(?:\.\d+)*)/, 'Edge') ??
      versioned(/OPR\/(\d+(?:\.\d+)*)/, 'Opera') ??
      versioned(/(?:Firefox|FxiOS)\/(\d+(?:\.\d+)*)/, 'Firefox') ??
      versioned(/CriOS\/(\d+(?:\.\d+)*)/, 'Chrome (iOS)') ??
      versioned(/Chrome\/(\d+(?:\.\d+)*)/, 'Chrome') ??
      versioned(/Version\/(\d+(?:\.\d+)*).*Safari/, 'Safari') ??
      'desconocido'
    );
  })();
  return { system, browser };
}

interface WindowState {
  readonly name: PerfWindowName;
  readonly startedAtMs: number;
  readonly qualityStart: string | null;
  readonly deltas: number[];
  readonly stamps: number[];
  readonly breaks: number[];
  readonly holeStamps: number[];
  readonly holeLengths: number[];
  frames: number;
  activeMs: number;
  slowFrames: number;
  gaps: number;
  holeMs: number;
  ambientDrops: number;
  ambientFrames: number;
  truncated: boolean;
}

export function createPerf(options: PerfOptions = {}): Perf {
  const notifyEveryMs = options.notifyEveryMs ?? 500;
  const segmentMs = options.segmentMs ?? segmentLengthMs;
  const maxSamples = options.maxSamples ?? 120_000;
  const agent = describeAgent(options.userAgent ?? (typeof navigator === 'undefined' ? '' : navigator.userAgent));
  const dpr = options.dpr ?? (typeof devicePixelRatio === 'undefined' ? null : devicePixelRatio);
  const paintMs = options.posterMs === undefined ? firstContentfulPaintMs(options.paintSource) : null;
  const posterReference =
    options.posterMs !== undefined
      ? 'indicado a mano'
      : paintMs !== null
        ? 'primer contenido pintado'
        : 'inicio de la navegación';
  const info = new Map<string, string>([
    ['system', agent.system],
    ['browser', agent.browser],
    ['userAgent', options.userAgent ?? (typeof navigator === 'undefined' ? '' : navigator.userAgent)],
  ]);
  if (dpr !== null) info.set('dpr', String(dpr));

  const listeners = new Set<() => void>();
  const closed = new Map<PerfWindowName, PerfWindowReport>();
  const posterToLive: number[] = [];
  let awaitingLiveFrom: number | null = options.posterMs ?? paintMs ?? 0;
  let lastFrameMs: number | null = null;
  let active: WindowState | null = null;
  let lastNotifyMs = Number.NEGATIVE_INFINITY;
  let ambientUntilMs = Number.NEGATIVE_INFINITY;
  let activeEndMs = Number.NEGATIVE_INFINITY;
  let idleSinceFrameMs = 0;

  function notify(): void {
    for (const listener of [...listeners]) listener();
  }

  function markGap(): void {
    if (active) {
      active.gaps += 1;
      active.breaks.push(active.deltas.length);
    }
  }

  function markHole(state: WindowState, timeMs: number, lengthMs: number): void {
    state.gaps += 1;
    state.holeMs += lengthMs;
    state.breaks.push(state.deltas.length);
    state.holeStamps.push(timeMs - state.startedAtMs);
    state.holeLengths.push(lengthMs);
  }

  function markActivity(timeMs: number, lifeMs: number): void {
    const from = Math.max(activeEndMs, lastFrameMs ?? Number.NEGATIVE_INFINITY);
    const idle = timeMs - from;
    if (Number.isFinite(idle) && idle > idleSinceFrameMs) idleSinceFrameMs = idle;
    activeEndMs = Math.max(activeEndMs, timeMs + lifeMs);
  }

  function buildSegments(state: WindowState, wallMs: number): PerfSegment[] {
    const spec = perfWindowSpecs[state.name];
    const lastStamp = Math.max(state.stamps.at(-1) ?? 0, state.holeStamps.at(-1) ?? 0);
    const reached = Math.max(Math.floor(lastStamp / segmentMs), Math.floor(Math.max(0, wallMs - 1000) / segmentMs));
    const last = spec.durationMs === null ? reached : Math.min(reached, Math.max(0, Math.ceil(spec.durationMs / segmentMs) - 1));
    const groups = Array.from({ length: last + 1 }, () => ({ deltas: [] as number[], holes: 0, holeMs: 0 }));
    const place = (stamp: number): (typeof groups)[number] | undefined =>
      groups[Math.min(last, Math.floor(stamp / segmentMs))];
    state.deltas.forEach((delta, index) => place(state.stamps[index] ?? 0)?.deltas.push(delta));
    state.holeStamps.forEach((stamp, index) => {
      const group = place(stamp);
      if (!group) return;
      group.holes += 1;
      group.holeMs += state.holeLengths[index] ?? 0;
    });
    return groups.map((group, bucket) => ({
      startMs: bucket * segmentMs,
      activeMs: group.deltas.reduce((sum, delta) => sum + delta, 0),
      holes: group.holes,
      holeMs: group.holeMs,
      ...summarize(group.deltas),
    }));
  }

  function buildReport(state: WindowState, endedAtMs: number, running: boolean): PerfWindowReport {
    const spec = perfWindowSpecs[state.name];
    const stats = summarize(state.deltas);
    const drops = groupDrops(state.deltas, state.breaks);
    const wallMs = Math.max(0, endedAtMs - state.startedAtMs);
    const segments = buildSegments(state, wallMs);
    return {
      ...stats,
      name: state.name,
      label: spec.label,
      running,
      startedAtMs: state.startedAtMs,
      wallMs,
      frames: state.frames,
      activeMs: state.activeMs,
      slowFrames: drops.slowFrames,
      drops: drops.drops,
      droppedFrames: drops.droppedFrames,
      gaps: state.gaps,
      holes: state.holeStamps.length,
      holeMs: state.holeMs,
      ambientDrops: state.ambientDrops,
      ambientFrames: state.ambientFrames,
      truncated: state.truncated,
      quality: { start: state.qualityStart, end: info.get('quality') ?? null },
      segments,
    };
  }

  function close(endedAtMs: number): void {
    if (!active) return;
    closed.set(active.name, buildReport(active, endedAtMs, false));
    active = null;
    notify();
  }

  function addToWindow(timeMs: number, delta: number | null): void {
    const state = active;
    if (!state || timeMs < state.startedAtMs) return;
    state.frames += 1;
    if (timeMs <= ambientUntilMs) state.ambientFrames += 1;
    if (delta === null) return;
    state.activeMs += delta;
    if (delta > slowFrameMs) state.slowFrames += 1;
    if (state.deltas.length >= maxSamples) {
      state.truncated = true;
      return;
    }
    state.deltas.push(delta);
    state.stamps.push(timeMs - state.startedAtMs);
  }

  return {
    frame(timeMs) {
      let measured: number | null = null;
      if (lastFrameMs !== null) {
        const delta = timeMs - lastFrameMs;
        const idle = Math.max(idleSinceFrameMs, timeMs - Math.max(activeEndMs, lastFrameMs));
        if (delta > maxFrameGapMs) markGap();
        else if (delta > 0 && idle > holeToleranceMs) {
          if (active && timeMs >= active.startedAtMs) markHole(active, timeMs, delta);
        } else if (delta > 0) measured = delta;
      }
      idleSinceFrameMs = 0;
      lastFrameMs = timeMs;
      if (awaitingLiveFrom !== null) {
        posterToLive.push(Math.max(0, timeMs - awaitingLiveFrom));
        awaitingLiveFrom = null;
        notify();
      }
      addToWindow(timeMs, measured);
      const spec = active ? perfWindowSpecs[active.name] : null;
      if (active && spec && spec.durationMs !== null && timeMs - active.startedAtMs >= spec.durationMs) {
        close(timeMs);
      } else if (active && timeMs - lastNotifyMs >= notifyEveryMs) {
        lastNotifyMs = timeMs;
        notify();
      }
      return measured;
    },
    interrupt() {
      if (lastFrameMs !== null) markGap();
      lastFrameMs = null;
    },
    input(timeMs) {
      markActivity(timeMs, 0);
    },
    liveDrop(timeMs, lifeMs) {
      markActivity(timeMs, lifeMs);
    },
    ambientDrop(timeMs, lifeMs) {
      markActivity(timeMs, lifeMs);
      ambientUntilMs = Math.max(ambientUntilMs, timeMs + lifeMs);
      if (active && timeMs >= active.startedAtMs) active.ambientDrops += 1;
    },
    posterShown(timeMs) {
      if (lastFrameMs !== null) markGap();
      lastFrameMs = null;
      awaitingLiveFrom = timeMs;
    },
    setInfo(key, value) {
      info.set(key, String(value));
      notify();
    },
    start(name, nowMs) {
      if (active) close(nowMs);
      active = {
        name,
        startedAtMs: nowMs,
        qualityStart: info.get('quality') ?? null,
        deltas: [],
        stamps: [],
        breaks: [],
        holeStamps: [],
        holeLengths: [],
        frames: 0,
        activeMs: 0,
        slowFrames: 0,
        gaps: 0,
        holeMs: 0,
        ambientDrops: 0,
        ambientFrames: 0,
        truncated: false,
      };
      lastNotifyMs = nowMs;
      notify();
    },
    stop(nowMs) {
      close(nowMs);
    },
    live(nowMs) {
      if (!active) return null;
      const spec = perfWindowSpecs[active.name];
      return {
        name: active.name,
        label: spec.label,
        elapsedMs: Math.max(0, nowMs - active.startedAtMs),
        durationMs: spec.durationMs,
        frames: active.frames,
        activeMs: active.activeMs,
        gaps: active.gaps,
        holes: active.holeStamps.length,
        fps: active.activeMs > 0 ? (active.deltas.length * 1000) / active.activeMs : 0,
        slowFrames: active.slowFrames,
      };
    },
    report(nowMs) {
      const windows: PerfWindowReport[] = [];
      for (const name of perfWindowOrder) {
        if (active && active.name === name) windows.push(buildReport(active, nowMs, true));
        else {
          const done = closed.get(name);
          if (done) windows.push(done);
        }
      }
      return {
        info: Object.fromEntries(info),
        posterReference,
        posterToLiveMs: [...posterToLive],
        windows,
      };
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const infoLabels: ReadonlyArray<readonly [string, string]> = [
  ['device', 'Dispositivo'],
  ['system', 'Sistema'],
  ['browser', 'Navegador'],
  ['dpr', 'DPR'],
  ['canvas', 'Lienzo'],
  ['passes', 'Pasadas'],
  ['quality', 'Calidad'],
  ['userAgent', 'User agent'],
];

function fixed(value: number): string {
  return value.toFixed(1);
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

function formatWindow(window: PerfWindowReport): string[] {
  const lines = [`${window.label} · ${seconds(window.wallMs)}${window.running ? ' (en curso)' : ''}`];
  lines.push(`  tiempo activo: ${seconds(window.activeMs)} · cuadros dibujados: ${window.frames} · cortes: ${window.gaps}`);
  if (window.samples === 0) {
    lines.push('  sin cuadros medidos: fps y p95 sin dato');
  } else {
    lines.push(
      `  fps: ${fixed(window.fps)} · p50: ${fixed(window.p50Ms)} ms · p95: ${fixed(window.p95Ms)} ms · máx: ${fixed(window.maxMs)} ms`,
    );
  }
  lines.push(
    `  huecos (más de ${holeToleranceMs} ms sin entrada ni gota viva, fuera del tiempo activo y del p95): ${window.holes} · ${seconds(window.holeMs)}`,
  );
  lines.push(
    `  caídas agrupadas (${dropRunLength} o más cuadros seguidos sobre ${slowFrameMs} ms): ${window.drops} (${window.droppedFrames} cuadros) · cuadros sobre ${slowFrameMs} ms: ${window.slowFrames}`,
  );
  lines.push(
    `  gotas autónomas: ${window.ambientDrops} · cuadros dentro de su vida: ${window.ambientFrames} · fuera de ella: ${window.frames - window.ambientFrames}`,
  );
  if (window.quality.start !== null || window.quality.end !== null) {
    lines.push(`  calidad: ${window.quality.start ?? 'sin dato'} → ${window.quality.end ?? 'sin dato'}`);
  }
  if (window.truncated) lines.push('  aviso: se llegó al tope de muestras y las últimas no se guardaron');
  if (window.segments.length > 1) {
    lines.push('  por tramos:');
    for (const segment of window.segments) {
      const holes = `huecos ${segment.holes} (${seconds(segment.holeMs)})`;
      lines.push(
        segment.samples === 0
          ? `    ${seconds(segment.startMs)}: sin muestras · ${holes}`
          : `    ${seconds(segment.startMs)}: activo ${seconds(segment.activeMs)} · fps ${fixed(segment.fps)} · p50 ${fixed(segment.p50Ms)} ms · p95 ${fixed(segment.p95Ms)} ms · ${holes}`,
      );
    }
  }
  return lines;
}

export function formatPerfReport(report: PerfReport): string {
  const lines = ['Calm · medidor ?perf'];
  const known = new Set(infoLabels.map(([key]) => key));
  for (const [key, label] of infoLabels) {
    const value = report.info[key];
    if (value !== undefined && value !== '') lines.push(`${label}: ${value}`);
    else if (key === 'device') lines.push(`${label}: sin anotar`);
  }
  for (const [key, value] of Object.entries(report.info)) {
    if (!known.has(key)) lines.push(`${key}: ${value}`);
  }
  if (report.posterToLiveMs.length === 0) {
    lines.push('Póster → primer cuadro vivo: sin cuadro vivo todavía');
  } else {
    const [first, ...rest] = report.posterToLiveMs;
    lines.push(`Póster → primer cuadro vivo: ${Math.round(first ?? 0)} ms (desde el ${report.posterReference})`);
    if (rest.length > 0) {
      lines.push(`Recuperaciones tras perder el contexto: ${rest.map((ms) => `${Math.round(ms)} ms`).join(', ')}`);
    }
  }
  if (report.windows.length === 0) lines.push('', 'Sin ventanas medidas todavía');
  for (const window of report.windows) lines.push('', ...formatWindow(window));
  return lines.join('\n');
}
