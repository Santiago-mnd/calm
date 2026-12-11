import { composeActII, describeViewport, stillProgress } from '../paint/composition';
import { createPainter } from './gl/painter';
import { cappedDpr, rectOf } from './viewport';

export const paintSeed = 20261211;

export interface MountOptions {
  readonly stage: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly reserves: readonly Element[];
  readonly onLive: () => void;
}

export function mount({ stage, canvas, reserves, onLive }: MountOptions): boolean {
  const painter = createPainter(canvas);
  if (!painter) return false;
  const coarsePointer = window.matchMedia('(pointer: coarse)').matches;

  function draw(): void {
    if (!painter) return;
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    if (width === 0 || height === 0) return;
    painter.resize(width, height, cappedDpr(window.devicePixelRatio, coarsePointer));
    painter.paint(
      composeActII({
        seed: paintSeed,
        progress: stillProgress,
        viewport: describeViewport(width, height),
        reserves: reserves.map(rectOf),
      }),
    );
  }

  draw();
  requestAnimationFrame(onLive);

  let pending = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(draw);
  });
  return true;
}
