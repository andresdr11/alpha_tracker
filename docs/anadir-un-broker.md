# Cómo añadir un broker por fichero

Para brokers sin conexión automática: se lee su extracto y se producen los
mismos registros que da SnapTrade. El motor (`motor.py`, las celdas de cálculo)
no se entera de la diferencia y **no hay que tocarlo**.

```
extracto ─► importadores/<broker>.py ─► tools/importar.py ─► Supabase
                                                                │
                              notebook (celda 5) ◄──────────────┘
                                    │
                         motor de siempre ─► app
```

## Antes de empezar

- Pon en `.env.local` **tu propio `SYNC_USER_ID`**. Si usas el de otra persona y
  lanzas `scripts/push_to_supabase.py`, sobrescribes su cartera.
- Los extractos reales van en `extractos/`, que Git ignora. Nunca en otro sitio
  del repo.
- Trabaja en una rama y abre un PR. Cada push a `main` despliega en producción.
- No toques `analytics.ipynb` ni `motor.py` para añadir un broker. Si crees que
  hace falta, háblalo antes.

## Los pasos

1. Consigue un extracto real, con el **historial completo** desde que se abrió
   la cuenta. Si faltan las primeras compras, las posiciones salen mal.
2. Copia `notebook/importadores/plantilla.py` a
   `notebook/importadores/<broker>.py`. La plantilla lee un formato **ficticio**:
   sustituye `leer()` por lo que de verdad tenga el extracto.
3. Regístralo en `notebook/importadores/__init__.py`.
4. Añade su fila a `BROKER_CAPS` en `notebook/brokers.py`, con `freshness: 'file'`.
   Lo que no sepas, `None`: significa "sin verificar", no "no lo tiene".
5. Guarda un extracto **anonimizado** en `notebook/fixtures/` y escribe sus
   pruebas en `notebook/test_importadores.py` o en un `test_<broker>.py`.
6. Pruébalo en local, sin tocar la base de datos:
   ```
   python -m unittest discover -s notebook -p "test_*.py"
   python tools/importar.py <BROKER> extractos/fichero.csv --cuenta "Nombre" --salida extractos/importados.json
   ```
7. **Compara lo que imprime con la app del broker**: unidades de cada posición y
   caja. Si no cuadra, falta historial o hay una fila mal leída.
8. Corre el notebook entero con esas cuentas, sin escribir en Supabase:
   `IMPORTADOS_JSON=extractos/importados.json` y `PORTFOLIO_JSON_PATH` a un
   fichero temporal.
9. Cuando todo cuadre, impórtalo de verdad:
   ```
   python tools/importar.py <BROKER> extractos/fichero.csv --cuenta "Nombre" --usuario <uuid>
   ```

## MyInvestor: el libro

MyInvestor no tiene API, no esta en SnapTrade y su app no exporta las
operaciones. Entra por **un libro** (`importadores/libro.py`): un CSV con una
linea por movimiento, copiado de la app. El efectivo de la cuenta va dentro, para
que MyInvestor se comporte como DEGIRO: una cuenta con sus posiciones y su caja.

```
fecha;operacion;isin;ticker;nombre;unidades;importe;moneda;precio;comision;nota
17/11/2026;ingreso;;;Aportacion;;2.000,00;EUR;;;
17/11/2026;compra;ES0165265002;MYNQ100;MyInvestor Nasdaq 100;18,4567;1.500,00;EUR;;;
22/11/2026;control;;;;;500,00;EUR;;;saldo que ensena la app
```

- `importe` va **siempre en positivo**; el tipo pone el signo.
- Numeros a la espanola (`2.500,00`). Un `2500.00` se rechaza: se leeria como 250.000.
- Operaciones: ingreso, retirada, compra, venta, dividendo, interes, comision,
  impuesto y control. Un traspaso entre fondos todavia no esta soportado.
- **`control` es el saldo que ensena la app.** Si la suma de los movimientos no lo
  da, el fichero se rechaza diciendo cuanto falta y si es una entrada o una
  salida. Es la unica defensa contra un movimiento olvidado, porque aqui no hay un
  broker que diga cuanto dinero hay.

**De la ficha de cada fondo** (la app, pantalla del fondo -> "Mis ordenes"): ISIN y
nombre de la cabecera, y fecha, participaciones e importe de la orden.

**La fecha buena es la del valor liquidativo, no la de la orden.** Un fondo se
asigna con el valor del dia habil siguiente (orden del lunes 16, valor del martes
17). Con la fecha de la orden el tracker valora las participaciones a otro precio
ese dia y enseña una ganancia que no ha existido. `tools/importar.py` compara el
precio pagado con los valores liquidativos de Yahoo y avisa con la fecha que
cuadra. Solo mira fondos: en una accion el precio ejecutado no es el cierre.

**El efectivo no esta verificado por nadie** salvo por los `control`. Los intereses
de una cuenta remunerada no salen en las notificaciones: cuando aparezca una
diferencia con la app, se apunta como `interes`. Ojo: el motor todavia no cuenta
el interes como rentabilidad (entra en la caja pero no en el P&L).

### Añadir movimientos después: la cola

Tras la importación inicial del libro, **el libro de verdad es Supabase** y los
movimientos nuevos entran por la cola (`import_queue`, migración 0017), no
editando `extractos/myinvestor.csv`. Dos entradas, un mismo camino:

- **Desde el móvil**: botón *Add transaction* a la derecha de las pestañas de
  cuenta, solo visible dentro de MyInvestor. Recoge tipo, fecha, fondo,
  participaciones, importe y el saldo de la app. Dispara un sync.
- **Desde Claude Code**: se le pasa una captura y escribe la entrada con
  `python tools/aplicar_cola.py --usuario <uuid> --cuenta <account_id> --entrada '{...}'`.

El sync corre `tools/aplicar_cola.py` antes del notebook. La validación vive en
`notebook/importadores/cola.py` (no en la web): traduce con `libro.leer`, exige
precio en Yahoo para un fondo nuevo, comprueba la fecha contra el valor
liquidativo, impide caja negativa y, si se da el saldo de la app, que la caja
cuadre. **Una entrada se aplica o se rechaza entera**; el rechazo no falla el run
y la web enseña el motivo. Su id es `web:<id de la cola>`, así que reintentar no
duplica.

Consecuencia: `extractos/myinvestor.csv` deja de ser el libro completo. Sus
`control` siguen valiendo (comparan solo hasta su fecha), pero un `control` nuevo
ahí fallaría. No re-importar el CSV para añadir lo que ya entró por la cola.

Límites de la cola: no hay editar ni borrar desde la web (se corrige con Claude
Code sobre `imported_activities`); una fecha futura se rechaza; un movimiento
nuevo exige que la cuenta ya exista en `imported_accounts`.

### Límite conocido: el precio de un fondo llega con días de retraso

Yahoo publica el valor liquidativo de los fondos de MyInvestor con 2-3 días
hábiles de retraso (el 23/11/2026 su último dato de MYNQ100 era el del 18/11). La
serie repite ese valor hasta que llega uno nuevo, así que el valor de la cartera
y «Today» de esta cuenta enseñan el último precio conocido, no el de hoy. «Today»
puede coincidir con «Total profit» si la compra fue justo el día anterior al
último valor. No es un fallo de cálculo; es el dato. Una compra reciente entra
con un aviso («Yahoo solo llega al …») porque su fecha aún no se puede comprobar.

## El contrato de `leer()`

Recibe los bytes del fichero, devuelve una lista de `base.movimiento(...)`. Sin
red, sin base de datos, sin convertir divisas y sin calcular costes.

| Campo | Qué es |
|---|---|
| `tipo` | Uno de `brokers.KNOWN_TYPES`. Tradúcelo con un diccionario explícito |
| `fecha` | Fecha de operación, ISO (`2024-01-15`) |
| `importe` | Movimiento real de caja, **con signo y con la comisión ya dentro** |
| `moneda` | La del precio y el importe. Nada de conversiones |
| `instrumento` | `base.instrumento(...)`, con ISIN o id del broker |
| `unidades`, `precio` | Obligatorios en BUY y SELL. Siempre positivos |
| `comision` | Solo si va dentro de la operación |
| `id_broker` | Si el extracto trae un id estable, úsalo |
| `fila` | El texto original de la fila, para poder auditar |

**Signos de `importe`:** BUY, WITHDRAWAL, FEE y TAX negativos; SELL y
CONTRIBUTION positivos; DIVIDEND e INTEREST con el signo que tengan.

**Comisiones:** si van dentro de la operación, en `comision`. Si van en una fila
aparte, esa fila es un FEE y `comision` se deja vacía. Las dos cosas a la vez la
cuentan dos veces.

## Reglas que no se aflojan

- **Una fila que no se entiende para la importación** (`FilaNoReconocida`).
  Nunca se salta ni va a un cajón de "otros": así se perdieron 3.250 € del
  capital aportado.
- **El ticker no identifica un instrumento.** Hace falta ISIN o id del broker.
- **Vacío no es cero.** Si un dato no viene, `None`.
- **Lee `importe` del campo numérico, nunca del texto.** DEGIRO escribe «@650
  EUR» en ingresos fallidos que en realidad son 0.
- **No inventes columnas ni tipos.** Solo lo que se vea en un extracto real.

## Duplicados

Importar dos veces, o extractos solapados, no duplica: con `id_broker` se usa
ese, y si no, una huella del contenido más un contador para filas idénticas.
Exporta siempre días completos; cortar un día a la mitad puede desajustar el
contador.

## Límites conocidos

- **Caja en divisa extranjera.** La reconstrucción la valora al cambio de cada
  flujo y el saldo al de hoy. Con USD en caja, la guardia del 1% puede saltar, y
  la cuenta principal solo cuenta la caja en EUR (celda 13). Afectará a Revolut
  si guarda dólares. Pendiente de decidir con un extracto delante.
- **Dinero que no aparece en el extracto.** Si las compras se pagan desde otra
  cuenta y no hay ingresos, la caja sale negativa y `tools/importar.py` rechaza
  el fichero. Probable en fondos. Hay que decidir, viendo el extracto, si cada
  compra implica una aportación.
- **Traspasos entre fondos.** No son dinero nuevo: no deben contar como
  aportación. La traducción correcta depende de cómo aparezcan.
- **Historial anterior a abril de 2023.** El histórico empieza en `START_DATE`
  (celda 11). Las operaciones anteriores se aceptan, pero el gráfico no las
  valora antes de esa fecha.
- **Fondos con un día de retraso.** Su valor liquidativo no se publica en tiempo
  real, así que «Today» mezcla fondos de ayer y acciones de hoy.
- **Una cuenta, una fuente.** No se reconcilia una misma cuenta entrando por dos
  caminos.
- **Sin logo.** El CDN de logos no tiene `myinvestor.com`, `myinvestor.es` ni
  `inversis.com`: sus posiciones salen con iniciales, como OHLA.
