"""A que dia pertenece una barra diaria de Yahoo.

Yahoo da cada barra con un instante (epoch) y el mercado al que pertenece, y el
dia de la barra es el dia en la zona horaria DE ESE MERCADO: una barra de divisas
viene a las 00:00 de Londres, que en verano son las 23:00 UTC del dia anterior.

El notebook lo convertia con `datetime.fromtimestamp(ts)`, que usa la zona horaria
de la maquina donde corre. En Madrid (UTC+1/+2) esa barra cae en el dia correcto;
en el runner de GitHub (UTC) cae un dia antes. Mismo codigo, mismos datos de Yahoo,
resultados distintos segun donde se ejecute: la reconstruccion de IBKR salia 0,66 EUR
desviada en una maquina y 3,99 EUR en la otra, y como esa cuenta vale 390 EUR la
segunda superaba la guardia del 1% y paraba el sync.

Aqui el dia sale del mercado y no de la maquina, asi que es el mismo en cualquier sitio.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

try:
    from zoneinfo import ZoneInfo
except ImportError:  # Python < 3.9: no aplica a este proyecto, pero no debe romper
    ZoneInfo = None


def fecha_de_barra(ts, tz_mercado=None) -> date:
    """Dia de mercado de la barra con instante `ts` (epoch en segundos).

    `tz_mercado` es `meta.exchangeTimezoneName` de la respuesta de Yahoo
    ('Europe/London', 'America/New_York'...). Sin el, o si la zona no se conoce en
    esta maquina, cae a UTC: no es el dia del mercado en todos los casos, pero es
    el MISMO en cualquier maquina, que es lo que no se puede perder.
    """
    if tz_mercado and ZoneInfo is not None:
        try:
            return datetime.fromtimestamp(ts, ZoneInfo(tz_mercado)).date()
        except Exception:
            pass
    return datetime.fromtimestamp(ts, timezone.utc).date()


INICIO_HISTORICO = '2023-04-01'


def inicio_historico(movimientos) -> str:
    """Desde que dia hacen falta precios: `INICIO_HISTORICO`, o una semana antes del primer
    movimiento si la cartera es mas vieja. Con el dia fijo, a quien compro antes le faltaba
    ese efectivo y esas compras, y el sync se paraba siempre."""
    dias = [str(m['trade_date'])[:10] for m in movimientos if m.get('trade_date')]
    if not dias or min(dias) >= INICIO_HISTORICO:
        return INICIO_HISTORICO
    return (date.fromisoformat(min(dias)) - timedelta(days=7)).isoformat()
