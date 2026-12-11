# Brief: Calm

Estado: aprobado por el owner · 11-dic-2026 («Va, brief aprobado»)

Lo decidido viene del trabajo del owner con GPT, que compartió en la sesión del 11-dic. No se vuelve a discutir. Lo que agregué yo va marcado como **Consecuencia** (sale de lo ya decidido) o como **Propuesta** (espera el sí del owner).

## Qué es

Una experiencia web inmersiva y abstracta que transmite calma. Se inspira en un día nublado, la tierra mojada, la niebla y el silencio después de la lluvia. Son tres actos conectados por un scroll continuo, con reacciones sutiles al movimiento del cursor y sin necesidad de hacer clic.

## Principio creativo

> Calm no debe impresionar por la cantidad de cosas que suceden, sino por la precisión con la que sucede cada una.

La accesibilidad no es una adaptación posterior: forma parte del lenguaje artístico del proyecto.

## Para quién

Principalmente diseñadores, desarrolladores y posibles clientes. Es una pieza de portafolio de autor que aspira al nivel creativo de Awwwards, aunque ganar un premio no es el objetivo.

## Qué tiene que sentir o hacer

Quien entra recorre los tres actos con el scroll y siente calma. El efecto se busca en la precisión de cada cosa que pasa, no en la cantidad.

## Qué queda fuera

- Backend y autenticación.
- Funciones comerciales.
- Gamificación.
- Narrativa textual.
- Complejidad técnica que no aporte a la experiencia.

## Qué ya existe

- **Concepto y nombre:** los de este brief.
- **Identidad visual, modelos 3D y sonidos:** nada todavía; se desarrollan en sus fases.
- **Dominio:** se propone `calm.santiagos.mx`. Al 11-dic no tiene ningún registro DNS (comprobado con `dig`). El precedente es `toro.santiagos.mx`, publicado en Vercel con un CNAME en Cloudflare.
- **Repo:** no existe; no hay `~/personal/calm`.

## Real o inventado

Es una pieza de autor y abstracta: no usa datos ni imita una marca. La firma es `santiagos.mx`.

## Sonido y accesibilidad

Lleva ambiente sonoro y respuesta a las interacciones, de preferencia con sonidos originales o CC0. Arranca en silencio y el sonido se activa por decisión de quien visita.

Cada acto se puede vivir tanto con la vista como con el oído. Además, se navega con teclado, funciona con lectores de pantalla y respeta el movimiento reducido; ninguna modalidad sensorial es indispensable.

## Lo que se desprende de lo decidido

- **Consecuencia: hay texto mínimo, aunque no hay narrativa.** Para que un lector de pantalla pueda recorrer los actos, cada uno lleva una descripción breve, además del título, la etiqueta del control de sonido y la meta de la página. Ese texto va escrito en el HTML, como pide la regla de sitios legibles sin JavaScript, y lo redacta Sol con la skill `writing`.
- **Consecuencia: el único gesto explícito es activar el sonido, y es opcional.** Los navegadores no dejan sonar nada antes de un gesto de la persona, así que esto encaja con «sin necesidad de hacer clic».
- **Consecuencia: cada reacción al cursor tiene un equivalente.** El teclado, el tacto y el movimiento reducido necesitan su propia versión de esa respuesta. Cuál será cada una se define en los diagramas (fase 2).
## Teléfono

Entra desde la primera versión, no como una adaptación del escritorio sino como una experiencia sensorial equivalente. El scroll sigue siendo el eje principal y el tacto sustituye las interacciones del cursor cuando corresponda. Se prioriza la fluidez sobre la fidelidad gráfica.

## Idioma

Español e inglés, con el español como idioma predeterminado y un selector discreto. Las descripciones accesibles y los textos alternativos también van en los dos idiomas.

## Referencias

Están pendientes y se exploran en la fase 3 con `style-compose` sobre `~/personal/style-refs`. Ya hay una dirección y unos vetos:

- **Se busca:** lo orgánico, mineral, atmosférico y contemplativo.
- **Vetado:** la estética futurista, los neones y el espectáculo gratuito de partículas.

## Ritmo

Se avanza por fases y la calidad va antes que la velocidad. Primero se valida una sección, y solo después se construyen las demás.

## Abierto para su fase

- **Stack:** fase 4, con `project-setup` y `system-design`.
- **Referencias específicas:** fase 3.
- **Producción sonora:** fases 2 y 4. Qué suena y cuándo se dibuja en los diagramas; quién lo produce y con qué herramientas, en el plan.
