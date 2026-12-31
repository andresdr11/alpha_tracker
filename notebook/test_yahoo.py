"""python notebook/test_yahoo.py   Sin red: se sustituye la llamada."""

import unittest
from unittest import mock

import brokers
import yahoo


def _res(moneda, cierres, dividendos=None):
    return {'meta': {'currency': moneda, 'exchangeTimezoneName': 'Europe/London'},
            'timestamp': [1767605400 + 86400 * i for i in range(len(cierres))],
            'indicators': {'quote': [{'close': cierres}]},
            'events': {'dividends': dividendos or {}}}


class TestMonedasMenores(unittest.TestCase):
    """Londres cotiza en peniques: fuera de yahoo.py solo se ven libras."""

    def _con(self, res, f, *args):
        with mock.patch.object(yahoo, '_chart', return_value=(res, None)):
            return f(*args)

    def test_el_precio_en_peniques_sale_en_libras(self):
        precios, moneda, err = self._con(_res('GBp', [8012.5, 7990.0]), yahoo.diario, 'X.L', '2026-01-01')
        self.assertEqual((list(precios.values()), moneda, err), ([80.125, 79.9], 'GBP', None))

    def test_lo_demas_no_cambia(self):
        precios, moneda, _ = self._con(_res('USD', [210.1234]), yahoo.diario, 'X', '2026-01-01')
        self.assertEqual((list(precios.values()), moneda), ([210.1234], 'USD'))

    def test_tambien_los_dividendos_y_las_velas(self):
        div = self._con(_res('GBp', [100], {'1': {'amount': 45.0, 'date': 1}}), yahoo.dividendos, 'X.L')
        self.assertEqual(div, {'1': {'amount': 0.45, 'date': 1}})
        self.assertEqual([p for _, p in self._con(_res('GBp', [100.0]), yahoo.intradia, 'X.L')], [1.0])

    def test_el_broker_tambien_puede_mandar_peniques(self):
        r = brokers._tag({'type': 'BUY', 'units': 10, 'price': 800.0, 'amount': -8000.0,
                          'currency': {'code': 'GBX'}}, {'account_id': 'a', 'broker': 'X'})
        self.assertEqual((r['units'], r['price'], r['amount'], r['currency']), (10, 8.0, -80.0, {'code': 'GBP'}))


class TestPerfil(unittest.TestCase):
    def test_nunca_lanza(self):
        yahoo._sesion.cache_clear()
        with mock.patch.object(yahoo.requests.Session, 'get', side_effect=OSError('sin red')) as pedir:
            self.assertIsNone(yahoo.perfil('AMZN'))
        pedir.assert_called()

    def test_lee_sector_pais_y_tipo(self):
        sesion = mock.Mock()
        sesion.get.return_value.json.return_value = {'quoteSummary': {'result': [
            {'assetProfile': {'sector': 'Energy', 'country': 'Poland'}, 'quoteType': {'quoteType': 'EQUITY'}}]}}
        with mock.patch.object(yahoo, '_sesion', return_value=(sesion, 'x')):
            self.assertEqual(yahoo.perfil('X'), {'sector': 'Energy', 'pais': 'Poland', 'tipo': 'EQUITY'})


if __name__ == '__main__':
    unittest.main(verbosity=2)
