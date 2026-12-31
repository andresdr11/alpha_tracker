# 0004 — Un solo repositorio para todo el proyecto

**Fecha:** 2026-08-18 · **Estado:** vigente

## Contexto

El proyecto vivía repartido en cuatro carpetas: la app en `alpha-tracker`, el
notebook "fuente de la verdad" y las credenciales en `Reading Snaptrade API`
(que ni siquiera era un repo de git), el dashboard antiguo en
`Portfolio Tracker MVP2`, y un primer intento en `Portfolio Tracker MVP`.

El notebook existía **dos veces** y había que parchear ambas copias a mano. Ya
se perdió un cambio así (el passthrough de `activity_id`), y al consolidar se
comprobó que las dos copias habían vuelto a divergir.

Además, el contexto del proyecto vivía en ficheros de memoria atados a la
carpeta antigua, así que no se cargaba al trabajar sobre el código real.

## Decisión

`alpha-tracker` es el proyecto. Todo lo vivo entra: el notebook (copia única en
`notebook/`), las utilidades en `tools/`, las credenciales en un único
`.env.local`, y la documentación en `docs/`. Lo retirado se mueve a
una carpeta de archivo fuera del repositorio, no se borra.

Se elimina `patch_paths.py`: el notebook lee `PORTFOLIO_JSON_PATH` por sí mismo,
así que ya no hace falta reescribirlo antes de ejecutarlo.

## Consecuencias

- Una sola copia del notebook: se acabó el riesgo de parchear la equivocada.
- El notebook queda bajo control de versiones, cosa que antes no estaba.
- El contexto (`CLAUDE.md`, `docs/`) viaja con el código y se carga solo al
  abrir el proyecto.
- Un paso menos en el pipeline.
- `Portfolio Tracker MVP2` sigue siendo el repo del sitio antiguo desplegado en
  Vercel (`portfolio-test-website`). Archivarlo en local no lo despublica; para
  retirarlo de verdad hay que borrar el proyecto en Vercel.
