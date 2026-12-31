# 0006 — El precio actual de cada posición sale de Yahoo, no de SnapTrade

**Fecha:** 2026-08-22 · **Estado:** vigente

## Contexto

El autor detectó que los retornos por posición no cuadraban: la app daba +48,20%
en GDX.MI cuando su DEGIRO decía ~100%. El valor del gráfico, en cambio, sí
parecía correcto.

Lo era. La app tenía **dos fuentes de precio y no coincidían**:

- `positions[].price` venía del endpoint de posiciones de **SnapTrade**.
- El spark, la serie diaria del gráfico y el TWR venían de **Yahoo**
  (`price_series`).

SnapTrade devolvía precios congelados. Su propia respuesta lo declaraba: el
campo de fecha del snapshot de holdings decía `2026-08-02`, veinte días atrás.
No falla ni avisa — devuelve datos viejos como si fueran de hoy, que es la
misma clase de trampa ya documentada en `CLAUDE.md` para sus errores HTTP.

El efecto medido, con la cartera del 22-08-2026:

| | SnapTrade | Yahoo | DEGIRO real |
|---|---|---|---|
| GDX.MI | 1.420 € (+48,20%) | 1.884 € (+94,60%) | 1.940 € |
| NVDA | 1.719 € (+58,10%) | 1.838 € (+68,70%) | 1.836 € |

En total, **1.040 € de cartera sin reflejar**, y una posición (SOFI) que
aparecía en pérdidas cuando ganaba un 12%.

El notebook ya lo estaba avisando. Su bloque «Validación — reconstruido vs
SnapTrade» de la celda 9 imprimía la diferencia en cada ejecución, pero el
stdout del notebook no sale en el log de CI: vive dentro del artefacto.

## Decisión

**El precio de valoración sale de Yahoo**, la misma fuente que ya alimentaba el
gráfico, el TWR y el spark. SnapTrade queda como respaldo.

Para hacerlo posible, la resolución de tickers de Yahoo (`valid_tickers`,
`yf_get_history()`) se movió **antes** del cálculo de KPIs — pasó de la sección
8 a la 2c. Solo dependía de `positions` y `get_cur`, así que el movimiento es
seguro, y además es el orden correcto: primero se resuelven los precios,
después se valora con ellos.

Dos guardas, ambas deliberadas:

- **Solo se usa el precio de Yahoo si cotiza en la misma divisa que la
  posición.** Si no, el importe entraría en `to_eur()` con la divisa
  equivocada — el mismo tipo de fallo silencioso que la regla de no devolver
  nunca 1.0 como cambio de respaldo.
- **Cuando no hay precio válido se cae a SnapTrade y se imprime un AVISO** con
  el ticker y ambas divisas. Nunca en silencio.

## Consecuencias

- Las dos mitades de la app dejan de contradecirse. Tras el cambio, el
  snapshot y la serie del gráfico quedan a **2 céntimos** uno de otro,
  redondeo puro. Antes discrepaban en unos 1.000 €.
- Contra DEGIRO, NVDA queda a un 0,14%. GDX se queda a un 2,9%
  porque la serie llega al día anterior y DEGIRO va en vivo — eso es latencia
  de un día, no un error de fuente.
- SnapTrade sigue siendo la fuente de **unidades, movimientos y cash**. Solo se
  le retira el precio.
- El cambio no cuesta descargas: `yf_get_history()` está memoizado, así que la
  celda de historia reutiliza lo ya bajado.
- Cambiar cómo se valora **obliga a un `mode=full`** después, o el histórico se
  queda calculado con la fórmula vieja.

## Pendiente relacionado

En `pnl_breakdown`, para posiciones **abiertas**, `position_return_pct` ignora
lo realizado y los dividendos (en GDX se pierden 95 € realizados) y
`sell_proceeds_eur` queda a 0 pese a haber ventas. No se ha tocado aquí: es un
cálculo distinto y merece su propia validación contra DEGIRO.
