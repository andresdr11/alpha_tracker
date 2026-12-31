import json
import os
import tempfile
import unittest
from datetime import date

from estado import Adelantos, Memoria
from salida import Salida


class Base(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.ruta = os.path.join(d.name, 'e', 'x.json')


class AdelantosTest(Base):
    def _uno(self, pide):
        llamadas = []

        def f(s):
            llamadas.append(s)
            return s.lower()
        a = Adelantos({'div': f}, self.ruta)
        r = [a.pedir('div', s) for s in pide]
        a.terminar()
        return r, llamadas

    def test_lo_mismo_con_y_sin_adelanto_y_sin_pedir_dos_veces(self):
        self.assertEqual(self._uno(['A', 'B']), (['a', 'b'], ['A', 'B']))
        r, llamadas = self._uno(['A', 'B'])
        self.assertEqual((r, sorted(llamadas)), (['a', 'b'], ['A', 'B']))

    def test_lo_que_ya_no_se_usa_deja_de_adelantarse(self):
        self._uno(['A', 'B'])
        self._uno(['A', 'C'])
        with open(self.ruta) as f:
            self.assertEqual(json.load(f), [['div', 'A'], ['div', 'C']])

    def test_un_fallo_adelantado_sale_donde_se_pide(self):
        os.makedirs(os.path.dirname(self.ruta))
        with open(self.ruta, 'w') as f:
            f.write('[["div", "A"], ["ya_no_existe", "B"], "basura"]')

        def rompe(s):
            raise RuntimeError(s)
        a = Adelantos({'div': rompe}, self.ruta)
        with self.assertRaises(RuntimeError):
            a.pedir('div', 'A')
        a.terminar()

    def test_varios(self):
        a = Adelantos({'x': lambda s: s * 2})
        self.assertEqual(a.pedir_varios('x', ['a', 'b', 'a']), {'a': 'aa', 'b': 'bb'})
        a.terminar()


class MemoriaTest(Base):
    def _pide(self, valor, hoy=date(2026, 12, 22), **k):
        veces = []
        m = Memoria(self.ruta, hoy=hoy, **k)
        r = m.recordar(['AMZN'], lambda: (veces.append(1), valor)[1])
        m.guardar()
        return r, len(veces)

    def test_recuerda_pero_no_en_full_y_lo_vacio_se_reintenta_al_dia_siguiente(self):
        self.assertEqual(self._pide(None), (None, 1))
        self.assertEqual(self._pide('x'), (None, 0))
        self.assertEqual(self._pide('x', hoy=date(2026, 12, 23)), ('x', 1))
        self.assertEqual(self._pide('y', hoy=date(2026, 12, 30)), ('x', 0))
        self.assertEqual(self._pide('y', completo=True), ('y', 1))


class SalidaTest(Base):
    def test_lo_publicado_es_una_foto_y_el_fichero_es_json(self):
        s = Salida()
        filas = [{'t': '23', 'd': date(2026, 1, 2)}]
        s.publicar(a=filas, b={'ñ': 1.5})
        filas[0]['t'] = 'NOVC'
        s.leer('b')['ñ'] = 0
        s.publicar(b=s.leer('b'), c=None)
        ruta = os.path.join(os.path.dirname(os.path.dirname(self.ruta)), 's.json')
        s.escribir(ruta)
        with open(ruta, encoding='utf-8') as f:
            self.assertEqual(json.load(f), {'a': [{'t': '23', 'd': '2026-01-02'}],
                                            'b': {'ñ': 1.5}, 'c': None})


class CambiarFuncion(unittest.TestCase):
    def test_lo_adelantado_con_la_anterior_no_se_usa(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = os.path.join(d, 'a.json')
            with open(ruta, 'w') as f:
                json.dump([['x', 1], ['y', 1]], f)
            a = Adelantos({'x': lambda n: 'vieja', 'y': lambda n: 'y'}, ruta=ruta)
            a.cambiar('x', lambda n: 'nueva')
            self.assertEqual((a.pedir('x', 1), a.pedir('y', 1)), ('nueva', 'y'))
            a.terminar()


if __name__ == '__main__':
    unittest.main()
