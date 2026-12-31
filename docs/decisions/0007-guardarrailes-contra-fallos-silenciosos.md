# 0007 — Guardarraíles: el sync falla en vez de publicar números falsos

**Fecha:** 2026-08-22 · **Estado:** vigente

## Contexto

En una sola tarde aparecieron tres fallos distintos con la misma forma: **nada
se rompía, y los números salían mal.**

1. SnapTrade servía precios de dos semanas atrás (decisión 0006).
2. **La conexión con DEGIRO llevaba caída desde el 02/08/2026 19:39.** En los
   veinte días siguientes se ejecutaron 59 syncs y **58 se marcaron `success`**.
   SnapTrade devolvía su último snapshot cacheado sin dar error.
3. **DEGIRO cambió el formato de las retiradas en enero de 2026**: pasaron de
   llegar como `WITHDRAWAL` a llegar como `CASH_TRANSACTION` con descripción
   «Retirada SEPA inmediata». El filtro solo miraba el tipo, así que 27
   retiradas por −3.250 € dejaron de contarse y el capital aportado quedó
   inflado esa cantidad durante siete meses.

Los tres se detectaron mirando los datos a mano, no por un aviso. El proyecto ya
tenía la regla escrita para el FX —*nunca devolver 1.0 como cambio de respaldo:
mejor un sync fallido que números falsos*— pero no se aplicaba en más sitios.

## Decisión

Se extiende esa regla con dos guardarraíles que **abortan el run**.

**1. Estado de la conexión** (celda 1b, nada más cargar los datos)

Consulta `get_brokerage_connections` y falla si la conexión figura `disabled`.
Además comprueba la antigüedad de los holdings y falla por encima de
`MAX_HOLDINGS_AGE_H = 36` — el cron corre cada 6 horas, así que 36 ya es
anómalo, pero deja margen para un fin de semana con incidencias.

**2. Identidad contable** (celda 13, tras calcular la atribución)

```
capital aportado = valor de la cartera − P&L acumulado
```

Es aritmética, no una estimación. Si no cuadra dentro del 1% (mínimo 150 €),
algún movimiento de dinero no se está clasificando: el run falla **e imprime
los `CASH_TRANSACTION` que no se están tratando como movimiento de capital,
ordenados por importe**, que es exactamente la lista donde estaba la pista.

Esa comprobación es lo que hace robusta la corrección del capital: si DEGIRO
vuelve a renombrar algo, salta sola en vez de esperar a que alguien lo note.

## Consecuencias

- Un sync sobre una conexión muerta ahora falla en voz alta. Los 58 «success»
  del hueco de agosto habrían sido 58 fallos visibles el mismo día 2.
- El capital neto baja un 24%, y ahora cuadra con valor−P&L dentro de un 0,2%
  (redondeo y comisiones).
- El retorno sobre capital sube de 28,10% a 36,97%, porque el denominador
  estaba inflado. El **TWR no cambia**: usa variación de P&L sobre valor, no
  el capital aportado.
- Coste: dos llamadas más a la API y un cálculo trivial.
- Riesgo asumido: un guardarraíl demasiado estricto puede tumbar un sync por un
  caso legítimo. Por eso la tolerancia es del 1% y el límite de antigüedad de
  36h y no de 6. Si saltan en falso, se ajustan los umbrales — no se quitan.

## Pendiente relacionado

`cash_eur` solo suma balances en **euros**. Hoy no se pierde nada porque solo
hay un balance y es en euros, pero hay dividendos y compras en dólares: el día
que aparezca un saldo en USD desaparecerá del total sin avisar. Mismo patrón,
sin resolver.
