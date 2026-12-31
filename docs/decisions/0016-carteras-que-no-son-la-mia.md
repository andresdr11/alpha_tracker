# 0016. Carteras que no son la mía

**Fecha:** 30/12/2026 · **Estado:** aceptada

El motor estaba validado con una cartera y daba por hecho cómo era. Al probarlo con otras
se paraba, o etiquetaba mal. Cinco casos, y lo que se decidió en cada uno.

**1. Una cuenta sin compras.** Vacía o solo con efectivo, el sync caía al dividir por cero.
Ahora sale a cero, o con su efectivo. Los días salen del dólar, que cotiza cada laborable.

**2. Londres cotiza en peniques.** Yahoo lo llama `GBp` y el broker lleva la posición en
libras. El precio se pasa a la moneda mayor **en cuanto llega**: `notebook/yahoo.py` en el
motor y `armarPayload()`, las velas y el histórico en la web (`monedaMayor()`). Más allá de
ahí nadie ve un penique. De paso, cualquier divisa tiene su histórico: antes las que no eran
dólar ni corona usaban el cambio de hoy para todo el pasado.

**3. Efectivo parado en otra divisa.** Solo se sumaban los euros de la cuenta principal. Y
sumarlos no bastaba: cada movimiento entraba en la serie a su cambio y se quedaba congelado,
mientras el saldo real se mueve con el dólar. `motor.caja_diaria()` lo valora cada día a su
cambio, y la diferencia es un **resultado**, con su propia fila en la atribución
(«USD cash»). Así `capital = valor - P&L` cuadra al céntimo.
Solo se hace si los movimientos en esa divisa suman el saldo del broker: si falta alguno no
se sabe cuánto hubo cada día y se deja como estaba. Y por debajo de 5 € no cuenta: es una
compra apuntada un día y su cambio de divisa al siguiente.

**4. Acciones que no están en los diccionarios.** `sectores.py` y `paises.py` siguen
mandando. Lo que falta se le pregunta a Yahoo (`notebook/perfiles.py`), se guarda entre syncs
y, si no contesta, sale «Other» como antes. Nunca para un sync.

**5. Los impuestos son los de España.** `TAX_COUNTRY` distinto de `ES` quita la tarjeta. Sin
poner, se ve: no cambia nada para quien ya la usaba.

Y quien solo importa ficheros ya no necesita claves de SnapTrade: los cambios de divisa salen
de Yahoo.

**Comprobado** con carteras inventadas y la red simulada: en los casos que ya funcionaban, el
JSON del motor es idéntico campo a campo; los cinco de arriba fallaban con el código viejo.
Las paradas siguen parando: una compra sin entregar o un saldo a cero no pasan.

## Ampliación (30/12/2026): instalar de cero

Al preparar el SQL único salieron más casos que paraban a cualquiera que no fuera el autor:

- **Permisos de la API.** Desde mayo de 2026 un proyecto nuevo de Supabase no abre las tablas
  nuevas: `0020_permisos.sql` da los mínimos a cada rol.
- **Claves nuevas** (`sb_secret_`): no valen en `Authorization`. Un solo sitio arma las
  cabeceras, `notebook/supabase_rest.py`.
- **Carteras anteriores a abril de 2023.** El histórico empezaba en un día fijo y los
  movimientos se pedían desde 2020: ahora empieza una semana antes del primer movimiento
  (`fechas.inicio_historico`). Con una cartera más reciente, el día es el de siempre.
- **Bolsas.** Solo se conocían seis. `notebook/simbolos.py` lleva las demás (Xetra, Bruselas,
  Lisboa, Suiza, nórdicas...) y una prueba de que lo que ya resolvía no cambia.
- **La primera pantalla** volvía a pedir conectar el broker mientras corría el primer sync.

Lo que sigue parando, a propósito: una empresa que ya no cotiza y de la que Yahoo no da
precios. Pintarla a cero o a un precio inventado es una decisión aparte.
