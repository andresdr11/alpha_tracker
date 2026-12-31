# 0015. El TWR reparte la ganancia del día entre todo el dinero de ese día

29/12/2026. Aceptada.

## Contexto

La rentabilidad diaria era `cambio de P&L / valor de ayer`. El numerador no cuenta la
aportación como ganancia, pero el denominador la olvidaba: si entra dinero y se compra el
mismo día, lo que gana esa compra se dividía entre lo que había antes. Con 1.000 €, 9.000
nuevos y una subida del 2%, salía +20%. Infla los días buenos y hunde los malos, más cuanto
mayor es la aportación frente a la cartera, y al encadenar se queda para siempre.

## Decisión

`rentabilidad = cambio de P&L / (valor de ayer + lo que ha entrado hoy)`. Es la convención
habitual: lo que entra cuenta desde el principio del día y lo que sale, hasta el final. El
flujo no se pide aparte: es lo que cambia el valor y no el P&L.

- Un ingreso que se queda en efectivo cuenta desde ese día, como el resto del efectivo.
- El mínimo de 100 € en las dos puntas sigue igual.
- Días sin aportaciones: idénticos.

Cambia toda la serie, así que obliga a un `mode=full`.
