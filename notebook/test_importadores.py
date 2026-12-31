"""Pruebas de los importadores por fichero. Sin red y sin kernel."""

import datetime as _dt
import os
import unittest

import brokers
from importadores import base, importador_de, plantilla, yahoo

AQUI = os.path.dirname(os.path.abspath(__file__))
CUENTA = '11111111-1111-1111-1111-111111111111'


def _fixture():
    with open(os.path.join(AQUI, 'fixtures', 'plantilla.csv'), 'rb') as f:
        return f.read()


def _ficha():
    return base.cuenta(account_id=CUENTA, broker='PLANTILLA', nombre='Prueba',
                       importado_en='2024-05-01T00:00:00+00:00')


def _construida():
    movs = base.asignar_ids(CUENTA, plantilla.leer(_fixture()))
    return base.construir_cuenta(_ficha(), movs)


class TestContrato(unittest.TestCase):
    def test_salen_las_cuatro_claves_del_motor(self):
        self.assertEqual(set(_construida()),
                         {'positions', 'option_positions', 'balances', 'activities'})

    def test_la_guardia_de_tipos_y_de_instrumentos_acepta_el_resultado(self):
        d = _construida()
        brokers.assert_types_conocidos(d['activities'])
        brokers.assert_instrumentos_resueltos(d['activities'])

    def test_el_instrumento_de_movimiento_y_posicion_coincide(self):
        d = _construida()
        pos = {p['_instrument_id'] for p in d['positions']}
        movs = {a['_instrument_id'] for a in d['activities'] if a['type'] == 'BUY'}
        self.assertEqual(pos, movs)
        self.assertEqual(pos, {'isin:IE00B03HCZ61', 'isin:US0378331005'})


class TestPosiciones(unittest.TestCase):
    def test_unidades_y_coste_medio_tras_una_venta_parcial(self):
        p = {x['_instrument_id']: x for x in _construida()['positions']}
        fondo = p['isin:IE00B03HCZ61']
        self.assertAlmostEqual(fondo['units'], 12.0)
        self.assertAlmostEqual(fondo['average_purchase_price'], 40.1666667, places=4)

    def test_una_posicion_vendida_entera_no_aparece(self):
        movs = plantilla.leer(_fixture())
        ins = base.instrumento(moneda='EUR', isin='IE0031786696')
        movs += [
            base.movimiento(tipo='BUY', fecha='2024-01-01', importe=-10, moneda='EUR',
                            instrumento=ins, unidades=1, precio=10),
            base.movimiento(tipo='SELL', fecha='2024-02-01', importe=11, moneda='EUR',
                            instrumento=ins, unidades=1, precio=11),
        ]
        d = base.construir_cuenta(_ficha(), base.asignar_ids(CUENTA, movs))
        self.assertNotIn('isin:IE0031786696', {p['_instrument_id'] for p in d['positions']})

    def test_la_caja_va_por_moneda_y_sin_convertir(self):
        caja = {b['currency']['code']: b['cash'] for b in _construida()['balances']}
        self.assertEqual(caja, {'EUR': 520.0, 'USD': -300.72})


class TestCajaNegativa(unittest.TestCase):
    def test_se_detecta_por_moneda(self):
        self.assertEqual(base.caja_negativa(_construida()), {'USD': -300.72})

    def test_sin_negativos_no_hay_aviso(self):
        ingreso = base.movimiento(tipo='CONTRIBUTION', fecha='2024-01-01',
                                  importe=5, moneda='EUR')
        d = base.construir_cuenta(_ficha(), base.asignar_ids(CUENTA, [ingreso]))
        self.assertEqual(base.caja_negativa(d), {})


class TestIdsYDuplicados(unittest.TestCase):
    def _ids(self, movs):
        return [m['id'] for m in base.asignar_ids(CUENTA, movs)]

    def test_importar_dos_veces_da_los_mismos_ids(self):
        self.assertEqual(self._ids(plantilla.leer(_fixture())),
                         self._ids(plantilla.leer(_fixture())))

    def test_dos_compras_identicas_legitimas_no_colapsan(self):
        ids = self._ids(plantilla.leer(_fixture()))
        self.assertEqual(len(ids), len(set(ids)))

    def test_un_extracto_solapado_reutiliza_los_ids(self):
        todos = plantilla.leer(_fixture())
        completo = self._ids(todos)
        hasta_marzo = self._ids([m for m in todos if m['trade_date'] < '2024-04-01'])
        self.assertTrue(set(hasta_marzo) <= set(completo))

    def test_el_id_del_broker_manda_si_existe(self):
        m = base.movimiento(tipo='CONTRIBUTION', fecha='2024-01-01', importe=5,
                            moneda='EUR', id_broker='A1')
        self.assertEqual(self._ids([m]), ['broker:A1'])

    def test_un_id_de_broker_repetido_para(self):
        m = base.movimiento(tipo='CONTRIBUTION', fecha='2024-01-01', importe=5,
                            moneda='EUR', id_broker='A1')
        with self.assertRaises(base.FilaNoReconocida):
            base.asignar_ids(CUENTA, [m, dict(m)])

    def test_la_cuenta_conserva_su_id_al_reimportar(self):
        self.assertEqual(base.id_cuenta('u', 'B', 'n'), base.id_cuenta('u', 'B', 'n'))
        self.assertNotEqual(base.id_cuenta('u', 'B', 'n'), base.id_cuenta('v', 'B', 'n'))


class TestLoQueDebePararLaImportacion(unittest.TestCase):
    def test_operacion_desconocida(self):
        csv = _fixture().replace(b'venta', b'traspaso')
        with self.assertRaises(base.FilaNoReconocida):
            plantilla.leer(csv)

    def test_ticker_sin_isin_no_identifica(self):
        with self.assertRaises(base.FilaNoReconocida):
            base.instrumento(moneda='USD', ticker='AAPL')

    def test_isin_mal_formado(self):
        with self.assertRaises(base.FilaNoReconocida):
            base.instrumento(moneda='EUR', isin='NOESUNISIN')

    def test_tipo_fuera_del_catalogo(self):
        with self.assertRaises(base.FilaNoReconocida):
            base.movimiento(tipo='TRASPASO', fecha='2024-01-01', importe=1, moneda='EUR')

    def test_compra_con_signo_de_venta(self):
        ins = base.instrumento(moneda='EUR', isin='IE00B03HCZ61')
        with self.assertRaises(base.FilaNoReconocida):
            base.movimiento(tipo='BUY', fecha='2024-01-01', importe=10, moneda='EUR',
                            instrumento=ins, unidades=1, precio=10)

    def test_retirada_con_signo_de_ingreso(self):
        with self.assertRaises(base.FilaNoReconocida):
            base.movimiento(tipo='WITHDRAWAL', fecha='2024-01-01', importe=10, moneda='EUR')

    def test_compra_sin_unidades(self):
        ins = base.instrumento(moneda='EUR', isin='IE00B03HCZ61')
        with self.assertRaises(base.FilaNoReconocida):
            base.movimiento(tipo='BUY', fecha='2024-01-01', importe=-10, moneda='EUR',
                            instrumento=ins, precio=10)

    def test_un_instrumento_en_dos_monedas(self):
        eur = base.instrumento(moneda='EUR', isin='IE00B03HCZ61')
        usd = base.instrumento(moneda='USD', isin='IE00B03HCZ61')
        movs = [
            base.movimiento(tipo='BUY', fecha='2024-01-01', importe=-10, moneda='EUR',
                            instrumento=eur, unidades=1, precio=10),
            base.movimiento(tipo='BUY', fecha='2024-01-02', importe=-10, moneda='USD',
                            instrumento=usd, unidades=1, precio=10),
        ]
        with self.assertRaises(base.FilaNoReconocida):
            base.construir_cuenta(_ficha(), base.asignar_ids(CUENTA, movs))

    def test_broker_sin_importador(self):
        with self.assertRaises(SystemExit):
            importador_de('NOEXISTE')


class TestDatosAuditables(unittest.TestCase):
    def test_cada_movimiento_conserva_su_fila_original(self):
        for a in _construida()['activities']:
            self.assertTrue(a['_fila_original'])

    def test_lo_vacio_no_se_convierte_en_cero(self):
        self.assertIsNone(plantilla._num(''))
        self.assertEqual(plantilla._num('0,00'), 0.0)


class _Resp:
    def __init__(self, cuerpo, status=200):
        self.cuerpo, self.status_code = cuerpo, status

    def json(self):
        return self.cuerpo

    def raise_for_status(self):
        pass


def _get_falso(monedas):
    def get(url, **kw):
        if url == yahoo._BUSCAR:
            return _Resp({'quotes': [{'symbol': s} for s in monedas]})
        sim = url.rsplit('/', 1)[1]
        return _Resp({'chart': {'result': [{'meta': {'currency': monedas[sim]}}]}})
    return get


class TestYahoo(unittest.TestCase):
    def test_elige_el_simbolo_en_la_moneda_del_instrumento(self):
        get = _get_falso({'X.L': 'GBP', 'X.F': 'EUR'})
        self.assertEqual(yahoo.simbolo_de_isin('IE00B03HCZ61', 'EUR', get=get), 'X.F')

    def test_sin_simbolo_en_esa_moneda_no_inventa_uno(self):
        get = _get_falso({'X.L': 'GBP'})
        self.assertIsNone(yahoo.simbolo_de_isin('IE00B03HCZ61', 'EUR', get=get))

    def test_resolver_rellena_y_lista_lo_que_falta(self):
        get = _get_falso({'X.F': 'EUR'})
        bueno = {'symbol': base.instrumento(moneda='EUR', isin='IE00B03HCZ61')}
        malo = {'symbol': base.instrumento(moneda='USD', isin='US0378331005')}
        faltan = yahoo.resolver([bueno, malo], get=get)
        self.assertEqual(bueno['symbol']['yf_symbol'], 'X.F')
        self.assertEqual(faltan, ['US0378331005'])



def _get_por_ticker(busqueda, cotizaciones):
    """Yahoo de mentira: la busqueda del ISIN devuelve `busqueda`; cada simbolo de
    `cotizaciones` tiene (moneda, {fecha: cierre})."""
    def get(url, **kw):
        if url == yahoo._BUSCAR:
            return _Resp({'quotes': [{'symbol': s} for s in busqueda]})
        sim = url.rsplit('/', 1)[1]
        if sim not in cotizaciones:
            return _Resp({'chart': {'result': None}}, status=404)
        moneda, cierres = cotizaciones[sim]
        ts = [int(_dt.datetime.fromisoformat(d).replace(tzinfo=_dt.timezone.utc).timestamp()) for d in cierres]
        return _Resp({'chart': {'result': [{'meta': {'currency': moneda}, 'timestamp': ts,
                                            'indicators': {'quote': [{'close': list(cierres.values())}]}}]}})
    return get


def _compra_etf(precio, ticker='EUNL', fecha='2024-01-15'):
    return base.movimiento(tipo='BUY', fecha=fecha, importe=-precio * 10, moneda='EUR',
                           instrumento=base.instrumento(moneda='EUR', isin='IE00B4L5Y983', ticker=ticker),
                           unidades=10, precio=precio)


class TestYahooPorTicker(unittest.TestCase):
    """Buscar IE00B4L5Y983 en Yahoo solo da IWDA.L, en dolares; el de euros es EUNL.DE."""

    def test_si_el_isin_no_lleva_a_su_moneda_prueba_el_ticker_en_sus_bolsas(self):
        get = _get_por_ticker(['IWDA.L'], {'IWDA.L': ('USD', {'2024-01-15': 90.0}),
                                           'EUNL.DE': ('EUR', {'2024-01-15': 82.7})})
        m = _compra_etf(82.75)
        self.assertEqual(yahoo.resolver([m], get=get), [])
        self.assertEqual(m['symbol']['yf_symbol'], 'EUNL.DE')

    def test_el_mismo_ticker_con_otro_precio_es_otro_instrumento(self):
        get = _get_por_ticker(['IWDA.L'], {'EUNL.DE': ('EUR', {'2024-01-15': 31.0})})
        m = _compra_etf(82.75)
        self.assertEqual(yahoo.resolver([m], get=get), ['IE00B4L5Y983'])
        self.assertIsNone(m['symbol'].get('yf_symbol'))

    def test_un_dia_sin_sesion_toma_el_cierre_siguiente(self):
        get = _get_por_ticker([], {'EUNL.DE': ('EUR', {'2024-01-15': 82.7})})
        m = _compra_etf(82.75, fecha='2024-01-13')   # sabado
        self.assertEqual(yahoo.resolver([m], get=get), [])

    def test_sin_ticker_no_adivina(self):
        get = _get_por_ticker(['IWDA.L'], {'IWDA.L': ('USD', {'2024-01-15': 90.0})})
        m = base.movimiento(tipo='BUY', fecha='2024-01-15', importe=-827.5, moneda='EUR',
                            instrumento=base.instrumento(moneda='EUR', isin='IE00B4L5Y983'),
                            unidades=10, precio=82.75)
        self.assertEqual(yahoo.resolver([m], get=get), ['IE00B4L5Y983'])

if __name__ == '__main__':
    unittest.main()
