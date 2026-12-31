"""Pruebas del diccionario de paises. Sin red."""

import unittest

import paises
from paises import pais_de, sin_pais
from sectores import SECTOR_POR_TICKER, _FONDOS_POR_TICKER


class TestCartera(unittest.TestCase):
    def test_lo_que_hay_o_ha_habido_en_cartera(self):
        for ticker, isin, nombre, pais in (
            ('AMZN', 'isin:US0231351067', 'Amazon.com Inc', 'United States'),
            ('NVDA', 'isin:US67066G1040', 'NVIDIA Corp', 'United States'),
            ('NOW', None, 'ServiceNow Inc', 'United States'),
            ('HOOD', None, 'Robinhood Markets Inc', 'United States'),
            ('BE', 'broker:123', 'Bloom Energy Corp', 'United States'),
            ('VST', None, 'Vistra Corp', 'United States'),
            ('BRK.B', None, 'Berkshire Hathaway', 'United States'),
            ('BABA', 'isin:US01609W1027', 'Alibaba Group ADR', 'China'),
            ('NOVC.XGAT', 'isin:DK0062498333', '23', 'Denmark'),
            ('OHLA.MC', None, 'Obrascon Huarte Lain', 'Spain'),
            ('GDX.MI', 'isin:IE00BQQP9F84', 'VanEck Gold Miners UCITS ETF', 'Global'),
            ('EUNL.XGAT', None, 'iShares Core MSCI World', 'Global'),
            ('MYNQ100', 'isin:ES0165265002', 'MyInvestor Nasdaq 100', 'United States'),
            ('IE00BYX5NX33', 'isin:IE00BYX5NX33', 'Fidelity MSCI World Index Fund P-ACC-EUR', 'Global'),
        ):
            with self.subTest(ticker=ticker):
                self.assertEqual(pais_de(ticker, isin, nombre), pais)


class TestAcciones(unittest.TestCase):
    def test_el_pais_es_el_de_la_empresa_no_el_de_la_bolsa_ni_el_del_papel(self):
        self.assertEqual(pais_de('TSM', 'US8740391003'), 'Taiwan')         # ADR
        self.assertEqual(pais_de('ACN', 'IE00B4BNMY34'), 'United States')  # sede fiscal
        self.assertEqual(pais_de('NVDA.DE', 'US67066G1040'), 'United States')
        self.assertEqual(pais_de('BABA.XGAT', 'US01609W1027'), 'China')

    def test_el_ticker_pelado_puede_ser_otra_empresa(self):
        self.assertEqual(pais_de('SAN'), 'Spain')
        self.assertEqual(pais_de('SAN.MC'), 'Spain')
        self.assertEqual(pais_de('SAN.PA'), 'France')
        self.assertEqual(pais_de('MRK.DE'), 'Germany')
        self.assertEqual(pais_de('MRK'), 'United States')
        self.assertEqual(pais_de('SAN.XGAT', 'FR0000120578'), 'France')

    def test_la_clase_de_accion_no_es_una_bolsa(self):
        for t in ('BRK.B', 'BRK-B', 'BF.B'):
            self.assertEqual(pais_de(t), 'United States')

    def test_sin_estar_en_ninguna_lista_manda_el_isin_y_luego_la_bolsa(self):
        self.assertEqual(pais_de('ZZZZ', 'isin:SE0000000001'), 'Sweden')
        self.assertEqual(pais_de('ZZZZ.LS'), 'Portugal')
        self.assertEqual(pais_de('ZZZZ', 'KYG000000000'), 'Other')  # un paraiso no es un pais
        self.assertEqual(pais_de('ZZZZ.XGAT'), 'Other')             # en Tradegate hay de todo


class TestFondos(unittest.TestCase):
    def test_un_fondo_es_de_donde_invierte(self):
        for nombre, pais in (
            ('Vanguard S&P 500 UCITS ETF', 'United States'),
            ('Amundi MSCI Emerging Markets', 'Emerging Markets'),
            ('iShares Core MSCI Europe', 'Europe'),
            ('Fondo Ibex 35 Index', 'Spain'),
            ('MSCI World ex USA Index Fund', 'Global'),
            ('Cartera Renta Variable FI', 'Global'),
        ):
            with self.subTest(nombre=nombre):
                self.assertEqual(pais_de('ZZ9', None, nombre), pais)


class TestTablas(unittest.TestCase):
    def test_todo_lo_listado_existe_en_sectores(self):
        # Un ticker de fuera sin sector no se consultaria nunca: seria una errata.
        sobran = {t for t in paises.PAIS_POR_TICKER if t not in SECTOR_POR_TICKER} - {'NOVC'}
        self.assertEqual(sobran, set())
        self.assertLessEqual(set(paises.PAIS_POR_FONDO), set(_FONDOS_POR_TICKER))

    def test_ninguna_accion_de_sectores_se_queda_sin_pais(self):
        self.assertEqual([t for t in SECTOR_POR_TICKER if pais_de(t) == 'Other'], [])

    def test_un_override_manda_sobre_todo(self):
        paises.OVERRIDES['GDX.MI'] = 'Canada'
        try:
            self.assertEqual(pais_de('GDX.MI', 'isin:IE00BQQP9F84'), 'Canada')
        finally:
            del paises.OVERRIDES['GDX.MI']

    def test_sin_pais_lista_lo_que_falta_y_no_la_caja(self):
        self.assertEqual(sin_pais([{'ticker': 'NOW'}, {'ticker': 'Cash'}, {'ticker': 'ZZZZ'}]), ['ZZZZ'])


if __name__ == '__main__':
    unittest.main()
