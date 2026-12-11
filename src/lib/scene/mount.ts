import { composeActII, describeViewport, stillProgress } from '../paint/composition';
import {
  activeDrops,
  addDrop,
  ambientDelayMs,
  ambientDrop,
  createDrop,
  packDrops,
  type DropEvent,
} from '../paint/drops';
import type { ActIIScene } from '../paint/types';
import { createPainter } from './gl/painter';
import { createInput } from './input';
import { createLoop } from './loop';
import { cappedDpr, rectOf } from './viewport';

export const paintSeed = 20261211;
export const dropEventName = 'calm:drop';

export interface MountOptions {
  readonly stage: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly reserves: readonly Element[];
  readonly onLive: () => void;
}

export interface Mounted {
  readonly events: EventTarget;
  onDrop(listener: (drop: DropEvent) => void): () => void;
  destroy(): void;
}

interface Activity {
  isActive(): boolean;
  destroy(): void;
}

function watchActivity(canvas: Element, onChange: () => void): Activity {
  let inView = true;
  const observer =
    typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver((entries) => {
          const latest = entries[entries.length - 1];
          if (!latest) return;
          inView = latest.isIntersecting;
          onChange();
        });
  observer?.observe(canvas);
  const onVisibility = (): void => onChange();
  document.addEventListener('visibilitychange', onVisibility);
  return {
    isActive: () => inView && document.visibilityState === 'visible',
    destroy() {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}

function ignoresTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[data-reserve], a, button, input, select, textarea') !== null;
}

export function mount({ stage, canvas, reserves, onLive }: MountOptions): Mounted | null {
  const painter = createPainter(canvas);
  if (!painter) return null;
  const coarsePointer = window.matchMedia('(pointer: coarse)').matches;

  let scene: ActIIScene | null = null;
  let sceneWidth = 0;
  let sceneHeight = 0;
  let sceneDpr = 0;
  let drops: readonly DropEvent[] = [];
  let live = false;
  let destroyed = false;
  let ambientIndex = 0;
  let ambientTimer = 0;

  const activity = watchActivity(canvas, () => loop.invalidate());

  function draw(timeMs: number): void {
    if (!painter) return;
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (width === 0 || height === 0) return;
    const dpr = cappedDpr(window.devicePixelRatio, coarsePointer);
    if (!scene || width !== sceneWidth || height !== sceneHeight || dpr !== sceneDpr) {
      sceneWidth = width;
      sceneHeight = height;
      sceneDpr = dpr;
      painter.resize(width, height, dpr);
      scene = composeActII({
        seed: paintSeed,
        progress: stillProgress,
        viewport: describeViewport(width, height),
        reserves: reserves.map(rectOf),
      });
    }
    drops = activeDrops(drops, timeMs);
    painter.paint(scene, packDrops(drops, timeMs, scene.aspect));
    if (!live) {
      live = true;
      requestAnimationFrame(onLive);
    }
    if (drops.length > 0) loop.invalidate();
  }

  const loop = createLoop(draw, { isActive: () => !destroyed && activity.isActive() });

  function spawn(drop: DropEvent): void {
    drops = addDrop(drops, drop);
    stage.dispatchEvent(new CustomEvent<DropEvent>(dropEventName, { detail: drop }));
    loop.invalidate();
  }

  function scheduleAmbient(): void {
    ambientTimer = window.setTimeout(() => {
      if (destroyed) return;
      if (scene && activity.isActive()) spawn(ambientDrop(scene, paintSeed, ambientIndex, performance.now()));
      ambientIndex += 1;
      scheduleAmbient();
    }, ambientDelayMs(paintSeed, ambientIndex));
  }

  const input = createInput({
    target: window,
    bounds: () => stage.getBoundingClientRect(),
    isActive: () => activity.isActive(),
    now: () => performance.now(),
    ignores: ignoresTarget,
    onDrop: (request) => spawn(createDrop(request.x, request.y, request.intensity, performance.now())),
  });

  const onResize = (): void => loop.invalidate();
  window.addEventListener('resize', onResize);

  loop.start();
  scheduleAmbient();

  return {
    events: stage,
    onDrop(listener) {
      const handler = (event: Event): void => listener((event as CustomEvent<DropEvent>).detail);
      stage.addEventListener(dropEventName, handler);
      return () => stage.removeEventListener(dropEventName, handler);
    },
    destroy() {
      destroyed = true;
      window.clearTimeout(ambientTimer);
      window.removeEventListener('resize', onResize);
      input.destroy();
      activity.destroy();
      loop.destroy();
      painter.destroy();
    },
  };
}
