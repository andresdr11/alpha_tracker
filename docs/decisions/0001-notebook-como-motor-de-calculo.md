# 0001 — El notebook es el motor de cálculo

**Fecha:** 2026-07 · **Estado:** vigente, reafirmada 2026-08-18

## Contexto

El tracker nació como `analytics.ipynb` + un `portfolio.html` generado a mano.
Al convertirlo en una app real había que decidir dónde vivían los cálculos
financieros: reescribirlos en TypeScript/SQL, o mantener el notebook.

Las fórmulas (P&L realizado y no realizado, TWR, FX histórico diario,
atribución de retorno, yield on cost) costaron mucho cuadrar contra los números
reales de DEGIRO, con varias iteraciones sobre qué cuenta como aportación, cómo
tratar las retiradas SEPA o qué fecha usar para el tipo de cambio.

## Decisión

El notebook sigue siendo el motor. CI lo ejecuta tal cual con `nbconvert`.
`push_to_supabase.py` es un adaptador puro JSON→Supabase sin lógica financiera.
Supabase almacena; el frontend lee y pinta.

## Consecuencias

- Lo que corre en producción es exactamente lo que se validó a mano.
- El pipeline necesita Python y tarda ~51s. Aceptable: corre en segundo plano.
- Añadir una métrica nueva implica tocar el notebook, no la app.
- Si algún día se quiere un refresh instantáneo en el móvil, hay que decidir
  explícitamente qué cálculo mínimo sale del notebook. No hacerlo por inercia.
