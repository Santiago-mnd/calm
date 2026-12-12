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

async function loadInstruments(instruments: Instruments, perfRequested: boolean, onReady: () => void): Promise<void> {
  const { createQuality, effectiveDpr, qualityText } = await import('./quality');
  const quality = createQuality();
  instruments.quality = quality;
  instruments.dpr = (baseDpr) => effectiveDpr(quality.level(), baseDpr);
  if (!perfRequested) return;
  const [{ createPerf }, { mountPerfPanel }] = await Promise.all([import('../perf'), import('../perf-panel')]);
  const perf = createPerf();
  perf.setInfo('quality', qualityText(quality.level()));
  quality.subscribe((level) => perf.setInfo('quality', qualityText(level)));
  mountPerfPanel(perf);
  instruments.perf = perf;
  onReady();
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
  const perfRequested = new URLSearchParams(location.search).has('perf');
  loadInstruments(instruments, perfRequested, () => mounted.reportInstruments()).catch(() => undefined);
}
