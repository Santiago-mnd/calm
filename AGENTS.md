# Calm

Experiencia web abstracta sobre la calma después de la lluvia, pintada como una acuarela viva. Sonido opcional, accesible y pensada para teléfono desde la primera versión.

Las reglas globales del owner (`~/.claude/CLAUDE.md`) mandan sobre este archivo: TypeScript estricto, pnpm, código en inglés y texto en español, nada de worktrees, sitios legibles sin JavaScript, merge antes de continuar y servicios del VPS que no se tocan.

## Estado

- **Fase 5, primera muestra** (autorizada el 11-dic-2026): solo el acto II y su tramo reversible, en el orden de construcción de `docs/kickoff/PLAN.md` §7. La primera validación es artística: papel y pigmento quietos, comparados contra la V1, antes de agregar movimiento.
- Fuera de la fase 5: los demás actos, el despliegue público y cualquier cambio de DNS.

## Documentos

| Archivo | Qué es |
|---|---|
| `docs/kickoff/BRIEF.md` | Qué es Calm y para quién |
| `docs/kickoff/DIAGRAMAS.md` | Recorrido, estados, accesibilidad y sonido |
| `docs/kickoff/VISUAL.md` | Exploración visual y evaluaciones del owner |
| `docs/DIRECTION.md` | Dirección visual «Aguada»: tokens, tipografía y guardrails. Es el contrato del front |
| `docs/kickoff/PLAN.md` | Plan aprobado: stack, arquitectura, presupuesto y criterios de aceptación de la muestra (§8) |
| `docs/respuesta-codex.md` | Revisión tecnológica de Codex que dio forma al plan |
| `docs/INFRA.md` | Dónde vive, qué cuesta, cómo se vuelve atrás y cómo se apaga |

Las imágenes de `docs/kickoff/visual/` son dirección artística, no assets: su textura uniforme de filtro no se copia.

## Reglas del repo

- **OGL solo en `src/lib/scene/gl/`.** Ninguna otra carpeta lo importa; una prueba lo comprueba (criterio O1). Cambiar de motor toca esa carpeta y nada más.
- **`src/lib/paint/` es TypeScript puro y determinista:** la misma posición de scroll y la misma semilla dan la misma composición. Se prueba con Vitest sin navegador.
- **Nada de texturas uniformes encima de la imagen.** La granulación depende de la densidad y la humedad de cada zona (`docs/DIRECTION.md`, guardrails).
- **La interfaz va sobre papel**, nunca sobre una aguada.
- **Texto público** (encabezados, descripciones, meta, README): lo redacta Sol con la skill `writing`. Mientras tanto, el texto provisional se marca como tal en `src/i18n/`.
- **Identidad de git personal** del owner, configurada en este repo. Nunca la del trabajo.
- **Librerías:** Svelte, Three.js, GSAP y Lenis no entran sin una necesidad demostrada en la muestra (`PLAN.md` §3).

## Vista previa

Servidor temporal en el VPS con su propio puerto y hora de apagado, abierto directo por la IP de Tailscale del VPS. Antes se revisan `ss -ltnp` y la tabla de servicios de las reglas globales, que lista los puertos ocupados. No se usa `tailscale serve` sin `--http=`, ni `reset`. Al terminar se apaga solo lo que levantó la sesión.

## Merge autónomo

**No habilitado.** Rige «Merge antes de continuar»: el owner prueba y ordena el merge de todo PR con código. Para habilitarlo faltan:

1. Protección de `main` y CI que bloquee el merge en rojo (necesita el sí del owner).
2. Prueba de humo después de cada despliegue: escrita en `scripts/smoke.ts` (12-dic-2026). Falta correrla contra un despliegue real, en la fase 8.
3. Simulacro de rollback con el owner presente (`wrangler rollback`, fase 8).
4. No aplica: Calm no tiene base de datos.

## Equipo

| Quién | Qué |
|---|---|
| Owner | Decide en cada compuerta, prueba en su teléfono y mergea |
| Claude Opus (arquitecto) | Escribe los encargos, revisa los reportes y decide con el owner. No mete código (owner, 11-dic-2026) |
| Builders Sonnet 5.5 xhigh | Implementan con encargos cerrados y reportan con mediciones. Son los únicos que escriben código |
| Fable | Director artístico: revisa capturas y escribe notas concretas para el builder. Toca código solo si es muy necesario (owner, 11-dic-2026) |
| Codex | Revisión técnica independiente en solo lectura, y textos ES y EN con Sol |

## Comandos

| Comando | Qué hace |
|---|---|
| `pnpm dev` | Servidor de desarrollo de Astro en `127.0.0.1` (`--port` fija el puerto; verificado con `--port 4584`). En 7.5.1 se manda solo a segundo plano y escapa del `timeout`: se apaga con `pnpm exec astro dev stop` |
| `pnpm check` | `astro check` y `tsc --noEmit` |
| `pnpm build` | Build estático en `dist/` |
| `pnpm test` | Vitest (`lib/paint`, uniforms y frontera de OGL) |
| `pnpm test:e2e` | Playwright con Chromium y SwiftShader. Su servidor vive 1800 s (`CALM_SERVER_SECONDS` lo cambia) y sirve `dist/`, o el directorio de `CALM_DIST` |
| `timeout 600 pnpm preview` | Sirve `dist/` con `scripts/serve.ts`. No se usa `astro preview`: en 7.5.1 se manda solo a segundo plano y escapa del `timeout` |
| `node scripts/smoke.ts <url>` | Prueba de humo sin navegador: `/` y `/en/` con su encabezado, descripción y meta, pósteres y módulos que cargan, `robots.txt` y sitemap, 404 de cada idioma y las grabaciones. Sale con 0 si todo está en orden y con 1 si algo falla (con una línea por falla) o si la URL no responde |
| `node scripts/capture.ts <url> <dir>` | Capturas del renderer real en escritorio y teléfono |
| `node scripts/posters.ts <url> public/posters` | Pósters desde el renderer real |
| `node scripts/measure.ts <url>` | Llamadas de dibujo, pasadas, destinos de render, texturas y cuadros |
| `node scripts/measure.ts <url> scroll` | Mide solo el scroll del tramo reversible: dibujos por cambio y reposo |
| `node scripts/tramo.ts <url> <dir> [layout]` | Capturas del tramo reversible (arriba, mitad, final, mitad de vuelta y arriba otra vez) y diferencias entre ellas, en los tres tamaños. `layout` limita a los nombres indicados, separados por coma (`escritorio-1440x900`, `vertical-390x844`, `horizontal-844x390`) |

Los scripts de captura y medición piden el build servido. WebGL sin GPU usa los argumentos de SwiftShader de `scripts/browser.ts`; un Chromium a la vez.

## Trampas conocidas de OGL 1.0.11

- Los uniforms de arreglo tienen que ir como `number[]`: con `Float32Array`, `Program.use` no los sube.
- Un shader que no compila solo deja un `console.warn`; `painter.ts` revisa `LINK_STATUS` y deja el póster.
- `new Renderer({ webgl: 2 })` baja a WebGL 1 sin avisar; se pide `webgl2` antes y se revisa `isWebgl2`.
