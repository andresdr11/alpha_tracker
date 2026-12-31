# 0014. Una retirada que SnapTrade aún no ha entregado no para el sync

27/12/2026. Aceptada.

## Contexto

SnapTrade da el efectivo al instante y los movimientos con días de retraso. Al sacar o
meter dinero en DEGIRO, el efectivo real y el apuntado dejan de cuadrar y la guardia del 1%
paraba el sync entero: ni otros brokers, ni dividendos, ni impuestos. Entre el 20 y el 27 de
diciembre pararon así 19 de 60 syncs, en tres rachas.

La guardia hacía bien en no publicar (saldría una pérdida que no existe), pero parar todo por
un movimiento que se sabe cuál es costaba más que apuntarlo.

## Decisión

Si **solo** falta efectivo, se apunta un ingreso o una retirada provisional y el sync sigue
(`motor.movimiento_provisional`, celda 2b). Exige a la vez que SnapTrade reconozca que su
historial va por detrás de hoy, que los títulos cuadren uno a uno y que haya saldo. Se apunta
antes de la primera cuenta, así que todo ve una sola lista de movimientos.

- **Cuenta como capital**, no como resultado. Sacar dinero no es perderlo.
- **Se quita solo.** Se recalcula en cada sync: al llegar el movimiento real no hay hueco.
- **Se dice.** En Activity sale como "Pending, DEGIRO has not sent the details yet"; su id
  empieza por `provisional:`.
- **Lo demás sigue parando:** una compra o una venta sin entregar, un saldo vacío o a cero, o
  un descuadre con el historial al día.

Además, un movimiento de capital de fin de semana cuenta en el último punto de la serie: el
saldo del broker ya lo trae y, sin eso, el sync paraba hasta el lunes aunque hubiera llegado.

## Lo que se acepta

Es una suposición. Si el hueco fuera una comisión o un dividendo de más de 50 €, el beneficio
saldría desviado en ese importe hasta que llegue el movimiento real.

## Comprobado

El notebook entero con una cartera inventada: sin hueco, el resultado es idéntico al de antes;
con la retirada pendiente, idéntico al que sale cuando ya ha llegado, salvo su texto.
