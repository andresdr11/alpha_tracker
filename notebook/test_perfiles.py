"""python notebook/test_perfiles.py"""

import unittest

from perfiles import etiquetar


class TestPerfiles(unittest.TestCase):
    YAHOO = {'sector': 'Financial Services', 'pais': 'Poland', 'tipo': 'EQUITY'}

    def test_el_diccionario_manda_y_no_se_pregunta(self):
        def no():
            raise AssertionError('no hacia falta preguntar')
        self.assertEqual(etiquetar('AMZN', None, 'Amazon.com Inc', no),
                         ('Consumer Cyclical', 'United States', 'stock'))

    def test_lo_que_falta_lo_pone_yahoo_con_nuestros_nombres(self):
        self.assertEqual(etiquetar('ZZZQ', None, 'Zeta Holdings', lambda: self.YAHOO),
                         ('Financial', 'Poland', 'stock'))

    def test_un_etf_desconocido_es_un_fondo(self):
        self.assertEqual(etiquetar('ZZZQ', None, 'Zeta', lambda: {'tipo': 'ETF'}),
                         ('Other', 'Global', 'fund'))

    def test_sin_respuesta_sigue_siendo_other(self):
        for r in (None, {}, {'sector': 'Magia', 'pais': None}):
            self.assertEqual(etiquetar('ZZZQ', None, 'Zeta', lambda: r), ('Other', 'Other', 'stock'))


if __name__ == '__main__':
    unittest.main(verbosity=2)
