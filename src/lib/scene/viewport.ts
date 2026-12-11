import type { Rect } from '../paint/types';

export const dprCaps = { phone: 1.5, desktop: 2 } as const;

export function cappedDpr(deviceDpr: number, coarsePointer: boolean): number {
  const cap = coarsePointer ? dprCaps.phone : dprCaps.desktop;
  return Math.min(Math.max(deviceDpr || 1, 1), cap);
}

export function rectOf(element: Element): Rect {
  const box = element.getBoundingClientRect();
  return { x0: box.left, y0: box.top, x1: box.right, y1: box.bottom };
}
