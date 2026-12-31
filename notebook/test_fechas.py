"""Pruebas de la fecha de una barra de Yahoo. Sin red."""

import datetime
import unittest

from fechas import fecha_de_barra


def _utc(y, mo, d, h, mi=0):
    return int(datetime.datetime(y, mo, d, h, mi, tzinfo=datetime.timezone.utc).timestamp())


class TestFechaDeBarra(unittest.TestCase):
    def test_una_barra_de_divisas_de_verano_es_del_dia_de_londres_no_del_anterior(self):
        # 00:00 hora de Londres del 10/07 = 23:00 UTC del 09/07 (BST).
        ts = _utc(2026, 7, 9, 23)
        self.assertEqual(fecha_de_barra(ts, 'Europe/London'), datetime.date(2026, 7, 10))

    def test_la_misma_barra_en_invierno_ya_viene_a_medianoche_utc(self):
        ts = _utc(2026, 1, 15, 0)
        self.assertEqual(fecha_de_barra(ts, 'Europe/London'), datetime.date(2026, 1, 15))

    def test_una_accion_americana_es_del_dia_de_su_apertura(self):
        # 14:30 UTC = 09:30 en Nueva York.
        ts = _utc(2026, 11, 20, 14, 30)
        self.assertEqual(fecha_de_barra(ts, 'America/New_York'), datetime.date(2026, 11, 20))

    def test_un_mercado_europeo(self):
        ts = _utc(2026, 11, 20, 8)
        self.assertEqual(fecha_de_barra(ts, 'Europe/Berlin'), datetime.date(2026, 11, 20))

    def test_sin_zona_cae_a_utc_igual_en_cualquier_maquina(self):
        ts = _utc(2026, 7, 9, 23)
        self.assertEqual(fecha_de_barra(ts), datetime.date(2026, 7, 9))
        self.assertEqual(fecha_de_barra(ts, None), datetime.date(2026, 7, 9))

    def test_una_zona_desconocida_no_rompe_y_cae_a_utc(self):
        ts = _utc(2026, 7, 9, 23)
        self.assertEqual(fecha_de_barra(ts, 'Mercurio/Caloris'), datetime.date(2026, 7, 9))

    def test_no_depende_de_la_zona_de_la_maquina(self):
        # Mismo instante, dos zonas de mercado: el resultado solo lo fija la zona
        # del MERCADO. Si alguien volviera a `fromtimestamp(ts)` a secas, esto
        # seguiria pasando en una maquina y fallaria en otra: por eso el fallback
        # tambien es UTC explicito y no la hora local.
        ts = _utc(2026, 7, 9, 23, 30)
        self.assertEqual(fecha_de_barra(ts, 'Europe/London'), datetime.date(2026, 7, 10))
        self.assertEqual(fecha_de_barra(ts, 'America/New_York'), datetime.date(2026, 7, 9))


class InicioHistorico(unittest.TestCase):
    def test_cartera_reciente_no_cambia(self):
        from fechas import INICIO_HISTORICO, inicio_historico
        self.assertEqual(inicio_historico([]), INICIO_HISTORICO)
        self.assertEqual(inicio_historico([{'trade_date': '2023-04-12T10:00:00+00:00'}]), INICIO_HISTORICO)

    def test_cartera_mas_vieja(self):
        from fechas import inicio_historico
        movs = [{'trade_date': '2024-01-10'}, {'trade_date': None}, {'trade_date': '2019-03-04T00:00:00+00:00'}]
        self.assertEqual(inicio_historico(movs), '2019-02-25')


if __name__ == '__main__':
    unittest.main()
