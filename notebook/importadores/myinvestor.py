"""MyInvestor.

No tiene API, no esta en SnapTrade y su app no exporta las operaciones: entra por
el libro (ver `libro.py`), que se rellena desde la ficha de cada fondo.

De cada ficha, que es lo que hay que copiar:

    ISIN, nombre            cabecera de la ficha
    fecha                   "Mis ordenes" -> la fecha de la orden. Ojo: el fondo se
                            asigna con el valor liquidativo del dia habil SIGUIENTE
                            (compra del 16/11, VL del 17/11). El importador lo
                            comprueba contra Yahoo y avisa; la fecha buena es la del VL
    participaciones, importe   "Mis ordenes"

Y de la cuenta de efectivo: cada ingreso, cada transferencia y cada intereses. Un
`control` de vez en cuando con el saldo que ensena la app protege de olvidos.
"""

from importadores import libro

BROKER = 'MYINVESTOR'
leer = libro.leer
