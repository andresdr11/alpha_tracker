"""El JSON que deja el notebook, por secciones.

Cada celda leia el fichero entero, cambiaba una clave y lo volvia a escribir: doce
vueltas a un megabyte y pico. Ahora cada seccion se convierte a JSON UNA vez, al
publicarla, y el fichero se escribe al final.

Se convierte al publicar, y no al final, a proposito: lo publicado es una foto. Si
una celda posterior toca esa misma lista, lo publicado no cambia, igual que cuando
ya estaba en el fichero.
"""

from __future__ import annotations

import json


class Salida:
    def __init__(self):
        self._partes = {}

    def publicar(self, **secciones) -> None:
        for clave, valor in secciones.items():
            self._partes[clave] = json.dumps(valor, ensure_ascii=False, default=str)

    def leer(self, clave: str):
        """Una copia: modificarla no cambia lo publicado."""
        return json.loads(self._partes[clave])

    def escribir(self, ruta: str) -> None:
        with open(ruta, 'w', encoding='utf-8') as f:
            f.write('{' + ',\n'.join(
                f'{json.dumps(k)}: {v}' for k, v in self._partes.items()) + '}')
