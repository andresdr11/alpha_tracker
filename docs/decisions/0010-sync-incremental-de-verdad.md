# 0010 · Sync incremental de verdad

**Fecha:** 2026-12-22 · **Estado:** vigente · Amplía la 0002

## Contexto

La 0002 hizo incremental la escritura de `daily_series` y nada más: cada sync volvía a
bajar tres años de precios y a reescribir todas las demás tablas. Medido antes de tocar
nada (30 runs: mediana 75 s, máximo 100 s), el tiempo no estaba donde se suponía:

| Dónde | Segundos |
|---|---|
| Esperar a que GitHub arranque dos máquinas en fila | 10 a 28 |
| Reescribir tablas en Supabase, casi todas idénticas | 10 a 16 |
| Instalar el entorno y compilarlo al importar | 12 |
| SnapTrade, una llamada detrás de otra | 7 |
| Yahoo, histórico entero, un símbolo detrás de otro | 3 a 7 |
| Reconstruir las series y calcular | menos de 2 |

## Decisión

1. **Histórico de Yahoo guardado** (`notebook/historico.py`). Se pide solo la cola de 30
   días. Lo guardado es una copia, nunca una fuente: si un cierre del solape no coincide
   (un split reescribe todo el pasado), cambia la divisa o falta solape, se tira y se baja
   entero. Si Yahoo falla, falla: no se sirve lo guardado como si fuera de hoy.
2. **Solo se escribe lo que cambia** (`scripts/incremental.py`). Se guarda la huella de lo
   escrito por tabla (las velas, por día) y lo idéntico no se toca. Las huellas llevan el
   `id` del sync que las dejó y solo valen si ese es el último de `sync_runs` y acabó bien.
   En cualquier otro caso (sync a mano, a medias, con error) se escribe todo.
3. **En paralelo** las llamadas a SnapTrade, los símbolos de Yahoo y las tablas (un cliente
   de Supabase por hilo: compartir su conexión HTTP/2 falla de forma intermitente).
4. **Una máquina en vez de dos** cuando el sync dice de quién es (el botón de la app). El
   cron sigue preguntando a la base de datos a quién sincronizar.
5. **El entorno de Python cacheado entero**, con su bytecode.

El estado (`.estado/`) vive en la caché de GitHub Actions, sin tabla ni migración. Si se
pierde, ese sync lo hace todo y lo vuelve a dejar.

## Lo que NO es incremental, y por qué

- **Los movimientos del bróker** se piden enteros. Son la verdad de la que sale todo, DEGIRO
  los corrige con días de retraso, y recortarlos ahorraría en torno a 1 segundo.
- **La reconstrucción de las series** (P&L, TWR) se recalcula entera. Tarda menos de 2
  segundos, y encadenarla sobre un resultado anterior haría que un error se arrastrara para
  siempre. Las fórmulas no se han tocado.

## El pasado también cambia (27/12/2026)

`daily_series` escribe solo los últimos 30 días, dando por hecho que lo anterior no se
mueve. El 25/12, el primer sync bueno tras dos días de fallos recalculó el histórico con
otro nivel y lo pegó al viejo: un escalón falso de más de un 5% el 25/11, justo donde
empezaba la cola. El YTD decía +14,80% cuando eran unos 7 u 8. Lo arregló el `mode=full`
del domingo.

Ahora, antes de recortar, se comparan los 10 días anteriores a la cola con lo que da el
motor (`pasado_cambiado`). Si no casan al 0,05%, ese sync reescribe la serie entera y borra
lo que sobre. El margen es el ruido normal de Yahoo.

## Cómo se comprueba

`verificar=true` calcula además todo desde cero y compara punto a punto
(`tools/comparar.py`). El 22/12/2026: 23 series y 3 listas, cero diferencias.

`mode=full` (a mano y cada domingo) ignora todo lo guardado.

## Segunda pasada (22/12/2026): el notebook, sin lo que no aporta

- **Fuera lo que no lee nadie:** cinco gráficos, la matriz de correlaciones, la sección
  `pie`, el `spark` duplicado y `position_contributions` (la tabla sigue en Supabase, sin
  actualizar: la app no la usa). Con ellos se van matplotlib, numpy y curl_cffi.
- **Sin Jupyter:** `tools/correr_notebook.py` ejecuta las celdas en orden en un solo
  proceso. El notebook tiene que ser Python puro, sin `!comandos` ni `%magias`.
- **Yahoo en un módulo** (`notebook/yahoo.py`) y **por delante**: mientras contesta
  SnapTrade se pide lo mismo que la vez anterior (`notebook/estado.py`, que guarda las
  preguntas y nunca las respuestas).
- **Un fichero, una escritura** (`notebook/salida.py`). Se releía y reescribía 12 veces.
- **Los logos se recuerdan** entre syncs; el domingo se resuelven todos otra vez.
- **Las pruebas, al subir código** (`tests.yml`) y no en cada sync.

El notebook anterior y este, ejecutados a la vez en CI: 45.177 valores, idénticos salvo la
hora del bróker y dos índices que se movieron entre medias.
