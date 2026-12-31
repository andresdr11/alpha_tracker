# -*- coding: utf-8 -*-
"""Ejecuta un notebook de principio a fin en este mismo proceso.

    python tools/correr_notebook.py notebook/analytics.ipynb [copia_ejecutada.ipynb]

Hace lo que hacia `jupyter nbconvert --execute` (celdas en orden, un solo espacio de
nombres, cwd en la carpeta del notebook, para en el primer error) sin arrancar
Jupyter ni un kernel, que eran 2 s de cada sync y 50 paquetes que instalar. A cambio
el notebook tiene que ser Python puro: nada de `!comando` ni `%magia`.

La copia lleva lo que imprimio cada celda y su tiempo. Al log sale solo el error, si
lo hay: lo que imprimen las celdas son datos de la cartera.
"""
import contextlib
import io
import json
import linecache
import os
import sys
import traceback
from datetime import datetime, timezone
from pathlib import Path


def _ahora():
    return datetime.now(timezone.utc).isoformat()


def correr(ruta: Path, copia: Path | None = None) -> bool:
    nb = json.loads(ruta.read_text(encoding="utf-8"))
    espacio = {"__name__": "__main__"}
    antes = os.getcwd()
    copia = copia.resolve() if copia else None
    os.chdir(ruta.parent)
    bien = True
    try:
        for i, celda in enumerate(nb["cells"]):
            if celda["cell_type"] != "code":
                continue
            fuente, nombre = "".join(celda["source"]), f"<celda {i}>"
            # Para que el traceback enseñe la linea.
            linecache.cache[nombre] = (len(fuente), None, fuente.splitlines(True), nombre)
            texto, t0 = io.StringIO(), _ahora()
            try:
                with contextlib.redirect_stdout(texto):
                    exec(compile(fuente, nombre, "exec"), espacio)
            except Exception:
                bien = False
                texto.write("\n" + traceback.format_exc())
                traceback.print_exc()
            celda["outputs"] = [{"output_type": "stream", "name": "stdout",
                                 "text": texto.getvalue()}] if texto.getvalue() else []
            celda.setdefault("metadata", {})["execution"] = {
                "iopub.status.busy": t0, "shell.execute_reply": _ahora()}
            if not bien:
                break
    finally:
        os.chdir(antes)
        if copia:
            copia.write_text(json.dumps(nb, ensure_ascii=False, indent=1), encoding="utf-8")
    return bien


if __name__ == "__main__":
    ok = correr(Path(sys.argv[1]).resolve(), Path(sys.argv[2]) if len(sys.argv) > 2 else None)
    sys.stdout.flush()
    sys.stderr.flush()
    # Sin esperar a las descargas adelantadas que ya nadie va a usar.
    os._exit(0 if ok else 1)
