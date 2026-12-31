@AGENTS.md

# Alpha Tracker

Tracker de cartera personal y autoalojado. Broker → SnapTrade (o fichero) →
notebook → Supabase → Next.js en Vercel.

Orientación en `README.md`. Cómo fluyen los datos y por qué, en
`docs/architecture.md`. Operación en `docs/runbook.md`. Instalación en
`docs/self-hosting.md`. Color, tipografía y movimiento en `docs/design-system.md`.
Decisiones cerradas, en `docs/decisions/`. Este fichero es lo que lee un agente de
IA al abrir el proyecto: las reglas y las trampas, no el detalle.

## Mapa

| Qué | Dónde |
|---|---|
| Motor de cálculo | `notebook/motor.py` (fórmulas), `notebook/analytics.ipynb` (orquesta) |
| Sector, tipo y país de cada posición | `notebook/sectores.py` (los 11 sectores del treemap de Finviz), `notebook/paises.py` |
| Impuestos (IRPF: FIFO, recompra) | `notebook/impuestos.py` y su prueba; `docs/decisions/0012` |
| Avisos en el móvil | `src/lib/avisos*.ts`, `public/sw.js`, `src/app/api/avisos/`; `docs/decisions/0011` |
| Brokers por fichero | `notebook/importadores/`, `tools/importar.py` |
| Capacidades de cada broker | `notebook/brokers.py` (`BROKER_CAPS`) |
| Adaptador a Supabase | `scripts/push_to_supabase.py` |
| Frontend | `src/lib/`, `src/components/`, `src/app/` |
| Tablas | `supabase/migrations/`; `supabase/setup.sql` es todas juntas para instalar de cero: lo genera `tools/sql_unico.py`, no se edita. Una tabla nueva lleva RLS y sus `grant` |
| Símbolo de Yahoo de cada instrumento | `notebook/simbolos.py` |
| Formato de cifras | `src/lib/calc.ts` |

## La regla que manda sobre todo

**El notebook es el motor de cálculo, no un descargador.** P&L, TWR, FX
histórico, atribución y yield-on-cost viven ahí. Supabase almacena, no calcula;
el frontend lee y pinta. `scripts/push_to_supabase.py` es un adaptador PURO
JSON→Supabase: si te ves metiendo una fórmula financiera ahí, va en el sitio
equivocado.

**Las fórmulas viven en `notebook/motor.py`, no sueltas en las celdas**, cada una
con su prueba en `notebook/test_motor.py` (sin red ni kernel). Antes la misma
fórmula acababa escrita varias veces y un fallo en el divisor del TWR hubo que
arreglarlo cuatro veces. No reescribir esas fórmulas en TypeScript o SQL sin una
decisión explícita: `docs/decisions/0001-notebook-como-motor-de-calculo.md`.

## Al tocar el notebook

- **Hay UNA sola copia**, en `notebook/`. No crear otra "por comodidad".
- Cada celda publica con `SALIDA.publicar()` y la última deja `PORTFOLIO_JSON`
  (`PORTFOLIO_JSON_PATH`). Sin rutas absolutas. A Yahoo se le pide por `YF.pedir()`
  (`notebook/yahoo.py`), que ya reintenta.
- **El notebook es Python puro**: lo ejecuta `tools/correr_notebook.py`, sin Jupyter.
  Nada de `!comando` ni `%magia`.
- **Cambiar una fórmula obliga a lanzar `mode=full`** después, o el histórico se
  queda calculado con la vieja.
- Valida con un diff numérico contra el artefacto del run anterior
  (`docs/runbook.md`).
- Yahoo no es determinista: dos runs idénticos separados minutos pueden diferir
  unos euros. Mide contra eso antes de gritar regresión.
- **El notebook no puede depender de la zona horaria de la máquina.** El día de
  una barra sale de la zona del MERCADO (`notebook/fechas.py`). Se comprueba
  corriéndolo con `TZ=UTC0` y con la hora local: los JSON han de ser idénticos.

## Al tocar el frontend

**Lee `docs/design-system.md` antes de escribir CSS o un componente.** Son reglas
concretas, no orientación genérica.

- Las cifras NO se calculan en el frontend: se leen. Valor, tabla, donut y gráfico
  salen de una sola llamada a `revalue()` sobre un solo payload, y las cifras de
  cabecera de `cifrasVivas()`. Si añades un tercer sitio que muestre el valor de la
  cartera, léelo; no lo calcules. Así KPI y gráfico dicen lo mismo al céntimo.
- Formato siempre con `src/lib/calc.ts`. **Nunca más de dos decimales.**
- No reintroducir Chart.js: `ScrubChart.tsx` dibuja SVG a mano.
- `--pos` / `--neg` solo para rendimiento; la composición nunca en verde o rojo.
- Toda `key` de React que dependa de la cartera lleva prefijo (`kpi-${id}`,
  `tabla-${id}`): dos hermanos con la misma `key` apilan la pantalla.
  `src/lib/claves.test.mjs` lo comprueba.
- Un componente con efectos no se monta dos veces aunque una copia esté oculta con
  CSS (`SyncButton` sincroniza al abrir: dos copias son dos syncs).
- Nada solo en hover, áreas táctiles de 44px, `prefers-reduced-motion` también en JS.
- Sin dependencias nuevas sin discutirlo.

## Gotchas que ya han roto esto

- **SnapTrade no lanza excepción en errores HTTP**: devuelve el cuerpo del error
  como si fuera data (un 429 llegó como dict y tumbó tres syncs). Toda llamada va
  por `st_call()`, que reintenta respetando el "available in N seconds".
- **SnapTrade devuelve precios viejos sin avisar.** El precio de valoración sale
  de Yahoo (`docs/decisions/0006`); de SnapTrade solo salen unidades, movimientos
  y cash.
- **La conexión con el broker se cae sin avisar** y SnapTrade sigue sirviendo el
  último caché como si fuera de hoy. El notebook aborta si la conexión figura
  `disabled` o los holdings pasan de 36 h. Reconectar: `tools/reconnect.py`.
- **DEGIRO cambia los tipos de actividad sin avisar** (las retiradas pasaron de
  `WITHDRAWAL` a `CASH_TRANSACTION`). No filtrar solo por tipo: lo protege la
  comprobación `capital = valor - P&L`, que falla el run si no cuadra al 1%.
- **El nombre del instrumento también llega roto** (un ticker con descripción
  `"23"`). Toda descripción pasa por `_is_real_name()`.
- **IBKR entra por otra puerta**: sus trades llegan en `orders`, no en
  `activities`, y el historial solo aparece si la Flex Query tiene activada la
  sección **Statement of Funds**. El token del Flex Web Service caduca a las 6 h
  por defecto y SnapTrade desactiva la conexión sola ~23 h después: ponlo a un año.
- **DEGIRO e IBKR entregan los movimientos con 1–2 días de retraso** mientras el
  efectivo llega al momento. Un ingreso reciente hace saltar la guardia del 1%
  hasta que SnapTrade alcance; la app lo explica con un aviso («movimientos
  pendientes»).
- **Yahoo falla de forma transitoria**: `yf_get_history()` reintenta 429/5xx y
  está memoizado. No quitar la caché.
- **Nunca devolver 1.0 como tipo de cambio de fallback**: valoraba posiciones en
  dólares a paridad y corrompía el P&L en silencio. Lanza excepción.
- **Un día sin hora no tiene zona horaria, tampoco en la web**: las ventanas de
  fechas son UTC de punta a punta.
- **Supabase free se pausa** tras ~1 semana sin actividad. El cron lo mantiene vivo.
- **`cash_flow_series` trae fechas duplicadas**: dedup quedándose con el último
  valor del día (la PK es user_id+series+date).

## Sync incremental

`docs/decisions/0010`. El histórico de Yahoo se guarda entre runs (caché de Actions,
`.estado/`; perderlo no rompe nada) y en Supabase se escribe solo lo que cambia
(`scripts/incremental.py`). No se afloja:

- **Ante la duda, entero.** Un cierre del solape que no coincide, un split, otro sync
  por medio: se tira lo guardado. Nunca servir lo guardado si Yahoo falla.
- **Si algo nuevo escribe en las tablas del sync por otro camino**, las huellas dejan de
  ser verdad: tiene que apuntar su fila en `sync_runs`.
- **Los movimientos y la reconstrucción no son incrementales a propósito**, y la cola
  de una serie solo se escribe si el pasado casa: las series son acumulados, y pegar una
  cola nueva a un pasado viejo inventa un escalón de rentabilidad.
- Mide en el log (tiempos por celda, llamada y tabla) antes de optimizar.

## Un solo valor de cartera

**El KPI y el gráfico dicen el mismo número al céntimo.** Fallaba siempre por lo
mismo: dos sitios calculando lo mismo por caminos distintos (redondeo, unidades
reportadas contra reconstruidas, saldo real contra reconstruido). Por eso **para
el día de hoy no se reconstruye nada**: el último punto de la serie se ancla a la
cifra autoritativa del broker. Y como anclar puede tapar una reconstrucción que se
desvíe de verdad, por encima del **1%** el run falla en vez de anclar.

## De quién son los datos

- El sync no supone que el usuario eres tú: recibe `SYNC_USER_ID` y busca su
  credencial en `broker_connections`.
- **Nunca caer de vuelta al entorno** si falta la credencial en la tabla: bajaría la
  cartera de quien tuviera las variables y la escribiría bajo el id de otro.
- **`broker_connections` no la lee el navegador**: RLS activa y sin ninguna
  política, solo entra `service_role` desde el servidor.
- `SNAPTRADE_CLIENT_ID` y `CONSUMER_KEY` son las credenciales de la APLICACIÓN,
  no de una persona.
- Nunca ejecutes el pipeline con el `SYNC_USER_ID` de otra persona: sobrescribes su
  cartera.

El efectivo llega antes que los movimientos: si solo falta efectivo se apunta un
movimiento provisional (`motor.movimiento_provisional`, `docs/decisions/0014`); si
falta una compra o una venta, el sync se sigue parando. No aflojar esas condiciones.

## Precios en vivo

`/api/quotes` + `useLiveQuotes` revaloran la cartera mientras hay mercado abierto.
**No es un segundo motor**: solo trae `unidades x precio` y el tipo de cambio;
P&L, TWR y atribución siguen viniendo del notebook.

- **Un solo reloj.** Total, tabla, donut y gráfico salen de una única `revalue()`.
- **Todo o nada.** Si falta el precio o el cambio de UNA posición, no se revalora
  nada: media cartera a precio de ahora y media al del último sync no es ningún total.
- **Cerrado es cerrado.** El horario sale de `currentTradingPeriod` de Yahoo, no de
  horas escritas a mano. Excepción: pre-market y after-hours (`extendida()`,
  `extDeCotizacion()` en `market.ts`). Yahoo aún no publica la sesión nocturna
  (23/5) que Nasdaq y NYSE Arca abrieron en diciembre de 2026; si lo hiciera, las
  ventanas saldrían solas de `currentTradingPeriod`.
- **El cambio del día sale del `prevClose` del mismo tick**, se calcula una vez en
  `Dashboard` (`dayChange`) y se pasa al KPI y al gráfico.
- "Today" cuenta solo lo que ha operado en la sesión de referencia; un festivo se
  dice (`bolsasCerradasHoy()`), sin calendario a mano.
- El precio al segundo sale del streamer de Yahoo (`useStream`, `aplicarTicks()`),
  encima del payload del sondeo. Es una API no documentada: **el sondeo es la red
  de seguridad, no se quita.**

## Avisos en el móvil

Web push (iOS 16.4+, app en la pantalla de inicio). Un reloj en la base de datos
(`pg_cron`) llama cada 10 min a `/api/avisos/vigilar`. No se afloja:

- **El aviso dice la cifra de la app** (`revalue()` / `cambioDelDia()`); `avisos.ts`
  decide y redacta, no calcula.
- **Un aviso no se corrige**: sin todos los precios de ahora, o con posiciones de más de
  36 h, no se manda. La clave única de `avisos` impide repetir.
- **Sin euros en la pantalla bloqueada** mientras no se pidan.
- Las cuatro tablas, sin políticas RLS (solo `service_role`). No cambiar las claves
  `vapid_*` de `avisos_config`: dejaría sin avisos a todos los móviles.

## Impuestos

Una ESTIMACIÓN, y la pantalla tiene que decirlo. No se afloja:

- **El coste fiscal no es el de la app**: FIFO por ISIN juntando brokers, contra coste
  medio por cuenta. Una venta puede ganar en Performance y perder aquí. No unificar.
- Los ejemplos de Tributos de `test_impuestos.py` no se retocan para que pase algo.
- El frontend lee `tax_years.data`; no resta ni aplica tramos.
- Nunca «vende»: enseña qué pasaría y hasta cuándo no recomprar.

## Brokers por fichero

MyInvestor no está en SnapTrade ni tiene API. Entra por un *libro*
(`notebook/importadores/libro.py`) o por el formulario *Add transaction*, con
líneas `control` que verifican el saldo contra la app. `tools/importar.py` traduce
el extracto a los MISMOS registros que `load_account()`: el motor no distingue una
cuenta de otra. Procedimiento en `docs/anadir-un-broker.md`. Los extractos reales
viven en `extractos/`, que Git ignora.
