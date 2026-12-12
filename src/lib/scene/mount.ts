import { composeActII, describeViewport, stillProgress } from '../paint/composition';
import { ambientDelayMs, ambientDrop, createDrop, type DropEvent } from '../paint/drops';
import { limits } from '../paint/limits';
import type { ActIIScene } from '../paint/types';
import type { Perf } from '../perf';
import {
  canSpawnAutonomousDrop,
  canSpawnUserDrop,
  dropStyle,
  isMotionFrozen,
  type Prefs,
  type PrefsState,
} from '../prefs';
import { createRunGate } from '../run-gate';
import { createScrollTracker } from '../scroll';
import { createContextGuard, type ContextTarget } from './gl/context';
import { createPainter, type Painter } from './gl/painter';
import { createInput } from './input';
import { createLoop } from './loop';
import type { Quality } from './quality';
import {
  hasFixedDrops,
  livePaintDrops,
  packPaintDrops,
  shiftDrops,
  withoutExpanding,
  type PaintDrop,
  type PaintDropStyle,
} from './still-drops';
import { cappedDpr, rectOf } from './viewport';

export const paintSeed = 20261211;
export const dropEventName = 'calm:drop';

export interface Instruments {
  quality: Pick<Quality, 'frame' | 'interrupt'> | null;
  perf: Pick<Perf, 'frame' | 'interrupt' | 'posterShown' | 'setInfo'> | null;
  dpr: ((baseDpr: number) => number) | null;
}

export type PosterState = 'pending' | 'live';

export interface MountOptions {
  readonly stage: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly tramo: Element | null;
  readonly reserves: readonly Element[];
  readonly prefs: Prefs;
  readonly instruments: Instruments;
  readonly setScene: (state: PosterState) => void;
}

export interface Mounted {
  readonly events: EventTarget;
  onDrop(listener: (drop: DropEvent) => void): () => void;
  remeasure(): void;
  reportInstruments(): void;
  destroy(): void;
}

const neutralState: PrefsState = { reducedMotion: false, paused: false, soundOn: false };
const viewOnly = { getState: () => neutralState, subscribe: () => () => undefined };

function ignoresTarget(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest('[data-reserve], [data-perf-panel], a, button, input, select, textarea') !== null
  );
}

export function mount({ stage, canvas, tramo, reserves, prefs, instruments, setScene }: MountOptions): Mounted | null {
  const coarsePointer = window.matchMedia('(pointer: coarse)').matches;
  const view = createRunGate(canvas, { prefs: viewOnly });

  let drops: PaintDrop[] = [];
  let scene: ActIIScene | null = null;
  let preparedFor: Painter | null = null;
  let sceneWidth = 0;
  let sceneHeight = 0;
  let sceneCanvasHeight = 0;
  let sceneProgress = stillProgress;
  let sceneDpr = 0;
  let reservesDirty = false;
  let stillPending = true;
  let revealPending = false;
  let destroyed = false;
  let ambientIndex = 0;
  let ambientTimer = 0;
  let lastPaintMs = performance.now();
  let frozenAt: number | null = isMotionFrozen(prefs.getState()) ? lastPaintMs : null;
  let reportedTo: unknown = null;
  let reportedSize = '';

  function frameAllowed(): boolean {
    if (destroyed || !view.isActive()) return false;
    return !isMotionFrozen(prefs.getState()) || stillPending;
  }

  const loop = createLoop(draw, { isActive: frameAllowed });

  function requestStill(): void {
    stillPending = true;
    loop.invalidate();
  }

  function goIdle(): void {
    instruments.perf?.interrupt();
    instruments.quality?.interrupt();
  }

  const scroll = tramo
    ? createScrollTracker(tramo, { mode: 'pinned', viewportHeight: () => canvas.getBoundingClientRect().height })
    : null;

  function currentProgress(): number {
    return scroll ? scroll.progress() : stillProgress;
  }

  function currentDpr(): number {
    const base = cappedDpr(window.devicePixelRatio, coarsePointer);
    return instruments.dpr ? instruments.dpr(base) : base;
  }

  function prepare(painter: Painter): boolean {
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (width === 0 || height === 0) return false;
    const canvasHeight = canvas.clientHeight > 0 ? canvas.clientHeight : height;
    const dpr = currentDpr();
    const progress = currentProgress();
    const resized =
      preparedFor !== painter ||
      width !== sceneWidth ||
      height !== sceneHeight ||
      canvasHeight !== sceneCanvasHeight ||
      dpr !== sceneDpr;
    if (!resized && !reservesDirty && scene && progress === sceneProgress) return true;
    if (resized) {
      painter.resize(width, canvasHeight, dpr);
      preparedFor = painter;
      sceneWidth = width;
      sceneHeight = height;
      sceneCanvasHeight = canvasHeight;
      sceneDpr = dpr;
    }
    sceneProgress = progress;
    scene = composeActII({
      seed: paintSeed,
      progress,
      viewport: describeViewport(width, height),
      reserves: reserves.map(rectOf),
    });
    reservesDirty = false;
    return true;
  }

  function report(painter: Painter): void {
    const perf = instruments.perf;
    if (!perf) return;
    const stats = painter.stats();
    const size = `${stats.drawingBuffer[0]}×${stats.drawingBuffer[1]} px (escala ${sceneDpr.toFixed(2)})`;
    if (reportedTo === perf && reportedSize === size) return;
    reportedTo = perf;
    reportedSize = size;
    perf.setInfo('canvas', size);
    perf.setInfo('passes', stats.fullscreenPasses);
  }

  function render(painter: Painter, timeMs: number): boolean {
    if (!prepare(painter) || !scene) return false;
    const paintMs = frozenAt ?? timeMs;
    drops = livePaintDrops(drops, paintMs, timeMs);
    painter.paint(scene, packPaintDrops(drops, paintMs, timeMs, scene.aspect));
    lastPaintMs = paintMs;
    if (revealPending) {
      revealPending = false;
      requestAnimationFrame(() => {
        if (!destroyed && guard.state() === 'live') setScene('live');
      });
    }
    return true;
  }

  function draw(timeMs: number): void {
    const painter = guard.painter();
    if (!painter) return;
    stillPending = false;
    if (!render(painter, timeMs)) return;
    instruments.perf?.frame(timeMs);
    instruments.quality?.frame(timeMs);
    report(painter);
    if (isMotionFrozen(prefs.getState())) stillPending = hasFixedDrops(drops, timeMs);
    if (stillPending || (!isMotionFrozen(prefs.getState()) && drops.length > 0)) loop.invalidate();
    else goIdle();
  }

  const contextTarget: ContextTarget = {
    addEventListener: (type, listener) => canvas.addEventListener(type, listener),
    removeEventListener: (type, listener) => canvas.removeEventListener(type, listener),
  };

  const guard = createContextGuard<Painter>({
    target: contextTarget,
    loop,
    createPainter: () => createPainter(canvas),
    destroyPainter: (painter) => painter.destroy(),
    restore: (painter) => {
      preparedFor = null;
      stillPending = true;
      render(painter, performance.now());
    },
    showPoster: () => {
      revealPending = false;
      setScene('pending');
      instruments.perf?.posterShown(performance.now());
    },
    hidePoster: () => {
      revealPending = true;
    },
    countTextures: (painter) => painter.stats().liveTextures,
  });

  if (!guard.attach()) {
    scroll?.destroy();
    view.destroy();
    loop.destroy();
    return null;
  }

  function spawn(event: DropEvent, style: PaintDropStyle): void {
    drops = [...drops, { event, style, bornMs: event.timeMs }].slice(-limits.drops);
    stage.dispatchEvent(new CustomEvent<DropEvent>(dropEventName, { detail: event }));
    requestStill();
  }

  function ambientRuns(): boolean {
    return !destroyed && view.isActive() && canSpawnAutonomousDrop(prefs.getState());
  }

  function disarmAmbient(): void {
    window.clearTimeout(ambientTimer);
    ambientTimer = 0;
  }

  function armAmbient(): void {
    if (ambientTimer !== 0 || !ambientRuns()) return;
    ambientTimer = window.setTimeout(() => {
      ambientTimer = 0;
      if (!ambientRuns()) return;
      if (scene) spawn(ambientDrop(scene, paintSeed, ambientIndex, performance.now()), 'expanding');
      ambientIndex += 1;
      armAmbient();
    }, ambientDelayMs(paintSeed, ambientIndex));
  }

  function syncAmbient(): void {
    if (ambientRuns()) armAmbient();
    else disarmAmbient();
  }

  const input = createInput({
    target: window,
    bounds: () => stage.getBoundingClientRect(),
    isActive: () => view.isActive(),
    now: () => performance.now(),
    ignores: ignoresTarget,
    onDrop: (request) => {
      const state = prefs.getState();
      const style = dropStyle(state);
      if (!canSpawnUserDrop(state) || style === 'none') return;
      spawn(createDrop(request.x, request.y, request.intensity, performance.now()), style);
    },
  });

  const unsubscribePrefs = prefs.subscribe((state, previous) => {
    if (state.reducedMotion === previous.reducedMotion && state.paused === previous.paused) return;
    syncAmbient();
    const frozen = isMotionFrozen(state);
    const wasFrozen = isMotionFrozen(previous);
    if (state.reducedMotion && !previous.reducedMotion) drops = withoutExpanding(drops);
    if (frozen && !wasFrozen) {
      frozenAt = lastPaintMs;
      goIdle();
    } else if (!frozen && wasFrozen && frozenAt !== null) {
      drops = shiftDrops(drops, performance.now() - frozenAt);
      frozenAt = null;
    }
    requestStill();
  });

  const unsubscribeView = view.subscribe(() => {
    syncAmbient();
    if (view.isActive()) requestStill();
    else goIdle();
  });

  const reserveObserver =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          reservesDirty = true;
          requestStill();
        });
  for (const reserve of reserves) reserveObserver?.observe(reserve);

  const unsubscribeScroll = scroll ? scroll.subscribe(() => requestStill()) : null;

  const onResize = (): void => requestStill();
  const onPageShow = (): void => requestStill();
  window.addEventListener('resize', onResize);
  window.addEventListener('pageshow', onPageShow);

  syncAmbient();
  requestStill();

  return {
    events: stage,
    onDrop(listener) {
      const handler = (event: Event): void => listener((event as CustomEvent<DropEvent>).detail);
      stage.addEventListener(dropEventName, handler);
      return () => stage.removeEventListener(dropEventName, handler);
    },
    remeasure() {
      reservesDirty = true;
      requestStill();
    },
    reportInstruments() {
      const painter = guard.painter();
      if (painter && sceneDpr > 0) report(painter);
    },
    destroy() {
      destroyed = true;
      disarmAmbient();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pageshow', onPageShow);
      reserveObserver?.disconnect();
      unsubscribePrefs();
      unsubscribeView();
      unsubscribeScroll?.();
      scroll?.destroy();
      input.destroy();
      view.destroy();
      loop.destroy();
      guard.destroy();
    },
  };
}
