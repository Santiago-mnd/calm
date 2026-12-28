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

## PRs y merges

El agente hace el PR y lo mezcla con las pruebas en verde, según la regla global «PRs y merges» (27-dic-2026). El owner prueba el resultado en su teléfono. A la red de seguridad le faltan:

1. Protección de `main` y CI que bloquee el merge en rojo (necesita el sí del owner).
2. Prueba de humo después de cada despliegue (`scripts/smoke.ts`, por escribir).
3. Simulacro de rollback con el owner presente (`wrangler rollback`, fase 8).
4. No aplica: Calm no tiene base de datos.

## Equipo

| Quién | Qué |
|---|---|
| Owner | Decide en cada compuerta y prueba en su teléfono |
| Claude Opus (coordinador) | Escribe los encargos, revisa contra `DIRECTION.md` y `PLAN.md`, mantiene este archivo e `INFRA.md` |
| Claude Opus (builder) | Implementa con encargos cerrados y reporta con mediciones |
| Fable | Refina lo artístico: papel, granulación, bordes, agua y gota |
| Codex | Revisión técnica independiente en solo lectura, y textos ES y EN con Sol |

## Comandos

Se completan con el andamiaje de la muestra.
