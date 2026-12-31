"""El libro: un fichero que escribe una persona, para brokers sin exportacion.

MyInvestor no tiene API ni exporta un extracto con las operaciones. Lo que si hay
es su app, con cada orden, su fecha y su importe. Este formato es el que pasa de
la app al tracker: una linea por movimiento, a mano o con ayuda.

    fecha;operacion;isin;ticker;nombre;unidades;importe;moneda;precio;comision;nota
    2026-11-17;ingreso;;;Aportacion;;2.000,00;EUR;;;
    2026-11-17;compra;ES0165265002;MYNQ100;MyInvestor Nasdaq 100;18,4567;1.500,00;EUR;;;
    2026-11-22;control;;;;;500,00;EUR;;;saldo que ensena la app

Reglas del formato (las unicas, y no hay mas):

  * `importe` va SIEMPRE en positivo, tal como se ve en la app. El signo lo pone
    el tipo de operacion: una compra resta de la caja y un ingreso suma.
  * Numeros a la espanola: coma decimal y punto opcional de millares.
  * `fecha` en ISO (2026-11-17) o dd/mm/aaaa, como la ensena la app.
  * `precio` es opcional en compras y ventas: si falta se toma importe/unidades,
    que es el precio REAL pagado y deja el coste base exacto al centimo.
  * `ticker` es opcional: es el nombre corto que se vera en la tabla. Sin el, sale
    el ISIN, que no es bonito.
  * `control` no es un movimiento: es el saldo que ensena la app en esa fecha. El
    fichero se rechaza si la suma de los movimientos no lo da. Es la unica forma
    de enterarse de un movimiento olvidado, porque aqui no hay un broker que diga
    cuanto dinero hay.

Operaciones: ingreso, retirada, compra, venta, dividendo, interes, comision,
impuesto, control. Cualquier otra PARA la importacion (un traspaso entre fondos
no esta soportado todavia, y mejor que lo diga a que lo ignore).
"""

from __future__ import annotations

import csv
import io
import re
from collections import defaultdict

from importadores.base import FilaNoReconocida, instrumento, movimiento

# operacion del libro -> tipo de brokers.KNOWN_TYPES
_TIPOS = {
    'ingreso': 'CONTRIBUTION',
    'retirada': 'WITHDRAWAL',
    'compra': 'BUY',
    'venta': 'SELL',
    'dividendo': 'DIVIDEND',
    'interes': 'INTEREST',
    'comision': 'FEE',
    'impuesto': 'TAX',
}

# De estas el dinero SALE de la caja: el importe del libro es positivo y aqui se
# le pone el signo.
_SALEN = {'WITHDRAWAL', 'BUY', 'FEE', 'TAX'}

_COLUMNAS = ('fecha', 'operacion', 'isin', 'nombre', 'unidades', 'importe', 'moneda')

_TOLERANCIA_CONTROL = 0.01
_ES = re.compile(r'^\d{1,3}(\.\d{3})*(,\d+)?$|^\d+(,\d+)?$')


class ControlNoCuadra(FilaNoReconocida):
    """El saldo de control no coincide con la suma de los movimientos."""


def _num(texto, fila):
    """'3.500,00' -> 3500.0. Vacio -> None, nunca 0: no es lo mismo."""
    t = (texto or '').strip()
    if not t:
        return None
    if not _ES.match(t):
        raise FilaNoReconocida(
            f'Numero ilegible {t!r}: usa coma decimal y punto de millares '
            f'(3.500,00). Fila: {fila!r}')
    return float(t.replace('.', '').replace(',', '.'))


def _fecha(texto, fila):
    t = (texto or '').strip()
    m = re.fullmatch(r'(\d{2})/(\d{2})/(\d{4})', t)
    if m:
        return f'{m.group(3)}-{m.group(2)}-{m.group(1)}'
    if re.fullmatch(r'\d{4}-\d{2}-\d{2}', t):
        return t
    raise FilaNoReconocida(f'Fecha ilegible {t!r}: usa 2026-11-17 o 17/11/2026. Fila: {fila!r}')


def _es(x, signo=False):
    """1903.2 -> '1.903,20', como lo ensena la app."""
    s = f'{x:+,.2f}' if signo else f'{x:,.2f}'
    return s.replace(',', '_').replace('.', ',').replace('_', '.')


def _comprobar_controles(movs, controles):
    for c in controles:
        suma = round(sum(m['amount'] for m in movs
                         if m['currency']['code'] == c['moneda']
                         and m['trade_date'] <= c['fecha']), 2)
        if abs(suma - c['saldo']) > _TOLERANCIA_CONTROL:
            dif = round(c['saldo'] - suma, 2)
            que = 'una salida' if dif < 0 else 'una entrada (o intereses)'
            raise ControlNoCuadra(
                f"Saldo de control del {c['fecha']} no cuadra ({c['moneda']}): la app "
                f"dice {_es(c['saldo'])} y los movimientos suman {_es(suma)}. "
                f"Diferencia {_es(dif, True)}: falta {que}. Fila: {c['fila']!r}")


comprobar_controles = _comprobar_controles  # la usa la cola (cola.py)


def leer(contenido: bytes) -> list[dict]:
    """Del libro a la lista de movimientos. Sin red y sin tocar la base."""
    texto = contenido.decode('utf-8-sig')
    lector = csv.DictReader(io.StringIO(texto), delimiter=';')
    faltan = [c for c in _COLUMNAS if c not in (lector.fieldnames or [])]
    if faltan:
        raise FilaNoReconocida(f'Al libro le faltan columnas: {faltan}. '
                               f'Cabecera esperada: {";".join(_COLUMNAS)}')

    movs, controles = [], []
    for fila in lector:
        original = ';'.join((v or '') for v in fila.values())
        if not any((v or '').strip() for v in fila.values()):
            continue
        op = (fila['operacion'] or '').strip().lower()
        fecha = _fecha(fila['fecha'], original)
        moneda = (fila['moneda'] or '').strip().upper()
        importe = _num(fila['importe'], original)

        if op == 'control':
            if importe is None or not moneda:
                raise FilaNoReconocida(f'Un control necesita saldo y moneda. Fila: {original!r}')
            controles.append({'fecha': fecha, 'saldo': importe, 'moneda': moneda,
                              'fila': original})
            continue

        tipo = _TIPOS.get(op)
        if tipo is None:
            raise FilaNoReconocida(
                f'Operacion {fila["operacion"]!r} no soportada. Validas: '
                f'{", ".join(sorted(_TIPOS))}, control. Fila: {original!r}')
        if importe is None or importe < 0:
            raise FilaNoReconocida(
                f'El importe va en positivo y es obligatorio (el tipo pone el signo). '
                f'Fila: {original!r}')

        ins = unidades = precio = None
        if tipo in ('BUY', 'SELL'):
            unidades = _num(fila['unidades'], original)
            precio = _num(fila.get('precio'), original)
            if not unidades:
                raise FilaNoReconocida(f'{op} sin unidades. Fila: {original!r}')
            ins = instrumento(moneda=moneda, isin=(fila['isin'] or '').strip() or None,
                              ticker=(fila.get('ticker') or '').strip() or None,
                              nombre=(fila['nombre'] or '').strip() or None)
            comision = _num(fila.get('comision'), original) or 0.0
            if precio is None:
                precio = importe / unidades
            elif abs(precio * unidades - importe) > comision + max(0.05, importe * 0.001):
                raise FilaNoReconocida(
                    f'unidades x precio ({precio * unidades:,.2f}) no es el importe '
                    f'({importe:,.2f}). O el precio, o las unidades, o el importe, estan '
                    f'mal copiados. Fila: {original!r}')
        elif (fila['isin'] or '').strip() or (fila.get('ticker') or '').strip():
            # Un dividendo o una comision de un instrumento lo lleva asociado.
            ins = instrumento(moneda=moneda, isin=(fila['isin'] or '').strip() or None,
                              ticker=(fila.get('ticker') or '').strip() or None,
                              nombre=(fila['nombre'] or '').strip() or None)

        movs.append(movimiento(
            tipo=tipo, fecha=fecha,
            importe=-importe if tipo in _SALEN else importe,
            moneda=moneda, descripcion=(fila['nombre'] or fila.get('nota') or '').strip(),
            instrumento=ins, unidades=unidades, precio=precio,
            comision=_num(fila.get('comision'), original) if tipo in ('BUY', 'SELL') else None,
            fila=original))

    _comprobar_controles(movs, controles)
    return movs
