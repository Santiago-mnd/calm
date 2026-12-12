import { describe, expect, it } from 'vitest';
import {
  createPerf,
  describeAgent,
  firstContentfulPaintMs,
  formatPerfReport,
  groupDrops,
  holeToleranceMs,
  percentile,
  summarize,
  type Perf,
  type PerfOptions,
} from '../../src/lib/perf';

const frameMs = 1000 / 60;

function make(options: PerfOptions = {}): Perf {
  return createPerf({ userAgent: '', dpr: 2, posterMs: 0, ...options });
}

function feed(perf: Perf, from: number, count: number, step = frameMs): number {
  let time = from;
  for (let index = 0; index < count; index += 1) {
    perf.frame(time);
    time += step;
  }
  return time;
}

describe('percentile y summarize', () => {
  it('usa el rango más cercano', () => {
    const hundred = Array.from({ length: 100 }, (_, index) => index + 1);
    expect(percentile(hundred, 50)).toBe(50);
    expect(percentile(hundred, 95)).toBe(95);
    expect(percentile([10, 20, 30, 40], 50)).toBe(20);
    expect(percentile([10, 20, 30, 40], 95)).toBe(40);
    expect(percentile([7], 95)).toBe(7);
    expect(percentile([], 95)).toBe(0);
  });

  it('resume con p50, p95, máximo y fps del tiempo medido', () => {
    const stats = summarize([10, 20, 30, 40]);
    expect(stats).toEqual({ samples: 4, fps: 40, p50Ms: 20, p95Ms: 40, maxMs: 40 });
  });

  it('un caso sin muestras da ceros y no NaN', () => {
    expect(summarize([])).toEqual({ samples: 0, fps: 0, p50Ms: 0, p95Ms: 0, maxMs: 0 });
  });

  it('el p95 detecta una cola de cuadros lentos que el p50 no ve', () => {
    const deltas = [...Array.from({ length: 90 }, () => 16.7), ...Array.from({ length: 10 }, () => 40)];
    const stats = summarize(deltas);
    expect(stats.p50Ms).toBe(16.7);
    expect(stats.p95Ms).toBe(40);
  });
});

describe('groupDrops', () => {
  it('agrupa tres o más cuadros seguidos sobre 22 ms en una sola caída', () => {
    expect(groupDrops([16, 30, 31, 32, 16])).toEqual({ drops: 1, droppedFrames: 3, slowFrames: 3 });
    expect(groupDrops([30, 30, 30, 30, 30, 16])).toEqual({ drops: 1, droppedFrames: 5, slowFrames: 5 });
  });

  it('dos cuadros lentos seguidos no son una caída', () => {
    expect(groupDrops([16, 30, 30, 16, 30, 30, 16])).toEqual({ drops: 0, droppedFrames: 0, slowFrames: 4 });
  });

  it('cuenta cada racha por separado', () => {
    const deltas = [30, 30, 30, 16, 16, 40, 40, 40, 40];
    expect(groupDrops(deltas)).toEqual({ drops: 2, droppedFrames: 7, slowFrames: 7 });
  });

  it('exactamente 22 ms no cuenta como lento', () => {
    expect(groupDrops([22, 22, 22, 22]).slowFrames).toBe(0);
    expect(groupDrops([22.01, 22.01, 22.01]).drops).toBe(1);
  });

  it('un corte parte la racha en dos', () => {
    expect(groupDrops([30, 30, 30, 30], [2]).drops).toBe(0);
    expect(groupDrops([30, 30, 30, 30], [1]).drops).toBe(1);
    expect(groupDrops([30, 30, 30, 30, 30, 30], [3]).drops).toBe(2);
  });
});

describe('createPerf: cuadros', () => {
  it('cuenta solo los cuadros dibujados que le avisan y devuelve el tiempo de cada uno', () => {
    const perf = make();
    perf.start('rest', 0);
    expect(perf.frame(0)).toBeNull();
    expect(perf.frame(16)).toBe(16);
    expect(perf.frame(33)).toBe(17);
    const [window] = perf.report(40).windows;
    expect(window?.frames).toBe(3);
    expect(window?.samples).toBe(2);
  });

  it('no mide dos veces el mismo instante ni un reloj que retrocede', () => {
    const perf = make();
    perf.frame(100);
    expect(perf.frame(100)).toBeNull();
    expect(perf.frame(90)).toBeNull();
    expect(perf.frame(106)).toBe(16);
  });

  it('un hueco largo no cuenta como cuadro lento y queda anotado como corte', () => {
    const perf = make();
    perf.start('rest', 0);
    perf.frame(0);
    perf.frame(16);
    expect(perf.frame(5016)).toBeNull();
    expect(perf.frame(5032)).toBe(16);
    const [window] = perf.report(5100).windows;
    expect(window?.gaps).toBe(1);
    expect(window?.slowFrames).toBe(0);
    expect(window?.maxMs).toBe(16);
  });

  it('interrupt evita medir el intervalo entre dos tramos de dibujo', () => {
    const perf = make();
    perf.start('rest', 0);
    perf.frame(0);
    perf.frame(16);
    perf.interrupt();
    expect(perf.frame(400)).toBeNull();
    expect(perf.frame(416)).toBe(16);
    expect(perf.report(500).windows[0]?.gaps).toBe(1);
  });

  it('un corte separa las rachas: dos y dos cuadros lentos no suman una caída', () => {
    const perf = make();
    perf.start('rest', 0);
    let time = 0;
    perf.frame(time);
    for (const step of [30, 30]) perf.frame((time += step));
    perf.interrupt();
    perf.frame((time += 300));
    for (const step of [30, 30]) perf.frame((time += step));
    const [window] = perf.report(time).windows;
    expect(window?.slowFrames).toBe(4);
    expect(window?.drops).toBe(0);
  });

  it('cuenta las caídas agrupadas de una ventana', () => {
    const perf = make();
    perf.start('touch', 0);
    let time = 0;
    perf.frame(time);
    for (const step of [16, 16, 40, 41, 42, 16, 16, 30, 30, 16, 50, 50, 50, 50]) perf.frame((time += step));
    const [window] = perf.report(time).windows;
    expect(window?.drops).toBe(2);
    expect(window?.droppedFrames).toBe(7);
    expect(window?.slowFrames).toBe(9);
  });
});

describe('createPerf: ventanas', () => {
  it('una ventana de 20 s se cierra sola con el primer cuadro que la completa', () => {
    const perf = make();
    perf.start('rest', 1000);
    const end = feed(perf, 1000, 1201);
    expect(end).toBeGreaterThan(21000);
    expect(perf.live(end)).toBeNull();
    const [window] = perf.report(end).windows;
    expect(window?.name).toBe('rest');
    expect(window?.running).toBe(false);
    expect(window?.wallMs).toBeGreaterThanOrEqual(20000);
    expect(window?.wallMs).toBeLessThan(20020);
    expect(window?.fps).toBeCloseTo(60, 1);
    expect(window?.p50Ms).toBeCloseTo(frameMs, 5);
    expect(window?.p95Ms).toBeCloseTo(frameMs, 5);
    expect(window?.drops).toBe(0);
  });

  it('tras cerrarse no cuenta más cuadros', () => {
    const perf = make();
    perf.start('rest', 0);
    const end = feed(perf, 0, 1300);
    const [window] = perf.report(end).windows;
    expect(window?.frames).toBe(1201);
  });

  it('dentro de la ventana, lo medido refleja un p95 malo aunque el p50 sea bueno', () => {
    const perf = make();
    perf.start('scroll', 0);
    let time = 0;
    perf.frame(time);
    for (let index = 0; index < 100; index += 1) perf.frame((time += index % 10 === 0 ? 40 : 16));
    const [window] = perf.report(time).windows;
    expect(window?.p50Ms).toBe(16);
    expect(window?.p95Ms).toBe(40);
  });

  it('la ventana larga no se cierra sola y reparte las medidas por tramos de 20 s', () => {
    const perf = make();
    perf.start('long', 0);
    let time = feed(perf, 0, 1000, 20);
    time = feed(perf, time, 666, 30);
    expect(perf.live(time)?.name).toBe('long');
    const [window] = perf.report(time).windows;
    expect(window?.running).toBe(true);
    expect(window?.segments.length).toBe(2);
    expect(window?.segments[0]?.p95Ms).toBe(20);
    expect(window?.segments[1]?.p95Ms).toBe(30);
    expect(window?.segments[1]?.startMs).toBe(20000);
  });

  it('cada tramo trae su tiempo activo, para saber si fue continuo', () => {
    const perf = make();
    perf.start('long', 0);
    feed(perf, 0, 1000, 20);
    const [window] = perf.report(20000).windows;
    expect(window?.segments[0]?.activeMs).toBeCloseTo(19980, 6);
    expect(window?.segments[0]?.samples).toBe(999);
  });

  it('el tramo por omisión mide 20 s, la longitud con que se compara el criterio', () => {
    const perf = make();
    perf.start('long', 0);
    feed(perf, 0, 1002, 20);
    const [window] = perf.report(20040).windows;
    expect(window?.segments.map((segment) => segment.startMs)).toEqual([0, 20000]);
  });

  it('stop cierra a mano y deja la ventana en el reporte', () => {
    const perf = make();
    perf.start('touch', 0);
    feed(perf, 0, 100);
    perf.stop(2000);
    expect(perf.live(2000)).toBeNull();
    const [window] = perf.report(9999).windows;
    expect(window?.running).toBe(false);
    expect(window?.wallMs).toBe(2000);
  });

  it('empezar otra ventana cierra la anterior, y repetir una la reemplaza', () => {
    const perf = make();
    perf.start('rest', 0);
    feed(perf, 0, 30);
    perf.start('scroll', 1000);
    feed(perf, 1000, 30);
    perf.stop(2000);
    perf.start('rest', 3000);
    feed(perf, 3000, 10);
    perf.stop(3500);
    const windows = perf.report(4000).windows;
    expect(windows.map((entry) => entry.name)).toEqual(['rest', 'scroll']);
    expect(windows[0]?.startedAtMs).toBe(3000);
  });

  it('ordena el reporte como reposo, scroll, toques y recorrido largo', () => {
    const perf = make();
    for (const name of ['long', 'touch', 'scroll', 'rest'] as const) {
      perf.start(name, 0);
      perf.stop(10);
    }
    expect(perf.report(20).windows.map((entry) => entry.name)).toEqual(['rest', 'scroll', 'touch', 'long']);
  });

  it('una ventana sin cuadros lo dice con ceros y no con NaN', () => {
    const perf = make();
    perf.start('rest', 0);
    perf.stop(20000);
    const [window] = perf.report(20000).windows;
    expect(window?.frames).toBe(0);
    expect(window?.samples).toBe(0);
    expect(window?.fps).toBe(0);
    expect(window?.p95Ms).toBe(0);
  });

  it('descarta cuadros anteriores al inicio de la ventana', () => {
    const perf = make();
    perf.frame(90);
    perf.start('rest', 100);
    perf.frame(95);
    perf.frame(110);
    expect(perf.report(120).windows[0]?.frames).toBe(1);
  });

  it('al llegar al tope de muestras deja de guardar y lo avisa', () => {
    const perf = make({ maxSamples: 10 });
    perf.start('long', 0);
    feed(perf, 0, 50);
    const [window] = perf.report(1000).windows;
    expect(window?.samples).toBe(10);
    expect(window?.truncated).toBe(true);
    expect(window?.frames).toBe(50);
  });

  it('live da el avance sin ordenar las muestras', () => {
    const perf = make();
    perf.start('rest', 0);
    feed(perf, 0, 61);
    const live = perf.live(1000);
    expect(live?.label).toBe('Reposo');
    expect(live?.durationMs).toBe(20000);
    expect(live?.elapsedMs).toBe(1000);
    expect(live?.frames).toBe(61);
    expect(live?.fps).toBeCloseTo(60, 1);
    expect(live?.slowFrames).toBe(0);
  });
});

describe('createPerf: póster y datos del dispositivo', () => {
  it('mide del póster al primer cuadro vivo', () => {
    const perf = make({ posterMs: 400 });
    perf.frame(2230);
    perf.frame(2246);
    expect(perf.report(3000).posterToLiveMs).toEqual([1830]);
    expect(perf.report(3000).posterReference).toBe('indicado a mano');
  });

  it('suma una medida por cada recuperación tras perder el contexto', () => {
    const perf = make({ posterMs: 0 });
    perf.frame(1500);
    perf.frame(1516);
    perf.posterShown(5000);
    perf.frame(5320);
    perf.frame(5336);
    expect(perf.report(6000).posterToLiveMs).toEqual([1500, 320]);
  });

  it('sin posterMs usa el primer contenido pintado si existe y si no, el inicio de la navegación', () => {
    const withPaint = createPerf({
      userAgent: '',
      dpr: 1,
      paintSource: { getEntriesByName: () => [{ startTime: 350 }] },
    });
    withPaint.frame(1350);
    expect(withPaint.report(2000).posterToLiveMs).toEqual([1000]);
    expect(withPaint.report(2000).posterReference).toBe('primer contenido pintado');
    const withoutPaint = createPerf({ userAgent: '', dpr: 1, paintSource: { getEntriesByName: () => [] } });
    withoutPaint.frame(1350);
    expect(withoutPaint.report(2000).posterToLiveMs).toEqual([1350]);
    expect(withoutPaint.report(2000).posterReference).toBe('inicio de la navegación');
  });

  it('lee el primer contenido pintado de una fuente de rendimiento', () => {
    expect(firstContentfulPaintMs({ getEntriesByName: () => [{ startTime: 120.5 }] })).toBe(120.5);
    expect(firstContentfulPaintMs({ getEntriesByName: () => [] })).toBeNull();
  });

  it('guarda sistema, navegador y DPR del entorno y deja campos libres', () => {
    const ua =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
    const perf = createPerf({ userAgent: ua, dpr: 3, posterMs: 0 });
    perf.setInfo('device', 'iPhone 15');
    perf.setInfo('canvas', '585x1266');
    perf.setInfo('passes', 1);
    const { info } = perf.report(0);
    expect(info['system']).toBe('iOS 18.2');
    expect(info['browser']).toBe('Safari 18.2');
    expect(info['dpr']).toBe('3');
    expect(info['device']).toBe('iPhone 15');
    expect(info['canvas']).toBe('585x1266');
    expect(info['passes']).toBe('1');
  });

  it('anota el nivel de calidad al empezar y al terminar cada ventana', () => {
    const perf = make();
    perf.setInfo('quality', 'alta');
    perf.start('rest', 0);
    feed(perf, 0, 10);
    perf.setInfo('quality', 'baja');
    perf.stop(500);
    expect(perf.report(500).windows[0]?.quality).toEqual({ start: 'alta', end: 'baja' });
  });
});

describe('describeAgent', () => {
  it('reconoce los entornos de prueba más comunes', () => {
    expect(
      describeAgent(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
      ),
    ).toEqual({ system: 'Android 14', browser: 'Chrome 130.0.0.0' });
    expect(
      describeAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
      ),
    ).toEqual({ system: 'macOS', browser: 'Safari 18.1' });
    expect(
      describeAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.6723.90 Mobile/15E148 Safari/604.1',
      ),
    ).toEqual({ system: 'iOS 17.6', browser: 'Chrome (iOS) 130.0.6723.90' });
    expect(describeAgent('')).toEqual({ system: 'desconocido', browser: 'desconocido' });
  });
});

describe('createPerf: avisos', () => {
  it('avisa al empezar, al cerrar y cada medio segundo mientras corre', () => {
    const perf = make({ notifyEveryMs: 500 });
    let calls = 0;
    const stop = perf.subscribe(() => {
      calls += 1;
    });
    perf.start('rest', 0);
    expect(calls).toBe(1);
    feed(perf, 0, 61);
    const periodic = calls;
    expect(periodic).toBeGreaterThanOrEqual(3);
    expect(periodic).toBeLessThanOrEqual(4);
    perf.stop(1000);
    expect(calls).toBe(periodic + 1);
    stop();
    perf.start('rest', 2000);
    expect(calls).toBe(periodic + 1);
  });

  it('sin ventana activa no avisa por cada cuadro', () => {
    const perf = make();
    perf.frame(0);
    let calls = 0;
    perf.subscribe(() => {
      calls += 1;
    });
    feed(perf, 16, 100);
    expect(calls).toBe(0);
  });
});

describe('formatPerfReport', () => {
  it('arma un texto para pegar con datos, póster y ventanas', () => {
    const perf = createPerf({ userAgent: '', dpr: 3, posterMs: 0 });
    perf.setInfo('device', 'iPhone 15');
    perf.setInfo('quality', '1');
    perf.start('rest', 0);
    const end = feed(perf, 1800, 1300);
    perf.stop(end);
    const text = formatPerfReport(perf.report(end));
    expect(text).toContain('Calm · medidor ?perf');
    expect(text).toContain('Dispositivo: iPhone 15');
    expect(text).toContain('DPR: 3');
    expect(text).toContain('Póster → primer cuadro vivo: 1800 ms (desde el indicado a mano)');
    expect(text).toContain('Reposo · ');
    expect(text).toMatch(/fps: 60\.0 · p50: 16\.7 ms · p95: 16\.7 ms/);
    expect(text).toContain('caídas agrupadas (3 o más cuadros seguidos sobre 22 ms): 0 (0 cuadros)');
    expect(text).toContain('calidad: 1 → 1');
  });

  it('dice cuando falta el dispositivo, el cuadro vivo o las ventanas', () => {
    const text = formatPerfReport(make().report(0));
    expect(text).toContain('Dispositivo: sin anotar');
    expect(text).toContain('sin cuadro vivo todavía');
    expect(text).toContain('Sin ventanas medidas todavía');
  });

  it('imprime los tramos solo si hay más de uno', () => {
    const perf = make();
    perf.start('long', 0);
    const end = feed(perf, 0, 3600, 20);
    const text = formatPerfReport(perf.report(end));
    expect(text).toContain('por tramos:');
    expect(text).toContain('20.0 s: activo 20.0 s · fps');
    const short = make();
    short.start('rest', 0);
    feed(short, 0, 100);
    expect(formatPerfReport(short.report(2000))).not.toContain('por tramos:');
  });
});

describe('createPerf: tiempo activo, cuadros y cortes', () => {
  it('el reporte trae el tiempo activo, los cuadros dibujados y los cortes de la ventana', () => {
    const perf = make();
    perf.start('scroll', 0);
    let time = feed(perf, 0, 100, 16);
    time += 3000;
    time = feed(perf, time, 100, 16);
    const [window] = perf.report(time).windows;
    expect(window?.frames).toBe(200);
    expect(window?.gaps).toBe(1);
    expect(window?.activeMs).toBeCloseTo(198 * 16, 6);
    expect(window?.samples).toBe(198);
  });

  it('el estado en vivo trae tiempo activo y cortes', () => {
    const perf = make();
    perf.start('scroll', 0);
    feed(perf, 0, 10, 16);
    perf.interrupt();
    perf.frame(500);
    const live = perf.live(600);
    expect(live?.frames).toBe(11);
    expect(live?.gaps).toBe(1);
    expect(live?.activeMs).toBeCloseTo(9 * 16, 6);
  });

  it('un scroll continuo, sin interrupt entre cuadros, da muestras y ningún corte', () => {
    const perf = make();
    perf.start('scroll', 0);
    feed(perf, 0, 1200, frameMs);
    const [window] = perf.report(20000).windows;
    expect(window?.samples).toBe(1199);
    expect(window?.gaps).toBe(0);
    expect(window?.fps).toBeCloseTo(60, 6);
  });

  it('los cuadros dentro de la vida de una gota autónoma se separan de los demás', () => {
    const perf = make();
    perf.start('rest', 0);
    perf.ambientDrop(1000, 2800);
    feed(perf, 1000, 100, 28);
    perf.frame(10000);
    perf.frame(10016);
    const [window] = perf.report(11000).windows;
    expect(window?.ambientDrops).toBe(1);
    expect(window?.ambientFrames).toBe(100);
    expect(window?.frames).toBe(102);
  });

  it('una ventana en reposo sin gotas ni cuadros lo dice con ceros', () => {
    const perf = make();
    perf.start('rest', 0);
    perf.stop(20000);
    const [window] = perf.report(20000).windows;
    expect(window).toMatchObject({ frames: 0, activeMs: 0, gaps: 0, ambientDrops: 0, ambientFrames: 0 });
  });

  it('las gotas de antes de la ventana no cuentan como suyas, pero sí cubren sus primeros cuadros', () => {
    const perf = make();
    perf.ambientDrop(100, 2800);
    perf.start('rest', 500);
    perf.frame(600);
    perf.frame(616);
    const [window] = perf.report(700).windows;
    expect(window?.ambientDrops).toBe(0);
    expect(window?.ambientFrames).toBe(2);
  });

  it('el reporte escrito pone tiempo activo, cuadros dibujados y cortes junto al p95', () => {
    const perf = make();
    perf.start('scroll', 0);
    const end = feed(perf, 0, 600);
    perf.stop(end);
    const text = formatPerfReport(perf.report(end));
    expect(text).toMatch(/tiempo activo: 10\.0 s · cuadros dibujados: 600 · cortes: 0\n {2}fps: 60\.0 · p50: 16\.7 ms · p95: 16\.7 ms/);
    expect(text).toContain('gotas autónomas: 0 · cuadros dentro de su vida: 0 · fuera de ella: 600');
  });

  it('el reporte de una ventana sin muestras dice que fps y p95 no tienen dato', () => {
    const perf = make();
    perf.start('rest', 0);
    perf.frame(0);
    perf.stop(20000);
    const text = formatPerfReport(perf.report(20000));
    expect(text).toContain('tiempo activo: 0.0 s · cuadros dibujados: 1 · cortes: 0');
    expect(text).toContain('sin cuadros medidos: fps y p95 sin dato');
  });
});

function gesture(perf: Perf, from: number, frames: number, step = frameMs): number {
  let time = from;
  for (let index = 0; index < frames; index += 1) {
    perf.input(time);
    perf.frame(time);
    time += step;
  }
  return time;
}

describe('createPerf: huecos de entrada', () => {
  it('la tolerancia es de 300 ms', () => {
    expect(holeToleranceMs).toBe(300);
  });

  it('una pausa de 500 ms entre gestos no suma tiempo activo, no entra al p95 y queda como hueco y como corte', () => {
    const perf = make();
    perf.start('scroll', 0);
    const first = gesture(perf, 0, 30);
    const second = gesture(perf, first - frameMs + 500, 30);
    const [window] = perf.report(second).windows;
    expect(window?.frames).toBe(60);
    expect(window?.samples).toBe(58);
    expect(window?.maxMs).toBeCloseTo(frameMs, 6);
    expect(window?.p95Ms).toBeCloseTo(frameMs, 6);
    expect(window?.activeMs).toBeCloseTo(58 * frameMs, 6);
    expect(window?.holes).toBe(1);
    expect(window?.holeMs).toBeCloseTo(500, 6);
    expect(window?.gaps).toBe(1);
    expect(window?.slowFrames).toBe(0);
  });

  it('un cuadro largo real durante la entrada sí entra al p95 y no es un hueco', () => {
    const perf = make();
    perf.start('scroll', 0);
    const next = gesture(perf, 0, 80);
    const late = next - frameMs + 60;
    perf.input(late);
    perf.frame(late);
    const end = gesture(perf, late + frameMs, 19);
    const [window] = perf.report(end).windows;
    expect(window?.holes).toBe(0);
    expect(window?.gaps).toBe(0);
    expect(window?.maxMs).toBeCloseTo(60, 6);
    expect(window?.slowFrames).toBe(1);
    expect(window?.samples).toBe(99);
  });

  it('con diez cuadros de 60 ms entre cien, el p95 los ve', () => {
    const perf = make();
    perf.start('scroll', 0);
    let time = 0;
    for (let index = 0; index < 100; index += 1) {
      perf.input(time);
      perf.frame(time);
      time += index % 10 === 9 ? 60 : frameMs;
    }
    const [window] = perf.report(time).windows;
    expect(window?.holes).toBe(0);
    expect(window?.p95Ms).toBe(60);
  });

  it('un tirón de 250 ms con la entrada viva se mide; con 350 ms ya es un hueco', () => {
    const measured = make();
    measured.start('scroll', 0);
    let time = gesture(measured, 0, 20);
    measured.input(time + 250 - frameMs);
    measured.frame(time + 250 - frameMs);
    expect(measured.report(time + 400).windows[0]?.holes).toBe(0);
    expect(measured.report(time + 400).windows[0]?.maxMs).toBeCloseTo(250, 6);
    const hole = make();
    hole.start('scroll', 0);
    time = gesture(hole, 0, 20);
    hole.input(time + 350 - frameMs);
    hole.frame(time + 350 - frameMs);
    expect(hole.report(time + 500).windows[0]?.holes).toBe(1);
    expect(hole.report(time + 500).windows[0]?.maxMs).toBeCloseTo(frameMs, 6);
  });

  it('300 ms exactos sin entrada todavía se miden', () => {
    const perf = make();
    perf.start('scroll', 0);
    perf.input(0);
    perf.frame(0);
    perf.frame(300);
    const [window] = perf.report(400).windows;
    expect(window?.holes).toBe(0);
    expect(window?.maxMs).toBe(300);
  });

  it('un cuadro suelto después de más de 300 ms sin entrada ni gota es un hueco', () => {
    const perf = make();
    perf.start('touch', 0);
    perf.frame(0);
    perf.frame(16);
    expect(perf.frame(516)).toBeNull();
    expect(perf.frame(532)).toBe(16);
    const [window] = perf.report(600).windows;
    expect(window?.holes).toBe(1);
    expect(window?.holeMs).toBe(500);
    expect(window?.activeMs).toBe(32);
  });

  it('una gota viva cubre sus cuadros aunque no haya entrada, y al morir el hueco vuelve a contar', () => {
    const perf = make();
    perf.start('touch', 0);
    perf.input(0);
    perf.liveDrop(0, 2800);
    perf.frame(0);
    perf.frame(frameMs);
    perf.frame(frameMs + 500);
    perf.frame(frameMs + 500 + frameMs);
    expect(perf.report(1000).windows[0]?.holes).toBe(0);
    expect(perf.report(1000).windows[0]?.maxMs).toBeCloseTo(500, 6);
    perf.frame(5000);
    perf.frame(5016);
    const [window] = perf.report(5100).windows;
    expect(window?.gaps).toBe(1);
    expect(window?.holes).toBe(0);
  });

  it('una gota autónoma también cubre su vida', () => {
    const perf = make();
    perf.start('rest', 0);
    perf.ambientDrop(0, 2800);
    perf.frame(0);
    perf.frame(500);
    perf.frame(1000);
    perf.frame(1500);
    const [window] = perf.report(2000).windows;
    expect(window?.holes).toBe(0);
    expect(window?.samples).toBe(3);
  });

  it('un hueco corta las rachas: dos y dos cuadros lentos separados por una pausa no suman una caída', () => {
    const perf = make();
    perf.start('scroll', 0);
    let time = 0;
    perf.input(time);
    perf.frame(time);
    for (const step of [30, 30]) {
      time += step;
      perf.input(time);
      perf.frame(time);
    }
    time += 600;
    perf.input(time);
    perf.frame(time);
    for (const step of [30, 30]) {
      time += step;
      perf.input(time);
      perf.frame(time);
    }
    const [window] = perf.report(time).windows;
    expect(window?.holes).toBe(1);
    expect(window?.slowFrames).toBe(4);
    expect(window?.drops).toBe(0);
  });

  it('la entrada marcada antes de una pausa larga no cubre el cuadro que llega 500 ms después', () => {
    const perf = make();
    perf.start('scroll', 0);
    perf.input(0);
    perf.frame(0);
    perf.input(16);
    perf.frame(16);
    perf.input(520);
    expect(perf.frame(526)).toBeNull();
    expect(perf.report(600).windows[0]?.holes).toBe(1);
  });

  it('un cuadro de recuperación sin entrada tras un tirón no se confunde con un hueco si la entrada sigue viva', () => {
    const perf = make();
    perf.start('scroll', 0);
    let time = gesture(perf, 0, 10);
    time += 40;
    perf.input(time - 10);
    perf.frame(time);
    const [window] = perf.report(time).windows;
    expect(window?.holes).toBe(0);
    expect(window?.maxMs).toBeGreaterThanOrEqual(40);
  });

  it('un hueco que cae antes de que empiece la ventana no cuenta', () => {
    const perf = make();
    perf.frame(0);
    perf.frame(16);
    perf.start('scroll', 1000);
    perf.frame(516);
    perf.frame(532);
    const [window] = perf.report(1100).windows;
    expect(window?.holes).toBe(0);
    expect(window?.gaps).toBe(0);
  });

  it('el estado en vivo cuenta los huecos', () => {
    const perf = make();
    perf.start('scroll', 0);
    perf.frame(0);
    perf.frame(16);
    perf.frame(716);
    expect(perf.live(716)?.holes).toBe(1);
    expect(perf.live(716)?.gaps).toBe(1);
  });
});

describe('createPerf: tramos y huecos por tramo', () => {
  function longWindow(): Perf {
    return make({ segmentMs: 1000 });
  }

  it('los huecos se anotan en el tramo donde terminan', () => {
    const perf = longWindow();
    perf.start('long', 0);
    gesture(perf, 0, 55);
    const end = gesture(perf, 1500, 20);
    const [window] = perf.report(end).windows;
    expect(window?.holes).toBe(1);
    expect(window?.segments.map((segment) => segment.holes)).toEqual([0, 1]);
    expect(window?.segments[1]?.holeMs).toBeGreaterThan(550);
    expect(window?.segments[1]?.holeMs).toBeLessThan(650);
  });

  it('un tramo sin muestras en medio no desaparece del reporte', () => {
    const perf = longWindow();
    perf.start('long', 0);
    gesture(perf, 0, 20);
    gesture(perf, 3100, 20);
    const [window] = perf.report(3500).windows;
    expect(window?.segments.map((segment) => segment.startMs)).toEqual([0, 1000, 2000, 3000]);
    expect(window?.segments.map((segment) => segment.samples > 0)).toEqual([true, false, false, true]);
    expect(window?.segments[1]).toMatchObject({ samples: 0, activeMs: 0, fps: 0, p95Ms: 0 });
  });

  it('un tramo en curso al final, sin cuadros todavía, aparece como sin muestras', () => {
    const perf = longWindow();
    perf.start('long', 0);
    gesture(perf, 0, 20);
    const [window] = perf.report(3100).windows;
    expect(window?.segments.map((segment) => segment.samples > 0)).toEqual([true, false, false]);
  });

  it('una cola menor a un segundo sin cuadros no se muestra como tramo propio', () => {
    const perf = longWindow();
    perf.start('long', 0);
    gesture(perf, 0, 20);
    const [window] = perf.report(1500).windows;
    expect(window?.segments).toHaveLength(1);
  });

  it('una ventana fija de 20 s no inventa tramos aunque su último cuadro caiga unos milisegundos después', () => {
    const perf = make();
    perf.start('scroll', 0);
    feed(perf, 0, 1300);
    const [window] = perf.report(21000).windows;
    expect(window?.running).toBe(false);
    expect(window?.segments).toHaveLength(1);
    expect(window?.segments[0]?.samples).toBeGreaterThan(1190);
  });

  it('el texto del reporte pone los huecos de la ventana y de cada tramo, y «sin muestras» donde no hubo cuadros', () => {
    const perf = longWindow();
    perf.start('long', 0);
    gesture(perf, 0, 55);
    gesture(perf, 1500, 20);
    gesture(perf, 3100, 20);
    const text = formatPerfReport(perf.report(3500));
    expect(text).toMatch(/huecos \(más de 300 ms sin entrada ni gota viva, fuera del tiempo activo y del p95\): 1 · 0\.\d s/);
    expect(text).toMatch(/ 0\.0 s: activo [\d.]+ s · fps [\d.]+ · p50 [\d.]+ ms · p95 [\d.]+ ms · huecos 0 \(0\.0 s\)/);
    expect(text).toMatch(/ 1\.0 s: activo [\d.]+ s · fps [\d.]+ · p50 [\d.]+ ms · p95 [\d.]+ ms · huecos 1 \(0\.\d s\)/);
    expect(text).toContain('2.0 s: sin muestras · huecos 0 (0.0 s)');
    expect(text).toMatch(/ 3\.0 s: activo/);
  });
});
