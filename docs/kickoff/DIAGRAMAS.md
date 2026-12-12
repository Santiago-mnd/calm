# Diagramas: Calm

Estado: aprobado por el owner con ajustes · 11-dic-2026 («Diagramas aprobados, con los siguientes ajustes»). Los ajustes están al final, en «Decisiones del owner», y ya se aplicaron en el cuerpo.

Sale del brief aprobado (`BRIEF.md`). Lo que agregué va marcado como **Propuesta** (espera el sí del owner) o como **Consecuencia** (se desprende de lo ya decidido o de una regla de la casa). Este archivo no decide stack ni implementación: el owner pidió dejarlos para el plan, y por eso la escena 3D no dice todavía qué sale de Blender y qué de código.

## Esqueleto del recorrido (skill `storytelling`)

La skill pide armar primero el final y después el gancho. En Calm no hay narrativa textual, así que cada pieza del esqueleto es un momento sensorial y no una frase.

| Pieza | En Calm | Tipo |
|---|---|---|
| Final | Quien visita se lleva que la calma está en lo poco que pasa, siempre que uno se detenga a notarlo. Es el principio creativo del brief, vivido en vez de leído | Sale del brief |
| Lente | La lluvia ya pasó. Calm empieza donde las piezas de lluvia suelen terminar: no hay tormenta, solo lo que queda después | Propuesta |
| Gancho | La página abre con las últimas gotas. Un final, el de la lluvia, funciona como inicio | Propuesta |
| Apuestas | No hay apuestas narrativas y la skill prohíbe fabricarlas. Gancho, escena e impacto sostienen la pieza | Consecuencia |
| Giro | En el acto III la pieza deja de agregar y empieza a quitar: la niebla borra la imagen y amortigua el sonido. El clímax es una resta | Propuesta |
| Escena | Una gota cae en un charco y abre un anillo. Es el momento más cercano y preciso de la pieza | Propuesta |
| Impacto | El silencio del cierre, el único tramo donde casi nada pasa, se siente como lo más intenso del recorrido | Propuesta |

**Baile.** Entre los actos solo caben «por lo tanto» y «pero», nunca «y luego»; así se comprueba que hay recorrido y no una lista de escenas.

**Las cuatro imágenes del brief ordenan la pieza.** El día nublado, la tierra mojada, la niebla y el silencio pasan a ser los tres actos y el cierre, en ese orden. El recorrido baja del cielo al suelo y luego la humedad vuelve a subir. **Propuesta.**

```mermaid
flowchart LR
  E["Entrada: la lluvia acaba de parar"] -->|por lo tanto| I["I. Nublado"]
  I -->|por lo tanto, bajamos con las últimas gotas| II["II. Tierra mojada"]
  II -->|pero el agua no se queda quieta| III["III. Niebla"]
  III -->|por lo tanto, todo se apaga| S["Cierre: silencio"]
```

## Mapa del sitio

Es una sola página por idioma, con el recorrido completo. El español es el predeterminado y el inglés es la misma página traducida.

```mermaid
flowchart TD
  ES["/ · español (predeterminado)"] --- R["Recorrido: entrada, actos I a III y cierre"]
  EN["/en/ · inglés"] --- R
  ES <-->|selector discreto| EN
  R --> C["Cierre: firma santiagos.mx y colofón"]
  NF["Página no encontrada, en los dos idiomas"]
```

- **Controles fijos**, encima del recorrido: sonido, pausa del movimiento y selector de idioma, más el selector de ambiente («Generado» o «Grabado») que aparece bajo el nombre mientras el sonido está encendido. Son los únicos elementos que se pueden activar.
- **Colofón** al final del cierre: créditos de sonido, tipografías y herramientas, además de la firma. **Propuesta:** aunque CC0 no obliga a dar crédito, darlo cuesta una línea.
- **Página no encontrada:** es la única pantalla fuera del recorrido. **Consecuencia** de la regla de la casa en `style-refs/guides/interface-states.md` §2.

## Recorrido por tramos

Aquí se describe qué pasa en cada tramo. Cómo se ve se decide en la fase 3, y la longitud de cada tramo en el plan.

| Tramo | Qué cuenta | Qué pasa en pantalla | Texto |
|---|---|---|---|
| 0. Entrada | La lluvia acaba de parar | Cielo cerrado. Caen las últimas gotas, cada vez más espaciadas | **Visible:** «Calm» y los tres controles. **Lector de pantalla:** qué es la pieza y cómo se recorre |
| I. Nublado | El cielo bajo, quieto y todavía cargado | El cielo está bajo y la luz es difusa; las últimas gotas se desprenden. Con el cursor o el tacto, la nube cede un poco donde pasa | **Lector:** nombre del acto y lo que se ve y se oye |
| I → II | Por lo tanto, bajamos con las gotas | Descenso continuo del cielo al suelo | — |
| II. Tierra mojada | El suelo guarda la lluvia | Superficie mojada y charcos que reflejan el cielo del acto I. Una gota cae y abre un anillo, que es la escena. Con el cursor o el tacto caen gotas donde pasa | **Lector:** nombre del acto y lo que se ve y se oye |
| II → III | Pero el agua no se queda quieta | La humedad empieza a subir desde el suelo | — |
| III. Niebla | La humedad sube y lo cubre todo | La niebla crece hasta llenar el cuadro y los contornos se pierden. Con el cursor o el tacto se abre un claro que se cierra despacio | **Lector:** nombre del acto y lo que se ve y se oye |
| Cierre. Silencio | Lo que queda después de la lluvia | Todo se detiene y una última gota cae sin prisa. Después quedan unos segundos de quietud, y al final la firma. La pieza termina ahí | **Visible:** firma y colofón |

**Cierre elegido: A, silencio y firma.** El owner prefiere un final definido y no incentivar que la persona siga recorriendo la pieza sin fin. Se explora dejar unos segundos de quietud después de la última gota; cuántos, se prueba en la construcción. La opción B (la niebla se vuelve el cielo del inicio) quedó descartada.

**Consecuencia: no hay texto visible dentro de los actos.** Cada acto tiene un encabezado y una descripción breve en el HTML, en los dos idiomas. El lector de pantalla los lee y los bots también, porque la regla de sitios legibles sin JavaScript lo exige. Sin JavaScript o sin WebGL, esas descripciones se ven junto a la imagen fija de cada acto. Las redacta Sol con la skill `writing`.

## Sonido

El sonido arranca apagado y la persona decide encenderlo. Cada sonido tiene un equivalente visual, y cada imagen tiene su sonido o su descripción, para que ninguna modalidad sea indispensable.

| Tramo | Ambiente | Responde a la persona | Quien no oye lo recibe como… | Quien no ve lo recibe como… |
|---|---|---|---|---|
| 0. Entrada | Silencio hasta que se activa el sonido. Después, las últimas gotas | — | Las gotas que caen | Sonido de las gotas y descripción de la entrada |
| I. Nublado | Un rumor grave y amplio; gotas espaciadas | La nube cede con un soplo leve | La nube que se abre | Soplo y descripción del acto |
| II. Tierra mojada | Goteo cercano y agua que escurre | Cada gota que abre un anillo suena. **Propuesta:** su posición se oye en el estéreo | El anillo en el agua | Gota con su posición en el estéreo y descripción del acto |
| III. Niebla | El ambiente pierde los agudos hasta quedar amortiguado, como si la niebla lo tapara | El claro deja pasar el sonido completo un momento | El claro en la niebla | El sonido que se abre y se cierra, y la descripción del acto |
| Cierre | Silencio y una última gota; después, unos segundos de quietud | — | La quietud | La descripción del cierre |

**El sonido acompaña y nunca satura** (owner). Un cursor rápido no puede producir una ráfaga de sonidos: las respuestas se espacian y se limita cuántas suenan a la vez. El número exacto se prueba en la construcción.

La producción (sonidos originales o CC0, quién y con qué) queda para el plan, como pidió el owner.

```mermaid
stateDiagram-v2
  state "Apagado (al abrir)" as Off
  state "Cargando el audio" as Loading
  state "Sonando" as On
  state "En pausa" as Paused
  state "Sin audio disponible" as Failed
  [*] --> Off
  Off --> Loading: la persona activa el sonido
  Loading --> On: el audio está listo
  Loading --> Failed: el audio no carga
  Failed --> Off: el control vuelve a apagado y lo dice
  On --> Off: la persona lo apaga
  On --> Paused: pestaña oculta o fuera de la página
  Paused --> On: la pestaña vuelve a verse
```

**Consecuencia:** el navegador no deja sonar nada antes de un gesto de la persona, así que activar el sonido es el único gesto explícito del recorrido, y es opcional.

## Accesibilidad: un equivalente por interacción

**Consecuencia del brief:** cada reacción al cursor tiene su par en tacto, teclado, lector de pantalla y movimiento reducido. **Aprobado por el owner:** la escena tiene vida propia y hace sola los mismos gestos, de forma sutil y orgánica. El cursor la enriquece, pero no hace falta moverlo para disfrutarla; así, con teclado o lector de pantalla no se pierde nada.

| Interacción | Ratón | Tacto | Teclado | Lector de pantalla | Movimiento reducido |
|---|---|---|---|---|---|
| Recorrer los actos | Rueda o trackpad | Deslizar | Flechas, espacio y Av Pág, con el scroll del navegador | Un encabezado por acto, con su descripción | Fundidos entre cuadros fijos, sin viaje de cámara |
| La nube cede (I) | El cursor | Un toque | La escena lo hace sola | Va en la descripción del acto | Equivalente estático: un cambio de luz sin movimiento |
| La gota y su anillo (II) | El cursor | Un toque | La escena lo hace sola | Va en la descripción; con sonido, la gota se oye | Equivalente estático: el anillo aparece sin expandirse |
| El claro en la niebla (III) | El cursor | Un toque | La escena lo hace sola | Va en la descripción; con sonido, el claro se oye | Equivalente estático: el claro aparece y desaparece con un fundido |
| Sonido | Botón | Botón | Botón con foco visible | Botón con nombre y estado | Igual |
| Pausar el movimiento | Botón | Botón | Botón con foco visible | Botón con nombre y estado | No arranca en pausa: el movimiento ya está congelado, el botón queda sin presionar y un toque deja un anillo fijo que suena |
| Idioma | Enlace | Enlace | Enlace con foco visible | Enlace con el idioma de destino | Igual |

- **Control de pausa del movimiento (aprobado).** WCAG 2.2.2 (nivel A) pide poder pausar lo que se mueve solo más de cinco segundos junto a otro contenido, y `prefers-reduced-motion` no sustituye ese control (`style-refs/guides/fundamentos.md` §3 y `motion-and-interaction.md`). El owner pide que se sienta parte de la dirección artística sin competir con la experiencia. Además, la pausa no impide recorrer los actos ni controlar el sonido: detiene el movimiento de la escena y nada más.
- **El scroll es el del navegador.** La guía `experimental-interaction.md` §8 prefiere conservar el scroll nativo, porque así siguen funcionando el trackpad, la inercia y el teclado. Suavizarlo no lo quita; secuestrarlo, sí.
- **En el teléfono, ninguna interacción interfiere con el scroll nativo** (owner). Por eso en tacto todo responde a un solo toque y se quitó el arrastre que proponía la primera versión: en un teléfono, arrastrar sobre la escena es hacer scroll. Así también se cumple WCAG 2.5.1 y 2.5.7, que piden una alternativa sin trayectoria (`experimental-interaction.md`).
- **Consecuencia: objetivos táctiles de 44 × 44 px** para los tres controles, con un anillo de foco visible (`interface-states.md` §9).

## Estados

```mermaid
stateDiagram-v2
  state "Imagen fija en el HTML" as Poster
  state "Solo imágenes fijas y descripciones" as Static
  state "Cargando la escena" as Loading
  state "Escena viva" as Live
  state "Detenida (fuera de vista o pestaña oculta)" as Stopped
  state "En pausa (la persona la pausó)" as Paused
  state "Cuadros fijos (movimiento reducido)" as Still
  [*] --> Poster
  Poster --> Static: sin JavaScript o sin WebGL
  Poster --> Loading: hay JavaScript y WebGL
  Loading --> Live: primer cuadro listo
  Loading --> Still: la persona pidió movimiento reducido
  Live --> Stopped: deja de verse
  Stopped --> Live: vuelve a verse
  Live --> Paused: la persona pausa
  Paused --> Live: la persona reanuda
  Live --> Poster: se pierde el contexto de WebGL
```

| Pieza | Al abrir | Cargando | Si falla | Lista |
|---|---|---|---|---|
| Escena | Imagen fija de la entrada, ya en el HTML | La imagen fija sigue a la vista; la escena entra con un fundido cuando su primer cuadro está listo. Sin spinner si tarda menos de 3 s | Se queda la imagen fija de cada acto con su descripción, y la pieza se recorre igual | Escena viva |
| Sonido | Apagado | El control dice que está cargando | El control vuelve a apagado y explica en una línea que el sonido no está disponible | Sonando |
| Idioma | Español, salvo que la persona entre por `/en/` | — | — | La página en el idioma elegido |

- **Consecuencia:** la imagen fija en el HTML y el canvas oculto para el lector de pantalla son regla dura de `web-3d-assets` y de la casa (sitios legibles sin JavaScript).
- **Consecuencia:** los cortes de tiempo de carga (nada antes de 1 s, indicador de 1 a 3 s y texto después de 3 s) vienen de `interface-states.md` §4.
- **Idioma (owner):** español predeterminado en `/` e inglés en `/en/`, sin redirecciones automáticas según el navegador.

## Escena 3D (skill `web-3d-assets`)

**Consecuencia:** es una página de tipo `scrolly`, porque son escenas que recorre el scroll. La skill obliga a fijar el presupuesto antes de modelar nada, y el brief dice que en el teléfono manda la fluidez. Por eso el techo es el de teléfono.

| Presupuesto `scrolly` (de la skill) | Teléfono | Escritorio |
|---|---|---|
| Peso de modelos y texturas | ≤ 1,536 KB | ≤ 3,072 KB |
| Triángulos en el peor tramo | ≤ 120,000 | ≤ 300,000 |
| Llamadas de dibujo | ≤ 30 | ≤ 60 |
| Fluidez | ≥ 50 fps sostenidos | 60 fps |

Son cifras de la skill, que salen de la ofrenda y agua fresca medidas en la Mac M2 con viewport de teléfono. Ninguna se ha medido en un teléfono real. **Propuesta:** como Calm prioriza la fluidez y no la cantidad, apuntar bastante por debajo del techo; la cifra se fija en el plan.

**El presupuesto no se da por cumplido hasta medirlo en dispositivos físicos** (owner). Hoy no hay forma probada de hacerlo: `web-3d-assets` marca como pendiente la medición de fps en teléfono en todos los proyectos, y los fps del VPS no valen. Cómo se mide (qué teléfonos y con qué herramienta) se resuelve en el plan.

| Pieza | Acto | Qué hace | Blender o código | Peso |
|---|---|---|---|---|
| Techo de nubes | I | Cielo bajo que cede al cursor | Código, 2.5D | 0 KB de modelos |
| Gotas | Entrada, I y II | Caen, se desprenden y abren anillos | Código, 2.5D | 0 KB de modelos |
| Suelo mojado y charcos | II | Guardan el agua y reflejan el cielo | Código, 2.5D | 0 KB de modelos |
| Elemento mineral | II | Piedra o roca donde se junta el agua; el brief pide una dirección mineral | Código, 2.5D: silueta con planos tonales (existe en la dirección Aguada) | 0 KB de modelos |
| Niebla | III (y cierre) | Sube, cubre y se abre al cursor | Código, 2.5D | 0 KB de modelos |

**Decidido en el plan (owner, 11-dic-2026):** la profundidad es pictórica (2.5D), sin geometría 3D real, modelos ni Blender. Todo se pinta en código con OGL sobre WebGL 2. Detalle en `PLAN.md`, §3 a §5.

## Arquitectura

No aplica: Calm no tiene datos, usuarios ni servidor. Dónde vive, cuánto cuesta y cómo se revierte lo decide `system-design` en el plan.

## Pendiente de verificación

- **Mermaid sin validar.** Los cuatro diagramas no se pasaron por un renderizador porque en el VPS no hay uno instalado (`mmdc` no existe, revisado el 11-dic). Se validan cuando el archivo llegue al repo y GitHub los dibuje, o antes con un renderizador si el owner lo autoriza.

## Decisiones del owner (11-dic-2026)

1. **Recorrido aprobado.** «La lluvia ya pasó» le da identidad propia a Calm. Le gusta especialmente que el clímax sea una resta y no una acumulación de estímulos.
2. **Cierre A: silencio y firma.** Un final definido, sin incentivar que la persona siga recorriendo la pieza sin fin. Se exploran unos segundos de quietud después de la última gota.
3. **Pausa del movimiento aprobada.** Se integra en la dirección artística sin competir visualmente con la experiencia, y no impide recorrer los actos ni controlar el sonido.
4. **Gestos autónomos aprobados,** siempre que sean sutiles y orgánicos. En movimiento reducido se mantienen los equivalentes estáticos.
5. **Idioma:** español predeterminado en `/`, inglés en `/en/`, sin redirecciones automáticas.

Además:

- El sonido acompaña y nunca satura; un cursor rápido no produce una sucesión excesiva de sonidos.
- En el teléfono, ninguna interacción interfiere con el scroll nativo.
- El presupuesto 3D se mide en dispositivos físicos antes de darlo por cumplido.
- Queda registrada la validación pendiente de Mermaid.
