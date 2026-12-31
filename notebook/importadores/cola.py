"""La cola: un movimiento escrito en la web, validado aqui.

La web (formulario "Add transaction") no sabe nada de fondos, fechas de valor
liquidativo ni caja: solo recoge lo que la persona teclea y lo deja en
`import_queue`. Quien decide si entra es esto, con las MISMAS reglas que el libro
(`libro.leer`) y que `tools/importar.py`. Una sola copia de la logica: si la web
la reescribiera en TypeScript, el dia que una cambiara la otra diria otra cosa.

Una entrada se APLICA o se RECHAZA entera, nunca a medias:

  * se traduce con `libro.leer` (signos, numeros, ISIN, unidades x precio = importe)
  * un fondo nuevo tiene que tener precio en Yahoo, o el sync de esa persona
    fallaria cada vez; uno ya conocido hereda su simbolo sin red
  * si trae el saldo de la app, la caja resultante tiene que coincidir (es la
    unica defensa contra un movimiento olvidado: aqui no hay un broker que diga
    cuanto dinero hay) y no puede quedar negativa
  * la fecha de un fondo es la del valor liquidativo: si el precio pagado es el
    de otro dia, se rechaza diciendo cual (con la fecha desplazada el tracker
    enseña una ganancia que no ha existido)

Lo que no se puede comprobar todavia (Yahoo lleva dias de retraso con los
fondos) no rechaza: entra con un aviso que la web ensena.
"""

from __future__ import annotations

import csv
import datetime as _dt
import io
import math
from decimal import Decimal

import requests

from importadores import base, libro, yahoo
from importadores.base import FilaNoReconocida

OPERACIONES = tuple(libro._TIPOS)  # ingreso, retirada, compra, venta, ...

_CABECERA = ('fecha', 'operacion', 'isin', 'ticker', 'nombre', 'unidades',
             'importe', 'moneda', 'precio', 'comision', 'nota')


def _numero(valor, campo, *, obligatorio=False):
    """Un numero del JSON de la web, o None. Rechaza texto, bool, NaN y negativos."""
    if valor is None or valor == '':
        if obligatorio:
            raise FilaNoReconocida(f'Falta {campo}.')
        return None
    if isinstance(valor, bool) or not isinstance(valor, (int, float)):
        raise FilaNoReconocida(f'{campo} tiene que ser un numero, no {valor!r}.')
    if not math.isfinite(valor) or valor < 0:
        raise FilaNoReconocida(f'{campo} tiene que ser un numero positivo, no {valor!r}.')
    return float(valor)


def _es(x):
    """1250.4387651 -> '1250,4387651': el formato que lee el libro."""
    if x is None:
        return ''
    return format(Decimal(repr(float(x))), 'f').replace('.', ',')


def _texto(valor):
    return str(valor).strip() if valor is not None else ''


def _fila_del_libro(entrada):
    """La entrada de la web como UNA fila del libro, con su cabecera, en bytes."""
    op = _texto(entrada.get('operacion')).lower()
    if op not in OPERACIONES:
        raise FilaNoReconocida(
            f'Operacion {entrada.get("operacion")!r} no soportada. Validas: '
            f'{", ".join(OPERACIONES)}.')
    importe = _numero(entrada.get('importe'), 'El importe', obligatorio=True)
    unidades = _numero(entrada.get('unidades'), 'Las participaciones')
    moneda = (_texto(entrada.get('moneda')) or 'EUR').upper()

    salida = io.StringIO()
    w = csv.writer(salida, delimiter=';', lineterminator='\n')
    w.writerow(_CABECERA)
    w.writerow([
        _texto(entrada.get('fecha')), op, _texto(entrada.get('isin')),
        _texto(entrada.get('ticker')), _texto(entrada.get('nombre')),
        _es(unidades), _es(importe), moneda, '', '', 'web'])
    return salida.getvalue().encode('utf-8')


def _avisos_fecha(mov, get):
    """(rechazo, aviso) sobre la fecha de una compra/venta de FONDO.

    Rechaza solo con evidencia: el precio pagado es el valor liquidativo de OTRO
    dia, o de ninguno. Si Yahoo no llega a esa fecha (los fondos llevan dias de
    retraso) no se sabe, y no saberlo no es un error de quien escribe.
    """
    s = mov.get('symbol') or {}
    if mov['type'] not in ('BUY', 'SELL') or s.get('yf_tipo') != 'MUTUALFUND' \
            or not s.get('yf_symbol'):
        return None, None
    fecha = mov['trade_date']
    desde = (_dt.date.fromisoformat(fecha) - _dt.timedelta(days=10)).isoformat()
    try:
        serie = yahoo.serie_cierres(s['yf_symbol'], desde, get)
    except requests.RequestException:
        return None, 'Yahoo no ha respondido: la fecha no se ha podido comprobar.'
    if not serie:
        return None, 'Yahoo no devuelve valores liquidativos: la fecha no se ha comprobado.'
    ultimo = max(serie)
    if fecha > ultimo:
        return None, (f'Yahoo solo llega al {ultimo}: la fecha {fecha} no se ha podido '
                      f'comprobar contra el valor liquidativo todavia.')
    buenos = yahoo.dias_que_cuadran(serie, mov['price'])
    if fecha in buenos:
        return None, None
    if buenos:
        return (f"El precio {mov['price']:.4f} es el valor liquidativo del "
                f"{', '.join(buenos)}, no del {fecha}. Usa esa fecha: un fondo se asigna "
                f"con el valor del dia habil siguiente a la orden."), None
    return (f"El precio {mov['price']:.4f} no coincide con el valor liquidativo de "
            f"ningun dia. Revisa participaciones e importe."), None


def aplicar(existentes, entrada, *, id_entrada, cuenta_id, hoy=None, get=requests.get):
    """Valida `entrada` contra el libro ya guardado. Devuelve (movimiento, avisos).

    `existentes`: los registros ya guardados de esa cuenta. No se modifican.
    `id_entrada`: el id de la fila de la cola; pasa a ser el id del movimiento, asi
    reintentar la misma entrada no puede duplicarla.
    Lanza `FilaNoReconocida` con el motivo legible si hay que rechazarla.
    """
    hoy = hoy or _dt.date.today()
    movs = libro.leer(_fila_del_libro(entrada))
    if len(movs) != 1:
        raise FilaNoReconocida('Una entrada es un movimiento, no varios.')
    m = movs[0]
    avisos = []

    if _dt.date.fromisoformat(m['trade_date']) > hoy:
        raise FilaNoReconocida(
            f"La fecha {m['trade_date']} es futura. Apuntalo cuando llegue el dia: "
            f"un movimiento con fecha futura descuadra las series.")

    m['id'] = f'web:{id_entrada}'
    if any(e.get('id') == m['id'] for e in existentes):
        raise FilaNoReconocida('Esta entrada ya estaba aplicada.')

    # El simbolo de Yahoo: el de un fondo ya conocido se hereda sin red; uno
    # nuevo se busca, y si no hay precio se rechaza (el sync fallaria despues).
    s = m.get('symbol')
    if s:
        conocido = next((e['symbol'] for e in existentes
                         if (e.get('symbol') or {}).get('id') == s['id']
                         and e['symbol'].get('yf_symbol')), None)
        if conocido:
            s['yf_symbol'], s['yf_tipo'] = conocido['yf_symbol'], conocido.get('yf_tipo')
            # El nombre y el ticker que ya se ven en la tabla mandan sobre lo
            # que se teclee hoy: dos nombres para un ISIN serian dos filas.
            s['symbol'], s['raw_symbol'], s['description'] = (
                conocido['symbol'], conocido.get('raw_symbol', conocido['symbol']),
                conocido['description'])
        else:
            if yahoo.resolver([m], get):
                raise FilaNoReconocida(
                    f"Yahoo no tiene precio en {m['currency']['code']} para {s['isin']}. "
                    f"Sin precio el sync fallaria en cada ejecucion. Revisa el ISIN.")

    rechazo, aviso = _avisos_fecha(m, get)
    if rechazo:
        raise FilaNoReconocida(rechazo)
    if aviso:
        avisos.append(aviso)

    if any(e['type'] == m['type'] and e['trade_date'] == m['trade_date']
           and abs(e['amount'] - m['amount']) < 0.005 and e.get('units') == m.get('units')
           and (e.get('symbol') or {}).get('id') == (s or {}).get('id')
           for e in existentes):
        avisos.append('Ya habia un movimiento identico ese dia. Si no es una segunda '
                      'operacion igual, la caja saldra doblada.')

    todos = list(existentes) + [m]
    ficha = base.cuenta(account_id=cuenta_id, broker='MYINVESTOR', nombre='x',
                        importado_en='1970-01-01T00:00:00+00:00')
    negativa = base.caja_negativa(base.construir_cuenta(ficha, todos))
    if negativa:
        raise FilaNoReconocida(
            f'La caja quedaria en negativo {negativa}: falta un ingreso anterior '
            f'por apuntar.')

    saldo = _numero(entrada.get('saldo'), 'El saldo', obligatorio=False)
    if saldo is not None:
        libro.comprobar_controles(todos, [{
            'fecha': max(x['trade_date'] for x in todos), 'saldo': saldo,
            'moneda': m['currency']['code'], 'fila': 'saldo indicado en la web'}])
    else:
        avisos.append('Sin saldo de la app: la caja no se ha podido comprobar.')

    return m, avisos
