"""Importadores por fichero. Registra aqui cada broker nuevo.

Guia: docs/anadir-un-broker.md
"""

from importadores import myinvestor, plantilla

IMPORTADORES = {
    plantilla.BROKER: plantilla,
    myinvestor.BROKER: myinvestor,
}


def importador_de(broker):
    try:
        return IMPORTADORES[broker.upper()]
    except KeyError:
        raise SystemExit(
            f'Sin importador para {broker!r}. Disponibles: {sorted(IMPORTADORES)}')
