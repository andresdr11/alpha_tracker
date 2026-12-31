# 0002 — Sync incremental, con rebuild completo como red de seguridad

**Fecha:** 2026-08-10 · **Estado:** vigente, ampliada por la 0010

## Contexto

Cada sync reescribía los ~8.600 puntos de `daily_series` en Supabase para
cambiar el último día: 18 round-trips, 13 segundos.

## Decisión

`SYNC_MODE=incremental` (por defecto) escribe sólo los últimos 30 días.
`SYNC_MODE=full` reescribe todo y se puede lanzar a mano; además corre solo los
domingos a las 04:30 UTC.

El notebook sigue calculando la serie entera. Lo incremental es sólo la
escritura, no el cálculo — así se evita que el notebook tenga que leer su propio
estado anterior desde Supabase, que sería un cambio de diseño mucho mayor.

30 días cubre de sobra la liquidación T+1 de DEGIRO y los reajustes de FX.

## Consecuencias

- Push de 13s a ~6s, y de 18 round-trips a 1.
- **Cambiar una fórmula obliga a lanzar `mode=full`**, o el pasado se queda
  calculado con la fórmula vieja. Está en el runbook.
- Un día mal calculado persiste hasta el siguiente rebuild. De ahí el cron
  dominical.
