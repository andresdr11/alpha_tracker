"""Pruebas del diccionario de sectores. Sin red."""

import unittest

import sectores
from sectores import sector_de, sin_clasificar, tipo_de


class TestContraElTreemap(unittest.TestCase):
    """Las empresas que se leen en el treemap de Finviz, en su sector."""

    ESPERADO = {
        'Technology': 'NVDA MSFT AAPL AVGO AMD INTC MU CRM NOW ADBE ORCL ADP UBER PLTR CSCO IBM',
        'Financial': 'JPM BAC WFC V MA BRK.B GS MS BLK SCHW AXP PYPL HOOD SOFI COIN',
        'Healthcare': 'LLY JNJ ABBV MRK UNH PFE ABT TMO ISRG AMGN GILD VRTX',
        'Industrials': 'GE RTX CAT HON UNP BA LMT DE UPS',
        'Consumer Cyclical': 'AMZN TSLA HD LOW MCD NKE SBUX BKNG ABNB BABA',
        'Consumer Defensive': 'WMT COST PG KO PEP PM MO MDLZ TGT',
        'Communication Services': 'GOOGL GOOG META NFLX DIS T VZ TMUS APP',
        'Energy': 'XOM CVX COP SLB EOG',
        'Utilities': 'NEE SO DUK AEP',
        'Real Estate': 'PLD AMT EQIX SPG O WELL',
        'Basic Materials': 'LIN SHW NEM FCX APD',
    }

    def test_cada_empresa_del_treemap_cae_en_su_sector(self):
        for sector, tickers in self.ESPERADO.items():
            for t in tickers.split():
                with self.subTest(ticker=t):
                    self.assertEqual(sector_de(t), sector)

    def test_los_once_sectores_estan_todos_cubiertos(self):
        usados = set(sectores.SECTOR_POR_TICKER.values())
        self.assertEqual(usados, set(sectores.SECTORES_ACCION))

    def test_amazon_es_consumer_cyclical_no_technology(self):
        # La celda 17 antigua lo tenia en Technology.
        self.assertEqual(sector_de('AMZN'), 'Consumer Cyclical')


class TestNombresDeTicker(unittest.TestCase):
    def test_una_clase_de_accion_no_se_confunde_con_una_bolsa(self):
        self.assertEqual(sector_de('BRK.B'), 'Financial')
        self.assertEqual(sector_de('BF.B'), 'Consumer Defensive')

    def test_yahoo_escribe_la_clase_con_guion(self):
        self.assertEqual(sector_de('BRK-B'), 'Financial')
        self.assertEqual(sector_de('BF-B'), 'Consumer Defensive')

    def test_el_ticker_con_bolsa_conocida_gana_al_pelado(self):
        # SAN es Santander en NYSE y Sanofi en Paris: cada uno con su sufijo.
        self.assertEqual(sector_de('SAN.MC'), 'Financial')
        self.assertEqual(sector_de('SAN.PA'), 'Healthcare')

    def test_una_accion_americana_en_bolsa_europea_se_resuelve_pelada(self):
        self.assertEqual(sector_de('AMZN.DE'), 'Consumer Cyclical')
        self.assertEqual(sector_de('NVDA.XGAT'), 'Technology')

    def test_mayusculas_y_espacios_no_importan(self):
        self.assertEqual(sector_de(' nvda '), 'Technology')

    def test_novo_nordisk_por_los_nombres_que_ha_tenido(self):
        for t in ('NOVC.XGAT', 'NOVO-B.CO', 'NVO'):
            with self.subTest(ticker=t):
                self.assertEqual(sector_de(t), 'Healthcare')

    def test_desconocido_es_other(self):
        self.assertEqual(sector_de('ZZZZ'), 'Other')
        self.assertEqual(sector_de(None), 'Other')
        self.assertEqual(sector_de(''), 'Other')


class TestFondos(unittest.TestCase):
    def test_un_indice_amplio_es_diversified(self):
        for t in ('EUNL.XGAT', 'IWDA', 'VWCE', 'QQQ', 'SXR8', 'MYNQ100'):
            with self.subTest(ticker=t):
                self.assertEqual(sector_de(t), 'Diversified')

    def test_un_etf_sectorial_lleva_el_sector_que_replica(self):
        self.assertEqual(sector_de('XLK'), 'Technology')
        self.assertEqual(sector_de('SMH'), 'Technology')
        self.assertEqual(sector_de('XLE'), 'Energy')

    def test_las_mineras_de_oro_son_basic_materials_pero_el_oro_fisico_no(self):
        self.assertEqual(sector_de('GDX.MI'), 'Basic Materials')
        self.assertEqual(sector_de('GLD'), 'Commodities')
        self.assertEqual(sector_de('SGLN'), 'Commodities')

    def test_renta_fija(self):
        self.assertEqual(sector_de('AGG'), 'Fixed Income')

    def test_un_fondo_de_gestora_sin_ticker_se_reconoce_por_isin(self):
        self.assertEqual(sector_de('MYNQ100X', isin='isin:ES0165265002'), 'Diversified')
        self.assertEqual(sector_de(None, isin='ES0165265002'), 'Diversified')

    def test_el_isin_gana_al_nombre(self):
        self.assertEqual(
            sector_de('X', isin='ES0165265002', nombre='Bond Fund'), 'Diversified')

    def test_un_fondo_desconocido_se_clasifica_por_el_nombre(self):
        self.assertEqual(sector_de('F1', nombre='MyInvestor S&P 500 Index FI'), 'Diversified')
        self.assertEqual(sector_de('F2', nombre='Amundi Global Bond Fund'), 'Fixed Income')
        self.assertEqual(sector_de('F3', nombre='iShares Global Healthcare ETF'), 'Healthcare')

    def test_una_empresa_con_gold_en_el_nombre_no_es_un_fondo(self):
        # No parece fondo (ni ETF, ni Index, ni UCITS...): no se mira el nombre.
        self.assertEqual(sector_de('XYZGOLD', nombre='Gold Fields Ltd'), 'Other')


class TestLoQueSalioEnOther(unittest.TestCase):
    """Las tres posiciones que aparecieron en 'Other', tal como llegan."""

    def test_fidelity_msci_world_es_un_fondo_diversified(self):
        nombre = 'Fidelity MSCI World Index Fund'
        self.assertEqual(sector_de('FIDMW', None, nombre), 'Diversified')
        self.assertEqual(tipo_de('FIDMW', None, nombre), 'fund')

    def test_myinvestor_nasdaq_100_por_isin_y_por_nombre(self):
        self.assertEqual(sector_de('ZZ9', 'isin:ES0165265002', 'MyInvestor Nasdaq 100'), 'Diversified')
        self.assertEqual(sector_de('ZZ9', None, 'MyInvestor Nasdaq 100'), 'Diversified')
        self.assertEqual(tipo_de('ZZ9', 'isin:ES0165265002', 'MyInvestor Nasdaq 100'), 'fund')

    def test_bloom_energy_es_una_accion_industrial(self):
        self.assertEqual(sector_de('BE', None, 'Bloom Energy'), 'Industrials')
        self.assertEqual(tipo_de('BE', None, 'Bloom Energy'), 'stock')

    def test_una_palabra_suelta_no_cambia_el_sector_de_un_fondo(self):
        # 'oil' dentro de otra palabra o 'media' dentro de 'intermediate'.
        self.assertEqual(sector_de('ZZ8', None, 'Fund Spoiled Index'), 'Diversified')
        self.assertEqual(sector_de('ZZ8', None, 'iShares Intermediate Index'), 'Diversified')


class TestTipo(unittest.TestCase):
    def test_acciones(self):
        for t in ('NVDA', 'AMZN', 'BRK.B', 'NOVC.XGAT', 'OHLA.MC', 'AMZN.DE'):
            with self.subTest(ticker=t):
                self.assertEqual(tipo_de(t), 'stock')

    def test_fondos_y_etf(self):
        for t in ('EUNL.XGAT', 'IWDA', 'QQQ', 'GDX.MI', 'XLK', 'GLD', 'AGG'):
            with self.subTest(ticker=t):
                self.assertEqual(tipo_de(t), 'fund')

    def test_un_etf_sectorial_es_fondo_aunque_su_sector_sea_uno_de_accion(self):
        self.assertEqual(tipo_de('XLK'), 'fund')
        self.assertEqual(sector_de('XLK'), 'Technology')
        self.assertEqual(tipo_de('GDX.MI'), 'fund')
        self.assertEqual(sector_de('GDX.MI'), 'Basic Materials')

    def test_lo_desconocido_es_stock(self):
        self.assertEqual(tipo_de('ZZZZ'), 'stock')
        self.assertEqual(tipo_de(None), 'stock')

    def test_una_empresa_con_gold_en_el_nombre_es_stock(self):
        self.assertEqual(tipo_de('XYZGOLD', None, 'Gold Fields Ltd'), 'stock')


class TestDiccionario(unittest.TestCase):
    def test_un_ticker_en_dos_sectores_no_carga(self):
        # `_construir` lanza al importar: si esta prueba corre, no hay ninguno.
        # Se comprueba el mecanismo con un diccionario artificial.
        original = sectores._POR_SECTOR
        try:
            sectores._POR_SECTOR = {'Technology': 'AAA', 'Energy': 'AAA'}
            with self.assertRaises(ValueError):
                sectores._construir()
        finally:
            sectores._POR_SECTOR = original

    def test_acciones_y_fondos_no_comparten_ticker(self):
        comunes = set(sectores.SECTOR_POR_TICKER) & set(sectores._FONDOS_POR_TICKER)
        self.assertEqual(comunes, set())

    def test_todo_valor_es_un_sector_conocido(self):
        validos = set(sectores.SECTORES_ACCION) | {
            sectores.DIVERSIFIED, sectores.COMMODITIES, sectores.FIXED_INCOME}
        for d in (sectores.SECTOR_POR_TICKER, sectores._FONDOS_POR_TICKER,
                  sectores._FONDOS_POR_ISIN):
            self.assertLessEqual(set(d.values()), validos)

    def test_un_override_manda_sobre_todo(self):
        sectores.OVERRIDES['NVDA'] = 'Diversified'
        try:
            self.assertEqual(sector_de('NVDA'), 'Diversified')
        finally:
            del sectores.OVERRIDES['NVDA']


class TestSinClasificar(unittest.TestCase):
    def test_lista_lo_que_cae_en_other_y_no_la_caja(self):
        pos = [
            {'ticker': 'NOW'}, {'ticker': 'ZZZZ'}, {'ticker': 'Cash'},
            {'ticker': 'QQ9', 'description': 'Nasdaq 100 Index Fund'},
        ]
        self.assertEqual(sin_clasificar(pos), ['ZZZZ'])


if __name__ == '__main__':
    unittest.main()
