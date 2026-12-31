# 0012. Impuestos: un cálculo aparte, con las reglas de Tributos y sin prometer de más

27/12/2026. Aceptada.

## Contexto

El autor quiere saber antes del 31 de diciembre qué le toca pagar por la cartera y qué
pérdidas podría compensar. El motor lleva coste medio ponderado por cuenta (validado
contra DEGIRO). Hacienda pide FIFO por valor, juntando brokers. Son dos cifras distintas
y las dos correctas.

## Decisión

**Un módulo aparte, `notebook/impuestos.py`.** No toca ni un número de los que ya se
enseñan. Se comprueba contra el motor en cada sync: lo cobrado menos lo pagado tiene que
dar lo mismo por los dos caminos, valor a valor. Si no, ese sync no publica impuestos (y
el resto sigue: una estimación fiscal no puede dejar la app sin datos).

**La recompra, como la aplica Tributos**, no como la resumen los blogs: V0913-08 (cinco
ejemplos) y V3282-18 (doce operaciones), enteros en `test_impuestos.py`.

**Plazo:** dos meses en mercados del EEE, NYSE y Nasdaq (V0778-25, de 05/05/2025; V0515-16
y V0457-22 decían un año). Un año en el resto y en los fondos sin cotizar, donde los
criterios chocan y se toma el prudente.

**Divisa:** cada orden al cambio de su día, que es lo que pasa cuando DEGIRO cambia en
cada operación. Con saldo en dólares, V0152-26 pide otra cosa: el total coincide, el
reparto entre años no.

**Va en Planning**, no en Performance: es algo que se decide, no un rendimiento. En móvil,
`ImpuestosMovil`; Home avisa en la última recta del año si hay algo que ahorrar.

**Vender dos cosas no ahorra la suma.** Los tramos y el límite de compensación se comparten,
así que el motor calcula cada combinación de las opciones (`opciones`, `si_vendes`,
`ahorro_max`) y la pantalla solo busca la elegida.

## Lo que no sabe, y la interfaz dice

- Otros ingresos del ahorro (cuentas, fondos de fuera de la app).
- Lo que se declaró de verdad en años anteriores: supone que se declaró lo calculado.
- Opciones y traspasos entre fondos. Se avisa si aparecen.
- No recomienda vender. Enseña qué pasaría.

## Descartado

- **Calcularlo en TypeScript** con los precios en vivo: decisión 0001. Las cifras son las
  del último sync.
- **Repartir a prorrata** la pérdida bloqueada: Tributos difiere las últimas compradas.
