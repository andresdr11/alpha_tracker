"""PLANTILLA. El formato de este fichero es FICTICIO y no es de ningun broker.

Copiala a `importadores/<broker>.py`, adaptala al extracto real y registrala en
`importadores/__init__.py`. El ejemplo que lee esta en
`fixtures/plantilla.csv`; las columnas de un broker real solo se pueden saber
mirando un extracto real.
"""

from __future__ import annotations

import csv
import io

from importadores.base import FilaNoReconocida, instrumento, movimiento

BROKER = 'PLANTILLA'

# Traduccion explicita del vocabulario del broker. Lo que no este aqui PARA la
# importacion: asi un tipo nuevo se ve el dia que aparece.
_TIPOS = {
    'compra': 'BUY',
    'venta': 'SELL',
    'dividendo': 'DIVIDEND',
    'retencion': 'TAX',
    'comision': 'FEE',
    'ingreso': 'CONTRIBUTION',
    'retirada': 'WITHDRAWAL',
}


def _num(texto):
    """'1.234,56' -> 1234.56. Vacio -> None, nunca 0: no es lo mismo."""
    texto = (texto or '').strip()
    return float(texto.replace('.', '').replace(',', '.')) if texto else None


def leer(contenido: bytes) -> list[dict]:
    """Del fichero a la lista de movimientos. Sin red y sin tocar la base."""
    texto = contenido.decode('utf-8-sig')
    salida = []
    for fila in csv.DictReader(io.StringIO(texto), delimiter=';'):
        original = ';'.join(fila.values())
        tipo = _TIPOS.get(fila['operacion'].strip().lower())
        if tipo is None:
            raise FilaNoReconocida(
                f'Operacion {fila["operacion"]!r} sin traducir. Fila: {original!r}')
        ins = None
        if fila['isin'].strip():
            ins = instrumento(moneda=fila['moneda'], isin=fila['isin'],
                              nombre=fila['nombre'], ticker=fila['ticker'] or None)
        salida.append(movimiento(
            tipo=tipo, fecha=fila['fecha'], importe=_num(fila['importe']),
            moneda=fila['moneda'], descripcion=fila['nombre'], instrumento=ins,
            unidades=_num(fila['unidades']), precio=_num(fila['precio']),
            comision=_num(fila['comision']), fila=original))
    return salida
