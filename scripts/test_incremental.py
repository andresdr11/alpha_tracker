"""La base de datos tiene que quedar IGUAL que reescribiendolo todo. Sin red."""
import contextlib
import copy
import io
import tempfile
import threading
import unittest
from pathlib import Path
from unittest import mock

from postgrest.exceptions import APIError

import push_to_supabase
from incremental import Tareas, guardar_huellas, leer_huellas, pasado_cambiado

U = "u1"


class BD:
    """Supabase de mentira: tablas en memoria y cuenta de escrituras."""

    def __init__(self):
        self.t, self.escritas, self.lock = {}, [], threading.Lock()

    def cliente(self):
        return self

    def table(self, n):
        return _Q(self, n)


class _Q:
    def __init__(self, bd, n):
        self.bd, self.n, self.f, self.op = bd, n, [], None

    def delete(self):
        self.op = ("delete",)
        return self

    def insert(self, filas):
        self.op = ("insert", copy.deepcopy(filas))
        return self

    def upsert(self, filas, on_conflict):
        self.op = ("upsert", copy.deepcopy(filas), on_conflict.split(","))
        return self

    def eq(self, c, v):
        self.f.append(lambda r: r[c] == v)
        return self

    def gte(self, c, v):
        self.f.append(lambda r: r[c] >= v)
        return self

    def lt(self, c, v):
        self.f.append(lambda r: r[c] < v)
        return self

    def execute(self):
        with self.bd.lock:
            filas = self.bd.t.setdefault(self.n, [])
            if self.op[0] == "delete":
                filas[:] = [r for r in filas if not all(f(r) for f in self.f)]
                return
            self.bd.escritas.append((self.n, len(self.op[1])))
            if self.op[0] == "upsert":
                k = self.op[2]
                nuevas = {tuple(r[c] for c in k) for r in self.op[1]}
                filas[:] = [r for r in filas if tuple(r[c] for c in k) not in nuevas]
            filas += self.op[1]


def velas(dias, n=3, caja=0.0):
    return [{"user_id": U, "account_id": a, "series": "portfolio",
             "ts": f"{d}T{14 + i}:00:00+00:00", "value": 100 + i + caja}
            for d in dias for a in ("ALL", "x") for i in range(n)]


def orden(filas):
    return sorted(map(str, (sorted(f.items()) for f in filas)))


D = ["2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22"]


class IncrementalTest(unittest.TestCase):
    def setUp(self):
        self.bd, self.previas = BD(), {}

    def sync(self, mov, vel, serie=()):
        self.bd.escritas.clear()
        t = Tareas(self.bd.cliente, U, self.previas)
        t.snapshot("transactions", mov)
        t.por_dias("intraday_series", vel)
        t.upsert("daily_series", list(serie), "user_id,date")
        with contextlib.redirect_stdout(io.StringIO()):
            n = t.ejecutar()
        self.previas = t.huellas
        self.assertEqual(orden(self.bd.t.get("transactions", [])), orden(mov))
        self.assertEqual(orden(self.bd.t.get("intraday_series", [])), orden(vel))
        return n

    MOV = [{"user_id": U, "id": i} for i in range(4)]

    def test_sin_cambios_no_escribe_nada_y_cuenta_lo_mismo(self):
        a = self.sync(self.MOV, velas(D))
        b = self.sync(self.MOV, velas(D))
        self.assertEqual(self.bd.escritas, [])
        self.assertEqual(a, b)

    def test_solo_crece_hoy(self):
        self.sync(self.MOV, velas(D[:4]) + velas(D[4:], 1))
        self.sync(self.MOV, velas(D))
        self.assertEqual(self.bd.escritas, [("intraday_series", 6)])

    def test_dia_nuevo_entra_y_el_viejo_sale(self):
        self.sync(self.MOV, velas(D[:4]))
        self.sync(self.MOV, velas(D[1:]))
        self.assertEqual(self.bd.escritas, [("intraday_series", 6)])

    def test_si_cambia_la_caja_cambian_todos_los_dias(self):
        self.sync(self.MOV, velas(D))
        self.sync(self.MOV, velas(D, caja=50))

    def test_se_queda_sin_velas(self):
        self.sync(self.MOV, velas(D))
        self.sync(self.MOV, [])
        self.sync(self.MOV, velas(D))

    def test_un_movimiento_mas(self):
        self.sync(self.MOV, velas(D))
        self.sync(self.MOV + [{"user_id": U, "id": 9}], velas(D))
        self.assertEqual(self.bd.escritas, [("transactions", 5)])

    def test_no_toca_las_filas_de_otro_usuario(self):
        otro = {"user_id": "u2", "account_id": "ALL", "series": "portfolio",
                "ts": "2026-12-22T14:00:00+00:00", "value": 1}
        self.sync(self.MOV, velas(D[:4]))
        self.bd.t["intraday_series"].append(otro)
        t = Tareas(self.bd.cliente, U, self.previas)
        t.por_dias("intraday_series", velas(D))
        with contextlib.redirect_stdout(io.StringIO()):
            t.ejecutar()
        self.assertIn(otro, self.bd.t["intraday_series"])

    def test_un_fallo_en_una_tabla_rompe_el_sync(self):
        t = Tareas(self.bd.cliente, U, {})

        def rompe(_):
            raise RuntimeError("sin red")
        t.snapshot("transactions", self.MOV)
        t.upsert("daily_series", [{"user_id": U, "date": "x"}], "user_id,date", rompe)
        with self.assertRaises(RuntimeError), contextlib.redirect_stdout(io.StringIO()):
            t.ejecutar()


def fila(serie, dia, valor, cuenta="ALL"):
    return {"account_id": cuenta, "series": serie, "date": dia, "value": valor}


class PasadoCambiadoTest(unittest.TestCase):
    BASE = [fila("portfolio", "2026-11-24", 25000), fila("pnl", "2026-11-24", 4700),
            fila("twr", "2026-11-24", 60.0), fila("sp500", "2026-11-24", 66.0)]

    def con(self, serie, valor):
        return [{**f, "value": valor} if f["series"] == serie else f for f in self.BASE]

    def test_igual_o_con_el_ruido_de_yahoo_casa(self):
        self.assertIsNone(pasado_cambiado(self.BASE, list(reversed(self.BASE))))
        self.assertIsNone(pasado_cambiado(self.BASE, self.con("portfolio", 25009)))
        self.assertIsNone(pasado_cambiado(self.BASE, self.con("twr", 60.06)))

    def test_el_escalon_de_navidad(self):
        # El TWR acumulado cambia de nivel un 6%: el YTD salia al doble.
        self.assertIn("twr del 2026-11-24", pasado_cambiado(self.BASE, self.con("twr", 70.0)))

    def test_un_movimiento_antiguo_corregido(self):
        self.assertIn("pnl", pasado_cambiado(self.BASE, self.con("pnl", 4720)))

    def test_un_dia_que_falta_o_que_sobra(self):
        self.assertIn("solo en un lado", pasado_cambiado(self.BASE[:3], self.BASE))
        self.assertIn("solo en un lado", pasado_cambiado(self.BASE, self.BASE[:3]))
        self.assertIsNone(pasado_cambiado([], []))

    def test_cada_cuenta_con_su_escala(self):
        # 5 EUR no son nada en 25.000 y si en una cuenta de 390.
        a = [fila("portfolio", "2026-11-24", 390, "ibkr"), fila("pnl", "2026-11-24", 10, "ibkr")]
        b = [a[0], {**a[1], "value": 15}]
        self.assertIsNotNone(pasado_cambiado(a, b))

    def test_la_fecha_puede_venir_con_hora_y_el_valor_como_texto(self):
        self.assertIsNone(pasado_cambiado([fila("twr", "2026-11-24T00:00:00", "60.0")],
                                          [fila("twr", "2026-11-24", 60)]))


class TablaDeImpuestosTest(unittest.TestCase):
    """La 0019 se pega a mano: hasta entonces el sync tiene que seguir entero."""

    class Sb:
        def __init__(self, codigo=None):
            self.codigo = codigo

        def table(self, n):
            return self

        select = limit = lambda self, *a: self

        def execute(self):
            if self.codigo:
                raise APIError({"message": "x", "code": self.codigo, "hint": None, "details": None})

    DATOS = {"impuestos": {"dia": "2026-12-27", "avisos": [], "posiciones": [{"ticker": "V"}],
                           "ejercicios": [{"anio": 2025, "a_pagar": 1}, {"anio": 2026, "a_pagar": 2}]}}

    def filas(self, codigo=None, datos=None):
        bd = BD()
        t = Tareas(bd.cliente, U, {})
        with contextlib.redirect_stdout(io.StringIO()), \
                mock.patch.object(push_to_supabase, "SYNC_MODE", "full"):
            t.ejecutar = lambda: {n: k for n, k, _ in t._tareas}
            n = push_to_supabase.sync_all(t, U, self.DATOS if datos is None else datos,
                                          self.Sb(codigo))
        return n, t

    def test_una_fila_por_año_y_las_posiciones_solo_en_el_ultimo(self):
        n, t = self.filas()
        self.assertEqual(n["tax_years"], 2)

    def test_sin_tabla_o_sin_calculo_se_salta_y_no_deja_huella(self):
        for n, t in (self.filas("PGRST205"), self.filas(datos={"impuestos": None})):
            self.assertNotIn("tax_years", n)
            self.assertNotIn("tax_years", t.huellas)
            self.assertIn("positions", n)

    def test_otro_fallo_si_se_ve(self):
        with self.assertRaises(APIError):
            self.filas("PGRST301")


class HuellasTest(unittest.TestCase):
    def test_solo_valen_si_son_del_ultimo_sync_y_fue_bien(self):
        with tempfile.TemporaryDirectory() as d:
            r = Path(d) / "e" / "h.json"
            guardar_huellas(r, 7, {"a": "b"})
            self.assertEqual(leer_huellas(r, {"id": 7, "status": "success"}), {"a": "b"})
            for run in (None, {"id": 8, "status": "success"}, {"id": 7, "status": "error"},
                        {"id": 7, "status": "running"}):
                self.assertEqual(leer_huellas(r, run), {})
            r.write_text("{roto")
            self.assertEqual(leer_huellas(r, {"id": 7, "status": "success"}), {})
            self.assertEqual(leer_huellas(None, {"id": 7, "status": "success"}), {})


if __name__ == "__main__":
    unittest.main()
