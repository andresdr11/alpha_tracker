"""Todo lo que el notebook le pide a Yahoo, y nada mas: sin formulas.

Cada cosa estaba escrita en su celda con su propio cliente. Juntas aqui se pueden
pedir en segundo plano desde el primer momento (notebook/estado.py).

Reintentan 429/5xx: un fallo transitorio dejaba al ticker fuera de valid_tickers y
desaparecia del historico de la cartera, o a la posicion sin dividendos, sin avisar.
"""

from __future__ import annotations

import os
import time
from datetime import datetime, timedelta, timezone
from functools import lru_cache

import requests
import urllib3

from fechas import INICIO_HISTORICO, fecha_de_barra
from motor import MENORES

URL = 'https://query1.finance.yahoo.com/v8/finance/chart/'
CABECERAS = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'}
# En un portatil de empresa el proxy firma con su propio certificado y sin esto no
# hay datos. En CI no hay proxy: ahi el certificado se comprueba.
VERIFICAR = bool(os.environ.get('CI'))
if not VERIFICAR:
    urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)


def _moneda(res: dict):
    """(moneda mayor, por cuanto se divide lo que venga en `res`)."""
    m = res['meta'].get('currency') or 'USD'
    return (MENORES[m], 100) if m in MENORES else (m, 1)


def _ts(dia: str, antes: int = 1) -> int:
    """Yahoo redondea period1 al DIA UTC: para tener la barra del dia anterior (el
    cierre previo, base de cualquier rendimiento) la ventana empieza un dia antes."""
    return int((datetime.fromisoformat(dia).replace(tzinfo=timezone.utc)
                - timedelta(days=antes)).timestamp())


def _chart(simbolo: str, params: dict):
    """(result, None) o (None, motivo)."""
    motivo = 'sin intentos'
    for intento in range(1, 4):
        if intento > 1:
            time.sleep(2 ** (intento - 1))
        try:
            r = requests.get(URL + simbolo, params=params, headers=CABECERAS,
                             verify=VERIFICAR, timeout=15)
            if r.status_code in (429, 500, 502, 503, 504):
                motivo = f'HTTP {r.status_code} tras {intento} intentos'
                continue
            if r.status_code != 200:
                return None, f'HTTP {r.status_code}'
            return r.json()['chart']['result'][0], None
        except Exception as e:
            motivo = str(e)[:80] or type(e).__name__
    return None, motivo


def _cierres(res: dict):
    tz = res['meta'].get('exchangeTimezoneName')
    closes = res['indicators']['quote'][0].get('close') or []
    return [(fecha_de_barra(ts, tz), float(c))
            for ts, c in zip(res.get('timestamp') or [], closes) if c is not None]


def diario(simbolo: str, desde: str):
    """(dict{dia: cierre}, divisa, error) desde el dia `desde`."""
    res, err = _chart(simbolo, {'interval': '1d', 'period1': _ts(desde),
                                'period2': int(time.time())})
    if res is None:
        return None, None, err
    moneda, entre = _moneda(res)
    precios = {d.isoformat(): round(c / entre, 4) for d, c in _cierres(res)}
    if not precios:
        return None, None, 'sin datos de precio'
    return precios, moneda, None


def divisa(simbolo: str, desde: str = INICIO_HISTORICO) -> dict:
    """dict{dia: cambio} desde `desde`, o {} si falla (quien lo usa cae al cambio de SnapTrade)."""
    res, _ = _chart(simbolo, {'interval': '1d', 'period1': _ts(desde),
                              'period2': int(time.time())})
    return {d.isoformat(): round(c, 6) for d, c in _cierres(res)} if res else {}


def indice(simbolo: str, desde: str) -> dict:
    """dict{date: cierre} sin redondear, para rebasar en `desde`."""
    res, err = _chart(simbolo, {'interval': '1d', 'period1': _ts(desde),
                                'period2': int(time.time()) + 86400})
    if res is None:
        raise RuntimeError(f'Yahoo no da el indice {simbolo}: {err}')
    return {d: c for d, c in _cierres(res) if c}


def dividendos(simbolo: str) -> dict:
    """Los eventos de dividendo de los ultimos 3 años, en la moneda mayor."""
    res, err = _chart(simbolo, {'interval': '1d', 'range': '3y', 'events': 'dividends'})
    if res is None:
        print(f'  AVISO: dividendos {simbolo} -> {err}')
        return {}
    _, entre = _moneda(res)
    return {ts: {**e, 'amount': e['amount'] / entre}
            for ts, e in ((res.get('events') or {}).get('dividends') or {}).items()}


def intradia(simbolo: str):
    """[(epoch, precio)] de 5 minutos en 5 sesiones, o None."""
    res, _ = _chart(simbolo, {'interval': '5m', 'range': '5d'})
    if res is None:
        return None
    closes = res['indicators']['quote'][0].get('close') or []
    _, entre = _moneda(res)
    return [(int(t), float(c) / entre) for t, c in zip(res.get('timestamp') or [], closes)
            if c is not None] or None


def nombre(simbolo: str) -> str:
    res, _ = _chart(simbolo, {'interval': '1d', 'range': '5d'})
    return (res['meta'].get('longName') or res['meta'].get('shortName') or '') if res else ''


@lru_cache(maxsize=1)
def _sesion():
    """(sesion con cookie, crumb), que es lo que pide `quoteSummary`."""
    s = requests.Session()
    s.headers.update(CABECERAS)
    s.verify = VERIFICAR
    s.get('https://fc.yahoo.com', timeout=8)
    crumb = s.get('https://query1.finance.yahoo.com/v1/test/getcrumb', timeout=8).text.strip()
    if not crumb or '<' in crumb or ' ' in crumb:
        raise RuntimeError('Yahoo no da crumb')
    return s, crumb


def perfil(simbolo: str):
    """{'sector', 'pais', 'tipo'} de un instrumento, o None. Nunca lanza: es una etiqueta."""
    try:
        s, crumb = _sesion()
        r = s.get('https://query1.finance.yahoo.com/v10/finance/quoteSummary/' + simbolo,
                  params={'modules': 'assetProfile,quoteType', 'crumb': crumb}, timeout=8)
        d = r.json()['quoteSummary']['result'][0]
        a = d.get('assetProfile') or {}
        return {'sector': a.get('sector'), 'pais': a.get('country'),
                'tipo': (d.get('quoteType') or {}).get('quoteType')}
    except Exception as e:
        print(f'  AVISO: sin perfil de {simbolo} en Yahoo ({type(e).__name__})')
        return None
