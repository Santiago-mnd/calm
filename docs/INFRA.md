# Infraestructura de Calm

Última revisión: 2026-12-11 · Tipo de proyecto: landing o sitio estático

Sale de `docs/kickoff/PLAN.md` §2, aprobado por el owner el 11-dic-2026. Nada de esto está desplegado todavía: la fase 5 se revisa solo en una vista previa del VPS.

## Respuestas de arranque

| Pregunta | Respuesta |
|---|---|
| Qué datos hay y de quién son | Ninguno: sin formularios, cuentas ni analítica |
| Tráfico esperado (visitas al mes) | De 100 a 10,000 (supuesto), con picos si se comparte |
| Presupuesto al mes | 0 USD |
| Privacidad | Sin datos de personas; fuentes y audio autoalojados, sin peticiones a terceros. No requiere `privacy-review` |
| Quién lo mantiene | El owner, sin fecha de cierre |
| Qué pasa si se cae | Nadie lo nota en un día |

## Dónde vive cada cosa

| Pieza | Servicio y plan | Región | Cuenta dueña | Por qué |
|---|---|---|---|---|
| Hosting | Cloudflare Workers con archivos estáticos, plan gratuito (fase 8) | Red de Cloudflare | Owner | Las peticiones a archivos estáticos son gratuitas e ilimitadas (`developers.cloudflare.com/workers/platform/pricing/#static-assets`, leída el 11-dic-2026) |
| Base de datos | No hay | — | — | — |
| Archivos y medios | En el repo: pósteres, audio y fuentes | — | — | Pesan poco y no los sube nadie |
| Video final | No hay | — | — | — |
| DNS y dominio | `calm.santiagos.mx` como dominio propio del Worker (pendiente del owner, fase 8) | Cloudflare | Owner | El DNS de `santiagos.mx` ya está en Cloudflare |
| Correo transaccional | No hay | — | — | — |
| Autenticación | No hay | — | — | — |
| Tareas programadas | No hay | — | — | — |
| Errores y avisos | Sin monitor externo (decisión del owner, 11-dic-2026); humo después de cada despliegue | — | — | — |

Vista previa de la fase 5: servidor temporal en el VPS, abierto por Tailscale en un puerto libre y con hora de apagado. No sale a internet.

## Qué cuesta

| Recurso medido | Cuota gratuita (fecha y fuente) | Uso esperado al mes | Qué pasa al pasarla | Tope o alerta |
|---|---|---|---|---|
| Peticiones a archivos estáticos | Gratuitas e ilimitadas (Cloudflare, 11-dic-2026) | Hasta 10,000 visitas | No aplica | No hace falta |

Peor caso revisado: una nota viral → los estáticos de Workers no cobran, así que el tráfico no genera costo.

## Tareas recurrentes

Ninguna.

## Secretos

| Nombre | Dónde vive (archivo o panel) | Entra en el respaldo cifrado | Quién lo rota |
|---|---|---|---|
| Ninguno por ahora | — | — | — |

Si el despliegue de la fase 8 usa una acción de GitHub, su token irá en `.env` dentro de `~/personal/calm` y se comprobará con `vps_config_backup.sh --dry-run`.

## Respaldos

| Qué | Cómo | Cada cuánto | Dónde | Última restauración probada |
|---|---|---|---|---|
| Código y assets | git en GitHub (`Santiago-mnd/calm`) | Cada push | GitHub | — |

## Cómo se vuelve atrás

- **Código:** `wrangler rollback` · sin simulacro. El simulacro de la fase 8 incluye una página vieja abierta que pide assets de la versión anterior.
- **Base de datos:** no aplica.
- **Configuración y variables:** no hay.
- **DNS:** sin registros todavía (`dig calm.santiagos.mx`, 11-dic-2026).

Prueba de humo: `scripts/smoke.ts` (escrita el 12-dic-2026; se corre con `node scripts/smoke.ts <url>`; falta correrla contra un despliegue real, en la fase 8) · `/` y `/en/` responden 200 con el texto del acto II, cargan los pósteres y los assets de cada idioma, y el 404 localizado responde como se espera · después de cada despliegue.

## Cómo se apaga

1. No hay tareas programadas que apagar.
2. No hay datos que exportar.
3. Borrar el Worker en el panel de Cloudflare.
4. Quitar el dominio propio `calm.santiagos.mx` del Worker.
5. No hay secretos en el respaldo.

## Decisiones y fecha

| Fecha | Decisión | Alternativa descartada | Por qué |
|---|---|---|---|
| 2026-12-11 | Cloudflare Workers con archivos estáticos | Vercel Hobby | Estáticos gratuitos e ilimitados y DNS ya en Cloudflare (owner, decisión 3) |
| 2026-12-11 | Astro estático, sin adaptador | Render en servidor | Todo se conoce en el build y el HTML sale con su contenido |
| 2026-12-11 | Sin monitor externo | Monitor de disponibilidad | Nadie lo nota en un día (owner, decisión 8) |

## Cuándo se revisa otra vez

- Cuando cualquier recurso empiece a cobrar o pase del 70 % de una cuota.
- Cuando llegue cualquier cobro no previsto.
- Cuando se agregue una pieza (archivos subidos, usuarios, video, IA, tareas).
- Cuando cambie quién lo mantiene.
