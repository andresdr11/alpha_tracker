"""Sector y pais de lo que no esta en los diccionarios, preguntados a Yahoo.

`sectores.py` y `paises.py` mandan siempre: estan revisados y probados. Pero son listas a
mano, y una cartera con acciones que nadie ha apuntado salia entera como "Other". Esto
rellena SOLO ese hueco. Es una etiqueta para pintar: si Yahoo no contesta sigue siendo
"Other", y nunca para un sync.

La respuesta se guarda de un sync a otro (`Memoria`): un sector no cambia en una semana.
"""

from __future__ import annotations

from paises import GLOBAL, OTHER as SIN_PAIS, pais_de
from sectores import FUND, OTHER as SIN_SECTOR, SECTORES_ACCION, sector_de, tipo_de

# Los nombres de Yahoo son los de sectores.py menos este.
_SECTOR_YAHOO = {'Financial Services': 'Financial'}
_FONDOS_YAHOO = ('ETF', 'MUTUALFUND')


def etiquetar(ticker, isin, nombre, preguntar=None):
    """(sector, pais, tipo). `preguntar()` da {'sector', 'pais', 'tipo'} de Yahoo, o None;
    solo se llama si los diccionarios no saben algo."""
    sector = sector_de(ticker, isin, nombre)
    pais = pais_de(ticker, isin, nombre)
    tipo = tipo_de(ticker, isin, nombre)
    if preguntar is None or (sector != SIN_SECTOR and pais != SIN_PAIS):
        return sector, pais, tipo
    p = preguntar() or {}
    if p.get('tipo') in _FONDOS_YAHOO:
        # Un fondo no tiene sector de empresa, y donde invierte no lo dice su perfil.
        return sector, GLOBAL if pais == SIN_PAIS else pais, FUND
    if sector == SIN_SECTOR:
        s = _SECTOR_YAHOO.get(p.get('sector'), p.get('sector'))
        sector = s if s in SECTORES_ACCION else sector
    if pais == SIN_PAIS:
        pais = p.get('pais') or pais
    return sector, pais, tipo
