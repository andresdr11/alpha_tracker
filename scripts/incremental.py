# -*- coding: utf-8 -*-
"""Escribir en Supabase solo lo que ha cambiado desde el ultimo sync.

Cada sync borraba y volvia a escribir todas las tablas: 1.200 movimientos y 4.500
velas identicos a los de la vez anterior, tabla tras tabla. Ahora se guarda la
huella (sha256) de lo que se escribio y lo que sale igual no se toca.

El riesgo es creer que la base de datos tiene algo que no tiene. Por eso las
huellas llevan el `id` del sync que las dejo, y solo valen si ese es AHORA el
ultimo sync del usuario y acabo bien. Un sync a mano desde otro ordenador, uno que
murio a medias o uno con error las invalidan, y se escribe todo.

No sabe nada de carteras: recibe filas. Ver docs/decisions/0010.
"""
import hashlib
import json
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

HILOS = 5


def huella(filas: list) -> str:
    crudo = json.dumps(filas, sort_keys=True, ensure_ascii=False, default=str)
    return hashlib.sha256(crudo.encode("utf-8")).hexdigest()


def leer_huellas(ruta, ultimo_run: dict | None) -> dict:
    """Las huellas del ultimo sync, o {} si no se puede asegurar que sigan siendo
    lo que hay en la base de datos."""
    if not ruta or not ultimo_run or ultimo_run.get("status") != "success":
        return {}
    try:
        d = json.loads(Path(ruta).read_text(encoding="utf-8"))
        return dict(d["huellas"]) if d["run_id"] == ultimo_run["id"] else {}
    except (OSError, ValueError, KeyError, TypeError):
        return {}


def guardar_huellas(ruta, run_id, huellas: dict) -> None:
    if ruta:
        Path(ruta).parent.mkdir(parents=True, exist_ok=True)
        Path(ruta).write_text(json.dumps({"run_id": run_id, "huellas": huellas}),
                              encoding="utf-8")


# Lo que puede moverse un dia ya guardado sin que haya cambiado nada: Yahoo no
# contesta dos veces lo mismo al centimo (hasta 9 EUR en una cartera de 25.000).
TOLERANCIA = 0.0005
EN_EUROS = ("portfolio", "pnl", "cash_flow")


def pasado_cambiado(guardadas: list, nuevas: list) -> str | None:
    """Si el motor da ahora otro valor para dias que ya no se iban a reescribir.

    Cada serie es un acumulado: si se corrige un movimiento de hace meses, cambia
    de nivel ENTERA. Escribir solo la cola pega el nivel nuevo al viejo y deja un
    escalon que nadie gano (25/12/2026: el YTD decia +14,80% y eran unos 7 u 8).

    Recibe las filas de los dias justo ANTERIORES a la cola: las que hay en la
    base de datos y las recien calculadas. Devuelve el motivo, o None si casan.
    """
    def por_clave(filas):
        return {(f["account_id"], f["series"], str(f["date"])[:10]): float(f["value"])
                for f in filas}

    antes, ahora = por_clave(guardadas), por_clave(nuevas)
    if set(antes) != set(ahora):
        cuenta, serie, dia = min(set(antes) ^ set(ahora))
        return f"{serie} del {dia} esta solo en un lado"
    for (cuenta, serie, dia), a in sorted(antes.items()):
        b = ahora[(cuenta, serie, dia)]
        if serie in EN_EUROS:
            # En proporcion a la cartera: un P&L de 3 EUR no tiene escala propia.
            margen = max(1.0, TOLERANCIA * abs(ahora.get((cuenta, "portfolio", dia), 0.0)))
        else:
            # Un % acumulado: lo que cuenta es el factor de crecimiento.
            margen = TOLERANCIA * max(1.0, 100 + abs(a))
        if abs(a - b) > margen:
            return f"{serie} del {dia} ha cambiado"
    return None


class Tareas:
    """Una tarea por tabla, en paralelo, cada hilo con SU cliente.

    El cliente de Supabase va por HTTP/2 y compartir una conexion entre hilos
    rompe de forma intermitente.
    """

    def __init__(self, crear_cliente, user_id: str, previas: dict):
        self._crear = crear_cliente
        self._user = user_id
        self._previas = previas
        self._local = threading.local()
        self._tareas = []
        self.huellas = {}

    def _sb(self):
        if not hasattr(self._local, "sb"):
            self._local.sb = self._crear()
        return self._local.sb

    def _anadir(self, tabla, n, clave, h, escribir):
        self.huellas[clave] = h
        igual = self._previas.get(clave) == h
        self._tareas.append((tabla, n, None if igual else escribir))

    # -- tablas de estado: se reemplazan enteras -----------------------------
    def snapshot(self, tabla: str, filas: list) -> None:
        self._anadir(tabla, len(filas), tabla, huella(filas),
                     lambda: self._reemplazar(tabla, filas))

    def _reemplazar(self, tabla, filas):
        self._sb().table(tabla).delete().eq("user_id", self._user).execute()
        if filas:
            self._sb().table(tabla).insert(filas).execute()

    # -- tablas que se acumulan ----------------------------------------------
    def upsert(self, tabla: str, filas: list, on_conflict: str, despues=None,
               lote: int = 5000) -> None:
        def escribir():
            for i in range(0, len(filas), lote):
                self._sb().table(tabla).upsert(
                    filas[i:i + lote], on_conflict=on_conflict).execute()
            if despues:
                despues(self._sb())
        self._anadir(tabla, len(filas), tabla, huella(filas), escribir)

    # -- velas: se reemplazan por DIAS ---------------------------------------
    def por_dias(self, tabla: str, filas: list, col: str = "ts") -> None:
        """De las cinco sesiones, normalmente solo cambia la de hoy. `col` es un
        instante ISO en UTC."""
        dias = {}
        for f in filas:
            dias.setdefault(f[col][:10], []).append(f)
        nuevas = {d: huella(v) for d, v in dias.items()}
        previas = self._previas.get(tabla)
        previas = previas if isinstance(previas, dict) else None
        cambian = [d for d in sorted(set(nuevas) | set(previas or {}))
                   if (previas or {}).get(d) != nuevas.get(d)]
        self.huellas[tabla] = nuevas

        if previas is None or len(cambian) >= len(nuevas):
            def escribir():
                self._reemplazar(tabla, filas)
        else:
            def escribir():
                for d in cambian:
                    sig = (date.fromisoformat(d) + timedelta(days=1)).isoformat()
                    (self._sb().table(tabla).delete().eq("user_id", self._user)
                     .gte(col, f"{d}T00:00:00+00:00")
                     .lt(col, f"{sig}T00:00:00+00:00").execute())
                    if dias.get(d):
                        self._sb().table(tabla).insert(dias[d]).execute()
        self._tareas.append((tabla, len(filas), escribir if cambian or previas is None else None))

    def ejecutar(self) -> dict:
        def una(t):
            tabla, _, escribir = t
            t0 = time.perf_counter()
            if escribir:
                escribir()
            dt = f"{time.perf_counter() - t0:5.2f}s" if escribir else "sin cambios"
            print(f"  [t] {tabla:<24} {dt}", flush=True)
        with ThreadPoolExecutor(max_workers=HILOS) as ex:
            # list() para que el primer fallo se lance aqui y el sync acabe en error.
            list(ex.map(una, self._tareas))
        return {tabla: n for tabla, n, _ in self._tareas}
