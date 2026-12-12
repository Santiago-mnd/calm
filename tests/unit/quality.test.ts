import { describe, expect, it } from 'vitest';
import {
  createQuality,
  defaultQualityTuning,
  effectiveDpr,
  highestQualityLevel,
  lowestQualityLevel,
  qualityLevels,
  qualityFromSearch,
  qualityText,
  type Quality,
  type QualityTuning,
} from '../../src/lib/scene/quality';

const fast = 16.7;
const slow = 30;
const middling = 20;

function make(tuning: Partial<QualityTuning> = {}, initialLevel = 0) {
  const quality = createQuality({ tuning, initialLevel });
  const changes: Array<[number, number]> = [];
  quality.subscribe((level, previous) => changes.push([previous.index, level.index]));
  return { quality, changes };
}

function settle(quality: Quality): void {
  for (let index = 0; index < defaultQualityTuning.settleFrames; index += 1) quality.record(fast);
}

function feed(quality: Quality, frames: number, value: number): void {
  for (let index = 0; index < frames; index += 1) quality.record(value);
}

function mixed(quality: Quality, frames: number, slowFrames: number, slowValue = slow, fastValue = fast): void {
  for (let index = 0; index < frames; index += 1) quality.record(index < slowFrames ? slowValue : fastValue);
}

describe('niveles', () => {
  it('van de mejor a peor y el más bajo se expone aparte', () => {
    expect(qualityLevels.map((level) => level.index)).toEqual([0, 1, 2, 3]);
    expect(highestQualityLevel).toBe(qualityLevels[0]);
    expect(lowestQualityLevel).toBe(qualityLevels[3]);
    expect(lowestQualityLevel.name).toBe('lowest');
  });

  it('la resolución efectiva nunca sube al bajar de nivel, con cualquier DPR', () => {
    for (const dpr of [1, 1.5, 2]) {
      const values = qualityLevels.map((level) => effectiveDpr(level, dpr));
      for (let index = 1; index < values.length; index += 1) {
        expect(values[index] ?? 0).toBeLessThan(values[index - 1] ?? 0);
      }
    }
  });

  it('el nivel alto conserva el DPR que ya tenía la capa de viewport', () => {
    expect(effectiveDpr(highestQualityLevel, 1.5)).toBe(1.5);
    expect(effectiveDpr(highestQualityLevel, 2)).toBe(2);
  });

  it('el nivel más bajo no baja de un DPR utilizable ni de la mitad de la resolución', () => {
    expect(effectiveDpr(lowestQualityLevel, 3)).toBeGreaterThanOrEqual(0.5);
    expect(effectiveDpr(lowestQualityLevel, 1)).toBeGreaterThanOrEqual(0.5);
  });

  it('describe el nivel en texto para el medidor, con su marca de nivel fijo', () => {
    expect(qualityText(qualityLevels[1])).toBe('1 (media)');
    expect(qualityText(qualityLevels[3], true)).toBe('3 (mínima, fija)');
  });
});

describe('qualityFromSearch', () => {
  it('lee un nivel de 0 a 3 del parámetro quality', () => {
    expect(qualityFromSearch('?perf&quality=0')).toBe(0);
    expect(qualityFromSearch('?perf&quality=3')).toBe(3);
    expect(qualityFromSearch('?quality=2&perf')).toBe(2);
  });

  it('ignora lo que no sea un nivel válido', () => {
    for (const search of ['', '?perf', '?perf&quality=', '?perf&quality=4', '?perf&quality=-1', '?perf&quality=1.5', '?perf&quality=alta', '?perf&quality=03']) {
      expect(qualityFromSearch(search)).toBeNull();
    }
  });
});

describe('baja', () => {
  it('arranca en el nivel más alto', () => {
    const { quality } = make();
    expect(quality.level()).toBe(highestQualityLevel);
  });

  it('un cuadro lento suelto no cambia nada', () => {
    const { quality, changes } = make();
    settle(quality);
    quality.record(400);
    feed(quality, 300, fast);
    expect(changes).toEqual([]);
  });

  it('un cuadro lento de cada cinco no cambia el grano', () => {
    const { quality, changes } = make();
    settle(quality);
    for (let index = 0; index < 600; index += 1) quality.record(index % 5 === 0 ? slow : fast);
    expect(changes).toEqual([]);
  });

  it('una ventana donde más de una cuarta parte pasa de 22 ms baja un nivel', () => {
    const { quality, changes } = make();
    settle(quality);
    mixed(quality, 30, 8);
    expect(changes).toEqual([[0, 1]]);
    expect(quality.level().index).toBe(1);
  });

  it('una cuarta parte justa o menos no baja', () => {
    const { quality, changes } = make();
    settle(quality);
    mixed(quality, 30, 7);
    expect(changes).toEqual([]);
  });

  it('22 ms exactos no cuentan como lentos', () => {
    const { quality, changes } = make();
    settle(quality);
    feed(quality, 300, 22);
    expect(changes).toEqual([]);
  });

  it('baja un nivel por ventana, nunca de golpe, y se detiene en el más bajo', () => {
    const { quality, changes } = make();
    settle(quality);
    for (const blockMs of [60, 45, 33]) {
      feed(quality, 30, blockMs);
      settle(quality);
    }
    expect(changes).toEqual([
      [0, 1],
      [1, 2],
      [2, 3],
    ]);
    feed(quality, 300, 24);
    expect(quality.level()).toBe(lowestQualityLevel);
    expect(changes).toHaveLength(3);
  });

  it('ignora los cuadros de asentamiento después de un cambio, que traen el costo de redimensionar', () => {
    const { quality, changes } = make();
    settle(quality);
    feed(quality, 30, slow);
    expect(changes).toHaveLength(1);
    feed(quality, defaultQualityTuning.settleFrames, 500);
    feed(quality, 29, fast);
    expect(changes).toHaveLength(1);
    expect(quality.level().index).toBe(1);
  });

  it('ignora tiempos que no son un número positivo', () => {
    const { quality, changes } = make();
    settle(quality);
    feed(quality, 100, 0);
    feed(quality, 100, -5);
    feed(quality, 100, Number.NaN);
    expect(changes).toEqual([]);
  });
});

describe('sube', () => {
  function atMedium() {
    const setup = make({}, 1);
    settle(setup.quality);
    return setup;
  }

  it('sube más despacio que baja: hacen falta 240 cuadros tranquilos y no 30', () => {
    const { quality, changes } = atMedium();
    feed(quality, 239, fast);
    expect(changes).toEqual([]);
    quality.record(fast);
    expect(changes).toEqual([[1, 0]]);
  });

  it('la zona entre 18 y 22 ms no sube ni baja', () => {
    const { quality, changes } = atMedium();
    feed(quality, 2000, middling);
    expect(changes).toEqual([]);
    expect(quality.level().index).toBe(1);
  });

  it('tolera hasta un cinco por ciento de cuadros fuera de la meta al subir', () => {
    const tolerated = atMedium();
    mixed(tolerated.quality, 240, 12, 19);
    expect(tolerated.changes).toEqual([[1, 0]]);
    const refused = atMedium();
    mixed(refused.quality, 240, 13, 19);
    expect(refused.changes).toEqual([]);
  });

  it('no sube por encima del nivel más alto', () => {
    const { quality, changes } = make();
    settle(quality);
    feed(quality, 2000, fast);
    expect(changes).toEqual([]);
  });

  it('interrupt conserva la ventana de subida a medias', () => {
    const { quality, changes } = atMedium();
    feed(quality, 200, fast);
    quality.interrupt();
    feed(quality, 39, fast);
    expect(changes).toEqual([]);
    quality.record(fast);
    expect(changes).toEqual([[1, 0]]);
  });
});

describe('subida fallida', () => {
  function failedUpgrade(quality: Quality): void {
    feed(quality, 240, fast);
    settle(quality);
    feed(quality, 30, slow);
  }

  it('si el nivel mejor no aguanta, la subida siguiente se retrasa 1,800 cuadros', () => {
    const { quality, changes } = make({}, 1);
    settle(quality);
    failedUpgrade(quality);
    expect(changes).toEqual([
      [1, 0],
      [0, 1],
    ]);
    settle(quality);
    feed(quality, 1790, fast);
    expect(changes).toHaveLength(2);
    feed(quality, 300, fast);
    expect(changes).toHaveLength(3);
    expect(changes[2]).toEqual([1, 0]);
  });

  it('cada fallo seguido duplica la espera, hasta un tope de 8 veces', () => {
    const { quality, changes } = make({}, 1);
    settle(quality);
    failedUpgrade(quality);
    settle(quality);
    feed(quality, 1800 + 240, fast);
    expect(changes).toHaveLength(3);
    settle(quality);
    feed(quality, 30, slow);
    expect(changes).toHaveLength(4);
    settle(quality);
    feed(quality, 3000, fast);
    expect(changes).toHaveLength(4);
    feed(quality, 700, fast);
    expect(changes).toHaveLength(5);
  });

  it('una subida que aguanta la prueba no castiga la siguiente bajada', () => {
    const { quality, changes } = make({}, 1);
    settle(quality);
    feed(quality, 240, fast);
    feed(quality, 700, fast);
    settle(quality);
    feed(quality, 30, slow);
    expect(changes).toEqual([
      [1, 0],
      [0, 1],
    ]);
    settle(quality);
    feed(quality, 240, fast);
    expect(changes).toHaveLength(3);
  });
});

describe('fijar el nivel', () => {
  it('lock lleva al nivel pedido y deja de adaptar', () => {
    const { quality, changes } = make();
    quality.lock(lowestQualityLevel.index);
    expect(quality.level()).toBe(lowestQualityLevel);
    expect(quality.isLocked()).toBe(true);
    feed(quality, 1000, fast);
    expect(quality.level()).toBe(lowestQualityLevel);
    expect(changes).toEqual([[0, 3]]);
  });

  it('con el nivel fijado, ni los cuadros lentos ni los rápidos lo mueven', () => {
    const { quality } = make();
    quality.lock(2);
    feed(quality, 500, slow);
    feed(quality, 500, fast);
    expect(quality.level().index).toBe(2);
  });

  it('al soltarlo vuelve a adaptar desde el nivel en que quedó', () => {
    const { quality, changes } = make();
    quality.lock(2);
    quality.lock(null);
    expect(quality.isLocked()).toBe(false);
    settle(quality);
    feed(quality, 240, fast);
    expect(changes).toEqual([
      [0, 2],
      [2, 1],
    ]);
  });

  it('acota un índice fuera de rango', () => {
    const { quality } = make();
    quality.lock(99);
    expect(quality.level()).toBe(lowestQualityLevel);
    quality.lock(-4);
    expect(quality.level()).toBe(highestQualityLevel);
  });
});

describe('cuadros con marca de tiempo', () => {
  it('frame deriva el tiempo entre cuadros', () => {
    const { quality, changes } = make();
    let time = 0;
    for (let index = 0; index < 8 + 31; index += 1) {
      quality.frame(time);
      time += slow;
    }
    expect(changes).toEqual([[0, 1]]);
  });

  it('un hueco largo no cuenta como cuadro lento ni borra la evidencia ya reunida', () => {
    const { quality, changes } = make();
    let time = 0;
    for (let index = 0; index < 8 + 20; index += 1) {
      quality.frame(time);
      time += slow;
    }
    time += 5000;
    for (let index = 0; index < 12; index += 1) {
      quality.frame(time);
      time += slow;
    }
    expect(changes).toEqual([[0, 1]]);
  });

  it('un hueco largo tampoco cuenta como muestra por sí mismo', () => {
    const { quality, changes } = make();
    let time = 0;
    for (let index = 0; index < 100; index += 1) {
      quality.frame(time);
      time += fast;
      if (index % 2 === 1) time += 5000;
    }
    expect(changes).toEqual([]);
  });

  it('interrupt reinicia la medición del intervalo sin pedir otro asentamiento', () => {
    const { quality, changes } = make();
    settle(quality);
    quality.frame(0);
    quality.interrupt();
    quality.frame(900);
    for (let index = 0; index < 29; index += 1) quality.record(slow);
    expect(changes).toEqual([]);
    quality.record(slow);
    expect(changes).toEqual([[0, 1]]);
  });
});

describe('avisos', () => {
  it('entrega el nivel nuevo y el anterior, y deja de avisar a quien se da de baja', () => {
    const quality = createQuality();
    const seen: string[] = [];
    const stop = quality.subscribe((level, previous) => seen.push(`${previous.name}>${level.name}`));
    settle(quality);
    feed(quality, 30, slow);
    stop();
    settle(quality);
    feed(quality, 30, 24);
    expect(seen).toEqual(['high>medium']);
    expect(quality.level().index).toBe(2);
  });

  it('acepta un nivel inicial y lo acota', () => {
    expect(createQuality({ initialLevel: 2 }).level().index).toBe(2);
    expect(createQuality({ initialLevel: 40 }).level()).toBe(lowestQualityLevel);
  });
});

describe('ráfagas', () => {
  function burst(quality: Quality, startMs: number, frames: number, stepMs: number): number {
    let time = startMs;
    for (let index = 0; index < frames; index += 1) {
      quality.frame(time);
      time += stepMs;
    }
    return time;
  }

  it('las ráfagas cortas y lentas acumulan evidencia aunque el reposo las separe', () => {
    const { quality, changes } = make();
    let time = 0;
    for (let round = 0; round < 3; round += 1) {
      time = burst(quality, time, 12, slow) + 400;
      quality.interrupt();
    }
    expect(changes).toEqual([]);
    burst(quality, time, 12, slow);
    expect(changes).toEqual([[0, 1]]);
  });

  it('el intervalo entre ráfagas no cuenta como muestra', () => {
    const withInterrupt = make();
    const withoutInterrupt = make();
    let time = 0;
    for (let round = 0; round < 60; round += 1) {
      time = burst(withInterrupt.quality, time, 3, fast);
      burst(withoutInterrupt.quality, time - 3 * fast, 3, fast);
      withInterrupt.quality.interrupt();
      time += 400;
    }
    expect(withInterrupt.changes).toEqual([]);
    expect(withoutInterrupt.changes).toEqual([[0, 1]]);
  });

  it('al cambiar de resolución la evidencia vuelve a empezar', () => {
    const { quality, changes } = make();
    settle(quality);
    feed(quality, 25, slow);
    quality.lock(2);
    quality.lock(null);
    settle(quality);
    feed(quality, 29, slow);
    expect(changes).toEqual([[0, 2]]);
    quality.record(slow);
    expect(changes).toEqual([
      [0, 2],
      [2, 3],
    ]);
  });
});

describe('cadencia limitada', () => {
  it('si la cadencia no mejora después de bajar, no baja más', () => {
    const { quality, changes } = make();
    settle(quality);
    feed(quality, 30, slow);
    settle(quality);
    feed(quality, 30, slow);
    expect(changes).toEqual([[0, 1]]);
    settle(quality);
    feed(quality, 600, slow);
    expect(changes).toEqual([[0, 1]]);
    expect(quality.level().index).toBe(1);
  });

  it('una mejora menor al diez por ciento también cuenta como cadencia limitada', () => {
    const { quality, changes } = make();
    settle(quality);
    feed(quality, 30, 40);
    settle(quality);
    feed(quality, 30, 37);
    feed(quality, 300, 37);
    expect(changes).toEqual([[0, 1]]);
  });

  it('si la cadencia mejora, sigue bajando de nivel en nivel', () => {
    const { quality, changes } = make();
    settle(quality);
    feed(quality, 30, 60);
    settle(quality);
    feed(quality, 30, 50);
    expect(changes).toEqual([
      [0, 1],
      [1, 2],
    ]);
  });

  it('la mediana del bloque ignora un cuadro suelto muy largo', () => {
    const { quality, changes } = make();
    settle(quality);
    feed(quality, 29, 30);
    quality.record(900);
    settle(quality);
    feed(quality, 29, 30);
    quality.record(20);
    feed(quality, 200, 30);
    expect(changes).toEqual([[0, 1]]);
  });

  it('un bloque tranquilo después de bajar no marca el límite', () => {
    const { quality, changes } = make();
    settle(quality);
    feed(quality, 30, slow);
    settle(quality);
    feed(quality, 30, fast);
    settle(quality);
    feed(quality, 30, slow);
    expect(changes).toEqual([
      [0, 1],
      [1, 2],
    ]);
  });

  it('una subida levanta el límite y la siguiente bajada vuelve a valer', () => {
    const { quality, changes } = make();
    settle(quality);
    feed(quality, 30, slow);
    settle(quality);
    feed(quality, 30, slow);
    expect(changes).toEqual([[0, 1]]);
    feed(quality, 480, fast);
    expect(changes).toEqual([
      [0, 1],
      [1, 0],
    ]);
    settle(quality);
    feed(quality, 30, slow);
    expect(changes).toHaveLength(3);
    expect(changes[2]).toEqual([0, 1]);
  });
  it('si la mediana no cambia pero la cola mejora, el descenso sirvió y sigue bajando', () => {
    const { quality, changes } = make();
    settle(quality);
    mixed(quality, 30, 12, 50);
    expect(changes).toEqual([[0, 1]]);
    settle(quality);
    mixed(quality, 30, 8, 50);
    expect(changes).toEqual([
      [0, 1],
      [1, 2],
    ]);
  });

  it('si ni la mediana ni la cola mejoran, marca el límite aunque la mayoría de los cuadros sea de 16.7 ms', () => {
    const { quality, changes } = make();
    settle(quality);
    mixed(quality, 30, 12, 50);
    settle(quality);
    mixed(quality, 30, 12, 50);
    settle(quality);
    mixed(quality, 300, 12, 50);
    expect(changes).toEqual([[0, 1]]);
  });

  it('el teléfono que se calienta: con el límite puesto, tres bloques lentos y peores seguidos permiten bajar', () => {
    const { quality, changes } = make();
    settle(quality);
    feed(quality, 30, 30);
    settle(quality);
    feed(quality, 30, 30);
    feed(quality, 60, 30);
    expect(changes).toEqual([[0, 1]]);
    feed(quality, 60, 45);
    expect(changes).toEqual([[0, 1]]);
    feed(quality, 30, 45);
    expect(changes).toEqual([
      [0, 1],
      [1, 2],
    ]);
  });

  it('un bloque tranquilo entre los peores reinicia la cuenta', () => {
    const { quality, changes } = make();
    settle(quality);
    feed(quality, 30, 30);
    settle(quality);
    feed(quality, 30, 30);
    feed(quality, 60, 45);
    feed(quality, 30, fast);
    feed(quality, 60, 45);
    expect(changes).toEqual([[0, 1]]);
  });

  it('un empeoramiento menor al 25 % no levanta el límite por mucho que dure', () => {
    const { quality, changes } = make();
    settle(quality);
    feed(quality, 30, 30);
    settle(quality);
    feed(quality, 30, 30);
    feed(quality, 600, 36);
    expect(changes).toEqual([[0, 1]]);
  });

  it('un empeoramiento solo de la cola también levanta el límite', () => {
    const { quality, changes } = make();
    settle(quality);
    mixed(quality, 30, 10, 30);
    settle(quality);
    mixed(quality, 30, 10, 30);
    expect(changes).toEqual([[0, 1]]);
    for (let block = 0; block < 3; block += 1) mixed(quality, 30, 10, 60);
    expect(changes).toEqual([
      [0, 1],
      [1, 2],
    ]);
  });

  it('al levantar el límite baja un solo nivel y, si no sirve, vuelve a limitar', () => {
    const { quality, changes } = make();
    settle(quality);
    feed(quality, 30, 30);
    settle(quality);
    feed(quality, 30, 30);
    feed(quality, 90, 45);
    expect(changes).toHaveLength(2);
    settle(quality);
    feed(quality, 30, 45);
    feed(quality, 600, 45);
    expect(changes).toHaveLength(2);
    expect(quality.level().index).toBe(2);
  });

  it('soltar el nivel fijo borra el límite y su cuenta', () => {
    const { quality, changes } = make();
    settle(quality);
    feed(quality, 30, 30);
    settle(quality);
    feed(quality, 30, 30);
    feed(quality, 60, 45);
    quality.lock(1);
    quality.lock(null);
    settle(quality);
    feed(quality, 30, 45);
    expect(changes).toEqual([
      [0, 1],
      [1, 2],
    ]);
  });
});
