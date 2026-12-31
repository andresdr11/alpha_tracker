# -*- coding: utf-8 -*-
"""Imprime lo que ha tardado cada celda del notebook ejecutado.

nbclient ya graba los tiempos en metadata.execution; el artefacto los lleva,
pero habia que descargarlo para verlos. Asi salen en el log de cada sync.
Solo tiempos y la primera linea de la celda: ni una cifra de la cartera. Lo que
una celda imprima empezando por '[t] ' (un tiempo suyo) sale tambien.
"""
import json
import sys
from datetime import datetime


def _ts(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def tiempos(nb: dict) -> list:
    out = []
    for i, c in enumerate(nb["cells"]):
        ex = (c.get("metadata") or {}).get("execution") or {}
        ini, fin = ex.get("iopub.status.busy"), ex.get("shell.execute_reply")
        if ini and fin:
            titulo = "".join(c["source"]).strip().split("\n")[0][:60]
            out.append((i, (_ts(fin) - _ts(ini)).total_seconds(), titulo))
    return out


def marcas(nb: dict) -> list:
    out = []
    for i, c in enumerate(nb["cells"]):
        for o in c.get("outputs") or []:
            for linea in "".join(o.get("text") or "").splitlines():
                if linea.startswith("[t] "):
                    out.append((i, linea[4:]))
    return out


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as f:
        nb = json.load(f)
    filas = tiempos(nb)
    print(f"Notebook: {sum(s for _, s, _ in filas):.1f}s en celdas")
    for i, s, t in sorted(filas, key=lambda x: -x[1]):
        if s >= 0.2:
            print(f"  celda {i:>2} {s:6.1f}s  {t}")
    for i, linea in marcas(nb):
        print(f"    celda {i:>2}  {linea}")
