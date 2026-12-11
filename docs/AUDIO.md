# Audio del acto II

Este documento describe el módulo `src/lib/audio/`, sus límites, el modelo de la gota, el ambiente y las grabaciones CC0 que se consideran. El módulo es independiente de la pintura y todavía no está conectado a la página. La integración (botón Sonido, preferencias y evento de gota) es una tarea posterior.

Referencias: `docs/kickoff/PLAN.md` §4 («Sonido») y §8 (criterios 13 a 17), y la tabla de sonido por acto de `docs/kickoff/DIAGRAMAS.md`.

## Estado de la verificación

| Qué | Cómo se comprobó | Resultado |
|---|---|---|
| Estados, orden del clic, doble activación, apagar mientras carga, interrupciones, límites, paneo y variación de la gota | Vitest con un `AudioContext` falso escrito a mano (`tests/unit/audio/`) | 102 pruebas en verde |
| Forma de la gota y del ambiente (tono que sube, caída exponencial, bucle sin salto, niveles) | Pruebas numéricas sobre las muestras y espectrogramas de un render offline de la síntesis | Coincide con el modelo |
| Sonido real con Web Audio (reverberación, limitador, paneo, latencia) | No se pudo en el VPS: no hay navegador en esta tanda y la alternativa nativa para Node no carga (falta `libpipewire`) | **Sin verificar** |
| iPhone: primera apertura, primer clic, modo silencio, regreso tras bloquear, apagar mientras carga | Pendiente, lo prueba el owner (criterio 16) | **Sin verificar** |
| Que las gotas no suenen a efecto de interfaz | Pendiente, lo juzga el owner (criterio 17) | **Sin verificar** |

Todos los valores de sonido (tonos, caídas, niveles, reverberación) son un primer ajuste hecho sin oír el resultado. Se afinan con la página de escucha (`public/audio/listen.html`).

## API

```ts
import { createAudio } from '../lib/audio';

const audio = createAudio(options?);
audio.state;                 // 'off' | 'loading' | 'on' | 'interrupted'
audio.failure;               // null | 'unavailable'
audio.subscribe(listener);   // listener(state); devuelve la función para cancelar
audio.toggle();              // se llama dentro del clic del botón Sonido
audio.drop(event);           // true si la gota se programó; false si se descartó
audio.destroy();
```

`DropEvent` es el contrato de la pintura viva: `{ x: number /* 0 a 1 */, y: number, intensity: number /* 0 a 1 */, timeMs: number }`.

- `x` va al estéreo. `intensity` decide el tamaño de la gota: más intensa suena más fuerte, más grave y con más cola. `y` se recibe y todavía no se usa.
- `timeMs` se compara con `clock()` (por defecto `performance.now()`), que es el mismo dominio que el tiempo del cuadro de `requestAnimationFrame`. Si la pintura usa otro reloj, se pasa `options.clock`. La gota se programa en `context.currentTime + (timeMs - clock()) / 1000`, con el retraso acotado entre 0 y 1.5 s: un evento atrasado suena de inmediato y uno futuro suena en su instante.
- `drop()` no hace nada si el estado no es `on`. Con la pausa, la integración simplemente no llama `drop()`; con movimiento reducido, un toque sí lo llama. El módulo no conoce esas preferencias.
- `subscribe` avisa en cada cambio de estado y también cuando cambia `failure` sin que cambie el estado (por ejemplo, un navegador sin Web Audio: el estado se queda en `off` y `failure` pasa a `'unavailable'`). El botón debe leer `failure` para decir que el sonido no está disponible.

Opciones de `createAudio`: `ambient`, `voices` (los límites), `random`, `clock`, `fetch`, `yieldToMain` y `engine` (`createContext`, `visibility`, `limiter`, `masterLevel`, `loadTimeoutMs`, `suspendDelayMs`). Todas existen para las pruebas y la página de escucha; en producción no se pasa ninguna.

## Estados (`engine.ts`)

El estado se deriva de cuatro datos: si la persona quiere sonido, si el arranque está en curso, si la pestaña está oculta y si el contexto está corriendo.

| Estado | Cuándo |
|---|---|
| `off` | La persona no lo ha encendido, o lo apagó, o falló |
| `loading` | Se encendió y falta el contexto en marcha o el ambiente listo |
| `on` | Quiere sonido, el ambiente está listo, la pestaña es visible y el contexto corre |
| `interrupted` | Quiere sonido y el contexto no corre (llamada, bloqueo, `statechange` a `interrupted` o `suspended`) o la pestaña está oculta |

Reglas:

1. **`toggle()` crea o reanuda el `AudioContext` de forma síncrona dentro del clic**, antes de cualquier `await` o descarga. En el mismo turno construye la cadena de salida, reproduce un buffer silencioso de una muestra (el desbloqueo clásico de iOS), llama `resume()` y arranca la descarga del ambiente. Una prueba lo comprueba.
2. **Doble activación.** El segundo clic mientras carga apaga. Un tercero vuelve a encender con el mismo contexto y la misma descarga en curso (se guarda la promesa, no se descarga dos veces).
3. **Apagar mientras carga.** Cada encendido lleva un número de época. Si la descarga termina después de apagar, su resultado se ignora: no suena nada y no se arranca el ambiente.
4. **Apagar.** La ganancia maestra baja con un fundido corto (constante de 60 ms) y 350 ms después el contexto se suspende. Si la persona vuelve a encender antes, no se suspende. El ambiente decodificado se conserva para el siguiente encendido.
5. **Interrupciones.** `statechange` del contexto actualiza el estado y, si la pestaña es visible, intenta reanudar una vez por cambio. `visibilitychange` con la pestaña oculta pasa a `interrupted`, baja la ganancia y suspende; al volver, reanuda. Un toque estando `interrupted` reintenta `resume()` dentro del gesto; si sigue interrumpido, el siguiente toque apaga.
6. **Fallos.** Sin Web Audio, si el ambiente no carga, si `resume()` se rechaza o si pasan 10 s sin estar listo, el estado vuelve a `off` y `failure` queda en `'unavailable'`. El siguiente `toggle()` limpia el fallo y reintenta con el mismo contexto.
7. **El ambiente no depende del movimiento.** Corre mientras el estado sea `on`; la pausa de la pintura no lo toca (owner, 11-dic).

Cadena de salida: voces y ambiente entran a la ganancia maestra (0.8), después a un `DynamicsCompressorNode` configurado como limitador y al final al destino.

## Los tres límites y el limitador

| Control | Dónde | Valor inicial | Por qué |
|---|---|---|---|
| Máximo de voces simultáneas | `voices.ts` | **5** | Una gota suena entre 100 y 230 ms en el 80 % de los casos y hasta 420 ms en el peor. En una simulación de 10,000 gotas con una cada 90 ms, nunca hubo más de 4 vivas: el tope de 5 solo actúa si se baja el intervalo o se acumulan gotas largas, y evita una nube de sonido |
| Intervalo mínimo entre gotas sonoras | `voices.ts` | **90 ms** (máximo unas 11 gotas por segundo) | Un cursor rápido no puede producir una ráfaga («el sonido acompaña y nunca satura»). Se mide contra el inicio de la última gota que sí sonó, no contra la descartada |
| Política de robo de voz | `voices.ts` | **`quietest`** | Cuando se llega al tope, se corta con un fundido de 30 ms la voz que va más baja en ese instante, que es el corte menos audible. Alternativas: `oldest` y `reject` (descarta la nueva) |
| Limitador de nivel a la salida | `engine.ts` | umbral −3 dB, rodilla 0, razón 20, ataque 2 ms, relajación 120 ms | Red de seguridad para cuando varias gotas fuertes se encimen. Los picos de una gota van de 0.22 a 0.77 antes de los buses |

Los cuatro valores viven en `defaultVoiceLimits` y `defaultLimiter`, y la página de escucha permite cambiar los tres de voces. El compresor de Chrome aplica una ganancia de compensación automática; con estos ajustes es de alrededor de +1.4 dB (cálculo, sin medir).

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

El ambiente es un bucle en un `AudioBufferSourceNode` con `loop = true`. Se crea al primer encendido y no vuelve a crearse. Se descarga o se genera solo después del clic.

**Procedural (el que se usa hoy).** Bucle estéreo de 16 s a 22,050 Hz (unos 2.8 MB en memoria), generado en rebanadas de 0.5 s que ceden el hilo entre una y otra. En el VPS tarda unos 150 a 170 ms, con el primer arranque cerca de 400 ms; en un teléfono se espera bastante más, y por eso entra el estado `loading`. Mezcla tres capas con energía parecida:

1. Un murmullo de ruido filtrado (260 a 1,900 Hz) con respiración lenta.
2. Una lluvia de granos de burbuja que suben de tono (de 16 a 86 por segundo, entre 700 y 3,600 Hz), que es el modelo de van den Doel para el agua que corre.
3. Gotas lejanas cada 1.1 a 3.8 s, hechas con el mismo sintetizador de gotas, filtradas y a poco nivel.

El nivel final es de −30.5 dBFS RMS, con picos de hasta −2 dBFS. El pico de una gota va de −13 a −2 dBFS, de modo que queda entre 17 y 28 dB por encima del RMS del lecho (cálculo sobre las muestras, sin oírlo).

**Bucle sin costura.** `makeSeamlessLoop` genera 2.5 s de más, acorta el audio y mezcla la cola con la cabeza con un fundido de potencia constante. Así el salto del empalme es el de dos muestras vecinas del original. Una prueba comprueba este salto en tres semillas.

**Con grabación.** `createAmbient({ config: { kind: 'recording', urls: [...] } })` prueba cada URL en orden (primero el `.m4a`, después el `.mp3`), decodifica con `decodeAudioData`, aplica el mismo bucle y normaliza al mismo nivel. Si ninguna sirve, cae al ambiente procedural, así que el sonido no se queda sin ambiente por un archivo roto.

## Formato

La decisión de partida es **AAC-LC en `.m4a`**, con **MP3** de respaldo. Safari de iOS reproduce AAC-LC y MP3 sin condiciones (`PLAN.md` §11), y AAC-LC rinde mejor calidad por kilobyte que MP3 a bitrates bajos, lo que importa con el tope de 500 KB. El MP3 queda por si algún navegador no decodifica el `.m4a`; la carga prueba el `.m4a` primero.

**El formato definitivo se elige después de escuchar en el iPhone**: decodificado y con el empalme del bucle incluido, porque los codificadores con pérdida pueden dejar un pequeño silencio o un clic en el empalme y eso solo se oye en el aparato. Mientras tanto, la elección es provisional.

## Grabaciones CC0

Reglas que se siguieron: solo licencia CC0 explícita en la página de cada archivo, nada que pida iniciar sesión y ninguna descarga automatizada que evada un paso del sitio. La consulta se hizo el 11-dic-2026.

### Descargado y convertido

| Archivo | Autor | Licencia (en la página) | Duración | Formato original | ¿Pide cuenta? |
|---|---|---|---|---|---|
| [`363120 fractalstudios water-trickle.wav`](https://commons.wikimedia.org/wiki/File:363120_fractalstudios_water-trickle.wav) en Wikimedia Commons (origen: [Freesound 363120](https://freesound.org/people/FractalStudios/sounds/363120/)) | FractalStudios | CC0 1.0 («Creative Commons Zero, Public Domain Dedication», plantilla `cc-zero`, sin atribución obligatoria) | 32.9 s | WAV de 16 bits, 44.1 kHz, estéreo, 5.8 MB | **No.** Descarga directa desde `upload.wikimedia.org`. (La descarga del original en Freesound sí pide cuenta; no se usó) |

Descripción de la página: «Un arroyuelo que escurre entre árboles. Grabado con una Zoom H1» (2016-10-19). Es un murmullo estable de agua, de poco nivel (−43 dBFS RMS en el original), sin sobresaltos visibles en el espectrograma durante los primeros 26 s.

Se recortó el tramo de 2.0 a 20.0 s (18 s) para evitar el golpe del segundo 0 y las perturbaciones del final, se subió 11 dB con un limitador y se convirtió:

| Archivo en el repo | Códec | Peso | Duración |
|---|---|---|---|
| `public/audio/ambient-trickle.m4a` | AAC-LC, 64 kbps, 44.1 kHz, estéreo | 163,762 B (160 KB) | 18.0 s |
| `public/audio/ambient-trickle.mp3` | MP3, 80 kbps, 44.1 kHz, estéreo | 181,012 B (177 KB) | 18.05 s |

Los dos caben en el tope de 500 KB. Los archivos no son un bucle ya cerrado: el empalme lo hace `makeSeamlessLoop` al cargarlos (2.5 s de fundido, bucle efectivo de 15.5 s). Las etiquetas del archivo guardan autor, licencia y origen. **Es un candidato, no la elección:** el ambiente por defecto sigue siendo el procedural hasta que el owner compare los dos con `listen.html`. Si se elige la grabación, el colofón lleva la línea «Agua: FractalStudios, CC0» (el crédito no es obligatorio).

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

Tope: 500 KB por archivo.

## Página de escucha

`public/audio/listen.html` carga `public/audio/listen.js`, que es el módulo `src/lib/audio/` ya compilado en un solo archivo. Tiene el botón que enciende el sonido, un selector de ambiente (procedural o la grabación candidata), botones para una gota, una ráfaga, un barrido de izquierda a derecha y una ráfaga densa de 80 gotas en 1 s, campos para los tres límites y un contador de gotas pedidas, sonadas y descartadas.

Se abre servida por HTTP, por ejemplo `/audio/listen.html` en la vista previa; desde `file://` el módulo no carga. Para oír el estéreo conviene usar audífonos.

Para regenerar `listen.js` después de tocar `src/lib/audio/`:

```bash
pnpm dlx rolldown@1.4.0 src/lib/audio/index.ts -f esm -p browser -o public/audio/listen.js
```

Es la versión de Rolldown que ya usa Vite 8 en este proyecto; `dlx` no agrega nada a `package.json`.

**Antes de publicar (fase 8):** `listen.html` y `listen.js` son herramientas de prueba y el contenido de `public/` se copia al despliegue. Hay que sacarlos del build o excluirlos. La grabación `ambient-trickle.*` sí es parte del sitio si se elige.

## Pendientes y lo que no funciona todavía

- Escuchar y afinar: el timbre de la gota, la reverberación, el nivel relativo del ambiente y el valor de los límites. Todo se ajustó sin oír el resultado.
- Comprobar en el iPhone la secuencia completa del criterio 16, incluido el modo silencio, y si el desbloqueo con el buffer silencioso basta.
- Medir cuánto tarda en un teléfono el ambiente procedural en el estado `loading`.
- Elegir ambiente (procedural o grabación) y formato, después de oír en el iPhone.
- Conectar el módulo: botón Sonido con `aria-pressed` y estado «cargando», llamada a `audio.drop(event)` desde el evento de la pintura (con el reloj correcto), y reglas de pausa y movimiento reducido.
- Los demás actos (rumor grave del acto I, ambiente amortiguado de la niebla, soplo de la nube, claro) quedan para la fase 7.
- `y` del evento de gota no se usa todavía; podría modular la distancia (más reverberación y menos agudos).
