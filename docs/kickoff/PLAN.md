# Plan de trabajo: Calm

Estado: aprobado por el owner · 11-dic-2026 («Plan de Calm aprobado. Podemos cerrar la fase 4»). Integra sus decisiones del 11-dic y la revisión tecnológica de Codex (`../respuesta-codex.md`). La fase 5 está autorizada solo para el acto II y su tramo reversible, sin despliegue público ni cambios de DNS.

Sale de `BRIEF.md`, `DIAGRAMAS.md` y `DIRECTION.md`, con `project-setup`, `system-design` y `web-3d-assets`. Lo marcado **(propuesta)** espera el sí del owner y lo marcado **(sin verificar)** no se comprobó con una fuente ni con una prueba.

**Principio técnico (owner, 11-dic):** la prioridad es crear una acuarela viva, no demostrar que podemos usar determinada librería. Una librería entra cuando resuelve una necesidad que se demuestra en la muestra, y sale si deja de hacerlo.

## 1. Decisiones del owner (11-dic-2026)

| # | Tema | Decisión |
|---|---|---|
| 1 | Renderizado | OGL sobre WebGL 2, **confirmado** con lo comprobado en el §3: la recuperación del contexto y la liberación de recursos quedan a nuestro cargo. Mantener el motor desacoplado de la librería es condición de arquitectura. La muestra valida su viabilidad (§8, criterios O1 a O6). Si aparece una limitación real, se cambia de motor sin comprometer el resto |
| 2 | Dimensión | 2.5D: profundidad pictórica, sin geometría 3D real. «La percepción visual importa más que la técnica utilizada» |
| 3 | Hosting | Cloudflare Workers con archivos estáticos |
| 4 | Repo | `calm`, público, en la cuenta `Santiago-mnd`, con la carpeta `~/personal/calm`. Creación autorizada el 11-dic |
| 5 | Sonido | Grabaciones ambientales CC0 y síntesis procedural para las interacciones, sin sonidos que se reconozcan como efectos de interfaz |
| 6 | Teléfonos | Pendiente de confirmar los modelos. El rendimiento móvil no se da por validado hasta probar en dispositivos físicos |
| 7 | Equipo | Opus implementa, Fable refina lo artístico y Codex revisa la técnica de forma independiente |
| 8 | Monitor externo | No, por ahora |

Svelte, Three.js, GSAP y Lenis quedan fuera al inicio, aunque no prohibidos: cada uno entra solo con una necesidad demostrable. La tabla del §3 dice qué la demostraría.

## 2. Dónde vive (system-design)

Sitio estático hecho con Astro y publicado en Cloudflare Workers con archivos estáticos. El dominio previsto es `calm.santiagos.mx`, que se confirma en la fase 8. Cuesta 0 USD al mes.

| Pregunta | Respuesta | Consecuencia |
|---|---|---|
| Datos | Ninguno: sin formularios, cuentas ni analítica | Estático, sin base y sin `privacy-review` |
| Tráfico | De 100 a 10,000 visitas al mes (supuesto), con picos si se comparte | Hosting cuyos estáticos no cobren |
| Presupuesto | Cero | Solo planes gratuitos |
| Privacidad | Sin datos de personas. Fuentes y audio autoalojados, sin pedir nada a terceros | Nada que declarar |
| Quién lo mantiene | El owner, sin fecha de cierre | Sin servidores ni mantenimiento |
| Si se cae | Nadie lo nota en un día | Sin monitor externo (decisión 8); el humo corre después de cada despliegue |

| Pieza | Decisión | Fuente o nota |
|---|---|---|
| Render | Astro estático, sin adaptador | Todo se conoce en el build y el HTML sale con su contenido (regla de sitios legibles sin JavaScript) |
| Hosting | Cloudflare Workers con archivos estáticos | Cloudflare documenta que las peticiones a archivos estáticos son gratuitas e ilimitadas (`developers.cloudflare.com/workers/platform/pricing/#static-assets`, leída por Codex el 11-dic). La garantía vale para esas peticiones. El DNS de `santiagos.mx` ya está en Cloudflare |
| Archivos | En el repo: pósteres, audio y, si se usa, el mapa del papel | Pesan poco y no los sube nadie |
| Vista previa de la muestra | Servidor temporal en el VPS, abierto por Tailscale en un puerto libre (`ss -ltnp`) y con hora de apagado, sin tocar el 443 | No despliega nada afuera. Una vista previa en `workers.dev` solo con autorización |
| DNS | Dominio propio del Worker, en la fase 8 | Rojo: lo hace el owner o lo ordena |
| Rollback | `wrangler rollback`, documentado por Cloudflare (leído por Codex) | El simulacro está pendiente e incluye una página vieja abierta que pide assets de la versión anterior |
| Humo | Script del repo: `/` y `/en/` responden 200 con el texto del acto II, los pósteres y los assets de cada idioma cargan y el 404 localizado responde como se espera en Cloudflare | Corre después de cada despliegue |
| Secretos | Ninguno con la integración de Git de Cloudflare; con una acción de GitHub, un token en el `.env` del proyecto | Regla de secretos con respaldo |

**Peor caso:** una nota viral. Los estáticos de Workers no cobran, así que el tráfico no genera costo.

**Discrepancia anotada:** `system-design` registra desde el 8-dic que Vercel Hobby pausa la cuenta entera al pasarse de la cuota, pero Codex no lo encontró en la documentación que leyó. Ya no afecta a Calm; queda para la próxima revisión de cuotas de esa skill.

`docs/INFRA.md` se escribe con la plantilla de `system-design` al crear el repo.

## 3. Stack (project-setup)

| Capa | Tecnología | Por qué, y qué haría cambiarla |
|---|---|---|
| Framework | Astro estático, con español sin prefijo y `/en/` | Default de la casa; el HTML trae todo el contenido |
| Estilos | Tailwind CSS v4, con los tokens de `DIRECTION.md` en `@theme` | Default de la casa |
| Lenguaje | TypeScript estricto | Regla de la casa |
| Interfaz | Componentes de Astro con un módulo TypeScript, sin Svelte | Son tres controles con poco estado. Svelte entraría si la interfaz gana estado propio que el módulo ya no lleve con claridad |
| Renderizado | OGL 1.0.11 sobre WebGL 2 | Ver «OGL comprobado». Three.js entraría solo si OGL falla en la muestra; con 2.5D no hace falta su escena 3D. WebGPU queda fuera por su cobertura en Android |
| Shaders | GLSL ES 3.0 en archivos propios | Sirven igual con cualquier motor WebGL 2 |
| Animación | APIs nativas: un solo `requestAnimationFrame`, scroll pasivo, `IntersectionObserver`, visibilidad de la página y Pointer Events | GSAP entraría si la coreografía deja de leerse en una tabla de parámetros. Lenis, solo si el owner reabre el scroll nativo de los diagramas |
| Audio | Web Audio API | Howler aportaría con un catálogo grande de clips y Tone con una partitura generativa. Ninguno aplica hoy |
| Pruebas | Vitest para `lib/` y Playwright para HTML, estados y accesibilidad | Como en el toro y la ofrenda |
| Hosting | Cloudflare Workers | §2 |
| Paquetes | pnpm | Regla de la casa |

Versiones de referencia (`pnpm view`, 11-dic-2026): astro 7.5.0, tailwindcss 4.3.5 y ogl 1.0.11. Se fijan exactas al crear el repo.

### OGL comprobado (11-dic-2026)

El owner pidió verificar mantenimiento, compatibilidad y pérdida de contexto antes de confirmar OGL.

| Qué | Resultado | Cómo se comprobó |
|---|---|---|
| Mantenimiento | Sin actividad reciente. La última versión, 1.0.11, salió el 27-ene-2025 y el último commit es del 13-abr-2025. El repo no está archivado; tiene 4,782 estrellas y 27 issues abiertos | `pnpm view ogl` y API de GitHub sobre `oframe/ogl` |
| Licencia | Unlicense (dominio público), declarada en su `package.json`. El repo no trae archivo de licencia y por eso GitHub no la detecta | Paquete publicado y API de GitHub |
| Compatibilidad | Pide WebGL 2 y cae a WebGL 1 si no lo hay. Trae tipos de TypeScript. Sus destinos de render aceptan tipo y formato, así que admiten `RGBA16F` con `HALF_FLOAT`. Incluye piezas que sirven a Calm: triángulo de pantalla completa, pasadas de posproceso y simulación con texturas alternadas. Los issues de Safari en iOS (rendimiento de Flowmap en 2020 y el ejemplo de fluidos en 2021) están cerrados | Código de 1.0.11 e issues |
| Pérdida de contexto | **No la maneja.** `Renderer.js` dice `// TODO: Handle context loss` y el issue #74, que pide restaurarlo, sigue abierto desde junio de 2020 | Código e issue #74 |
| Liberar recursos | Parcial: borra programas y geometrías, pero no texturas (`// TODO: delete texture` en `Texture.js`) | Código |
| Peso | 14,595 B en gzip con `Renderer`, `Program`, `Mesh`, `Triangle`, `RenderTarget` y `Texture`. La escena mínima de Three pesó 135,144 B con el mismo método (cifra de Codex) | esbuild 0.28.2 con `--minify` y `gzip -9 -n`, medido en el VPS |

Lo que falta no descarta OGL: WebGL 2 es una API estable y la parte que usaría Calm es chica. Sí nos obliga a escribir la recuperación del contexto y el borrado de texturas, que pasan a ser criterios de la muestra (O3 y O4). Por eso:

- OGL se usa como capa delgada y se fija en 1.0.11. Si hiciera falta corregirlo, la licencia permite copiar el archivo al repo.
- Al perder el contexto se muestra el póster y se detiene el bucle. Al restaurarlo se crea un renderer nuevo y todo se reconstruye desde la posición del scroll, cosa posible porque la composición es determinista (§4).
- Las texturas que se descartan al rotar o cambiar de tamaño las borra nuestra capa con `gl.deleteTexture`.
- Solo `lib/scene/gl/` importa OGL. Cambiar de motor toca esa carpeta y nada más.

## 4. Arquitectura

### Carpetas (capas de project-setup)

```text
src/
  pages/           index.astro, en/index.astro, 404.astro, en/404.astro
  layouts/         BaseLayout.astro (meta por ruta, hreflang, canonical, og)
  templates/       Journey.astro (actos, controles y canvas)
  components/      Act.astro (encabezado, descripción y póster), Controls.astro
  i18n/            es.ts, en.ts (textos de Sol)
  lib/
    paint/         modelo de la pintura en TypeScript puro, sin WebGL: composición desde el scroll y una semilla, gotas, ondas y reloj local
    scene/
      gl/          única carpeta que importa OGL: contexto, pérdida y restauración, destinos de render y pasadas
      shaders/     papel, pigmento, agua y composición, en GLSL
      quality.ts   calidad adaptable con histéresis
      loop.ts      un solo bucle; se detiene fuera de vista, con la pestaña oculta, en pausa y con movimiento reducido
    audio/         engine.ts (estados), voices.ts (voces, intervalo y limitador), drops.ts (síntesis), ambient.ts
    scroll.ts      progreso del scroll nativo
    prefs.ts       movimiento reducido, pausa y sonido
    perf.ts        medidor ?perf
  styles/          global.css con @theme
public/            pósteres, audio, fuentes autoalojadas y, si se usa, el mapa del papel
scripts/           measure.ts, smoke.ts, posters.ts
```

`lib/paint` se prueba con Vitest sin navegador: con la misma posición y la misma semilla, da la misma composición. `lib/scene` traduce ese estado a pasadas de WebGL.

### La pintura viva

Un solo sistema de pintura para toda la pieza, como pide el principio de movimiento de `DIRECTION.md`. Lo central sale de la revisión de Codex.

1. **Papel fijo, pigmento que viaja.** La fibra y la altura del papel quedan fijas en la pantalla. La densidad del pigmento, en cambio, viaja con la aguada o se fija donde seca. La altura del papel decide cuánto pigmento se deposita y la humedad, cuánto se difunde y qué tan duro queda el borde.
2. **Granulación por zona, sin filtro.** La granulación depende de la densidad y la humedad de cada zona: en el vacío cálido se ve la fibra, mientras que el charco acumula pigmento y deja zonas lavadas. Una misma capa de ruido en toda la pantalla daría el aspecto de filtro que el owner vetó.
3. **El charco reutiliza el cielo.** Una función de densidad y luz define el cielo y alimenta su reflejo. La pendiente de las ondas cambia dónde se lee ese reflejo y cuánto se mueve el pigmento en la zona húmeda.
4. **Piedra en 2.5D.** Una silueta irregular con planos tonales, oclusión en la base y un reflejo roto, sin malla ni Blender.
5. **Ondas analíticas primero.** Un número acotado de ondas amortiguadas se calcula en el shader, sin guardar estado entre cuadros. Así la muestra no depende de destinos de punto flotante en el iPhone.
6. **Memoria del agua, solo si hace falta.** Si el owner ve que la pintura regresa demasiado pronto a su estado tras una gota, se agrega un campo de depósito y humedad de baja resolución con dos texturas alternadas. Ese campo se limita a la zona activa y se actualiza a frecuencia fija; antes, se comprueba en el iPhone que su formato da `FRAMEBUFFER_COMPLETE`.
7. **Scroll determinista.** La posición del scroll y una semilla fijan la composición, y el reloj local mueve las gotas y la respiración mientras la escena está activa. Al regresar, saltar con el teclado o recuperar el contexto, la composición se reconstruye igual. **Cumplido el 12-dic-2026.** Con el reloj fijo, ir de arriba a la mitad, al final y otra vez arriba deja 0 píxeles de diferencia al volver, en 1440×900, 390×844 y 844×390 (reportes de los encargos 14 y 18; la suite corre los de 1440×900 y 390×844 en `tests/e2e/tramo.spec.ts`). Con el avance en 0, la composición es idéntica a la aprobada (deepEqual en 36 casos, encargo 18). Saltar con `End` y `Home` deja la misma pintura (`tramo-motion.spec.ts`), perder el contexto a mitad del tramo se recupera en la pintura que marca el scroll con un solo bucle (`tramo-context.spec.ts`), y volver con Atrás desde bfcache o recargar conserva el mismo progreso (`bfcache.spec.ts`). Queda sin comprobar el iPhone: la barra de Safari y el tramo entre `svh` y `lvh` solo se razonaron.
8. **Calidad adaptable con histéresis.** La resolución interna baja cuando una ventana de cuadros pasa de 22 ms y sube más despacio, para que el grano no cambie con cada cuadro lento.

Referencias leídas por Codex el 11-dic: Curtis y otros (1997) para el depósito y la capilaridad; Bousseau y otros (2006) y Montesdeoca y otros (MNPR, 2017) para la textura que sigue a la forma y el control por región. Para estudiar mecanismos sirven tres demos: la simulación de fluidos de Pavel Dobryakov (corre en móvil y revisa capacidades), WebGL Water (ondas que mueven reflejo y refracción) y Washes (el modelo de Curtis). En la biblioteca del owner hay lecciones de lluvia y niebla (`motionbykrit` en santiago-content), que se consultan con `topic_brief` al empezar la fase 5.

El papel sale primero en código. Una opción **(propuesta)** es que el owner fotografíe con luz rasante una hoja real de papel de acuarela, que se usaría solo como mapa de altura; la imagen de cada acto se sigue pintando en tiempo real.

### Sonido

- **Origen (decisión 5).** Las gotas se sintetizan con Web Audio y cada una varía de tono y timbre, para que no suene a clic, pitido ni notificación. El ambiente sale de grabaciones CC0, y cada archivo se anota con su URL, autor y licencia en `docs/AUDIO.md`.
- **Estados.** Apagado, cargando, sonando e interrumpido. El `AudioContext` se crea o se reanuda dentro del mismo clic de Sonido, antes de cualquier descarga. Se cubren la doble activación, apagar mientras carga y volver tras un bloqueo o una llamada.
- **Límites.** Son tres controles separados: máximo de voces simultáneas, intervalo mínimo entre gotas sonoras y un limitador de nivel a la salida. Los valores se fijan en la muestra.
- **Sincronía.** Cada gota suena desde el mismo evento que dibuja su impacto, con su posición en el estéreo.
- **Formato.** Se empieza con AAC-LC en `.m4a`, con MP3 de respaldo si hace falta. El formato final se elige después de decodificar y escuchar el archivo en el iPhone, empalme del bucle incluido. El ambiente se descarga solo después del clic.
- **Modo silencio del iPhone.** Se respeta y se comprueba en persona, porque en algunos iPhone el interruptor calla Web Audio (reporte 252746 de WebKit).
- **Con pausa o movimiento reducido (aprobado, 11-dic).** En pausa no caen gotas ni suenan. Con movimiento reducido, un toque deja el anillo fijo y suena su gota. El ambiente sigue independientemente del movimiento, siempre que la persona haya encendido el sonido.

### Estados y accesibilidad

Siguen las tablas de `DIAGRAMAS.md`, con dos precisiones de Codex:

- Sonido y Pausa son botones reales con `aria-pressed`; el idioma es un enlace con `hreflang`.
- La revisión automática se completa a mano en el teléfono: VoiceOver, teclado, scroll táctil y cambio en vivo de la preferencia de movimiento.

Lo demás no cambia: póster en el HTML y canvas con `aria-hidden`, bucle detenido fuera de vista, con la pestaña oculta, en pausa o con movimiento reducido, foco de 2 px y objetivos de 44×44 px.

## 5. Presupuesto de rendimiento

Tipo `scrolly` de `web-3d-assets`. En el teléfono manda la fluidez, así que los objetivos de Calm quedan por debajo del techo de la skill.

| | Techo de la skill (teléfono / escritorio) | Objetivo de Calm para el acto II |
|---|---|---|
| Modelos y texturas | 1,536 KB / 3,072 KB | ≤ 600 KB, sin modelos |
| Triángulos | 120,000 / 300,000 | ≤ 20,000; en 2.5D casi todo son triángulos de pantalla completa |
| Llamadas de dibujo | 30 / 60 | ≤ 12, contando todas las pasadas |
| Pasadas a pantalla completa | — | ≤ 4, a resolución interna reducida en el teléfono |
| Destinos de render | — | Se registran formato, resolución y memoria de cada uno; el tope se fija con la primera medición. Como referencia, dos `RGBA16F` de 256×256 ocupan 1 MiB |
| Tope de DPR | 1.5 / 2 | Igual |
| JS crítico | ≤ 20 KB gzip | Igual |
| JS de WebGL, diferido | ≤ 70 KB gzip con OGL | Igual; OGL ocupa unos 14.6 KB de eso |
| Audio | — | Ambiente ≤ 500 KB, descargado solo al encender el sonido |
| Fluidez | ≥ 50 fps sostenidos / 60 fps | Igual |
| Escena viva | ≤ 3 s en teléfono con 4G (propuesta sin medir) | Igual; el póster cubre la espera |

### Cómo se mide en dispositivos físicos

1. **Medidor `?perf`.** Cuenta los cuadros que de verdad se dibujan, no las llamadas a `requestAnimationFrame`. Registra el modelo del dispositivo (lo escribe el owner), el sistema, el navegador, el DPR, la resolución interna y la de cada pasada, y el nivel de calidad. Da p50, p95, fps, caídas agrupadas (tres o más cuadros seguidos sobre 22 ms, **propuesta**) y el tiempo del póster al primer cuadro vivo. Junto al p95 muestra el tiempo activo (suma de los intervalos medidos entre cuadros), los cuadros dibujados y los cortes (intervalos de más de 1 s, paradas del dibujo y huecos de entrada, que no entran al p95); en el recorrido largo reparte las medidas en tramos de 20 s, cada uno con su tiempo activo y sus huecos, y un tramo sin cuadros sale como «sin muestras». Cuenta aparte las gotas autónomas de cada ventana y los cuadros que caen dentro de su vida (2.8 s). Tiene un botón para copiar el resultado y no manda nada a ningún lado.
2. **Protocolo.** Tres ventanas de 20 s: en reposo, con scroll y con toques. Después, un recorrido continuo largo para detectar calentamiento, y la misma prueba en el nivel de calidad más bajo. Para fijarlo se abre `?perf&quality=3` (de 0, el más alto, a 3, el más bajo); el medidor lo marca como «fija» y la calidad deja de adaptarse sola. El diagnóstico se hace con el Web Inspector remoto desde la Mac, y la medición final, con el inspector cerrado.
3. **Teléfono del owner.** Abre la vista previa por Tailscale y pega el resultado.
4. **Mac.** `gpu.ts` de `style-distill`, con la Mac encendida y el permiso del owner.
5. **Pesos y conteos** en el VPS, con `scripts/measure.ts`. Los fps del VPS no valen.
6. **Cómo se puntúa el criterio 23 (propuesta, pendiente del owner; los umbrales de 50 fps y 22 ms no cambian).** La pintura solo dibuja cuando algo cambia, así que una ventana de 20 s no trae siempre los mismos cuadros y un p95 aislado puede verse bien con largos periodos sin dibujo. Se propone puntuar cada ventana según lo que de verdad mide:
   - **Reposo, por conteo de cuadros dibujados y no por fps.** En 20 s sin tocar la pantalla, los cuadros dibujados fuera de la vida de las gotas autónomas deben ser 0. El medidor separa las gotas autónomas de la ventana y los cuadros que caen dentro de su vida; lo que queda fuera es dibujo sin motivo.
   - **Scroll y toques, por fps y p95 sobre un tramo activo continuo de 20 s.** El dedo se mantiene activo toda la ventana (scroll sin soltar o toques seguidos). La ventana vale si el tiempo activo cubre los 20 s y los cortes son 0; si hay cortes, se repite, porque una pausa del dedo no es un fallo de la pintura. Sobre ese tramo se leen los 50 fps y el p95 de 22 ms.
   - **Regla del hueco (propuesta, pendiente del owner).** El medidor marca por separado la entrada (scroll, rueda y movimiento del puntero) y la vida de cada gota. Un intervalo entre dos cuadros con más de 300 ms sin entrada ni gota viva es un **hueco**: no suma tiempo activo, no entra al p95, cuenta como corte y se muestra por tramo de 20 s. Un cuadro largo con la entrada viva (60 ms con scroll en curso, por ejemplo) no es un hueco: entra al p95 y a los cuadros lentos. Los 300 ms salen de dos límites: por debajo, un tirón de hasta 300 ms (14 veces la meta de 22 ms) sigue midiéndose como fluidez mala y no se esconde; por encima, el scroll avisa a lo más una vez por cuadro, así que un bloqueo largo del hilo principal y una pausa del dedo se ven igual desde la entrada, y se anotan como hueco en lugar de descartarse sin decirlo. Se afina con la primera medición en el iPhone.
   - **Recorrido largo, tramo por tramo.** El reporte da fps, p95 y tiempo activo por cada 20 s. El criterio se lee en cada tramo, y la degradación progresiva se ve comparando el primero con el último.

Si no hay un Android de gama media, su umbral queda pendiente y así se reporta.

## 6. Responsabilidades

| Quién | Qué |
|---|---|
| Owner | Decide en cada compuerta, prueba en su iPhone, autoriza el repo, la vista previa externa, el despliegue y el DNS, y mergea |
| Claude (esta sesión, Opus 5.5) | Coordina, escribe los encargos, revisa cada entrega contra `DIRECTION.md` y este plan, y mantiene `AGENTS.md`, `INFRA.md` y la memoria |
| Claude Opus 5.5 (builder) | Implementa con encargos cerrados y reporta con mediciones |
| Fable | Refina lo artístico de la acuarela: papel, granulación, bordes, agua y gota. Con esfuerzo medio (memoria `feedback-no-max-effort`) |
| Codex (GPT-6.2 Sol) | Revisor técnico independiente en solo lectura, sobre la entrega de cada fase. Recibe el código y los datos, sin la conclusión del coordinador. Aparte, con Sol low y la skill `writing`, redacta los textos ES y EN |
| Mac del owner | GPU real para medir y Web Inspector remoto para el iPhone |

Rige «Merge antes de continuar», porque el proyecto no está habilitado para merges autónomos. El humo y el rollback quedan listos para habilitarlo después. El repo usa la identidad de git personal del owner.

## 7. Fases

| Fase | Entregable que el owner puede abrir | Quién | Revisión |
|---|---|---|---|
| 5. Muestra | El acto II vivo en escritorio y teléfono, en horizontal y vertical, con un tramo corto y reversible de transformación. Vista previa por Tailscale | Opus construye, Fable afina y Codex revisa | Owner, con §8 |
| 6. Recorrido | Entrada, actos I y III, transiciones y cierre en el mismo sistema de pintura | Igual | Owner |
| 7. Sonido y textos completos | Ambiente por acto, respuestas, textos ES y EN de todos los tramos y página de no encontrado | Opus y Sol | Owner |
| 8. Publicación | `calm.santiagos.mx` con humo, simulacro de rollback y mediciones finales en dispositivos | Owner (DNS) y Claude | Owner |

Cada fase espera el «va» del owner antes de la siguiente.

**Orden dentro de la muestra.** Codex propone invertir el orden del primer borrador y probar la pintura antes de comprometer simulaciones:

1. Papel y pigmento quietos con una sola pasada de composición, comparados contra la V1.
2. Gota y ondas analíticas, con el reflejo y el pigmento reaccionando.
3. Tramo reversible y determinismo.
4. Estados, pérdida de contexto y calidad adaptable.
5. Sonido.
6. Medición en dispositivos y revisión de Codex.

Si después del paso 2 el owner ve que la pintura regresa demasiado pronto, entra la memoria del agua (§4, punto 6).

## 8. Criterios de aceptación de la primera muestra (acto II)

**Artísticos.** Los juzga el owner con la muestra en movimiento.

1. Se siente como una acuarela viva y no como una ilustración con animaciones encima.
2. La granulación es irregular y cambia por zona según la densidad y la humedad, sin aspecto de filtro. El papel se queda quieto mientras el pigmento se mueve.
3. Los bordes alternan entre definidos y difusos, y el papel tiene carácter orgánico.
4. El papel es cálido y los grises, minerales y fríos, según `DIRECTION.md`.
5. El agua tiene profundidad y refleja el cielo nublado, y la onda altera tanto el reflejo como la aguada.
6. La gota y el anillo son precisos y, a la vez, parte de la pintura: el pigmento reacciona donde cae la gota.
7. La escena tiene vida propia sin que nadie la toque, de forma sutil.
8. En el tramo reversible, al avanzar y retroceder se reconoce el mismo pigmento mientras cambia su densidad, y al volver la composición es la misma.
9. Funciona en horizontal y en vertical, y en vertical conserva el espacio negativo.

**Interacción.** Se comprueban a mano y con Playwright.

10. Con el cursor caen gotas donde pasa, con un límite de frecuencia.
11. En tacto basta un toque, sin arrastre. Deslizar hace scroll normal, y levantar el dedo después de un scroll no crea una gota; solo la crea un toque deliberado.
12. Con teclado y lector de pantalla no se pierde nada: la escena hace sola los gestos y la descripción del acto los cuenta (`DIAGRAMAS.md`).

**Sonido.**

13. Arranca apagado; el botón lo enciende y anuncia su estado, incluido «cargando».
14. Cada gota suena desde el mismo evento que dibuja su impacto, con su posición en el estéreo, desde el primer sonido.
15. Una ráfaga de toques respeta el máximo de voces, el intervalo mínimo y el limitador.
16. En el iPhone se comportan como dice el §4 la primera apertura, el primer clic, el modo silencio, el regreso tras bloquear y apagar mientras carga.
17. Las gotas no suenan a efectos de interfaz (lo juzga el owner).

**Estados.**

18. La pausa congela la pintura, mientras el scroll y el sonido siguen respondiendo. En pausa, con movimiento reducido y con la pestaña oculta no se dibujan cuadros continuos.
19. Con movimiento reducido no hay movimiento autónomo y el anillo aparece sin expandirse. Si la preferencia cambia en vivo, se aplica sin recargar.
20. Sin JavaScript o sin WebGL se ven el póster y la descripción.
21. Al forzar la pérdida de contexto con `WEBGL_lose_context`, rotar, ocultar la pestaña y volver con Atrás, se ve el póster durante la recuperación, corre un solo bucle y la composición vuelve a la que marca el scroll.

**Rendimiento.**

22. Los pesos y conteos quedan dentro del §5, medidos con `scripts/measure.ts`.
23. En el iPhone del owner: 50 fps o más sostenidos y un p95 de 22 ms o menos en cada ventana de 20 s, medidos con `?perf`, y sin degradación progresiva en el recorrido largo.
24. El nivel de calidad más bajo sigue cumpliendo los criterios 1 a 4.
25. En la Mac: 60 fps, medidos con `gpu.ts`. Lo que no se pueda medir, como un Android de gama media, se reporta como no medido y no como cumplido.

**Contenido y accesibilidad.**

26. `curl` a `/` y a `/en/` trae el encabezado y la descripción del acto II en su idioma, con meta propia por ruta. WebFetch resume la página sin pedir JavaScript.
27. Sonido y Pausa son botones de 44×44 px con foco visible de 2 px y el idioma es un enlace; el contraste se mide contra el papel ya pintado (`DIRECTION.md`).
28. La revisión automática de accesibilidad en Playwright no deja errores graves, y la pasada a mano en el teléfono (VoiceOver, teclado y tacto) tampoco.

**Viabilidad de OGL (condición del owner).**

- **O1.** Solo `lib/scene/gl/` importa OGL, comprobado con una búsqueda en las pruebas.
- **O2.** Las pasadas de la muestra se construyen sin bifurcar OGL. Si hace falta un parche, es mínimo y va documentado.
- **O3.** Nuestra recuperación del contexto cumple el criterio 21.
- **O4.** Diez rotaciones seguidas no hacen crecer el número de texturas vivas, según el contador de nuestra capa.
- **O5.** El JS de WebGL diferido queda en 70 KB gzip o menos.
- **O6.** En Safari de iOS no aparece ningún fallo bloqueante atribuible a OGL.

Si uno falla por una limitación real, el coordinador lo reporta con la evidencia y el owner decide el cambio, a WebGL 2 directo o a Three.js con `WebGLRenderer`. En los dos casos se conservan `lib/paint`, los shaders y la interfaz.

**Proceso.**

29. Repo con `AGENTS.md`, `docs/` (kickoff, `DIRECTION.md`, `INFRA.md` y `AUDIO.md`), pruebas en verde, humo escrito y vista previa abierta por Tailscale. La revisión de Codex está entregada y atendida. Producción y DNS quedan fuera de la muestra.

## 9. Riesgos principales (revisión de Codex)

| Prioridad | Riesgo | Se comprueba con |
|---|---|---|
| 1 | La acuarela parece filtro o montaje | Criterios 1, 2 y 8 |
| 2 | El teléfono pierde fluidez o se calienta | Criterios 23 y 24, con el recorrido largo |
| 3 | La escena se rompe al perder el contexto, rotar o volver | Criterio 21, O3 y O4 |
| 4 | El tacto o la pausa interfieren con el recorrido | Criterios 11, 18 y 19 |
| 5 | El sonido queda encendido pero inaudible, desfasado o duplicado | Criterios 14, 15 y 16 |
| 6 | El primer acceso pasa del presupuesto o pierde la lectura sin JavaScript | Criterios 20, 22 y 26 |

## 10. Gasto previsto

| Concepto | Costo | Nota |
|---|---|---|
| Hosting y dominio | 0 USD al mes | Cloudflare Workers con estáticos; `santiagos.mx` ya existe |
| Claude | Plan Max | Opus, Fable y esta coordinación |
| Codex (cuota de ChatGPT) | Medio | Una revisión técnica por fase y los textos con Sol low |
| Grabaciones CC0 | 0 USD | Licencia revisada archivo por archivo |
| Servicios de pago | Ninguno previsto | Efectos de sonido con IA o pruebas en dispositivos en la nube, solo con aprobación expresa |

Hasta aquí, Codex gastó 297,076 tokens en la exploración visual (`VISUAL.md`) y 205,839 en la revisión tecnológica (174,651 del análisis y 31,188 de la prueba de búsqueda web).

## 11. Límites comprobados

- **OGL:** no maneja la pérdida de contexto ni borra texturas, y su última versión es del 27-ene-2025 (§3, 11-dic-2026).
- **WebGPU:** Safari de iOS lo habilitó en la versión 26; en Android depende del navegador, el sistema y la GPU (WebKit y GPUWeb, leídos por Codex). Fuera de esta versión.
- **Destinos de punto flotante:** caniuse registra `EXT_color_buffer_float` en Safari de iOS desde la 15 (leído por Codex). En el iPhone del owner, **sin verificar**.
- **Audio en iOS:** Safari reproduce AAC-LC, MP3, WAV y AIFF, y Opus y Vorbis en Ogg desde iOS 18.4 (Apple y WebKit, leídos por Codex).
- **GSAP:** su licencia estándar es gratuita e incluye todos los plugins (gsap.com, leído por Codex). No se usa por ahora.
- **fps en teléfono:** no hay método probado en la casa (`web-3d-assets`, 8-dic-2026), y el medidor `?perf` todavía no existe.
- **fps en el VPS:** no valen, porque dibuja por software.
- **Blender:** no se usa en esta versión (2.5D).
- **Imágenes generadas:** en tres intentos no dieron granulación irregular (`VISUAL.md`). La textura se resuelve en el shader.
- **`calm.santiagos.mx`:** sin registro DNS (`dig`, 11-dic-2026).
- **GitHub:** la sesión de `gh` es `Santiago-mnd` y `Santiago-mnd/calm` no existe (11-dic-2026).
- **Mermaid:** los diagramas siguen sin validar porque `mmdc` no está instalado.
- **Repo nuevo, despliegue a producción y DNS:** el clasificador del modo automático los bloquea sin la orden del owner.

## 12. Fuera de esta versión

- Backend, cuentas, analítica y formularios.
- Más idiomas que ES y EN.
- WebGPU, geometría 3D real, realidad virtual y controles de mando.
- Modo de ciclo al terminar (cierre B, descartado).
- Generar más imágenes conceptuales.
- Monitor externo (decisión 8).

## 13. Cierre de la fase 4 (11-dic-2026)

El owner aprobó el plan y resolvió los pendientes:

1. OGL confirmado, con la recuperación del contexto y la liberación de recursos a nuestro cargo y el motor desacoplado de la librería.
2. Teléfonos: los modelos siguen pendientes. El rendimiento móvil no cuenta como validado hasta medirlo en dispositivos físicos.
3. Pausa y movimiento reducido: aprobada la propuesta del §4.
4. Repo: autorizados `Santiago-mnd/calm` (público) y `~/personal/calm`.

**Alcance de la fase 5:** solo el acto II y su tramo reversible, en el orden del §7. La primera validación es artística: si la pintura no parece acuarela cuando está quieta, el movimiento no lo arregla. Opus construye, Fable refina y Codex revisa. No se extiende a los demás actos hasta que el owner apruebe la muestra. Sin despliegue público ni cambios de DNS.
