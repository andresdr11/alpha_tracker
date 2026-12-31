# 0005 — El lenguaje de interacción se hereda de Orion, sin Chart.js

**Fecha:** 2026-08-22 · **Estado:** vigente

## Contexto

El dashboard anterior (`Orion`, archivado fuera de este repositorio)
se retiró porque era un `portfolio.html` de 450 KB que había que desplegar a
mano y servía la cartera entera sin autenticación. Todo eso está resuelto en
Alpha Tracker.

Lo que no se migró fue el diseño de interacción, y se nota: Orion tenía 16
`@keyframes`, 117 transiciones y 37 puntos de interacción conectados entre sí.
La app actual tiene 0 `@keyframes` y 2 handlers. La diferencia no es estética
—es que un dato que cambia no se ve cambiar.

Orion montaba eso sobre **siete plugins propios de Chart.js**. La tentación
obvia al portarlo es reinstalar Chart.js y copiar los plugins.

## Decisión

**El lenguaje de interacción de Orion se porta; su implementación no.**

Las reglas extraídas viven en `docs/design-system.md`.

**No se reintroduce Chart.js.** `ScrubChart.tsx` dibuja SVG a mano y se queda
así. Casi todos los efectos del gráfico son más baratos en SVG que en canvas:
el barrido de la línea es `stroke-dashoffset` en vez de un `ctx.clip()`
animado; la atenuación del donut es una transición CSS de `opacity` en vez de
un bucle de interpolación de color escrito a mano.

Tres cosas del original se descartan explícitamente:

- Los 57 `—` como estado de carga. Con Server Components los datos llegan
  montados; donde haya que esperar, un esqueleto con la forma del contenido.
- Las 19 media queries por componente. Tailwind ya define sus breakpoints.
- La accesibilidad. Orion tenía 0 `tabindex` y 2 `:focus-visible`; portar los
  puntos de interacción sin arreglarlo es portar un dashboard inutilizable con
  teclado.

## Consecuencias

- Hay una fuente única de verdad para color, tipografía, curvas y formato de
  cifras, y no se reabre en cada componente.
- Añadir una cuarta curva de easing o un quinto color de acento es una decisión
  consciente, no un descuido.
- El coste: los efectos del gráfico hay que reescribirlos, no copiarlos. A
  cambio, no entra una dependencia de 200 KB ni un canvas que no responde al
  tema.
- El archivo del dashboard anterior no se toca. Es la referencia: si un valor
  concreto no está en `design-system.md`, estaba en su `portfolio.html`.
