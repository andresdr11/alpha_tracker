"""El historico de precios de Yahoo, guardado entre un sync y el siguiente.

Cada sync se bajaba tres años de cierres de cada instrumento para cambiar el
ultimo dia. Ahora se guardan y se pide solo la cola (`DIAS_COLA`); el pasado sale
de lo guardado.

Lo guardado es una COPIA de Yahoo, nunca una fuente: ante cualquier duda se tira y
se baja entero. Dudas son:

  - un cierre del solape que ya no coincide. Es lo que pasa tras un split, que
    reescribe TODO el pasado: pegar la cola nueva al pasado viejo dejaria un
    escalon del 50% en la grafica;
  - otra divisa, otro inicio, o poco solape para comprobar nada;
  - `mode=full` (domingos y a mano), que no lee lo guardado.

Aqui no hay red ni formulas: la descarga la pone quien llama. Ver
docs/decisions/0010-sync-incremental-de-verdad.md.
"""

from __future__ import annotations

import json
import os
from datetime import date, timedelta

DIAS_COLA = 30
# Las ultimas barras guardadas no se comparan: la de hoy estaba a medio hacer y
# Yahoo retoca las de uno o dos dias antes. Se sustituyen por las nuevas.
BARRAS_SIN_COMPARAR = 3
MINIMO_SOLAPE = 5
# Los precios se guardan con 4 decimales: por debajo de esto es redondeo.
TOLERANCIA = 0.00011


def unir(guardado: dict, cola: dict) -> dict | None:
    """El historico guardado con su cola al dia, o None si no son de fiar juntos."""
    if not guardado or not cola:
        return None
    desde = min(cola)
    solape = sorted(d for d in guardado if d >= desde)[:-BARRAS_SIN_COMPARAR]
    solape = [d for d in solape if d in cola]
    if len(solape) < MINIMO_SOLAPE:
        return None
    if any(abs(guardado[d] - cola[d]) > TOLERANCIA for d in solape):
        return None
    # En la ventana manda lo nuevo ENTERO: un dia que Yahoo ya no da, se va.
    junto = {d: v for d, v in guardado.items() if d < desde}
    junto.update(cola)
    return junto


def inicio_guardado(ruta: str | None, si_no: str) -> str:
    """Desde cuando pedia el sync anterior, para adelantar lo mismo."""
    try:
        with open(ruta or '', encoding='utf-8') as f:
            return json.load(f)['inicio'] or si_no
    except (OSError, ValueError, KeyError, TypeError):
        return si_no


class Historico:
    """`descargar(simbolo, desde)` -> (precios, divisa, error)."""

    def __init__(self, descargar, inicio: str, ruta: str | None = None,
                 completo: bool = False, hoy: date | None = None):
        self._descargar = descargar
        self._inicio = inicio
        self._ruta = ruta
        self._hoy = hoy or date.today()
        self._guardado = {} if completo else self._leer()
        self._nuevo = {}
        self.incrementales = 0
        self.completos = 0

    def _leer(self) -> dict:
        if not self._ruta:
            return {}
        try:
            with open(self._ruta, encoding='utf-8') as f:
                d = json.load(f)
            return d['simbolos'] if d.get('inicio') == self._inicio else {}
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            return {}

    @property
    def conocidos(self) -> list:
        return sorted(self._guardado)

    def pedir(self, simbolo: str):
        previo = self._guardado.get(simbolo)
        if previo:
            desde = (self._hoy - timedelta(days=DIAS_COLA)).isoformat()
            cola, divisa, _ = self._descargar(simbolo, desde)
            if cola and divisa == previo.get('divisa'):
                junto = unir(previo.get('precios') or {}, cola)
                if junto:
                    self.incrementales += 1
                    self._nuevo[simbolo] = {'divisa': divisa, 'precios': junto}
                    return junto, divisa, None
        precios, divisa, error = self._descargar(simbolo, self._inicio)
        if precios:
            self.completos += 1
            self._nuevo[simbolo] = {'divisa': divisa, 'precios': precios}
        return precios, divisa, error

    def guardar(self, usados) -> None:
        """Solo lo que este run ha usado: lo demas deja de pedirse."""
        if not self._ruta:
            return
        os.makedirs(os.path.dirname(self._ruta) or '.', exist_ok=True)
        with open(self._ruta, 'w', encoding='utf-8') as f:
            json.dump({'inicio': self._inicio,
                       'simbolos': {s: v for s, v in self._nuevo.items() if s in usados}},
                      f, separators=(',', ':'))
