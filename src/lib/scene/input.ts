export interface DropRequest {
  readonly x: number;
  readonly y: number;
  readonly intensity: number;
}

export type InputTarget = Pick<Window, 'addEventListener' | 'removeEventListener'>;

export interface InputBounds {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly paintedHeight?: number;
}

export interface InputOptions {
  readonly target: InputTarget;
  readonly bounds: () => InputBounds;
  readonly isActive: () => boolean;
  readonly now: () => number;
  readonly ignores: (target: EventTarget | null) => boolean;
  readonly onDrop: (drop: DropRequest) => void;
}

export interface Input {
  destroy(): void;
}

export const inputLimits = {
  cursorIntervalMs: 360,
  cursorMinDistancePx: 44,
  cursorIntensity: 0.42,
  cursorFastIntensity: 0.68,
  cursorFastSpeed: 1.4,
  tapIntensity: 0.85,
  tapSlopPx: 10,
  tapMaxMs: 450,
  scrollSettleMs: 180,
} as const;

interface Press {
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
  readonly startedAt: number;
  moved: boolean;
}

interface CursorMark {
  readonly x: number;
  readonly y: number;
  readonly at: number;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function createInput(options: InputOptions): Input {
  const { target, bounds, isActive, now, ignores, onDrop } = options;
  let press: Press | null = null;
  let cursor: CursorMark | null = null;
  let lastScrollAt = Number.NEGATIVE_INFINITY;
  let touches = 0;

  function emit(clientX: number, clientY: number, intensity: number): void {
    const box = bounds();
    if (box.width <= 0 || box.height <= 0) return;
    const reach = Math.max(1, (box.paintedHeight ?? box.height) / box.height);
    onDrop({
      x: clamp01((clientX - box.left) / box.width),
      y: Math.min(reach, Math.max(0, (clientY - box.top) / box.height)),
      intensity,
    });
  }

  function cursorMoved(event: PointerEvent): void {
    const at = now();
    if (cursor && at - cursor.at < inputLimits.cursorIntervalMs) return;
    const travelled = cursor ? Math.hypot(event.clientX - cursor.x, event.clientY - cursor.y) : Number.POSITIVE_INFINITY;
    if (travelled < inputLimits.cursorMinDistancePx) return;
    const speed = cursor ? travelled / Math.max(at - cursor.at, 1) : 0;
    const eased = clamp01(speed / inputLimits.cursorFastSpeed);
    const intensity = inputLimits.cursorIntensity + (inputLimits.cursorFastIntensity - inputLimits.cursorIntensity) * eased;
    cursor = { x: event.clientX, y: event.clientY, at };
    emit(event.clientX, event.clientY, intensity);
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.pointerType !== 'touch') return;
    touches += 1;
    if (touches > 1) {
      press = null;
      return;
    }
    const at = now();
    if (!isActive() || ignores(event.target) || at - lastScrollAt < inputLimits.scrollSettleMs) {
      press = null;
      return;
    }
    press = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, startedAt: at, moved: false };
  }

  function onPointerMove(event: PointerEvent): void {
    if (event.pointerType === 'touch') {
      if (press && press.pointerId === event.pointerId && Math.hypot(event.clientX - press.x, event.clientY - press.y) > inputLimits.tapSlopPx) {
        press.moved = true;
      }
      return;
    }
    if (!isActive() || ignores(event.target)) return;
    cursorMoved(event);
  }

  function onPointerUp(event: PointerEvent): void {
    if (event.pointerType !== 'touch') return;
    touches = Math.max(0, touches - 1);
    const current = press;
    press = null;
    if (!current || current.pointerId !== event.pointerId || current.moved) return;
    if (now() - current.startedAt > inputLimits.tapMaxMs) return;
    if (Math.hypot(event.clientX - current.x, event.clientY - current.y) > inputLimits.tapSlopPx) return;
    if (!isActive()) return;
    emit(current.x, current.y, inputLimits.tapIntensity);
  }

  function onPointerCancel(event: PointerEvent): void {
    if (event.pointerType !== 'touch') return;
    touches = Math.max(0, touches - 1);
    press = null;
  }

  function onScroll(): void {
    lastScrollAt = now();
    if (press) press.moved = true;
  }

  const passive = { passive: true } as const;
  target.addEventListener('pointerdown', onPointerDown, passive);
  target.addEventListener('pointermove', onPointerMove, passive);
  target.addEventListener('pointerup', onPointerUp, passive);
  target.addEventListener('pointercancel', onPointerCancel, passive);
  target.addEventListener('scroll', onScroll, passive);

  return {
    destroy() {
      target.removeEventListener('pointerdown', onPointerDown);
      target.removeEventListener('pointermove', onPointerMove);
      target.removeEventListener('pointerup', onPointerUp);
      target.removeEventListener('pointercancel', onPointerCancel);
      target.removeEventListener('scroll', onScroll);
    },
  };
}
