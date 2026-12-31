"""Lo comun a todo importador por fichero.

Un broker sin conexion automatica (MyInvestor, Revolut) entra por un extracto.
Este modulo convierte lo que lea cada importador en los MISMOS registros que
produce `brokers.load_account()` para SnapTrade, y por eso el motor no se entera
de la diferencia: ni `motor.py` ni las celdas de calculo saben de donde vino el
dato.

Lo que un importador NO debe hacer: convertir a EUR (el cambio historico lo
resuelve el notebook), calcular costes (`motor.coste_base`) ni adivinar. Si una
fila no se entiende, se lanza `FilaNoReconocida` y el fichero entero se rechaza.
La guia completa esta en docs/anadir-un-broker.md.

Convencion de signos de `importe`, la misma que usa la reconstruccion de caja
del notebook, que suma este campo tal cual:

    BUY, WITHDRAWAL, FEE, TAX   negativo o cero (sale dinero)
    SELL, CONTRIBUTION          positivo o cero (entra dinero)
    DIVIDEND, INTEREST          con su signo: un ajuste puede restar

`importe` es el movimiento REAL de caja, con la comision ya dentro. `comision`
se informa ademas para que entre en el P&L. Si un broker cobra la comision en
una fila aparte, esa fila es un FEE y `comision` se deja vacia: las dos cosas a
la vez la contarian dos veces.
"""

from __future__ import annotations

import hashlib
import uuid
from collections import Counter, defaultdict
from datetime import date, datetime

import brokers
import motor

_ESPACIO_CUENTAS = uuid.UUID('5f0c2a44-7a3e-4f7e-9d0b-0b6f6f1f7c11')

_SIGNO = {
    'BUY': -1, 'WITHDRAWAL': -1, 'FEE': -1, 'TAX': -1,
    'SELL': 1, 'CONTRIBUTION': 1,
}


class FilaNoReconocida(ValueError):
    """Una fila que el importador no sabe interpretar. Para la importacion.

    Saltarla seria repetir lo de los 3.250 EUR: un movimiento que no se
    entiende y se tira en silencio (ver KNOWN_TYPES en brokers.py).
    """


def instrumento(*, moneda, isin=None, id_broker=None, ticker=None, nombre=None,
                mic=None, yf_symbol=None):
    """Identidad de un instrumento, con la forma de `symbol` de SnapTrade.

    Exige ISIN o un id propio del broker. El ticker solo no vale: dos
    instrumentos distintos pueden compartirlo, y agruparlos fabrica una
    posicion que no existe.
    """
    if not moneda:
        raise FilaNoReconocida(f'Instrumento sin moneda: {isin or ticker or nombre}')
    if isin:
        isin = isin.strip().upper()
        if len(isin) != 12 or not isin.isalnum():
            raise FilaNoReconocida(f'ISIN con formato invalido: {isin!r}')
        iid = 'isin:' + isin
    elif id_broker:
        iid = 'broker:' + str(id_broker)
    else:
        raise FilaNoReconocida(
            f'Instrumento sin ISIN ni id del broker ({ticker or nombre!r}). '
            'El ticker no identifica un instrumento.')
    simbolo = ticker or isin or str(id_broker)
    return {
        'id': iid,
        'symbol': simbolo,
        'raw_symbol': simbolo,
        'description': nombre or simbolo,
        'currency': {'code': moneda.upper()},
        'exchange': {'mic_code': mic or ''},
        'figi_code': None,
        'isin': isin,
        'yf_symbol': yf_symbol,
    }


def _a_fecha(valor):
    if isinstance(valor, datetime):
        return valor.date().isoformat()
    if isinstance(valor, date):
        return valor.isoformat()
    try:
        return date.fromisoformat(str(valor)[:10]).isoformat()
    except ValueError as e:
        raise FilaNoReconocida(f'Fecha no ISO: {valor!r}') from e


def movimiento(*, tipo, fecha, importe, moneda, descripcion='', instrumento=None,
               unidades=None, precio=None, comision=None, id_broker=None,
               fila=None):
    """Un movimiento validado. `fila` es el texto original, para poder auditar."""
    if tipo not in brokers.KNOWN_TYPES:
        raise FilaNoReconocida(
            f'Tipo {tipo!r} fuera de brokers.KNOWN_TYPES. Fila: {fila!r}')
    if importe is None:
        raise FilaNoReconocida(f'Movimiento sin importe. Fila: {fila!r}')
    if not moneda:
        raise FilaNoReconocida(f'Movimiento sin moneda. Fila: {fila!r}')

    signo = _SIGNO.get(tipo)
    if signo and importe * signo < 0:
        raise FilaNoReconocida(
            f'{tipo} con importe de signo contrario ({importe}). Revisa la '
            f'convencion de signos en base.py. Fila: {fila!r}')

    if tipo in ('BUY', 'SELL'):
        if instrumento is None or not unidades or precio is None:
            raise FilaNoReconocida(
                f'{tipo} necesita instrumento, unidades y precio. Fila: {fila!r}')

    return {
        'id': id_broker,
        'type': tipo,
        'trade_date': _a_fecha(fecha),
        'units': abs(unidades) if unidades is not None else None,
        'price': abs(precio) if precio is not None else None,
        'amount': round(float(importe), 6),
        'currency': {'code': moneda.upper()},
        'description': descripcion or '',
        'symbol': instrumento,
        'option_symbol': None,
        'fee': abs(comision) if comision else None,
        '_fila_original': fila,
    }


def _huella(cuenta_id, m):
    ins = m['symbol']['id'] if m['symbol'] else ''
    partes = [cuenta_id, m['type'], m['trade_date'], f"{m['amount']:.6f}",
              m['currency']['code'], str(m['units']), str(m['price']), ins,
              m['description']]
    return hashlib.sha256('|'.join(partes).encode('utf-8')).hexdigest()[:32]


def asignar_ids(cuenta_id, movimientos):
    """Da a cada movimiento un id estable entre importaciones.

    Con id del broker, ese. Sin el, una huella de su contenido mas un contador
    para las filas identicas: dos compras iguales el mismo dia son legitimas y
    no deben colapsar en una. Asi importar dos veces el mismo extracto, o dos
    extractos que se solapan, no duplica nada.

    Limite conocido: si dos extractos cortan un dia POR LA MITAD de un grupo de
    filas identicas, el contador puede no coincidir. Por eso conviene exportar
    siempre dias completos.
    """
    vistos = Counter()
    salida = []
    for m in movimientos:
        m = dict(m)
        if m['id']:
            m['id'] = f'broker:{m["id"]}'
        else:
            h = _huella(cuenta_id, m)
            m['id'] = f'huella:{h}:{vistos[h]}'
            vistos[h] += 1
        salida.append(m)
    ids = Counter(m['id'] for m in salida)
    repetidos = [i for i, n in ids.items() if n > 1]
    if repetidos:
        raise FilaNoReconocida(f'Ids de broker repetidos en el extracto: {repetidos[:5]}')
    return salida


def id_cuenta(user_id, broker, nombre):
    """Id estable de la cuenta: reimportar no crea una cuenta nueva."""
    return str(uuid.uuid5(_ESPACIO_CUENTAS, f'{user_id}|{broker}|{nombre}'))


def cuenta(*, account_id, broker, nombre, importado_en):
    """La ficha de cuenta, con los campos que da `discover_accounts()`."""
    return {
        'account_id': account_id,
        'broker': broker,
        'name': nombre,
        'institution': nombre,
        'number': None,
        'connection_id': None,
        'disabled': False,
        'disabled_date': None,
        'holdings_synced_at': importado_en,
        'transactions_synced_at': importado_en,
        'caps': brokers.caps_for(broker),
        'fichero': True,
    }


def caja_negativa(construida):
    """Monedas con saldo negativo: {moneda: saldo}.

    Nadie tiene caja negativa de verdad. Si sale, faltan ingresos en el extracto
    (historial incompleto, o compras pagadas desde otra cuenta).
    """
    return {b['currency']['code']: b['cash']
            for b in construida['balances'] if b['cash'] < -0.01}


def construir_cuenta(ficha, movimientos):
    """Las cuatro claves de `load_account()` a partir de los movimientos.

    Un extracto no trae foto de posiciones: se deducen de las operaciones con
    `motor.coste_base`, la formula de siempre. Se le pasa el precio en la moneda
    del instrumento en vez de en euros porque aqui solo interesa el coste medio
    en esa moneda; la valoracion en euros la hace el notebook.
    """
    movs = sorted((dict(m) for m in movimientos), key=lambda m: m['trade_date'])
    activities = [brokers._tag(m, ficha) for m in movs]

    ops, meta = [], {}
    for m in movs:
        if m['type'] not in ('BUY', 'SELL'):
            continue
        k = m['symbol']['id']
        moneda = m['currency']['code']
        if k in meta and meta[k]['moneda'] != moneda:
            raise FilaNoReconocida(
                f'{k} opera en dos monedas ({meta[k]["moneda"]} y {moneda}): el '
                'precio medio mezclaria unidades distintas.')
        meta[k] = {'moneda': moneda, 'simbolo': m['symbol'], 'precio': m['price']}
        ops.append({'clave': k, 'tipo': m['type'], 'unidades': m['units'],
                    'precio': m['price']})

    unidades, coste, _, _ = motor.coste_base(ops, lambda op: op['precio'])

    positions = []
    for k, u in unidades.items():
        if u <= 1e-6:
            continue
        info = meta[k]
        positions.append(brokers._tag({
            'symbol': {'id': k, 'symbol': info['simbolo']},
            'units': u,
            # Ultimo precio operado. El notebook lo sustituye por el de Yahoo y
            # avisa si no puede: es un respaldo, no una cotizacion.
            'price': info['precio'],
            'average_purchase_price': coste[k] / u,
            'currency': {'code': info['moneda']},
        }, ficha))

    caja = defaultdict(float)
    for m in movs:
        caja[m['currency']['code']] += m['amount']
    balances = [{'cash': round(v, 2), 'currency': {'code': c},
                 '_account_id': ficha['account_id'], '_broker': ficha['broker']}
                for c, v in sorted(caja.items())]

    return {'positions': positions, 'option_positions': [],
            'balances': balances, 'activities': activities}
