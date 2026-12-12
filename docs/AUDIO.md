# Audio del acto II

Este documento describe el módulo `src/lib/audio/`, sus límites, el volumen, el modelo de la gota, el ambiente y la grabación CC0 que se ofrece. El módulo es independiente de la pintura: la integración (botón Sonido, selector de ambiente, preferencias y evento de gota) vive fuera de él y usa el contrato que se describe aquí.

Referencias: `docs/kickoff/PLAN.md` §4 («Sonido») y §8 (criterios 13 a 17), y la tabla de sonido por acto de `docs/kickoff/DIAGRAMAS.md`.

## Estado de la verificación

| Qué | Cómo se comprobó | Resultado |
|---|---|---|
| Estados, orden del clic, doble activación, apagar mientras carga, interrupciones, reanudación única (`suspend()` en vuelo al volver a visible, al encender y al reintentar a mano; apagar durante la carga; apagar y encender con la primera `resume()` pendiente), contexto preparado dentro del gesto, límites, volumen, paneo y variación de la gota | Vitest con un `AudioContext` falso escrito a mano (`tests/unit/audio/`) y pruebas de la intención temprana (`tests/unit/early-sound.test.ts`) | `tests/unit/audio/`: 202 pruebas en verde, frente a 198. Se añadieron 4 en `engine.test.ts` (reutilizar la `resume()` en vuelo, encender y reintentar durante un `suspend()` y apagar mientras se espera) y se corrigió la que fijaba dos `resume()` al apagar y encender. Las 5 fallan contra el motor de `37a36d8`. Vitest completo: 570 de 570 (12-dic-2026) |
| Primer toque con caché fría: un clic mientras la escena sigue en `pending`, con el chunk `app` demorado 3 s; dos clics durante la misma espera; módulo de audio demorado 3 s y módulo ya cargado | Playwright en Chromium con un envoltorio de `AudioContext` en la página (`tests/e2e/sound.spec.ts`) | Las 11 pruebas del archivo están en verde (12-dic-2026). Con un clic en `pending`, el contexto se crea y reanuda dentro del gesto, el botón muestra `aria-pressed` y «cargando» al instante, y el sonido queda encendido con un solo contexto en `running`. Dos clics dejan el sonido apagado, con un solo contexto en `closed`. Ambas pruebas fallan contra el build anterior porque el clic no crea ningún contexto. Las dos pruebas previas de primer toque siguen en verde |
| Ambiente en caliente: elegir, fundido cruzado, fallo, reintento, tope de espera, descarga solo con sonido, apagar a media descarga | Vitest con el mismo `AudioContext` falso y un `fetch` falso que se resuelve a mano (`ambient.test.ts` y `ambient-switch.test.ts`) | Incluidas en las 198 pruebas de `tests/unit/audio/` |
| Forma de la gota y del ambiente (tono que sube, caída exponencial, bucle sin salto, niveles) | Pruebas numéricas sobre las muestras y espectrogramas de un render offline de la síntesis | Coincide con el modelo |
| Web Audio real en Chromium headless: cambio de ambiente sin silencio, fallo forzado con 404 y reintento, ninguna descarga sin sonido, apagar a media descarga | `tests/unit/audio/browser/listen-check.ts` sobre `public/audio/listen.js` regenerado con el motor actual, con una toma del bus de salida | 37 de 37 comprobaciones en Chromium 158.0.8127.18 (12-dic-2026). Al apagar a media descarga, el contexto queda suspendido, la cola de silencio tiene un pico de −70.6 dBFS y el tiempo de audio no avanza hasta volver a encender. Con el motor de `8c16404` (una sola `resume()` en vuelo) y `listen.js` regenerado: 37 de 37 en dos corridas y 36 de 37 en una, donde «fallo con 404: sin silencio y cerca del nivel de diseño» quedó a −4.9 dB (tolerancia de 4 dB); en las otras dos quedó en −3.6 y +3.6 dB. Esa comprobación mide solo 60 bloques (1.2 s) de un ambiente que respira, así que es la más sensible a la variación; no se comparó contra el `listen.js` anterior |
| Niveles, paneo, limitador, interrupción por pestaña oculta y volumen con Web Audio real | Chromium headless sobre la página de escucha (reportes de los encargos 8 y 10) | Medido; nadie lo ha oído |
| Picos del bus final (después del limitador) con ambiente y ráfagas | Chromium headless sobre la página de escucha, con un `ScriptProcessorNode` a la salida del limitador y otro a su entrada (12-dic-2026) | Máximo de −2.77 dBFS (0.727); ver «Los tres límites y el limitador». Nadie lo ha oído |
| Latencia física y reverberación al oído | Pendiente, la juzga el owner | **Sin verificar** |
| iPhone: primera apertura, primer clic, modo silencio, regreso tras bloquear, apagar mientras carga | Pendiente, lo prueba el owner (criterio 16) | **Sin verificar** |
| Que las gotas no suenen a efecto de interfaz | Pendiente, lo juzga el owner (criterio 17) | **Sin verificar** |

Todos los valores de sonido (tonos, caídas, niveles, reverberación) son un primer ajuste hecho sin oír el resultado. Se afinan con la página de escucha (`public/audio/listen.html`).

## API

```ts
import { createAudio } from '../lib/audio';

const audio = createAudio(options?);
audio.state;                 // 'off' | 'loading' | 'on' | 'interrupted'
audio.failure;               // null | 'unavailable'
audio.volume;                // 0 a 1, empieza en 1
audio.ambient;               // { selected, playing, pending, failed }, ver «Ambiente»
audio.subscribe(listener);   // listener(state); devuelve la función para cancelar
audio.toggle();              // se llama dentro del clic del botón Sonido
audio.setVolume(level);      // 0 a 1, en cualquier estado
audio.setAmbient(kind);      // 'procedural' | 'recording'
audio.drop(event);           // true si la gota se programó; false si se descartó
audio.destroy();
```

`DropEvent` es el contrato de la pintura viva: `{ x: number /* 0 a 1 */, y: number, intensity: number /* 0 a 1 */, timeMs: number }`.

- `x` va al estéreo. `intensity` decide el tamaño de la gota: más intensa suena más fuerte, más grave y con más cola. `y` se recibe y todavía no se usa.
- `timeMs` se compara con `clock()` (por defecto `performance.now()`), que es el mismo dominio que el tiempo del cuadro de `requestAnimationFrame`. Si la pintura usa otro reloj, se pasa `options.clock`. La gota se programa en `context.currentTime + (timeMs - clock()) / 1000`, con el retraso acotado entre 0 y 1.5 s: un evento atrasado suena de inmediato y uno futuro suena en su instante.
- `drop()` no hace nada si el estado no es `on`. Con la pausa, la integración simplemente no llama `drop()`; con movimiento reducido, un toque sí lo llama. El módulo no conoce esas preferencias.
- `subscribe` avisa en cada cambio de estado, cuando cambia `failure` sin que cambie el estado (por ejemplo, un navegador sin Web Audio: el estado se queda en `off` y `failure` pasa a `'unavailable'`) y cuando cambia `audio.ambient`. El oyente recibe siempre el estado del audio y lee `audio.ambient` para lo demás. Un cambio de estado que mueve también el ambiente avisa una sola vez. El botón debe leer `failure` para decir que el sonido no está disponible.
- `setVolume` y `setAmbient` no avisan cuando no cambian nada.

Opciones de `createAudio`: `ambient` (la configuración de las dos capas y las URL de la grabación, ver «Ambiente»), `voices` (los límites), `random`, `clock`, `fetch`, `yieldToMain` y `engine` (`createContext`, `visibility`, `limiter`, `masterLevel`, `loadTimeoutMs`, `suspendDelayMs`). En producción solo hace falta pasar `ambient.recording.urls` si las grabaciones no están en `/audio/`; el resto existe para las pruebas y la página de escucha.

## Estados (`engine.ts`)

El estado se deriva de cuatro datos: si la persona quiere sonido, si el arranque está en curso, si la pestaña está oculta y si el contexto está corriendo.

| Estado | Cuándo |
|---|---|
| `off` | La persona no lo ha encendido, o lo apagó, o falló |
| `loading` | Se encendió y falta el contexto en marcha o el ambiente procedural listo |
| `on` | Quiere sonido, el ambiente procedural está listo, la pestaña es visible y el contexto corre |
| `interrupted` | Quiere sonido y el contexto no corre (llamada, bloqueo, `statechange` a `interrupted` o `suspended`) o la pestaña está oculta |

Reglas:

1. **`toggle()` crea o reanuda el `AudioContext` de forma síncrona dentro del clic**, antes de cualquier `await` o descarga. En el mismo turno construye la cadena de salida, reproduce un buffer silencioso de una muestra (el desbloqueo clásico de iOS), llama `resume()` y arranca la generación del ambiente procedural. Una prueba lo comprueba.

   **Primer toque con la escena y el módulo de audio todavía en camino.** Con caché fría, el botón Sonido puede mostrarse con `data-scene="pending"` antes de que llegue `app`; antes, un clic en ese intervalo se perdía. `src/lib/scene/boot.ts` viaja en el JS crítico, junto con `context.ts`, y enlaza `bindEarlySound` desde el primer momento. Cada clic llama a `toggleEarlyIntent()` de `src/lib/audio/context.ts`. Al encender, `primeContext()` crea el `AudioContext`, reproduce el buffer silencioso y llama `resume()` dentro del gesto; el botón recibe `aria-pressed="true"` y `aria-busy="true"` al instante. Un segundo clic apaga, cierra el contexto con `releasePrimedContext()` y quita ambos atributos; un tercero crea otro contexto. Al llegar `app`, `boot.ts` retira su manejador y llama a `start()`. Después de enlazar el control, `bindSound` (`src/lib/scene/controls.ts`) llama a `takeEarlyIntent()` y, si hay intención, ejecuta el `click()` del control. `primeContext()` reutiliza el contexto preparado, y el motor lo adopta en su primer `toggle()` mediante `takePrimedContext()`; la intención se entrega una sola vez. Cada clic mientras el módulo de audio llega vuelve a reanudar dentro de su gesto, y si el módulo no carga, `releasePrimedContext()` cierra el contexto. Si la escena termina en estática o `app` no carga, `dropEarlyIntent()` cierra el contexto y borra la intención. Sin contexto preparado, el motor crea el suyo; una opción `createContext` explícita manda sobre ambos. Pasar el cursor, enfocar o `pointerdown` solo piden el módulo. Un clic anterior a la ejecución del script de entrada todavía se pierde.
2. **Doble activación.** El segundo clic mientras carga apaga. Un tercero vuelve a encender con el mismo contexto y la misma generación en curso (se guarda la promesa, no se genera dos veces).
3. **Apagar mientras carga.** Cada encendido lleva un número de época. Si la generación termina después de apagar, su resultado se ignora: no suena nada y no se arranca el ambiente.
4. **Apagar.** La ganancia maestra baja con un fundido corto (constante de 60 ms) y 350 ms después el contexto se suspende. Si la persona vuelve a encender antes, no se suspende. Los ambientes ya generados o decodificados se conservan para el siguiente encendido.
5. **Interrupciones y reanudación.** Fuera de un gesto hay una sola operación en vuelo: una `resume()` o una `suspend()`, nunca dos ni las dos a la vez. `statechange`, `visibilitychange` y el final de cada operación solo piden reconciliar, y en cada paso se revalidan la intención de la persona y la visibilidad: si quiere sonido, la pestaña es visible, el contexto no corre y no hay otra operación en vuelo, se reanuda; si no quiere sonido o la pestaña está oculta y el contexto corre, se suspende 350 ms después del fundido. Un toque estando `interrupted` reintenta `resume()` dentro del gesto; si sigue interrumpido, el siguiente toque apaga.
   - Volver a visible con una `suspend()` en vuelo espera a que termine y reanuda una sola vez; mientras tanto el estado es `interrupted`.
   - Encender o reintentar a mano con una `suspend()` en vuelo (por ejemplo, al volver del bloqueo de pantalla) también espera a que termine y luego reanuda una sola vez; si la persona apaga mientras tanto, la espera no reanuda.
   - Hay una sola `resume()` en vuelo por contexto. Apagar y volver a encender con la primera todavía pendiente reutiliza esa misma promesa y no llama `resume()` otra vez: el encendido espera su resolución, aunque llegue tarde, y termina en `on` con el contexto en `running`.
   - Apagar durante la carga deja el contexto suspendido cuando la reanudación pendiente termina tarde, sin sonar ni arrancar el ambiente.
   - Una `resume()` o una `suspend()` rechazada no se reintenta sola ni bloquea las siguientes.
   - Excepción deliberada: si la `resume()` pendiente es automática (nació fuera de un gesto) y llega un toque, ese toque llama `resume()` dentro del gesto aunque haya una pendiente, porque iOS la exige ahí y una automática puede quedarse sin resolver. Si la pendiente ya nació de un gesto, se reutiliza.
6. **Fallos.** Sin Web Audio, si el ambiente procedural no se genera, si `resume()` se rechaza o si pasan 10 s sin estar listo, el estado vuelve a `off` y `failure` queda en `'unavailable'`. El siguiente `toggle()` limpia el fallo y reintenta con el mismo contexto.
7. **El ambiente no depende del movimiento.** Corre mientras el estado sea `on`; la pausa de la pintura no lo toca (owner, 11-dic).
8. **La grabación no entra en los estados.** Descargarla o decodificarla no mueve `state`: el procedural sigue sonando y el avance se lee en `audio.ambient`.

Cadena de salida: voces y ambiente entran a la ganancia maestra, después a un `DynamicsCompressorNode` configurado como limitador y al final al destino. La ganancia maestra es `0.8 × volumeToGain(volume)`.

## Volumen (`volume.ts`)

`audio.setVolume(level)` recibe un valor de 0 a 1 y funciona en cualquier estado: apagado se guarda y se aplica al encender, y sonando mueve la ganancia maestra con una rampa lineal de 40 ms, que no deja clic. Un valor fuera de rango se acota y uno que no es número se ignora. `audio.volume` lo devuelve y empieza en 1.

La curva es cuadrática: `volumeToGain(level) = level²`. A la mitad del recorrido baja 12 dB y a un cuarto, 24 dB. Con el volumen en 1 la ganancia real es la maestra de 0.8, que es el nivel de diseño. El volumen solo baja: pasar de 0.8 a 1.0 daría apenas 1.9 dB. El limitador va después de esta ganancia. Una instancia nueva arranca en 1: quien recree el audio tiene que pasarle el volumen anterior, como hace la página de escucha.

## Los tres límites y el limitador

| Control | Dónde | Valor inicial | Por qué |
|---|---|---|---|
| Máximo de voces simultáneas | `voices.ts` | **5 voces admitidas**, más la salida breve (30 ms) de la voz robada | Una gota suena entre 100 y 230 ms en el 80 % de los casos y hasta 420 ms en el peor. En una simulación de 10,000 gotas con una cada 90 ms, nunca hubo más de 4 vivas: el tope de 5 solo actúa si se baja el intervalo o se acumulan gotas largas, y evita una nube de sonido. Al llegar al tope, la voz robada sale del conjunto de inmediato y se apaga con una rampa de 30 ms, así que durante esos 30 ms pueden sonar las 5 admitidas y la que se va. Para un límite físico estricto existe la política `reject`, que descarta la nueva |
| Intervalo mínimo entre gotas sonoras | `voices.ts` | **90 ms** (máximo unas 11 gotas por segundo) | Un cursor rápido no puede producir una ráfaga («el sonido acompaña y nunca satura»). Se mide contra el inicio de la última gota que sí sonó, no contra la descartada |
| Política de robo de voz | `voices.ts` | **`quietest`** | Cuando se llega al tope, se corta con un fundido de 30 ms la voz que va más baja en ese instante, que es el corte menos audible. Alternativas: `oldest` y `reject` (descarta la nueva) |
| Limitador de nivel a la salida | `engine.ts` | umbral −3 dB, rodilla 0, razón 20, ataque 2 ms, relajación 120 ms | Red de seguridad para cuando varias gotas fuertes se encimen. Los picos de una gota van de 0.22 a 0.77 antes de los buses |

Los cuatro valores viven en `defaultVoiceLimits` y `defaultLimiter`, y la página de escucha permite cambiar los tres de voces. El compresor de Chrome aplica una ganancia de compensación automática; con estos ajustes se midió de +1.7 dB (la salida fue 1.2175 veces la entrada en todas las ventanas medidas). El umbral de −3 dB no es un techo absoluto de pico: con ataque de 2 ms y razón 20:1 un pico breve puede pasar antes de que el compresor actúe.

**Picos medidos en el bus final** (12-dic-2026, Chromium headless, página de escucha con el ambiente generado y los límites por defecto): el ambiente solo llega a −3.79 dBFS (0.647). En 6 ráfagas densas (80 gotas pedidas en 1 s, de las que suenan 10), una ráfaga de 12 y un barrido, el máximo fue de −2.77 dBFS (0.727); el pico de la entrada del limitador no pasó de −4.48 dBFS (0.597), por debajo del umbral de −3 dB, así que el limitador solo aplicó su ganancia de compensación y no comprimió. En un caso fabricado (una gota cada 95 ms durante 6 s, intensidad 1, paneo en los extremos alternados; sonaron 36 de 63) el máximo fue de −3.26 dBFS (0.687). Ninguna ventana llegó a 0 dBFS, ni se tocó la ganancia ni el compresor.

## Modelo de la gota (`drops.ts`)

Una gota real sobre agua quieta suena por una burbuja de aire que queda atrapada bajo la superficie y resuena. La frecuencia natural depende del radio: la fórmula de Minnaert da aproximadamente 3.26 / R Hz con R en metros, es decir, unos 3.3 kHz para 1 mm y unos 0.8 kHz para 4 mm. Mientras la burbuja se apaga, su tono **sube rápido**.

Se sigue el modelo de van den Doel (*Physically based models for liquid sounds*, 2005), que es sinusoidal y con envolvente exponencial:

```
f(t) = f0 · (1 + ξ · d · t)        tono, sube de forma lineal con la caída
a(t) = exp(−d · t)                 amplitud
d    = 0.043·f0 + 0.0014·f0^1.5    caída propuesta por el modelo, en 1/s
```

Cada gota se arma con cuatro capas y todos los parámetros salen de la función aleatoria que recibe el módulo:

| Capa | Qué hace | Variación entre gotas |
|---|---|---|
| Burbuja principal | Seno con tono ascendente y caída exponencial | `f0` entre 650 y 2,400 Hz, más grave cuanto más grande es la gota (mezcla de intensidad y azar) y ±7 % extra; caída entre el 30 y el 90 % de la del modelo, acotada a τ de 8 a 70 ms; subida `ξ` de 0.08 a 0.22, con un tope de 1.9 veces `f0` |
| Segunda burbuja | Con probabilidad de 45 %: otra resonancia más aguda (1.35 a 2.3 veces) que entra de 2 a 18 ms después y se apaga antes | Ganancia de 0.22 a 0.5, caída más rápida |
| Cuerpo | Un seno grave (130 a 240 Hz) que da peso a las gotas grandes | Ganancia proporcional al tamaño al cuadrado |
| Golpe de superficie | Ruido filtrado (corte de 2.5 a 5 kHz) de 1 a 3 ms con ataque de 0.4 ms | Nivel según la intensidad |

Cada gota se normaliza a su pico (0.22 a 0.77 según la intensidad) y se le aplica un remate de 12 ms al final para que no corte con un clic. Dura entre 60 ms y 0.6 s; en una muestra de 5,000 gotas, la mediana fue de 166 ms, el percentil 90 de 234 ms y el máximo de 419 ms. Se sintetiza a lo más a 32 kHz; el contexto la remuestrea. Medido en el VPS con Node, cuesta unos 0.4 ms por gota.

Después de la síntesis, cada gota pasa por un `StereoPannerNode` con `pan = (2x − 1) · 0.88` y por una ganancia propia que sirve para el robo de voz. Si el navegador no tiene `StereoPannerNode`, suena centrada. El bus de gotas manda un 20 % a una reverberación con una respuesta al impulso sintetizada (1.15 s, ruido filtrado cada vez más oscuro): le da a la gota un espacio cerrado y mojado, y es lo que más aleja al sonido de un pitido seco.

Cómo se evita que suene a clic, pitido o notificación (criterio 17): ningún tono fijo, caída ni timbre se repite; el ataque no es un impulso; hay segundas burbujas y golpe de superficie; y la cola la da la reverberación. Si aun así suena a interfaz, los puntos a mover son `dropTuning` y `describeDrop` en `drops.ts`.

## Ambiente (`ambient.ts`)

**Decisión del owner (11-dic-2026).** El ambiente por defecto es el procedural, que en pantalla se llama «Generado». Quien visita puede elegir la grabación CC0, «Grabado», con una descripción corta. La grabación se descarga solo si alguien la elige con el sonido encendido, y la elección no se guarda entre visitas. Esto afina la línea de `PLAN.md` §4 («ambiente ≤ 500 KB, descargado solo al encender el sonido»): ahora el arranque nunca descarga nada.

### Contrato

```ts
type AmbientKind = 'procedural' | 'recording';
interface AmbientStatus {
  selected: AmbientKind;        // lo que eligió la persona
  playing: AmbientKind | null;  // lo que suena ahora
  pending: boolean;             // descargando o decodificando la grabación
  failed: boolean;              // el último intento con la grabación falló
}
audio.ambient: AmbientStatus;   // lectura; es el mismo objeto mientras nada cambia
audio.setAmbient(kind: AmbientKind): void;
```

`subscribe` avisa también cuando cambia `AmbientStatus`. Los significados exactos:

| Campo | Valor |
|---|---|
| `selected` | Lo último que se eligió. Arranca en `'procedural'`. Vuelve solo a `'procedural'` si la grabación falla |
| `playing` | `null` mientras el estado no sea `on`: apagado, cargando o interrumpido no suena nada. Con el sonido encendido es la capa hacia la que va la mezcla, así que cambia en el instante en que empieza el fundido, no cuando termina |
| `pending` | `true` solo si `selected` es `'recording'` y hay una descarga o decodificación en curso. Con el sonido apagado y sin descarga empezada es `false`, aunque la grabación esté elegida |
| `failed` | `true` desde que falla un intento que seguía elegido hasta el siguiente `setAmbient('recording')`, que lo pone en `false` |

### Comportamiento

1. **Elegir la grabación con el estado en `on`.** `selected` pasa a `'recording'` y `pending` a `true` en el mismo instante. Se descarga el `.m4a` y, si falla, el `.mp3`. Mientras tanto sigue sonando el procedural y `state` no vuelve a `loading`.
2. **Al decodificar**, fundido cruzado de 1.5 s con potencia constante (las ganancias de las dos capas son el coseno y el seno de un ángulo que avanza de 0 a 90°). En ese momento `playing` pasa a `'recording'` y `pending` a `false`.
3. **Si falla**, o si pasa el tope de espera (el mismo `loadTimeoutMs` del arranque, 10 s, que también cancela la petición), sigue el procedural, `selected` vuelve a `'procedural'` y `failed` queda en `true`. Una respuesta que llega después del tope se ignora. Un nuevo `setAmbient('recording')` reintenta y pone `failed` en `false`.
4. **Volver al procedural** hace otro fundido cruzado. Los dos buffers se conservan mientras viva la instancia: ni se descarga ni se decodifica de nuevo, aunque se alterne varias veces.
5. **Elegir con el estado en `off`, `loading` o `interrupted`** se guarda. La descarga empieza solo cuando el estado llega a `on`, nunca antes. Si la grabación ya estaba elegida al encender, arranca el procedural y se cruza cuando llega.
6. **Apagar a media descarga.** La descarga puede terminar, pero no suena nada hasta que el estado vuelva a `on`; entonces suena lo que esté en `selected`, cruzando desde la capa que sonó por última vez si hace falta. Si la descarga falla con el sonido apagado, queda `selected = 'procedural'` y `failed = true`.
7. **Volver al procedural a media descarga** no cancela la descarga: termina, el buffer se guarda y no suena. Si falla en ese caso no se marca `failed`, porque la grabación ya no estaba elegida.
8. **Invertir a mitad de un fundido** parte de las ganancias de ese instante (se calculan de la línea de tiempo del fundido, no se leen del nodo) y dura solo lo que falta del ángulo.
9. **Lo que no cambia:** `setVolume`, el limitador, los límites de voces y `drop()`. Las gotas suenan durante la descarga y durante el fundido.

### Capas

Cada ambiente es un bucle en su propio `AudioBufferSourceNode` con `loop = true` y su propia ganancia, y las dos ganancias entran a la maestra. La capa procedural se crea cuando el ambiente procedural está listo, al primer encendido. La de la grabación se crea la primera vez que hace falta mezclarla. Una vez creadas no se destruyen hasta `destroy()`: la capa que queda en silencio sigue girando con ganancia 0, que es barato y evita volver a programar un nodo de un solo uso cada vez que se alterna. Con el sonido apagado el contexto se suspende y no corre ninguna.

El procedural ocupa unos 2.8 MB en memoria (16 s × 22,050 Hz × 2 canales × 4 B) y la grabación, unos 5.5 MB (15.5 s × 44,100 Hz × 2 canales × 4 B), ambos por cálculo.

### Opciones

```ts
createAudio({
  ambient: {
    procedural: { loopSeconds: 16, crossfadeSeconds: 2.5 },
    recording: { urls: ['/audio/ambient-trickle.m4a', '/audio/ambient-trickle.mp3'], crossfadeSeconds: 2.5 },
    blendSeconds: 1.5,
  },
});
```

Todas son opcionales y los valores de arriba son los de por defecto (`defaultRecordingUrls` se exporta). `crossfadeSeconds` es el del empalme del bucle y `blendSeconds` es el del fundido entre ambientes. El sitio sirve las grabaciones desde `/audio/`; la página de escucha pasa rutas relativas.

### Procedural

Bucle estéreo de 16 s a 22,050 Hz, generado en rebanadas de 0.5 s que ceden el hilo entre una y otra. En el VPS tarda unos 150 a 170 ms, con el primer arranque cerca de 400 ms; en un teléfono se espera bastante más, y por eso entra el estado `loading`. Mezcla tres capas con energía parecida:

1. Un murmullo de ruido filtrado (260 a 1,900 Hz) con respiración lenta.
2. Una lluvia de granos de burbuja que suben de tono (de 16 a 86 por segundo, entre 700 y 3,600 Hz), que es el modelo de van den Doel para el agua que corre.
3. Gotas lejanas cada 1.1 a 3.8 s, hechas con el mismo sintetizador de gotas, filtradas y a poco nivel.

El nivel final es de −30.5 dBFS RMS, con picos de hasta −2 dBFS. El pico de una gota va de −13 a −2 dBFS, de modo que queda entre 17 y 28 dB por encima del RMS del lecho (cálculo sobre las muestras, sin oírlo).

### Grabación

Decodifica con `decodeAudioData`, cierra el bucle y normaliza al mismo nivel que el procedural, así que el fundido cruzado no cambia el volumen. Prueba cada URL en orden: si una responde con error o no se decodifica, pasa a la siguiente, y si ninguna sirve cuenta como fallo.

### Bucle sin costura

`makeSeamlessLoop` genera 2.5 s de más, acorta el audio y mezcla la cola con la cabeza con un fundido de potencia constante. Así el salto del empalme es el de dos muestras vecinas del original. Una prueba comprueba este salto en tres semillas.

## Formato

La decisión de partida es **AAC-LC en `.m4a`**, con **MP3** de respaldo. Safari de iOS reproduce AAC-LC y MP3 sin condiciones (`PLAN.md` §11), y AAC-LC rinde mejor calidad por kilobyte que MP3 a bitrates bajos, lo que importa con el tope de 500,000 B por archivo (500 KB en `PLAN.md`). El MP3 queda por si algún navegador no decodifica el `.m4a`; la carga prueba el `.m4a` primero.

**El formato definitivo se elige después de escuchar en el iPhone**: decodificado y con el empalme del bucle incluido, porque los codificadores con pérdida pueden dejar un pequeño silencio o un clic en el empalme y eso solo se oye en el aparato. Mientras tanto, la elección es provisional.

## Grabación CC0 y candidatas

Reglas que se siguieron: solo licencia CC0 explícita en la página de cada archivo, nada que pida iniciar sesión y ninguna descarga automatizada que evada un paso del sitio. La consulta se hizo el 11-dic-2026.

### Descargado y convertido

| Archivo | Autor | Licencia (en la página) | Duración | Formato original | ¿Pide cuenta? |
|---|---|---|---|---|---|
| [`363120 fractalstudios water-trickle.wav`](https://commons.wikimedia.org/wiki/File:363120_fractalstudios_water-trickle.wav) en Wikimedia Commons (origen: [Freesound 363120](https://freesound.org/people/FractalStudios/sounds/363120/)) | FractalStudios | CC0 1.0 («Creative Commons Zero, Public Domain Dedication», plantilla `cc-zero`, sin atribución obligatoria) | 32.9 s | WAV de 16 bits, 44.1 kHz, estéreo, 5.8 MB | **No.** Descarga directa desde `upload.wikimedia.org`. (La descarga del original en Freesound sí pide cuenta; no se usó) |

Descripción de la página: «Un arroyuelo que escurre entre árboles. Grabado con una Zoom H1» (2016-10-19). Es un murmullo estable de agua, de poco nivel (−43 dBFS RMS en el original), sin sobresaltos visibles en el espectrograma durante los primeros 26 s.

Se recortó el tramo de 2.0 a 20.0 s (18 s) para evitar el golpe del segundo 0 y las perturbaciones del final, se subió 11 dB con un limitador y se convirtió:

| Archivo en el repo | Códec | Peso | Duración |
|---|---|---|---|
| `public/audio/ambient-trickle.m4a` | AAC-LC, 64 kbps, 44.1 kHz, estéreo | 163,762 B | 18.0 s |
| `public/audio/ambient-trickle.mp3` | MP3, 80 kbps, 44.1 kHz, estéreo | 181,012 B | 18.05 s |

Los dos pesan menos de 200,000 B y quedan muy por debajo del tope de 500,000 B. Los archivos no son un bucle ya cerrado: el empalme lo hace `makeSeamlessLoop` al cargarlos (2.5 s de fundido, bucle efectivo de 15.5 s). Las etiquetas del archivo guardan autor, licencia y origen.

Esta es la grabación que se ofrece como «Grabado»; el ambiente por defecto es el procedural (ver «Ambiente»). El crédito va al colofón del sitio, con la línea «Agua: FractalStudios, CC0». La licencia no lo exige, pero se da. El colofón todavía no existe.

### Candidatos sin descargar

| Archivo | Autor | Licencia (en la página) | Duración | Formato | ¿Pide cuenta? | Nota |
|---|---|---|---|---|---|---|
| [`Swale.ogg`](https://commons.wikimedia.org/wiki/File:Swale.ogg) (Wikimedia Commons) | Ksd5 | CC0 1.0, sin atribución | 31.0 s | Vorbis mono, 48 kHz, 1.09 MB | No, descarga directa | «Una pequeña zanja que vierte a un arroyo». Por el espectrograma es más fuerte y tiene golpes graves entre los segundos 21 y 25. Se descargó solo para revisarlo y no se convirtió |
| [Drops of water #1](https://bigsoundbank.com/drops-of-water-1-s1384.html) (BigSoundBank, #1384) | Joseph Sardin | «CC0 (public domain): Free and royalty-free» y, en [la página de licencias](https://bigsoundbank.com/licenses.html), «Creative Commons CC0 1.0 Universal» | 0:21 | WAV, MP3, M4A (426 KB), OGG, AAC, FLAC | Sin cuenta, pero con una pantalla intermedia de 5 s con anuncio; la descarga por script no funciona | Goteo de muchas gotas, el más cercano al «goteo cercano» del acto II |
| [Drops of water #2](https://bigsoundbank.com/drops-of-water-2-s1385.html), [#3](https://bigsoundbank.com/drops-of-water-3-s1386.html) y [#4](https://bigsoundbank.com/drops-of-water-4-s1387.html) | Joseph Sardin | Igual | 0:22, 0:22 y 0:23 | Igual (M4A de 462 a 467 KB) | Igual | Variantes de la misma serie |
| [Drops, metal pan](https://bigsoundbank.com/drops-metal-pan-s1382.html) y [Drops, metal sink](https://bigsoundbank.com/drops-metal-sink-s1383.html) | Joseph Sardin | Igual | 0:27 y 0:16 | Igual; el de la sartén, mono, 48 kHz y 24 bits | Igual | Gotas sobre metal: el timbre es de metal, no de charco |
| [Rain on Puddle](https://bigsoundbank.com/rain-on-puddle-s1290.html) (BigSoundBank, #1290) | Joseph Sardin | Igual | 1:18 | Igual (M4A de 1.8 MB) | Igual | «Gotas grandes de lluvia sobre charcos pequeños». Es el más cercano al charco, pero todavía llueve: el acto II es después de la lluvia |

Los datos de canales y frecuencia de muestreo de los candidatos de BigSoundBank, salvo el de la sartén, no se comprobaron. Para usar alguno, el owner (o quien tenga navegador) lo descarga en el sitio, que no pide cuenta, y se convierte con el mismo procedimiento.

Con estos archivos se anota un posible reparto: el arroyuelo de Commons para «agua que escurre» y la serie «Drops of water» para el «goteo cercano», mezclados en capas. Eso es una propuesta y requiere decidir con el oído.

### Procedimiento de conversión

```bash
ffmpeg -ss <inicio> -t <segundos> -i <origen> -af "volume=<dB>,alimiter=limit=0.9" \
  -map_metadata -1 -c:a aac -profile:a aac_low -b:a 64k -ar 44100 -movflags +faststart \
  public/audio/<nombre>.m4a
ffmpeg ... -c:a libmp3lame -b:a 80k ... public/audio/<nombre>.mp3
```

Tope: 500,000 B por archivo.

## Página de escucha

`public/audio/listen.html` carga `public/audio/listen.js`, que es el módulo `src/lib/audio/` ya compilado en un solo archivo. Tiene el botón que enciende el sonido, el deslizador de volumen, un selector de ambiente que llama `audio.setAmbient` sin recrear el audio (se puede cambiar con el sonido encendido), botones para una gota, una ráfaga, un barrido de izquierda a derecha y una ráfaga densa de 80 gotas en 1 s, campos para los tres límites y un contador de gotas pedidas, sonadas y descartadas. En «Cuenta» muestra el ambiente elegido, el que suena, si la grabación está descargando y si falló. Si la grabación falla, el selector vuelve solo a «Generado»; elegir «Grabado» otra vez reintenta. Cambiar un límite sí recrea el audio, y entonces la página le devuelve el volumen y el ambiente elegido.

Se abre servida por HTTP, por ejemplo `/audio/listen.html` en la vista previa; desde `file://` el módulo no carga. Para oír el estéreo conviene usar audífonos.

Una prueba en Chromium headless, `tests/unit/audio/browser/listen-check.ts`, abre esta página con audio real y mide el bus de salida con un `ScriptProcessorNode` puesto después del limitador. Copia `public/audio/` a una carpeta temporal, la sirve con `scripts/serve.ts` (`CALM_DIST`) en un puerto libre y lo apaga al terminar. No forma parte de `pnpm test`: se corre a mano, un Chromium a la vez.

Lo que comprueba, con audio real y sin flags: que el arranque no descarga la grabación; el cambio en caliente en los dos sentidos y una segunda vez, con la descarga pendiente mientras el procedural sigue sonando y el estado en «sonando»; que volver y alternar no vuelve a descargar; un 404 forzado (prueba el `.m4a`, luego el `.mp3`, marca el fallo y sigue sonando el procedural) y el reintento con éxito; que elegir sin sonido no descarga nada hasta encender; y que apagar a media descarga deja el contexto suspendido y sin tiempo de audio corriendo hasta que se vuelve a encender, cuando suena lo elegido. «Sin silencio» significa que ningún bloque de 21 ms de la salida baja de −60 dBFS durante el fundido y que el nivel medio queda a menos de 4 dB del nivel de diseño (−32.4 dBFS, que es el RMS de 0.03 por la maestra de 0.8). No se compara con el nivel del procedural de ese momento porque el ambiente respira hasta unos 10 dB entre ventanas de 100 ms. La potencia constante del fundido se comprueba con los números de las ganancias en Vitest, no en Chromium.

Límites de esa toma: el `ScriptProcessorNode` corre en el hilo principal, así que un hueco de hasta unos 80 ms entre bloques (visto mientras se decodifica la grabación) refleja el hilo principal y no se sabe si es audible; y no mide cómo suena el fundido.

```bash
timeout --foreground 600 node tests/unit/audio/browser/listen-check.ts
```

Para regenerar `listen.js` después de tocar `src/lib/audio/`:

```bash
pnpm dlx rolldown@1.4.0 src/lib/audio/index.ts -f esm -p browser -o public/audio/listen.js
```

Es la versión de Rolldown que ya usa Vite 8 en este proyecto; `dlx` no agrega nada a `package.json`.

**Antes de publicar (fase 8):** `listen.html` y `listen.js` son herramientas de prueba y el contenido de `public/` se copia al despliegue. Hay que sacarlos del build o excluirlos. La grabación `ambient-trickle.*` sí es parte del sitio, porque se ofrece como «Grabado».

## Pendientes y lo que no funciona todavía

- Escuchar y afinar: el timbre de la gota, la reverberación, el nivel relativo del ambiente y el valor de los límites. Todo se ajustó sin oír el resultado.
- Comprobar en el iPhone la secuencia completa del criterio 16, incluido el modo silencio, y si el desbloqueo con el buffer silencioso basta.
- Medir cuánto tarda en un teléfono el ambiente procedural en el estado `loading`.
- Elegir el formato definitivo de la grabación (`.m4a` o `.mp3`) después de oír en el iPhone.
- Oír el fundido cruzado y compararlo con el empalme del bucle: la prueba en Chromium mide que no hay silencio ni caída de nivel, no cómo suena.
- Medir cuánto tarda la grabación en descargarse y decodificarse en un teléfono con red móvil. El tope de espera es de 10 s.
- Desplegar la configuración que sirve `.m4a` y `.mp3` con su tipo MIME. `scripts/serve.ts` ya lo hace; falta el despliegue de la fase 8.
- Medir la ventana entre el primer pintado y la ejecución del script de entrada: un clic en ese intervalo todavía no cuenta.
- Resolver el caso en que una `resume()` automática nunca se resuelva: bloquearía las siguientes reanudaciones automáticas, aunque un gesto sí la reemplaza (hallazgo del encargo 19).
- Los demás actos (rumor grave del acto I, ambiente amortiguado de la niebla, soplo de la nube, claro) quedan para la fase 7.
- `y` del evento de gota no se usa todavía; podría modular la distancia (más reverberación y menos agudos).
