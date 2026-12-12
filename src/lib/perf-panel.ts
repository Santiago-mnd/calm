import { formatPerfReport, perfWindowOrder, perfWindowSpecs, type Perf, type PerfWindowName } from './perf';

export interface PanelClipboard {
  writeText(text: string): Promise<void>;
}

export interface PanelTimers {
  set(callback: () => void, delayMs: number): unknown;
  clear(handle: unknown): void;
}

export interface PerfPanelOptions {
  readonly document?: Document;
  readonly search?: string;
  readonly now?: () => number;
  readonly clipboard?: PanelClipboard | null;
  readonly timers?: PanelTimers;
}

export interface PerfPanel {
  readonly root: HTMLElement;
  destroy(): void;
}

const closeMarginMs = 250;

const styles = {
  root: 'position:fixed;top:8px;right:8px;z-index:2147483000;box-sizing:border-box;width:min(22rem,calc(100vw - 16px));max-height:calc(100dvh - 16px);overflow:auto;padding:10px;background:#f0f1e5;color:#272f34;border:1px solid #555c61;font:12px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;',
  row: 'display:flex;flex-wrap:wrap;margin:0 0 6px;',
  button:
    'min-width:44px;min-height:44px;margin:0 6px 6px 0;padding:8px 10px;font:inherit;color:inherit;background:#e7e8da;border:1px solid #555c61;border-radius:0;',
  input:
    'box-sizing:border-box;width:100%;min-height:44px;margin:4px 0 8px;padding:8px;font:inherit;color:inherit;background:#f0f1e5;border:1px solid #555c61;border-radius:0;',
  output: 'margin:6px 0 0;white-space:pre-wrap;word-break:break-word;user-select:text;-webkit-user-select:text;',
  copy: 'box-sizing:border-box;width:100%;height:8rem;margin-top:6px;font:inherit;color:inherit;background:#f0f1e5;border:1px solid #555c61;',
  line: 'margin:0 0 6px;',
} as const;

export function isPerfEnabled(search: string): boolean {
  return new URLSearchParams(search).has('perf');
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

export function mountPerfPanel(perf: Perf, options: PerfPanelOptions = {}): PerfPanel | null {
  const doc = options.document ?? (typeof document === 'undefined' ? null : document);
  const search = options.search ?? (typeof location === 'undefined' ? '' : location.search);
  if (doc === null || !isPerfEnabled(search)) return null;
  const now = options.now ?? (() => performance.now());
  const clipboard =
    options.clipboard === undefined ? (typeof navigator === 'undefined' ? null : navigator.clipboard) : options.clipboard;
  const timers: PanelTimers = options.timers ?? {
    set: (callback, delayMs) => setTimeout(callback, delayMs),
    clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  };
  const page: Document = doc;

  function element<K extends keyof HTMLElementTagNameMap>(tag: K, css: string): HTMLElementTagNameMap[K] {
    const node = page.createElement(tag);
    node.style.cssText = css;
    return node;
  }

  function button(label: string, onClick: () => void): HTMLButtonElement {
    const node = element('button', styles.button);
    node.type = 'button';
    node.textContent = label;
    node.addEventListener('click', onClick);
    return node;
  }

  const root = element('aside', styles.root);
  root.setAttribute('data-perf-panel', '');
  root.setAttribute('aria-label', 'Medidor de rendimiento');

  const status = element('p', styles.line);
  status.setAttribute('data-perf-status', '');
  status.setAttribute('role', 'status');

  const message = element('p', styles.line);
  message.setAttribute('data-perf-message', '');
  message.setAttribute('role', 'status');

  const device = element('input', styles.input);
  device.type = 'text';
  device.setAttribute('aria-label', 'Modelo del dispositivo');
  device.setAttribute('placeholder', 'Modelo del dispositivo');
  device.addEventListener('input', () => perf.setInfo('device', device.value));

  const windowRow = element('div', styles.row);
  for (const name of perfWindowOrder) {
    const spec = perfWindowSpecs[name];
    const label = spec.durationMs === null ? spec.label : `${spec.label} ${spec.durationMs / 1000} s`;
    windowRow.append(button(label, () => startWindow(name)));
  }

  const stopButton = button('Detener', () => stopWindow());
  const copyButton = button('Copiar', () => copy());
  const actionRow = element('div', styles.row);
  actionRow.append(stopButton, copyButton);

  const controls = element('div', '');
  controls.append(device, windowRow);

  const output = element('pre', styles.output);
  output.setAttribute('data-perf-output', '');

  const manual = element('textarea', styles.copy);
  manual.setAttribute('data-perf-copy', '');
  manual.setAttribute('aria-label', 'Resultado para copiar');
  manual.readOnly = true;
  manual.hidden = true;

  root.append(status, controls, actionRow, message, output, manual);
  page.body.append(root);

  let timer: unknown = null;
  let destroyed = false;

  function clearTimer(): void {
    if (timer !== null) timers.clear(timer);
    timer = null;
  }

  function startWindow(name: PerfWindowName): void {
    clearTimer();
    message.textContent = '';
    manual.hidden = true;
    perf.start(name, now());
    const { durationMs } = perfWindowSpecs[name];
    if (durationMs !== null) {
      timer = timers.set(() => {
        timer = null;
        perf.stop(now());
      }, durationMs + closeMarginMs);
    }
  }

  function stopWindow(): void {
    clearTimer();
    perf.stop(now());
  }

  function showManual(text: string): void {
    manual.value = text;
    manual.hidden = false;
    manual.select();
    manual.setSelectionRange(0, text.length);
    message.textContent = page.execCommand('copy') ? 'Copiado.' : 'Selecciona el texto y cópialo.';
  }

  function copy(): void {
    const text = formatPerfReport(perf.report(now()));
    if (clipboard && typeof clipboard.writeText === 'function') {
      clipboard.writeText(text).then(
        () => {
          if (destroyed) return;
          manual.hidden = true;
          message.textContent = 'Copiado.';
        },
        () => {
          if (!destroyed) showManual(text);
        },
      );
      return;
    }
    showManual(text);
  }

  function render(): void {
    if (destroyed) return;
    const time = now();
    const live = perf.live(time);
    if (live) {
      const span = live.durationMs === null ? seconds(live.elapsedMs) : `${seconds(live.elapsedMs)} de ${seconds(live.durationMs)}`;
      status.textContent = `${live.label}: ${span} · ${live.fps.toFixed(1)} fps · activo: ${seconds(live.activeMs)} · cuadros: ${live.frames} · cortes: ${live.gaps} · lentos: ${live.slowFrames}`;
      root.setAttribute('data-perf-state', 'running');
      controls.hidden = true;
      output.hidden = true;
      stopButton.hidden = false;
      copyButton.hidden = true;
      return;
    }
    status.textContent = 'Listo para medir.';
    root.setAttribute('data-perf-state', 'idle');
    controls.hidden = false;
    output.hidden = false;
    stopButton.hidden = true;
    copyButton.hidden = false;
    output.textContent = formatPerfReport(perf.report(time));
  }

  const unsubscribe = perf.subscribe(render);
  render();

  return {
    root,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clearTimer();
      unsubscribe();
      root.remove();
    },
  };
}
