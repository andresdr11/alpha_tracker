"""Yahoo para los importadores: el simbolo de un ISIN y el valor liquidativo.

SnapTrade da simbolo y mercado; un extracto normalmente da ISIN. Para los fondos
el simbolo de Yahoo no se puede deducir (`IE00B03HCZ61` es `0P00000RQC.F`), asi
que se busca al importar y se guarda con el movimiento. El importador en si no
usa red: sus pruebas tienen que correr sin ella.
"""

from __future__ import annotations

import datetime as _dt

import requests

_UA = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}
_BUSCAR = 'https://query2.finance.yahoo.com/v1/finance/search'
_CHART = 'https://query1.finance.yahoo.com/v8/finance/chart/'

# Un fondo publica UN valor al dia y se compra a ese valor exacto. El libro trae
# importe y participaciones, asi que el precio pagado se puede comparar con el
# valor liquidativo de cada dia: coincide al cuarto decimal con el de UN dia.
TOLERANCIA_VL = 0.0006


def _moneda_de(simbolo, get):
    r = get(_CHART + simbolo, params={'range': '5d', 'interval': '1d'},
            headers=_UA, timeout=20)
    if r.status_code != 200:
        return None
    res = (r.json().get('chart') or {}).get('result') or []
    return (res[0].get('meta') or {}).get('currency') if res else None


def _buscar(isin, moneda, get):
    """(simbolo, tipo) cuyo precio viene en `moneda`, o (None, None)."""
    r = get(_BUSCAR, params={'q': isin, 'quotesCount': 8, 'newsCount': 0},
            headers=_UA, timeout=20)
    r.raise_for_status()
    for q in r.json().get('quotes') or []:
        s = q.get('symbol')
        if s and _moneda_de(s, get) == moneda:
            return s, q.get('quoteType')
    return None, None


def simbolo_de_isin(isin, moneda, get=requests.get):
    """El simbolo cuyo precio viene en `moneda`, o None si no hay ninguno.

    Exige la misma moneda: un precio en otra entraria en el calculo con la
    divisa equivocada, y es peor que no tener precio porque no se nota.
    """
    return _buscar(isin, moneda, get)[0]


# Bolsas donde buscar el ticker del extracto, por la moneda del instrumento. Solo
# se usan si buscar el ISIN no da ningun simbolo en esa moneda.
_SUFIJOS = {
    'EUR': ('.DE', '.AS', '.PA', '.MI', '.MC', '.F', '.BR', '.LS', '.VI', '.HE', '.IR'),
    'USD': ('',),
    'CHF': ('.SW',), 'DKK': ('.CO',), 'SEK': ('.ST',), 'NOK': ('.OL',),
}
# El precio pagado contra el cierre de ese dia. Una orden de bolsa no se ejecuta
# al cierre, pero dos instrumentos distintos no caen a menos de un 5% el mismo dia.
TOLERANCIA_PRECIO = 0.05


def _por_ticker(ticker, moneda, precio, dia, get):
    """El ticker del extracto en las bolsas de su moneda, si el precio pagado casa.

    Buscar un ISIN en Yahoo no siempre devuelve todas sus cotizaciones: el ETF mas
    comun de Europa (IE00B4L5Y983) solo sale como IWDA.L, en dolares, y su
    cotizacion en euros (EUNL.DE) no aparece. El ticker del extracto lleva a ella,
    pero un ticker no identifica un instrumento: en otra bolsa puede ser otra
    empresa. Por eso se exige ademas que el precio que se pago ese dia este a menos
    de un 5% de su cierre. Sin precio o sin fecha, no se adivina.
    """
    if not ticker or not precio or not dia:
        return None, None
    desde = (_dt.date.fromisoformat(dia) - _dt.timedelta(days=7)).isoformat()
    for sufijo in _SUFIJOS.get(moneda, ()):
        s = ticker.upper() + sufijo
        if _moneda_de(s, get) != moneda:
            continue
        serie = serie_cierres(s, desde, get)
        cierre = next((serie[d] for d in sorted(serie) if d >= dia), None)
        if cierre and abs(cierre - precio) <= precio * TOLERANCIA_PRECIO:
            return s, None
    return None, None


def resolver(movimientos, get=requests.get):
    """Rellena `yf_symbol` (y `yf_tipo`) donde falte. Devuelve los ISIN sin resolver."""
    cache, sin_resolver = {}, set()
    for m in movimientos:
        s = m.get('symbol')
        if not s or s.get('yf_symbol') or not s.get('isin'):
            continue
        k = (s['isin'], s['currency']['code'])
        if k not in cache:
            cache[k] = _buscar(*k, get)
            if not cache[k][0] and s.get('symbol') not in (None, s['isin']):
                pagado = next((x for x in movimientos
                               if (x.get('symbol') or {}).get('isin') == s['isin']
                               and x['type'] in ('BUY', 'SELL') and x.get('price')), None)
                if pagado:
                    cache[k] = _por_ticker(s['symbol'], k[1], pagado['price'],
                                           pagado['trade_date'], get)
        simbolo, tipo = cache[k]
        if simbolo:
            s['yf_symbol'], s['yf_tipo'] = simbolo, tipo
        else:
            sin_resolver.add(s['isin'])
    return sorted(sin_resolver)


def serie_cierres(simbolo, desde, get=requests.get):
    """{fecha ISO: cierre} desde `desde` (fecha ISO) hasta hoy."""
    p1 = int(_dt.datetime.fromisoformat(desde).replace(tzinfo=_dt.timezone.utc).timestamp())
    r = get(_CHART + simbolo,
            params={'interval': '1d', 'period1': p1, 'period2': int(_dt.datetime.now().timestamp())},
            headers=_UA, timeout=20)
    r.raise_for_status()
    res = (r.json().get('chart') or {}).get('result') or []
    if not res:
        return {}
    cierres = res[0]['indicators']['quote'][0]['close']
    return {_dt.datetime.fromtimestamp(t, _dt.timezone.utc).date().isoformat(): c
            for t, c in zip(res[0].get('timestamp') or [], cierres) if c is not None}


def dias_que_cuadran(serie, precio, tol=TOLERANCIA_VL):
    """Las fechas cuyo valor liquidativo es el `precio` pagado, con tolerancia relativa."""
    return sorted(d for d, vl in serie.items() if abs(vl - precio) <= precio * tol)


def revisar_fechas(movimientos, get=requests.get):
    """Avisos sobre compras/ventas de fondos cuya fecha no es la del valor liquidativo.

    Un fondo se asigna con el valor de un dia concreto, y ese dia no siempre es el
    de la orden (compra del lunes, valor del martes). Con una fecha desplazada, el
    tracker valora las participaciones a otro precio ese dia y enseña una ganancia
    o una perdida que no ha existido. No bloquea: la fecha la decide quien la copia.
    Solo mira instrumentos que Yahoo clasifica como fondo; en una accion el precio
    ejecutado no es el cierre y la comparacion no significa nada.
    """
    avisos, series = [], {}
    for m in movimientos:
        s = m.get('symbol') or {}
        if m['type'] not in ('BUY', 'SELL') or s.get('yf_tipo') != 'MUTUALFUND' or not s.get('yf_symbol'):
            continue
        sim = s['yf_symbol']
        if sim not in series:
            desde = (_dt.date.fromisoformat(min(x['trade_date'] for x in movimientos)) -
                     _dt.timedelta(days=10)).isoformat()
            series[sim] = serie_cierres(sim, desde, get)
        serie = series[sim]
        if not serie:
            avisos.append(f"{s['isin']}: Yahoo no devuelve valores liquidativos, no se puede comprobar la fecha.")
            continue
        buenos = dias_que_cuadran(serie, m['price'])
        if m['trade_date'] in buenos:
            continue
        if buenos:
            avisos.append(f"{m['trade_date']} {s['isin']}: el precio {m['price']:.4f} es el valor "
                          f"liquidativo del {', '.join(buenos)}, no del {m['trade_date']}. "
                          f"Usa esa fecha o las participaciones se valoran mal ese dia.")
        else:
            avisos.append(f"{m['trade_date']} {s['isin']}: el precio {m['price']:.4f} no coincide con "
                          f"el valor liquidativo de ningun dia. Revisa unidades e importe.")
    return avisos
