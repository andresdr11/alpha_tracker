import json
import os
import tempfile
import unittest
from datetime import date, timedelta

from historico import DIAS_COLA, Historico, unir

HOY = date(2026, 12, 22)


def serie(desde, hasta, f=lambda i: 100 + i * 0.5):
    out, d, i = {}, desde, 0
    while d <= hasta:
        if d.weekday() < 5:
            out[d.isoformat()] = round(f(i), 4)
        d += timedelta(days=1)
        i += 1
    return out


class Yahoo:
    """Yahoo de mentira: la serie entera, y apunta que le piden."""

    def __init__(self, precios, divisa='USD'):
        self.precios, self.divisa, self.pedidos = precios, divisa, []

    def __call__(self, simbolo, desde):
        self.pedidos.append(desde)
        p = {d: v for d, v in self.precios.items() if d >= desde}
        return (p, self.divisa, None) if p else (None, None, 'sin datos de precio')


INICIO = '2023-04-01'
TODA = serie(date(2023, 4, 1), HOY)


class HistoricoTest(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.ruta = os.path.join(self.dir.name, 'estado', 'historico.json')
        self.addCleanup(self.dir.cleanup)

    def _sync(self, yahoo, hoy=HOY, **k):
        h = Historico(yahoo, INICIO, self.ruta, hoy=hoy, **k)
        r = h.pedir('AMZN')
        h.guardar({'AMZN'})
        return r, h

    def test_sin_nada_guardado_baja_todo(self):
        (p, cur, err), h = self._sync(Yahoo(TODA))
        self.assertEqual((p, cur, err), (TODA, 'USD', None))
        self.assertEqual((h.completos, h.incrementales), (1, 0))

    def test_el_segundo_sync_pide_solo_la_cola_y_da_lo_mismo_que_bajarlo_todo(self):
        ayer = HOY - timedelta(days=1)
        a_medias = {d: v for d, v in TODA.items() if d <= ayer.isoformat()}
        a_medias[ayer.isoformat()] += 3  # la barra de ayer, guardada a media sesion
        self._sync(Yahoo(a_medias), hoy=ayer)
        y = Yahoo(TODA)
        (p, _, _), h = self._sync(y)
        self.assertEqual(p, TODA)
        self.assertEqual(y.pedidos, [(HOY - timedelta(days=DIAS_COLA)).isoformat()])
        self.assertEqual(h.incrementales, 1)

    def test_un_split_tira_lo_guardado_y_baja_todo(self):
        self._sync(Yahoo(TODA))
        partida = {d: round(v / 2, 4) for d, v in TODA.items()}
        (p, _, _), h = self._sync(Yahoo(partida))
        self.assertEqual(p, partida)
        self.assertEqual((h.completos, h.incrementales), (1, 0))

    def test_un_solo_cierre_corregido_en_el_solape_tambien(self):
        self._sync(Yahoo(TODA))
        d = '2026-12-03'
        otra = dict(TODA, **{d: TODA[d] + 0.01})
        (p, _, _), h = self._sync(Yahoo(otra))
        self.assertEqual(p, otra)
        self.assertEqual(h.completos, 1)

    def test_otra_divisa_baja_todo(self):
        self._sync(Yahoo(TODA))
        (_, cur, _), h = self._sync(Yahoo(TODA, 'EUR'))
        self.assertEqual((cur, h.completos), ('EUR', 1))

    def test_guardado_viejo_sin_solape_baja_todo(self):
        viejo = HOY - timedelta(days=60)
        self._sync(Yahoo({d: v for d, v in TODA.items() if d <= viejo.isoformat()}), hoy=viejo)
        (p, _, _), h = self._sync(Yahoo(TODA))
        self.assertEqual((p, h.completos), (TODA, 1))

    def test_mode_full_no_lee_lo_guardado(self):
        self._sync(Yahoo(TODA))
        y = Yahoo(TODA)
        _, h = self._sync(y, completo=True)
        self.assertEqual(y.pedidos, [INICIO])
        self.assertEqual(h.completos, 1)

    def test_fichero_roto_u_otro_inicio_es_como_no_tenerlo(self):
        self._sync(Yahoo(TODA))
        self.assertEqual(Historico(None, '2020-01-01', self.ruta).conocidos, [])
        with open(self.ruta, 'w') as f:
            f.write('{"a medias')
        self.assertEqual(Historico(None, INICIO, self.ruta).conocidos, [])

    def test_si_yahoo_falla_no_se_sirve_lo_guardado_como_si_fuera_de_hoy(self):
        self._sync(Yahoo(TODA))
        h = Historico(lambda s, d: (None, None, 'HTTP 429'), INICIO, self.ruta, hoy=HOY)
        self.assertEqual(h.pedir('AMZN'), (None, None, 'HTTP 429'))

    def test_solo_se_guarda_lo_usado(self):
        h = Historico(Yahoo(TODA), INICIO, self.ruta, hoy=HOY)
        h.pedir('AMZN'), h.pedir('VIEJA')
        h.guardar({'AMZN'})
        with open(self.ruta) as f:
            self.assertEqual(list(json.load(f)['simbolos']), ['AMZN'])

    def test_un_dia_que_yahoo_retira_de_la_ventana_se_va(self):
        cola = {d: v for d, v in TODA.items() if d >= '2026-11-22' and d != '2026-12-18'}
        self.assertNotIn('2026-12-18', unir(TODA, cola))


if __name__ == '__main__':
    unittest.main()
