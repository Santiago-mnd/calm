# Acercamiento visual: Calm

Estado: cerrado · 11-dic-2026. El owner aprobó la dirección C (Aguada) y cerró la fase 3; las reglas viven en `DIRECTION.md`

Sale del brief y de los diagramas aprobados. Se armó con `style-compose` 1.4.0 sobre `~/personal/style-refs` (commit `c5aa774`; `style-distill` 1.11.1). No decide stack ni implementación, y todavía no es el `DIRECTION.md`: ese se escribe cuando el owner elija una dirección.

Muestras lado a lado (artifact privado): https://claude.ai/artifact/19daLrivwqrFs7BL1PwxQp. Fuente: `visual/composiciones.json`, generada con `specimen.ts`.

## Lo que ya estaba decidido

- **Tono:** calma; dirección orgánica, mineral, atmosférica y contemplativa (brief).
- **Vetos:** estética futurista, neones y espectáculo gratuito de partículas (brief). Además, los defaults de `guides/ai-slop.md` van apagados.
- **Tipografía:** el owner prefiere sans, o slab romana, para los titulares; Newsreader y la serif por default están descartadas (memoria `feedback-fuentes-descartadas-revisar-memoria`, de blog-gaj). Calm casi no tiene texto, así que la letra solo carga el nombre, los tres controles, la firma y las descripciones.
- **Formatos:** solo web, en una sola edición; no hay correo, PDF ni piezas fijas.
- **Identidad:** no hay colores, logo ni tipografía de marca. Por eso cada token de abajo sale de un estilo medido o se deriva de uno, y lo dice.

## Lo que el owner ya guardó (santiago-content)

Hice cuatro búsquedas con `origin: manual` y `limit: 50`: «niebla» (8 resultados), «lluvia» (10), «atmosférico» (14) y «calma» (8). De ellos, tres vienen al caso, ninguno trae nota del owner y ninguno está medido en style-refs (busqué el id de cada reel en `sites`, `images` y `videos`).

- `motionbykrit` (clima en videojuegos): lecciones «Lluvia con salpicaduras y ondas» y «Niebla por capas con desvanecido en la distancia». Sirven de técnica para los actos II y III.
- `arcadefuture` (reel de meditación): «Recorrido continuo que cambia de espacio y de luz» y «Paleta apagada que pasa de bruma clara a negros con luz cálida». Se parece al arco de Calm, del cielo claro a la tierra oscura.
- `uricurti` (mundo submarino procedural): un océano entero hecho en código, en un archivo de 97 KB sin imágenes ni audio grabado. Sirve de referencia para el plan, si la escena se hace en código.

Ninguno se mide: los cuadros se miran y no se copian.

## ¿Alcanza la biblioteca?

Un estilo es cercano si comparte con Calm al menos dos de tres ejes: estructura (escena a pantalla completa que recorre el scroll, con interfaz mínima), color (apagado y atmosférico) y letra (callada y mínima).

| Estilo | Estructura | Color | Letra | Cercano |
|---|---|---|---|---|
| `serif-atmosferico` | Sí: atmósfera a pantalla completa, navegación mínima | Sí: niebla, grano, grises y verde petróleo | A medias: la UI en sans sí; el titular serif no | Sí |
| `inmersivo-webgl` | Sí: escena 3D a sangre y el scroll como cámara | No: casi negro con un solo sujeto | Sí: UI mínima, sans, etiquetas con tracking | Sí |
| `campo-tonal-claro` | A medias: scroll largo con cambios de escala | Sí: papel teñido, tinta del mismo matiz | Sí: Instrument Sans o Poppins para interfaz | Sí |
| `sumi-e` | No | Sí: grises del agua y vacío | No: mincho | Solo como acento |
| `organico-tierra` | No: tienda con fotos | Sí: arena, barro y madera | No: serif suave | Solo como acento |

Falta en la biblioteca una referencia medida de lo mineral: piedra, roca o superficie mojada como protagonista. Las tres direcciones lo resuelven con la escena 3D, no con un estilo medido, y queda anotado como pendiente.

## Direcciones

Las tres difieren en lo que se ve primero: la temperatura, la luminosidad y si hay un sujeto o solo atmósfera.

### A. Niebla clara

- **Base:** `serif-atmosferico`: campo de color a pantalla completa, sin foto ni objeto y con grano; tinta del primer viewport de 0.076 a 0.113 (Composición).
- **Acento:** `campo-tonal-claro`: papel, tinta y acento dentro de un arco de matiz menor de 45° (Color).
- **Encaja porque** la niebla es la página entera. No hay sujeto al centro y es la dirección con menos tinta de las tres. El acto III, donde todo se borra, es su momento natural.
- **Choca con:**
  - el titular serif de la base: va en DM Sans 300 por la preferencia del owner;
  - el guardrail «texto claro sobre la atmósfera»: en una niebla clara el texto claro no pasa 4.5:1, así que va tinta oscura sin llegar al negro;
  - **un riesgo de marca:** de memoria y sin verificar en esta sesión, la app de meditación Calm usa cielos y lagos azules en degradado con un logotipo manuscrito. Una niebla azul clara con el nombre «Calm» podría leerse como esa app. Si se elige A, el gris lleva poco azul, no hay lagos ni montañas y el nombre no va manuscrito.
- **Se ve así:** un gris azulado y pálido llena la pantalla, con grano fino. «Calm» va chico en DM Sans ligera y los controles flotan en la tinta oscura.

| Token | Hex | Procedencia | Contraste |
|---|---|---|---|
| Niebla (color de la imagen fija y de respaldo; la niebla viva no es token) | `#cbd6dd` | Derivado: matiz 233.6° de `#7b8c96` (`serif-atmosferico`, microsoft-ai, Color) con L 0.87 | — |
| Papel | `#e9eff3` | Derivado: el mismo matiz con L 0.95 (regla del arco de `campo-tonal-claro`) | — |
| Tinta | `#25323a` | Derivado: el mismo matiz con L 0.31 | 8.89:1 sobre la niebla; 11.34:1 sobre el papel |
| Tinta suave | `#4f5d65` | Derivado: el mismo matiz con L 0.47 | 4.60:1 sobre la niebla (justo); 5.86:1 sobre el papel |

Letra: DM Sans (OFL, verificada el 6-dic-2026 en `serif-atmosferico`). Movimiento: de 300 a 500 ms, con una curva que desacelera (`serif-atmosferico`, Motion).

### B. Tierra mojada

- **Base:** `inmersivo-webgl`: escena 3D a pantalla completa con un sujeto al centro y una interfaz mínima en blanco cálido (Ambiente, Composición).
- **Acentos:** `organico-tierra`: arena, barro y madera como color del suelo mojado (Color); `serif-atmosferico`: grano visible sobre la escena (Color).
- **Encaja porque** es la escena 3D que recorre el scroll, con un sujeto mineral (la piedra del acto II) y la luz baja de después de la lluvia. (La primera versión decía que era la más cercana al nivel Awwwards; el owner corrigió que la complejidad visual no basta para afirmarlo, y se quitó.)
- **Choca con:**
  - el campo casi negro de la base: aquí es un café de tierra mojada;
  - su pantalla de carga con porcentaje: aquí manda la imagen fija del HTML, como dicen los diagramas;
  - su guardrail «No fondos claros», que choca con el acto III: la niebla puede aclarar la escena hacia el final, y eso se declara como excepción;
  - un riesgo propio: lo oscuro con un sujeto iluminado es lo que más se acerca a «espectáculo». La precisión del principio creativo tiene que contenerlo.
- **Se ve así:** suelo oscuro y mojado con una piedra al centro que brilla apenas por el agua. La luz es baja y cálida, y la interfaz va en blanco hueso con etiquetas en mayúsculas pequeñas.

| Token | Hex | Procedencia | Contraste |
|---|---|---|---|
| Campo | `#15110c` | Derivado: la luminosidad casi negra de `--void` (`inmersivo-webgl`) con el matiz de `--wood` `#746354` (`organico-tierra`, 63.5°), L 0.18 | — |
| Piedra | `#312d2a` | Derivado: el mismo matiz con L 0.30 | — |
| Tinta | `#fff3ea` | `--ui` de `inmersivo-webgl` (Color) | 17.23:1 sobre el campo; 12.51:1 sobre la piedra |
| Tinta suave | `#cbbaac` | Derivado: el matiz de `--wood` con L 0.80 | 9.98:1 sobre el campo |
| Barro | `#c6a47a` | `--clay` de `organico-tierra` (Color) | 8.04:1 sobre el campo; 4.22:1 sobre `#444343` (solo texto grande) |

Letra: Jost para el nombre y Geist para la interfaz, en mayúsculas con 0.1 em (OFL, verificadas el 28-sep-2026 en `inmersivo-webgl`).

### C. Aguada

- **Base:** `campo-tonal-claro`: papel claro teñido y tinta del mismo matiz, con contenido amplio y scroll largo (Ambiente, Color, Composición).
- **Acento:** `sumi-e`: grises del agua y vacío asimétrico, con la imagen que se sale del borde (Color, Composición). Del estilo no entran el sello rojo, la caligrafía ni la mincho.
- **Encaja porque** la escena se pinta como una aguada sobre un papel de liquen: grises de agua, bordes secos y mucho vacío. Es la más contemplativa de las tres y la más cercana a «orgánico y mineral».
- **Choca con:**
  - el display en Instrument Serif de la base: va en Instrument Sans;
  - el riesgo de leerse como apropiación de la pintura japonesa si entran el sello, la caligrafía o los motivos; por eso quedan fuera y solo se toman el gris del agua y el vacío;
  - la escena 3D tiene que verse pintada, no renderizada; eso es más difícil y se resuelve en el plan.
- **Se ve así:** papel claro con un tinte verde gris muy leve. Una aguada gris forma la piedra y el charco, cortada por el borde de la pantalla, con más de la mitad del cuadro vacío.

| Token | Hex | Procedencia | Contraste |
|---|---|---|---|
| Papel | `#eff2e7` | Derivado: un matiz de 118°, entre los papeles medidos de `campo-tonal-claro` (catskills 114.9° y lumosine 143.2°), con menos croma para que se lea como liquen y no como menta | — |
| Tinta | `#2d2f24` | Derivado: el mismo matiz con L 0.30 | 12.00:1 sobre el papel |
| Tinta suave | `#5a5c54` | Derivado: el mismo matiz con L 0.47 | 5.98:1 sobre el papel |
| Aguada | `#5c5b5b` | `--wash` de `sumi-e` (Color) | 5.97:1 sobre el papel |

Letra: Instrument Sans (OFL, según la tabla de `campo-tonal-claro`).

## Imágenes de las pantallas clave

La skill pide imágenes generadas de las pantallas que marca el recorrido. Se empieza con una sola pantalla por dirección, la del acto II: la escena de la gota y el anillo, que es la que más separa a las tres. La entrada y el acto III se generan después, solo para la dirección elegida.

**Decisión del owner (11-dic-2026):** las tres con GPT vía Codex, el mismo modelo para evaluarlas en igualdad de condiciones. Condiciones:

- Mismo formato, encuadre y momento narrativo: acto II, la gota y el anillo.
- Composiciones que representen pantallas web, no solo ilustraciones conceptuales.
- Con el tratamiento tipográfico y los tres controles discretos.
- Sin sacrificar la identidad de cada dirección por buscar uniformidad.
- Sin avanzar todavía con las demás pantallas.

Es exploración y no aprobación de una dirección. El owner dice que conceptualmente le interesan más B, por su potencial inmersivo, y C, por su carácter artístico y su diferenciación, pero no elige antes de ver las tres.

Los prompts que se usaron están en `visual/prompts/a.txt`, `b.txt` y `c.txt`. Comparten un bloque común con el formato (pantalla de escritorio de 1440×900, sin marco de navegador), el momento, el nombre «Calm» y los tres controles con su texto exacto («Sonido», «Pausa» y «ES / EN»), y luego cada uno lleva su dirección. Los corrió `codex exec` con `model_reasoning_effort="low"`, en solo lectura y en paralelo. Los prompts de abajo son la primera versión, la de antes de las condiciones del owner, y quedan como historia.

### Resultado del 11-dic-2026

Archivos: `visual/a-acto2.png`, `visual/b-acto2.png` y `visual/c-acto2.png`. Las tres corridas terminaron sin error y en conjunto gastaron 104,952 tokens de Codex: 42,552 la de A, 21,937 la de B y 40,463 la de C.

**No salieron en el mismo formato.** A mide 1672×941 (16:9), mientras que B y C miden 1586×992 (16:10). El error es del prompt común, que pedía «16:9» y al mismo tiempo «un viewport de 1440×900», que es 16:10: A siguió una instrucción y B y C, la otra. Recortar B y C a 16:9 les quitaría los controles. Lo que se puede hacer es repetir solo A en 16:10 con el prompt corregido (una imagen, unos 40,000 tokens), y eso lo decide el owner.

Contra las condiciones del owner:

| Condición | A | B | C |
|---|---|---|---|
| Mismo formato | No: 16:9 | 16:10 | 16:10 |
| Acto II: la gota y el anillo | Solo el anillo; la gota no se ve | Sí: la gota cae de la piedra al charco | Sí: la gota sobre el anillo |
| Se lee como pantalla web | Sí | Sí | Sí |
| Nombre y tres controles con su texto exacto | Sí | Sí | Sí |
| Conserva su identidad | Sí | Sí | Sí |

Lo que se ve en cada una (lectura del agente):

- **A.** Es la más callada: casi toda la pantalla es niebla, y el anillo apenas se distingue. Los controles son tres píldoras con contorno, abajo a la derecha. El riesgo está en la estructura: en el acto II ya no queda tierra mojada, solo niebla, y entonces el acto III, que es la resta, no tiene nada que quitar. En la imagen, además, la pantalla puede leerse como una página que no terminó de cargar.
- **B.** Muestra una piedra mojada y fotográfica que deja caer una gota en un charco donde se refleja el cielo, con luz baja y cálida. De las tres, es la que tiene el sujeto más claro. Tiene dos riesgos. Los controles, tres cajas con contorno blanco al centro, son la interfaz más visible de las tres y compiten con la escena, cuando el owner pidió que la pausa no compitiera. Además, la imagen es un render fotográfico: en tiempo real y dentro del presupuesto del teléfono (1.5 MB) se verá menos fotográfica, y no hay medición que diga cuánto.
- **C.** Pinta la piedra cortada por el borde derecho y un charco en aguada, con más de la mitad del papel vacío. Los controles van apilados abajo a la izquierda y separados por filetes; son los más integrados de los tres. El anillo, en cambio, salió como una elipse de línea fina y precisa encima de la aguada. Puede leerse como un error o como el único trazo exacto dentro de un mundo pintado; queda como pregunta abierta. Hacer que la escena 3D se vea pintada requiere un tratamiento propio, sin medir todavía.

Lo de la factibilidad en tiempo real es una estimación del agente y no se ha medido; se resuelve en el plan.

**A. Niebla clara, acto II**

> Abstract atmospheric 3D render for an immersive website, 16:9. Close view of wet ground right after rain: a shallow puddle on smooth pale stone, one single water drop hitting the surface and opening one thin concentric ring. Overcast, diffuse light, no direct sun. The whole frame is bathed in pale grey fog with only a hint of cool blue (around #cbd6dd), very low contrast, fine film grain. Quiet, contemplative, lots of empty space, centered composition. No text, no people, no lake, no mountains, no neon, no glow, no particles, no futuristic elements, no lens flare.

**B. Tierra mojada, acto II**

> Abstract 3D render for an immersive website, 16:9. Dark wet earth at dusk after the rain: dark umber soil (around #15110c), a single weathered mineral stone at the center with a wet, softly reflective surface, a small puddle reflecting a dim overcast sky. One drop falls from the edge of the stone and opens one ring in the puddle. Low warm light, earth palette of clay (#c6a47a), wood brown (#746354) and stone grey, subtle film grain. Cinematic but quiet, one subject, a lot of darkness around it. No text, no people, no neon, no glow, no particles, no futuristic elements, no lens flare.

**C. Aguada, acto II**

> An ink-wash painting rendered as a soft 3D scene for an immersive website, 16:9. Pale paper background with a faint grey-green lichen tint (around #eff2e7). Grey water washes (around #5c5b5b) form a stone and a shallow puddle, with soft dry-brush edges and paper texture. The stone is partly cut off by the right edge of the frame; more than half of the frame is empty paper, asymmetric composition. One drop opens a mid-grey ring in the puddle. No calligraphy, no red seal, no Japanese motifs, no text, no people, no neon, no particles.

## Elección del owner

**11-dic-2026: se sigue explorando C, todavía sin cerrar la dirección.** El owner no pidió repetir A en 16:10: la diferencia de formato no impide juzgar su dirección y no vale otros 40,000 tokens.

Evaluación del owner sobre las imágenes del acto II:

- **A. Niebla clara, 5/10.** «Confunde minimalismo con ausencia de contenido. No genera suficiente interés visual y compromete el impacto del tercer acto.»
- **B. Tierra mojada, 8/10.** «Tiene profundidad y presencia, pero se siente demasiado fotográfica, oscura y cálida. Se aleja un poco del gris de día nublado que imaginamos originalmente.»
- **C. Aguada, 9/10.** «Tiene una identidad artística mucho más reconocible. El espacio negativo es intencional, la interfaz está integrada y la composición transmite calma sin sentirse vacía.»

Ajustes que pide para C:

1. Conservar la composición asimétrica y la riqueza de las texturas.
2. Llevar la paleta hacia un gris mineral ligeramente frío, sin perder la organicidad.
3. Darle al agua una sensación de profundidad y movimiento.
4. Que el anillo conserve su precisión, pero se integre naturalmente con la superficie pintada.
5. Que el resultado no parezca una ilustración estática con animaciones encima: debe sentirse como una pintura viva.

La apuesta, en sus palabras: «El efecto wow de Calm podría estar precisamente en conseguir que una acuarela respire, reaccione y se transforme en tiempo real.» No se combinan las tres direcciones ni se persigue el fotorrealismo: C sostiene el proyecto por sí misma.

Siguiente paso pedido: explorar C en los demás actos, con una composición móvil, antes de cerrar la dirección.

### Paleta ajustada de C (aprobada para exploración, no como definitiva)

El matiz frío sale del gris azulado medido en `serif-atmosferico` (`#7b8c96`, 233.6°), con un croma muy bajo, de 0.006 a 0.016, para que se lea como piedra y no como cielo azul. Así se mantiene lejos del riesgo de la app Calm. Las luminosidades de la aguada siguen la de `--wash` de `sumi-e` (L 0.472). Los cinco tokens quedan dentro del mismo matiz, como pide la regla del arco de `campo-tonal-claro`.

| Token | Hex | OKLCH | Contraste |
|---|---|---|---|
| Papel | `#ecf1f4` | 0.955 0.006 233.6 | — |
| Tinta | `#272f34` | 0.30 0.014 233.6 | 11.96:1 sobre el papel; 5.90:1 sobre la aguada clara |
| Tinta suave | `#555c61` | 0.47 0.012 233.6 | 5.97:1 sobre el papel; **2.94:1 sobre la aguada clara, no pasa** |
| Aguada profunda | `#4d575d` | 0.45 0.016 233.6 | 6.50:1 sobre el papel |
| Aguada clara | `#a4acb1` | 0.74 0.012 233.6 | — |

Consecuencia: la interfaz va siempre sobre papel. Si algún control llegara a quedar sobre una aguada, se usa la tinta, no la tinta suave.

**Owner, 11-dic-2026:** la paleta queda aprobada para explorar, no como definitiva. Aunque se busca un gris frío, la aguada no puede perder su carácter orgánico ni terminar como una ilustración digital desaturada.

### Acto II ajustado: una sola imagen primero

**Owner, 11-dic-2026:** se genera solo el acto II ajustado, para validar el lenguaje visual antes de multiplicarlo por seis, y las otras cinco esperan su aprobación. Se refina la propuesta, no se reinventa: la imagen anterior de C entra como referencia.

En esta iteración se evalúan:

1. La profundidad visual del agua.
2. La integración del anillo con la aguada.
3. La textura mineral de la piedra.
4. El equilibrio entre los tonos fríos y la organicidad del papel.
5. La integración y la legibilidad de los controles.

Prompt: `visual/prompts/c-2-tierra-mojada-ref.txt`, corrido con `codex exec -i c-acto2.png`. Pide conservar la composición y cambiar solo esos cinco puntos. Para que el gris frío no se vea digital, pide el comportamiento real de la acuarela: granulación del pigmento, acumulaciones desiguales, flores o retornos de agua y fibras del papel. La granulación sirve además para la textura mineral de la piedra.

#### Resultado (v2)

Archivo: `visual/c-acto2-v2.png`, de 1586×992 (16:10), con los acercamientos `zoom-anillo-v2.png` y `zoom-piedra-v2.png`. Gastó 40,192 tokens de Codex. Conservó la composición, el nombre y los controles casi idénticos a la versión anterior.

Lectura del agente, criterio por criterio:

| Criterio | Resultado | Evidencia |
|---|---|---|
| 1. Profundidad del agua | Mejoró | El charco pasó de un promedio de `#cac8bd` a `#879299`: más oscuro hacia el centro, con el reflejo de la piedra y acumulaciones irregulares |
| 2. Anillo integrado | No se logró | El anillo es la misma elipse continua de línea fina de la versión anterior, sin sangrado ni cortes. La gota tiene un brillo de render 3D, no de pintura. El modelo copió ese elemento de la referencia |
| 3. Textura mineral de la piedra | A medias | Tiene volumen y vetas, pero la textura es un arrugado uniforme que se repite igual en la piedra y en el charco. Se lee como un filtro digital, no como granulación de pigmento |
| 4. Frío contra organicidad | A medias, inclinado a lo digital | El papel promedia `#dae1e4` (L 0.905, C 0.009, 225°): frío y de croma bajo, sin irse a cielo azul. Las fibras del papel se ven, pero casi no hay variación de temperatura dentro de los grises. Con el arrugado del punto 3, se acerca al riesgo que nombró el owner: una ilustración digital desaturada |
| 5. Controles | Bien | Misma posición y filetes que en la v1, legibles y siempre sobre el papel. La tinta salió casi negra (el píxel más oscuro es `#080c12`), más oscura que la `#272f34` pedida |

El anillo y la textura son justo lo que menos se puede fiar a una imagen fija generada. Con la referencia adjunta, el modelo tiende a copiar lo que ya existía.

#### Decisión del owner sobre la v2 (11-dic-2026)

No hay tercera iteración del acto II: «Ya tenemos suficiente información para definir qué funciona y qué debemos corregir». Para el owner, la V1 es más orgánica y artísticamente más atractiva, aunque la V2 resuelve mejor la profundidad del agua.

- **De la V1 se conserva:** la naturalidad del pigmento, la temperatura del papel y el carácter artesanal.
- **De la V2 se conserva:** la profundidad del agua, los reflejos y la paleta mineral fría.
- **El anillo y la gota se resuelven en la fase 5**, porque su calidad real depende de cómo se mueven.
- Se define una dirección artística, no los assets finales, y no se entra en un ciclo de refinamiento de imágenes conceptuales.

**Consecuencia para la paleta (lectura del agente):** el papel vuelve a la temperatura de la V1, cálida y de liquen, cerca de `#eff2e7` (la V1 promedia `#e7e8da`), y las aguadas se quedan en los grises minerales fríos de la tabla de arriba. La tinta `#272f34` da 12.00:1 sobre `#eff2e7` y 10.99:1 sobre `#e7e8da`; la tinta suave `#555c61`, 5.99:1 y 5.48:1. El equilibrio queda así: papel cálido y aguadas frías.

### Prompts de la segunda tanda

En `visual/prompts/`: `c-0-entrada.txt`, `c-1-nublado.txt`, `c-3-niebla.txt`, `c-cierre.txt` y `c-movil-2.txt` (el acto II recompuesto para un teléfono de 390×844). El acto II de escritorio ya está cubierto por la V1 y la V2. Se corrieron el 11-dic-2026 con `codex exec -i c-acto2.png -i c-acto2-v2.png`: la V1 entra como referencia artística principal y la V2 solo como referencia de color y de profundidad.

El bloque de estilo compartido se corrigió como pidió el owner:

- granulación irregular del pigmento, no una textura uniforme encima;
- variaciones sutiles de temperatura dentro de los grises;
- papel con carácter orgánico;
- bordes que alternan entre definidos y difusos, como en una acuarela real.

El formato de escritorio es 16:10 (viewport de 1440×900). En el móvil, la gota y el anillo van simples y subordinados a la escena, porque se resuelven en la fase 5.

#### Resultado de la segunda tanda (11-dic-2026)

Archivos en `visual/`: `c-0-entrada.png`, `c-1-nublado.png`, `c-3-niebla.png`, `c-cierre.png` y `c-movil-2.png`, más `secuencia-c.png`, que los pone en el orden del recorrido junto con la V1 del acto II. Las cinco corridas terminaron sin error y gastaron 151,932 tokens: 26,631, 50,528, 24,482, 25,859 y 24,432, en ese orden. Con las tandas anteriores, la exploración visual suma 297,076 tokens de Codex.

Formatos: la entrada, el acto I y el acto III salieron en 1586×992 (16:10). El cierre salió en 1487×1058, más cuadrado que lo pedido. El móvil salió en 977×1610, una proporción de 3:5, menos alta que un teléfono real de 390×844.

Lectura del agente:

- **La serie se sostiene como una sola pieza.** El papel mantiene la temperatura de la V1 en las cinco, con promedios entre `#eae8db` y `#f1ecde` (la V1 da `#e7e8da`). Las aguadas son grises fríos y la interfaz es la misma en todas. El arco se lee: el cielo se cierra, pesa, baja al suelo, se disuelve en niebla y queda el silencio.
- **La textura uniforme sigue ahí.** Aunque el bloque corregido pedía granulación irregular, las nubes de la entrada y del acto I y la piedra del móvil traen el mismo arrugado parejo de la V2. La niebla del acto III es la más natural de la serie. Con tres intentos se ve que el modelo de imagen tiene esa costumbre y el prompt no la quita, así que la textura real se resuelve en el shader de la fase 5.
- **La entrada y el acto I casi no se distinguen.** Las dos muestran una nube arriba con tres gotas. En el recorrido son dos tramos distintos («acaba de parar» y «el cielo bajo y cargado»), y en pantalla todavía no se separan.
- **En el acto III, la niebla se lee como montañas lejanas.** Las capas y la mancha oscura de la izquierda recuerdan al paisaje de montaña con niebla de la pintura de tinta, el motivo que se dejó fuera. La piedra y el charco del acto II no se reconocen.
- **El cierre funciona.** Casi todo es papel, con una línea de agua, la última gota y la firma «santiagos.mx». Está vacío a propósito y conserva la textura del papel, así que no cae en lo que se le criticó a A.
- **El móvil está recompuesto y no recortado:** arriba hay papel vacío y abajo la piedra y el charco. Los tres controles van en fila con filetes verticales, con espacio para el toque. El anillo y la gota vuelven a salir como en la V1, cosa que queda para la fase 5.

- La pintura viva no se puede juzgar en una imagen fija. Las imágenes sirven para juzgar la composición, la paleta y la interfaz; que la aguada respire se prueba en la muestra de la fase 5.
- En el cierre, la imagen lleva solo la firma «santiagos.mx». El colofón lo redacta Sol más adelante y no se le pide al modelo de imagen, porque inventaría el texto.

## Vetos

- Estética futurista, neones y espectáculo gratuito de partículas (brief, 11-dic-2026).
- Los defaults de `guides/ai-slop.md`.
- Serif por default y Newsreader (owner, blog-gaj, 29-sep-2026).

## Ajuste del recorrido

[PENDIENTE: se revisa con la dirección elegida.]

## No medido y pendientes

- Lo mineral (piedra, roca mojada) no tiene una referencia medida en la biblioteca. Si la dirección elegida lo pone al centro, conviene proponer al owner destilar dos o tres sitios que lo resuelvan.
- Los colores derivados (todos menos `#fff3ea`, `#c6a47a` y `#5c5b5b`) se calcularon en OKLCH a partir del matiz medido y se comprobaron con `contrast.ts`; ninguno se ha visto en una escena real.
- El parecido con la app Calm es de memoria y no se verificó en esta sesión.
