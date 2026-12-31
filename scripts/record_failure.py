"""Registra en sync_runs que el pipeline se cayo antes de llegar al push.

`push_to_supabase.py` ya anota sus propios errores, pero solo si llega a
ejecutarse. Cuando el notebook aborta -- y ahora aborta a proposito si la
conexion con el broker esta muerta -- no se creaba ninguna fila, asi que la app
seguia mostrando el ultimo sync correcto como si nada. El boton "Sync now"
esperaba seis minutos a una fila que no iba a llegar y terminaba con un mensaje
vago.

Se invoca desde el workflow con `if: failure()`.
"""

import os
import re
import sys
from pathlib import Path

from supabase import create_client

HERE = Path(__file__).resolve().parent
LOG_PATH = HERE.parent / "notebook_run.log"

# Solo stdlib: la definicion de "espera conocida" vive junto a quien escribe la
# marca, no duplicada aqui.
sys.path.insert(0, str(HERE.parent / "notebook"))
import motor  # noqa: E402

SUPABASE_URL = os.environ["NEXT_PUBLIC_SUPABASE_URL"]
SERVICE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
USER_ID = os.environ["SYNC_USER_ID"]
SYNC_SOURCE = os.environ.get("SYNC_SOURCE", "manual")

# La ultima linea "TipoDeError: mensaje" del traceback es la util: nuestros
# guardarrailes lanzan RuntimeError con un texto pensado para leerse.
# Sin anclar al principio: segun de donde venga el log, la linea puede llegar
# con marca de tiempo o prefijo del runner delante.
_EXC = re.compile(r"(\w*(?:Error|Exception)):\s+(\S.*)$")

# Ruido del traceback que contiene la palabra Error pero no es la causa.
_SKIP = ("Traceback", "raise ", "During handling", "The above exception")

# nbclient envuelve cualquier fallo de celda en esto. Dice que algo se rompio,
# no que se rompio, asi que solo vale si no hay nada mejor.
_WRAPPER = "CellExecutionError"


def reason() -> str:
    """Saca del log del notebook la causa, en lenguaje humano."""
    try:
        lines = LOG_PATH.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return "El notebook fallo antes de generar datos (sin log disponible)."

    fallback = None
    for line in reversed(lines):
        # nbconvert colorea el traceback; fuera los codigos ANSI.
        clean = re.sub(r"\x1b\[[0-9;]*m", "", line).strip()
        if not clean or any(k in clean for k in _SKIP):
            continue
        m = _EXC.search(clean)
        if not m:
            continue
        found = f"{m.group(1)}: {m.group(2)}"[:2000]
        if m.group(1) == _WRAPPER:
            fallback = fallback or found
            continue
        return found

    return fallback or "El notebook fallo antes de generar datos. Ver el log del workflow."


def main() -> int:
    sb = create_client(SUPABASE_URL, SERVICE_KEY)
    msg = reason()

    sb.table("sync_runs").insert(
        {
            "user_id": USER_ID,
            "status": "error",
            "source": SYNC_SOURCE,
            "error_message": msg,
            "finished_at": "now()",
        }
    ).execute()

    print(f"sync_runs: fallo registrado -- {msg}")

    # GitHub manda un correo por cada run que termina en rojo. Una espera
    # conocida (SnapTrade aun no ha entregado un movimiento) NO es un fallo: ya
    # esta en sync_runs, la web la explica y se cura sola. El run acaba en
    # verde, con una nota visible en la pestana Actions. Cualquier otra causa
    # sigue acabando en rojo.
    if motor.es_espera_conocida(msg):
        print(f"::notice title=Sync en espera, no es un fallo::{msg}")
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())
