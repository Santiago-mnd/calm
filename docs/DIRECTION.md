# Dirección: Aguada

Proyecto: Calm · Estado: aprobada por el owner el 11-dic-2026 («Dirección C — Aguada, aprobada. Cerramos la fase 3»)
Biblioteca: ~/personal/style-refs (commit `c5aa774`) · style-distill 1.11.1 · style-compose 1.4.0

Vive en `docs/DIRECTION.md` desde que se creó el repo (11-dic-2026). El camino que llevó hasta aquí (tres direcciones, imágenes y evaluaciones del owner) está en `kickoff/VISUAL.md`.

## Identidad

| Elemento | Valor | Procedencia | Medición |
|---|---|---|---|
| Color de marca | No hay. Calm no trae colores previos; los tokens salen de los estilos y de las imágenes aprobadas | owner, 11-dic-2026 (brief) | — |
| Tipografía | No fija; preferencia por sans | owner (vetos de blog-gaj: serif por default y Newsreader) | — |
| Tono | Calma: orgánico, mineral, atmosférico y contemplativo | owner, 11-dic-2026 (brief) | — |
| Publicación | Una sola pieza, sin ediciones ni contenido continuo | owner, 11-dic-2026 (brief) | — |
| Formatos | Solo web, en escritorio y teléfono con experiencia equivalente | owner, 11-dic-2026 | — |
| Idiomas | Español en `/` (predeterminado) e inglés en `/en/`, sin redirecciones automáticas | owner, 11-dic-2026 (diagramas) | — |

## Composición

- **Base:** `campo-tonal-claro` (`styles/campo-tonal-claro/STYLE.md`). Pone el papel claro y teñido como campo de toda la página, la tinta del mismo registro y una interfaz contenida en sans. Los papeles medidos van de L 88 % a 97 % (`colors.page`), y la densidad de tinta del primer viewport se elige por pieza, entre 0.075 y 0.208 (`composition.heroInkRatio`).
- **Acento 1:** `sumi-e`. Rasgos: los grises del agua con bordes secos del pincel (Color, Guardrails), la composición asimétrica con mucho vacío (Composición, Guardrails) y las entradas lentas (Guardrails). Quedan fuera el sello rojo, la caligrafía, la mincho y los motivos japoneses.
- **Acento 2:** `serif-atmosferico`, con un solo rasgo: el matiz del gris de niebla medido (`#7b8c96`, 233.6°; Color), del que salen los grises minerales fríos de las aguadas.
- **Referencia visual del owner:** `kickoff/visual/c-acto2.png` (V1) para el pigmento, la temperatura del papel y el carácter artesanal; `kickoff/visual/c-acto2-v2.png` (V2) para la profundidad del agua, los reflejos y la paleta fría; y `kickoff/visual/secuencia-c.png` para el arco completo. Son dirección artística y no assets: su textura uniforme de filtro no se copia.
- **Descartados:**
  - A «Niebla clara» (base `serif-atmosferico`), 5/10: «confunde minimalismo con ausencia de contenido».
  - B «Tierra mojada» (base `inmersivo-webgl`, con `organico-tierra`), 8/10: «demasiado fotográfica, oscura y cálida».

## Tokens

| Token | Valor | Rol | Procedencia | Contraste medido |
|---|---|---|---|---|
| `--paper` | `#f0f1e5` | Base del papel | Derivado de la V1 (abajo) | — |
| `--paper-grain` | `#e7e8da` | Tono medio del papel con su textura; referencia para medir | Promedio medido de la V1, zona de papel vacío (`c-acto2.png`, 300–900 × 150–500 px) | — |
| `--ink` | `#272f34` | Nombre, controles, textos y foco | Derivado del matiz de `serif-atmosferico` | 11.94:1 sobre `--paper`; 10.99:1 sobre `--paper-grain` |
| `--ink-soft` | `#555c61` | Textos secundarios, como el colofón | Ídem | 5.96:1 sobre `--paper`; 5.48:1 sobre `--paper-grain` |
| `--wash-deep` | `#4d575d` | Aguada profunda: piedra, fondo del charco, nube cargada | Ídem; luminosidad de `--wash` de `sumi-e` (L 0.472) | 6.49:1 sobre `--paper` (decorativo) |
| `--wash-light` | `#a4acb1` | Aguada clara: niebla, reflejos, veladuras | Ídem | 2.02:1 sobre `--paper`: decorativo, nunca texto |

### Tokens derivados

| Token | Valor | De dónde sale | Cómo se obtuvo | Contraste medido |
|---|---|---|---|---|
| `--paper` | `#f0f1e5` | V1 (`#e7e8da`: L 0.926, C 0.019, 110.1°) | Mismo matiz y croma, con L 0.955 para que la textura oscurezca desde ahí | — |
| `--ink`, `--ink-soft`, `--wash-deep`, `--wash-light` | arriba | `#7b8c96` de `serif-atmosferico` (233.6°) | OKLCH con croma de 0.012 a 0.016 y L de 0.30, 0.47, 0.45 y 0.74 | `contrast.ts`, 11-dic-2026 |

Los valores de las aguadas son anclas y no un límite: el owner pidió variaciones sutiles de temperatura dentro de los grises, así que el shader puede moverse alrededor de ellos. La interfaz usa solo `--ink` y `--ink-soft`.

## Tipografía

Una sola familia: **Instrument Sans** (OFL, verificada en Google Fonts según `campo-tonal-claro` · Tipografía), autoalojada para que la página no pida nada a terceros. Respaldo: `system-ui, sans-serif`.

| Nivel | Familia | Tamaño | Interlineado | Tracking | Procedencia |
|---|---|---|---|---|---|
| Nombre «Calm» | Instrument Sans 400 | 22 px escritorio, 20 px teléfono (propuesta) | 1 | −0.01 em | Imágenes aprobadas; tamaño por fijar en la muestra |
| Controles, «Ambiente» y sus opciones | Instrument Sans 400 | 16 px, con objetivo táctil de 44×44 px | 1.2 | normal | `fundamentos.md` (44 px); imágenes aprobadas; encargo 11 |
| Descripciones de acto (HTML, visibles sin WebGL) | Instrument Sans 400 | 18 px | 1.4 | −0.02 em | `campo-tonal-claro` · Tipografía (texto base de catskills: 1.4× y −0.02 em) |
| Descripción del ambiente y aviso «sonido no disponible», en `--ink-soft` | Instrument Sans 400 | 14 px | 1.4 | normal | encargo 11 |
| Firma y colofón | Instrument Sans 400 | 16 px y 14 px | 1.4 | normal | Imagen del cierre aprobada |

Todo en minúsculas de oración, sin mayúsculas espaciadas.

## Composición y motion

**Lenguaje visual** (owner, 11-dic-2026):

- Papel de temperatura natural y pigmentos en gris mineral frío.
- Granulación orgánica e irregular, sin el aspecto de un filtro digital.
- Composiciones asimétricas y espacio negativo intencional.
- Interfaz discreta, consistente y accesible.

**Principio de movimiento** (owner, 11-dic-2026): la experiencia se siente como una sola pintura que se transforma, no como cinco ilustraciones independientes unidas por transiciones. En la práctica, los actos son estados de un mismo sistema de pintura: el pigmento que forma la nube del acto I es el que baja con las gotas y se asienta en el suelo del acto II. Después sube como niebla en el acto III.

Reglas de pantalla:

- El nombre va arriba a la izquierda. Los controles van abajo a la izquierda, apilados y separados por filetes en escritorio, y en fila con filetes verticales en el teléfono (imágenes aprobadas). Con el sonido encendido aparece bajo el nombre el botón «Ambiente», con dos opciones y su descripción; la pila de controles no cambia (encargo 11). Si el sonido no está disponible, en su lugar va la línea «sonido no disponible», hasta que se pulse «Sonido» otra vez.
- «Sonido» y «Pausa» encendidos se marcan con un subrayado de 1 px bajo el texto, de guiones mientras el sonido carga (propuesta del encargo 13, por confirmar con el owner: el estado no estaba definido).
- Sin WebGL no se ofrece sonido: «Sonido» y «Pausa» se esconden y quedan el póster y la descripción (encargo 13).
- La interfaz siempre va sobre papel, nunca sobre una aguada. Si el arte cruza su zona, se retira ahí. El selector de ambiente vive en la reserva del nombre y no entra en la franja del charco.
- El scroll es nativo, sin suavizado que lo secuestre (diagramas, 11-dic-2026; `guides/experimental-interaction.md` §8).
- **Tramo reversible del acto II** (encargo 14, propuesta por confirmar con el owner; valores revisados por Fable en los encargos 17 y 18). La pintura se queda fija a la pantalla y el scroll nativo la transforma a lo largo de 1.5 alturas de pantalla (`--spacing-tramo` en `global.css`; con una sola altura se sentiría corto y con tres, vacío). Al avanzar, el pigmento se aclara y el papel se humedece: el charco pierde 40 % de su densidad, clara y profunda por igual, la piedra 20 %, el reflejo del cielo 45 % y el de la piedra 38 %. Cerca de la mitad de la orilla del charco se humedece y el resto queda seco, así que el contorno mezcla borde duro y borde húmedo y no se lee como un difuminado parejo (`tramo` en `src/lib/paint/composition.ts`). Las formas, el papel, los pigmentos y la semilla no cambian, así que se reconoce la misma pintura, y al volver a una posición la composición es idéntica. La curva es suave en los extremos para que el reposo arriba y abajo no tiemble (`liftAt`, en el mismo archivo). Las gotas y el reloj local no dependen del scroll.
- **Altura estable en el teléfono.** El lienzo mide `100lvh` y la composición se calcula sobre `100svh`: la barra de direcciones de Safari que se encoge o crece no recompone la pintura ni cambia el avance. Hacia abajo, el papel sigue donde el lienzo es más alto que la composición.
- **Áreas seguras del teléfono** (encargo 16). Cada borde de la interfaz es el mayor entre su margen de diseño y el área segura del dispositivo (`env(safe-area-inset-*)`, con `viewport-fit=cover`), para que el nombre, los controles y el texto no queden bajo la muesca, las esquinas redondeadas ni la barra de inicio. Sin áreas seguras no cambia nada.
- **Tope del panel de ambiente** (encargo 16). El panel mide, como máximo, lo que queda entre el selector y los controles de abajo, y se desplaza por dentro (`fit-panel` en `global.css`; la cuenta está en rem, así que sigue al texto agrandado). Con texto al 200 % en 320×568 no pisa los controles; el anillo de foco de las opciones sigue completo porque el panel guarda 4 px de aire alrededor. En 720×450 y 320×256 con el texto al 200 % el nombre, el selector y los controles ya no caben juntos aunque el panel esté cerrado: ahí el panel queda en su mínimo y el traslape que queda es de la composición, no del panel (pendiente de decidir con el owner).
- Las transiciones de color de los controles duran de 150 a 250 ms (`campo-tonal-claro` · Cómo se mueve, hover medido de 150 a 260 ms). El subrayado de «Sonido» y «Pausa» aparece en 200 ms, con el color del subrayado pasando de transparente a `--ink`, y sin transición con movimiento reducido (encargo 16). El selector de ambiente aparece y se despliega solo con opacidad, en 200 ms. Los tiempos de la pintura se fijan en la muestra: `campo-tonal-claro` no tiene una duración compartida y `sumi-e` solo pide entradas lentas.
- Movimiento reducido: equivalentes estáticos, sin movimiento autónomo. La pausa congela la pintura, pero no impide recorrer los actos ni controlar el sonido (diagramas). Con movimiento reducido la escena no arranca en pausa: la pintura se queda quieta porque el movimiento está congelado, «Pausa» sigue sin presionar y un toque deja un anillo fijo que suena (decisión del arquitecto, encargo 13).

## Imagen e iconografía

- Todo lo que se ve es pintura generada en tiempo real; no hay fotos ni ilustraciones fijas dentro de la experiencia.
- Granulación del pigmento irregular, que cambia por la superficie y nunca es una textura pareja encima de la imagen.
- Bordes que alternan entre definidos (donde la pintura secó) y difusos (donde estaba mojada), como en una acuarela real.
- Papel con carácter orgánico: fibras visibles, irregularidad leve y la temperatura de la V1.
- Sin iconos: los controles son texto. La opción de ambiente elegida se marca con un filete de 1 px en `--ink`, no con un icono.
- Las imágenes fijas de cada acto (póster sin WebGL, vista previa para redes) se capturan del renderizador real, no de los modelos de imagen.

## Estructura de páginas

`/` y `/en/` son la misma página en dos idiomas, más una página de no encontrado en cada idioma. Cada tramo tiene su sección en el HTML, con encabezado, descripción y póster (diagramas).

**Diferenciación de los actos** (owner, 11-dic-2026):

| Tramo | Protagonista | Qué lo separa del vecino |
|---|---|---|
| Entrada | Las últimas gotas: el movimiento | Poca masa de nube; lo que se ve es la caída |
| I. Nublado | El peso del cielo: densidad y profundidad | Nube cargada, en capas, que ocupa y pesa; las gotas son secundarias |
| II. Tierra mojada | La relación entre piedra, agua y pigmento | El suelo aparece y el agua guarda el cielo del acto I |
| III. Niebla | La disolución progresiva de la escena anterior | La piedra y el charco del acto II se deshacen; no aparecen montañas ni un paisaje nuevo |
| Cierre | Una última gota, quietud y firma | Casi todo es papel |

**Primera muestra** (owner, 11-dic-2026): la fase 5 construye el acto II, porque concentra los mayores retos técnicos y artísticos: la granulación del pigmento, la profundidad y los reflejos del agua, la gota y las ondas integradas, la interacción con el cursor y el tacto, el sonido sincronizado, el rendimiento y la accesibilidad. Los criterios de aceptación están en `PLAN.md`.

## Guardrails

**Sí**

- Papel claro y teñido como campo de toda la página (`campo-tonal-claro` · Guardrails).
- Composición asimétrica con mucho vacío (`sumi-e` · Guardrails).
- Grises de agua y bordes secos en la imagen (`sumi-e` · Guardrails).
- Contenido y controles visibles con `prefers-reduced-motion` (`campo-tonal-claro` · Guardrails).
- Indicador de foco de 2 px en `--ink` en todos los controles (`campo-tonal-claro` · Guardrails; `fundamentos.md`).
- Objetivos táctiles de 44×44 px: las referencias se quedan cortas en esto y no se copian (`campo-tonal-claro` · Guardrails).
- El sonido acompaña y nunca satura (owner, diagramas).
- La grabación del ambiente se descarga solo si alguien la elige con el sonido encendido, y la elección no se guarda entre visitas (encargo 11). El panel de ambiente se abre solo la primera vez que se enciende el sonido en una visita, sin mover el foco; después arranca cerrado (owner, 11-dic-2026).

**No**

- Montañas, horizontes de paisaje o cualquier escena nueva en el acto III (owner, 11-dic-2026).
- Textura uniforme superpuesta ni aspecto de filtro digital (owner, 11-dic-2026).
- Fotorrealismo y mezclas de las tres direcciones (owner, 11-dic-2026).
- Sello rojo, caligrafía falsa, mincho o motivos japoneses (`sumi-e` · Guardrails; decisión de la fase 3).
- Estética futurista, neones y espectáculo gratuito de partículas (brief).
- Serif por default y Newsreader (owner, blog-gaj).
- Cielo azul en degradado o un nombre manuscrito, que acercarían la pieza a la app de meditación del mismo nombre (riesgo anotado sin verificar; `VISUAL.md`).
- Texto sobre `--wash-light` ni `--ink-soft` sobre una aguada (contraste medido).
- Los defaults de `guides/ai-slop.md`.

## Conflictos

| Conflicto | Decisión | Por qué |
|---|---|---|
| La base pide papel, tinta y acento en un arco de matiz menor de 45°; el papel cálido (110°) y las aguadas frías (234°) quedan a 124° | Papel cálido y aguadas frías | El owner pidió conservar la temperatura del papel de la V1 y la paleta fría de la V2 (11-dic-2026). Con croma de 0.012 a 0.017, todos los tonos se leen como neutros (`contrast.ts --harmony`), así que el salto de matiz no se siente como dos colores |
| `campo-tonal-claro` propone Instrument Serif para el display editorial | Solo Instrument Sans | Preferencia del owner por sans; además, Calm no tiene titulares visibles |
| `sumi-e` pide papel blanco, sello rojo y mincho | Papel cálido de la V1, sin sello ni mincho | Se toman solo el gris del agua, el vacío y las entradas lentas; lo demás lo vetó la fase 3 |
| Las imágenes aprobadas traen una textura uniforme de filtro | Rige la regla de granulación irregular | El modelo de imagen no la quitó en tres intentos; las imágenes son dirección, no assets |
| El papel de la secuencia derivó a crema (de `#eae8db` a `#f1ecde`, entre 90° y 100°) | `--paper` sale de la V1 (110°) | El owner nombró la V1 como referencia de la temperatura del papel |

## Formatos

| Rasgo | Web | Email | PDF |
|---|---|---|---|
| Toda la dirección | Sí | No aplica | No aplica |

Variante degradada: sin WebGL o sin JavaScript se ve el HTML con el póster y la descripción de cada acto sobre `--paper`; la fuente cae a `system-ui, sans-serif`.

## Verificación

Pendiente: se hace sobre el build de la muestra (fase 5).

- Aserciones de tokens en 390, 1440, 1920 y 2560 (`style-compose`, paso 6).
- Contraste de la interfaz contra el papel ya pintado, no solo contra el token.
- Lista de 24 puntos de `fundamentos.md` y revisión contra `ai-slop.md`.

## No medido y pendientes

- La granulación, los bordes y la temperatura de los grises no se pueden medir con tokens: se juzgan en la muestra, con capturas del renderizador real.
- Los tamaños tipográficos son propuestas; se fijan con la muestra en pantalla.
- El parecido con la app de meditación «Calm» no se ha verificado; queda como regla de precaución.
- Lo mineral (piedra mojada) no tiene una referencia medida en la biblioteca; la piedra se resuelve en el renderizador.
- La posición del selector de ambiente solo se comprobó contra el acto II; los actos con nube arriba tendrán que reservar esa zona.
- El alto del panel de ambiente depende del texto final; se midió con el texto final de Sol.
- Falta un iPhone con las barras de Safari para comprobar el panel y las reservas.
