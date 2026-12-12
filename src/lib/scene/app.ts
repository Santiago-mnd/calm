import { createPrefs, dropShouldSound } from '../prefs';
import { bindControls, type SoundAudio } from './controls';
import { mount, type Instruments, type PosterState } from './mount';

export type SceneState = PosterState | 'static';

export interface AppOptions {
  readonly stage: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly tramo: HTMLElement | null;
  readonly setScene: (state: SceneState) => void;
}

async function loadAudio(): Promise<SoundAudio> {
  const { createAudio } = await import('../audio');
  return createAudio();
}

async function loadInstruments(
  instruments: Instruments,
  search: string,
  onReady: (qualityLocked: boolean) => void,
): Promise<void> {
  const { createQuality, effectiveDpr, qualityFromSearch, qualityText } = await import('./quality');
  const quality = createQuality();
  instruments.quality = quality;
  instruments.dpr = (baseDpr) => effectiveDpr(quality.level(), baseDpr);
  if (!new URLSearchParams(search).has('perf')) return;
  const lockedAt = qualityFromSearch(search);
  if (lockedAt !== null) quality.lock(lockedAt);
  const [{ createPerf }, { mountPerfPanel }] = await Promise.all([import('../perf'), import('../perf-panel')]);
  const perf = createPerf();
  const describe = (): string => qualityText(quality.level(), quality.isLocked());
  perf.setInfo('quality', describe());
  quality.subscribe(() => perf.setInfo('quality', describe()));
  mountPerfPanel(perf);
  instruments.perf = perf;
  onReady(lockedAt !== null);
}

export function start({ stage, canvas, tramo, setScene }: AppOptions): void {
  const prefs = createPrefs();
  const instruments: Instruments = { quality: null, perf: null, dpr: null };
  const reserves = Array.from(document.querySelectorAll('[data-reserve]'));
  const mounted = mount({ stage, canvas, tramo, reserves, prefs, instruments, setScene });
  if (!mounted) {
    prefs.destroy();
    setScene('static');
    return;
  }
  bindControls(prefs, loadAudio, (audio) => {
    mounted.onDrop((event) => {
      if (dropShouldSound(prefs.getState())) audio.drop(event);
    });
  });
  loadInstruments(instruments, location.search, (qualityLocked) => {
    if (qualityLocked) mounted.remeasure();
    mounted.reportInstruments();
  }).catch(() => undefined);
}
