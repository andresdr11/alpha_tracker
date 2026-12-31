# -*- coding: utf-8 -*-
"""¿Dos ejecuciones del notebook dan lo mismo?

    python tools/comparar.py a.json b.json

Compara TODO lo que se publica en Supabase, valor a valor. Lo anterior a hoy tiene
que salir identico. Lo de hoy puede moverse (entre las dos ejecuciones hay minutos
de bolsa) y solo se informa, con cuanto: NO hace fallar. Imprime rutas y
diferencias relativas, nunca cifras de la cartera. Sale con 1 si algo del pasado
no cuadra, o si cambia la forma (una clave o un texto distinto).

Lo de hoy es todo lo que lleva fecha de hoy y todo lo que no lleva fecha (la foto
de ahora: posiciones, P&L, pesos, TWR actual). Antes se admitia un 0,5% relativo
y por encima fallaba: con Wall Street abierto, un beneficio de 50 EUR que pasa a 52
por un 0,1% de subida es un 4% "de diferencia", y el 29/12/2026 dos syncs
correctos salieron en rojo por eso. Un cambio de formula se ve igual: mueve los
dias pasados de las series, que si se exigen identicos.
"""
import json
import sys
from datetime import date

# Lo que no se compara: las horas (de la ejecucion y del broker) y las velas, que
# cambian de ventana. `posiciones` (la de impuestos) es valor menos coste: con unos
# segundos de bolsa, un latente pequeño se mueve mas del margen sin que pase nada.
FUERA = {"generated_at", "positions_as_of", "as_of", "intraday_series", "intraday_by_account",
         "posiciones"}
# Series con fecha: se cruzan por dia y no por posicion.
CLAVES = (("date",), ("ticker", "ex_date"), ("ticker",), ("account_id", "month"),
          ("account_id",), ("year", "month"), ("month",))


def _indice(filas):
    for claves in CLAVES:
        if all(isinstance(f, dict) and all(c in f for c in claves) for f in filas):
            d = {tuple(str(f[c]) for c in claves): f for f in filas}
            if len(d) == len(filas):
                return d
    return dict(enumerate(filas))


def comparar(a, b, hoy, ruta="", dia=None, out=None):
    """[(ruta, motivo, es_del_pasado)]"""
    out = [] if out is None else out
    if isinstance(a, dict) and isinstance(b, dict):
        dia = a.get("date") or dia
        for k in sorted(set(a) | set(b), key=str):
            if k in FUERA:
                continue
            nombre = "·" if isinstance(k, tuple) else k
            if k not in a or k not in b:
                out.append((f"{ruta}.{nombre}", "solo en uno de los dos", True))
            else:
                comparar(a[k], b[k], hoy, f"{ruta}.{nombre}", dia, out)
    elif isinstance(a, list) and isinstance(b, list):
        comparar(_indice(a), _indice(b), hoy, ruta, dia, out)
    elif a != b:
        num = all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in (a, b))
        if num:
            dif = abs(a - b) / max(abs(a), abs(b), 1)
            pasado = dia is not None and dia < hoy
            out.append((ruta, dif, pasado))
        else:
            out.append((ruta, "distinto", True))
    return out


def cuenta(x):
    if isinstance(x, dict):
        return sum(cuenta(v) for k, v in x.items() if k not in FUERA)
    return sum(map(cuenta, x)) if isinstance(x, list) else 1


def main(a, b, hoy):
    solo = sorted(set(a) ^ set(b))
    if solo:
        print("  secciones que solo estan en uno:", ", ".join(solo))
    comunes = set(a) & set(b)
    a, b = ({k: v for k, v in x.items() if k in comunes} for x in (a, b))
    difs = comparar(a, b, hoy)
    print(f"  {cuenta(a)} valores comparados, {len(difs)} distintos")
    grupos = {}
    for ruta, motivo, pasado in difs:
        grupos.setdefault((pasado, ruta), []).append(motivo)
    for (pasado, ruta), m in sorted(grupos.items(), reverse=True):
        nums = [x for x in m if not isinstance(x, str)]
        detalle = f"max {max(nums):.6%}" if nums else m[0]
        print(f"  {'MAL' if pasado else 'hoy'} {ruta}: {len(m)} ({detalle})")
    mal = any(p for _, _, p in difs)
    print("IGUALES" if not mal else "DISTINTOS")
    return 1 if mal else 0


if __name__ == "__main__":
    con = [json.load(open(p, encoding="utf-8")) for p in sys.argv[1:3]]
    raise SystemExit(main(*con, date.today().isoformat()))
