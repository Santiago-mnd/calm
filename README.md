# Calm

Calm es una experiencia web abstracta sobre la calma después de la lluvia: una acuarela viva que se dibuja en tiempo real en el navegador. Está en su primera muestra; solo existe el acto II, «Tierra mojada». Los demás actos siguen pendientes y todavía no hay un despliegue público.

En el acto II, una piedra mojada descansa junto a un charco que refleja el cielo nublado. Las gotas caen por sí solas, donde pasa el cursor o donde se toca la pantalla, y forman anillos en el agua. El scroll nativo transforma un tramo reversible: al avanzar, el pigmento se aclara y el papel se humedece; al regresar a una posición, reaparece la misma composición.

## Requisitos e inicio rápido

Necesitas Node 24 o superior y pnpm. Instala las dependencias y abre el servidor de desarrollo de Astro:

```bash
pnpm install
```

```bash
pnpm dev
```

Para fijar el puerto o detener el servidor, usa estos comandos. En Astro 7.5.1, el servidor de desarrollo queda en segundo plano.

```bash
pnpm dev --port 4584
```

```bash
pnpm exec astro dev stop
```

La interfaz ofrece controles de Sonido, Pausa e idioma. El sonido arranca apagado; al encenderlo, cada gota suena donde cae y puedes elegir un ambiente generado o una grabación. La experiencia respeta la preferencia de movimiento reducido y se maneja con teclado; los controles anuncian su estado. Si JavaScript o WebGL 2 no están disponibles, permanecen visibles el póster y la descripción, que ya vienen escritos en el HTML.

El sitio está en español en `/` y en inglés en `/en/`; cada idioma tiene su página de no encontrado. Usa Astro 7.5.1 como sitio estático, Tailwind CSS 4.3.5, TypeScript estricto, OGL 1.0.11 sobre WebGL 2 y Web Audio API.

## Compilación y pruebas

Genera el sitio estático en `dist/` antes de usar el preview o correr las pruebas de extremo a extremo.

```bash
pnpm build
```

```bash
pnpm preview
```

El preview sirve `dist/` en `http://127.0.0.1:4417`. Para elegir otro puerto:

```bash
node scripts/serve.ts 4580
```

Revisa los tipos con `astro check` y `tsc --noEmit`, y corre las pruebas unitarias con Vitest 5.1.2:

```bash
pnpm check
```

```bash
pnpm test
```

Instala Chromium para las pruebas de extremo a extremo con Playwright 1.65.0. Estas pruebas levantan y apagan su propio servidor en el puerto 4418; Chromium usa SwiftShader, por lo que no necesita GPU.

```bash
pnpm exec playwright install chromium
```

```bash
pnpm test:e2e
```

Con el preview activo, la prueba de humo comprueba ambas rutas, sus encabezados, descripciones y metadatos, además de los recursos, `robots.txt`, el sitemap y las páginas 404. Sale con código 0 si todo está en orden y con 1 si algo falla.

```bash
node scripts/smoke.ts http://127.0.0.1:4417
```

Para medir pesos de JavaScript, llamadas de dibujo, texturas y cuadros con Chromium:

```bash
node scripts/measure.ts http://127.0.0.1:4417
```

## Código y documentación

`src/lib/paint/` contiene el modelo determinista de la pintura en TypeScript puro: una misma posición de scroll y una misma semilla producen la misma composición. `src/lib/scene/` lo lleva a WebGL, y solo `src/lib/scene/gl/` importa OGL. El motor de sonido está en `src/lib/audio/`; los textos en español e inglés, en `src/i18n/`.

| Documento | Contenido |
|---|---|
| [`docs/kickoff/BRIEF.md`](docs/kickoff/BRIEF.md) y [`DIAGRAMAS.md`](docs/kickoff/DIAGRAMAS.md) | Propósito, público, recorrido, estados, accesibilidad y sonido |
| [`docs/kickoff/VISUAL.md`](docs/kickoff/VISUAL.md) y [`PLAN.md`](docs/kickoff/PLAN.md) | Exploración visual, plan, presupuesto y criterios de aceptación |
| [`docs/DIRECTION.md`](docs/DIRECTION.md) y [`AUDIO.md`](docs/AUDIO.md) | Dirección visual «Aguada» y módulo de audio |
| [`docs/INFRA.md`](docs/INFRA.md) y [`AGENTS.md`](AGENTS.md) | Infraestructura, costos, reversión y reglas del repositorio |

## Licencias

La licencia del proyecto está **pendiente del owner**. Entre los recursos de terceros, OGL 1.0.11 declara Unlicense en su `package.json`; Instrument Sans, autoalojada, usa OFL. La grabación de agua ofrecida como ambiente es de FractalStudios y tiene licencia CC0 (Freesound 363120, vía Wikimedia Commons).
