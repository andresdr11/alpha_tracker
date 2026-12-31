"""Lo que un sync le deja al siguiente, aparte del historico de precios.

`Adelantos`: que se le pidio a Yahoo la ultima vez. Al empezar se vuelve a pedir lo
mismo EN SEGUNDO PLANO, mientras SnapTrade contesta, que es la espera larga. No se
guarda ninguna respuesta, solo las preguntas: si la cartera ha cambiado, lo que
sobra se tira y lo que falta se pide en el momento.

`Memoria`: respuestas que no cambian de un sync a otro (los logos).

Sin ruta (en local) las dos se comportan como si no hubiera nada guardado.
"""

from __future__ import annotations

import json
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import date


def _leer(ruta, vacio):
    if not ruta:
        return vacio
    try:
        with open(ruta, encoding='utf-8') as f:
            d = json.load(f)
        return d if isinstance(d, type(vacio)) else vacio
    except (OSError, ValueError):
        return vacio


def _escribir(ruta, d):
    if ruta:
        os.makedirs(os.path.dirname(ruta) or '.', exist_ok=True)
        with open(ruta, 'w', encoding='utf-8') as f:
            json.dump(d, f, ensure_ascii=False)


class Adelantos:
    def __init__(self, funciones: dict, ruta: str | None = None, hilos: int = 10):
        self._funciones = funciones
        self._ruta = ruta
        self._usados = set()
        self._ex = ThreadPoolExecutor(max_workers=hilos)
        self._futuros = {}
        for clave in _leer(ruta, []):
            if isinstance(clave, list) and clave and clave[0] in funciones:
                self._futuros[tuple(clave)] = self._ex.submit(funciones[clave[0]], *clave[1:])

    def pedir(self, tipo: str, *args):
        """La respuesta adelantada (una vez) o, si no la hay, se pide ahora."""
        self._usados.add((tipo, *args))
        futuro = self._futuros.pop((tipo, *args), None)
        return futuro.result() if futuro else self._funciones[tipo](*args)

    def pedir_varios(self, tipo: str, args: list) -> dict:
        args = list(dict.fromkeys(args))
        with ThreadPoolExecutor(max_workers=8) as ex:
            return dict(zip(args, ex.map(lambda a: self.pedir(tipo, a), args)))

    def cambiar(self, tipo: str, funcion) -> None:
        """Otra forma de pedir `tipo`: lo adelantado con la anterior ya no vale."""
        self._funciones = {**self._funciones, tipo: funcion}
        for clave in [c for c in self._futuros if c[0] == tipo]:
            self._futuros.pop(clave).cancel()

    def terminar(self) -> None:
        self._ex.shutdown(wait=False, cancel_futures=True)
        _escribir(self._ruta, sorted(map(list, self._usados)))


class Memoria:
    """`valor` None es "no hay": se vuelve a preguntar al dia siguiente, por si era
    un fallo pasajero."""

    def __init__(self, ruta: str | None = None, completo: bool = False,
                 hoy: date | None = None):
        self._ruta = ruta
        self._hoy = (hoy or date.today()).isoformat()
        self._previo = {} if completo else _leer(ruta, {})
        self._nuevo = {}

    def recordar(self, pregunta, calcular):
        clave = json.dumps(pregunta, ensure_ascii=False, sort_keys=True)
        e = self._previo.get(clave)
        if not e or (e['valor'] is None and e['dia'] != self._hoy):
            e = {'dia': self._hoy, 'valor': calcular()}
        self._nuevo[clave] = e
        return e['valor']

    def guardar(self) -> None:
        _escribir(self._ruta, self._nuevo)
