"""Pruebas del libro (MyInvestor) y de la comprobacion de fechas. Sin red."""

import datetime
import os
import unittest

import brokers
from importadores import base, importador_de, libro, myinvestor, yahoo

AQUI = os.path.dirname(os.path.abspath(__file__))
CUENTA = '22222222-2222-2222-2222-222222222222'


def _ejemplo():
    with open(os.path.join(AQUI, 'fixtures', 'libro_ejemplo.csv'), 'rb') as f:
        return f.read()


def _libro(*lineas):
    cab = 'fecha;operacion;isin;ticker;nombre;unidades;importe;moneda;precio;comision;nota\n'
    return (cab + '\n'.join(lineas) + '\n').encode('utf-8')


def _construida(contenido=None):
    movs = base.asignar_ids(CUENTA, myinvestor.leer(contenido or _ejemplo()))
    ficha = base.cuenta(account_id=CUENTA, broker='MYINVESTOR', nombre='Prueba',
                        importado_en='2026-06-01T00:00:00+00:00')
    return base.construir_cuenta(ficha, movs)


class TestLeer(unittest.TestCase):
    def test_tipos_y_signos(self):
        movs = myinvestor.leer(_ejemplo())
        por_tipo = {m['type']: m['amount'] for m in movs}
        self.assertEqual(por_tipo['CONTRIBUTION'], 5000.0)
        self.assertEqual(por_tipo['INTEREST'], 3.2)
        self.assertEqual(por_tipo['WITHDRAWAL'], -500.0)
        self.assertEqual([m['amount'] for m in movs if m['type'] == 'BUY'], [-1500.0, -1100.0])

    def test_el_broker_esta_registrado_y_declara_sus_capacidades(self):
        self.assertIs(importador_de('myinvestor'), myinvestor)
        caps = brokers.caps_for('MYINVESTOR')
        self.assertEqual(caps['display_name'], 'MyInvestor')
        self.assertEqual(caps['freshness'], 'file')

    def test_acepta_fecha_a_la_espanola(self):
        movs = myinvestor.leer(_ejemplo())
        self.assertEqual(movs[0]['trade_date'], '2026-03-05')

    def test_los_movimientos_pasan_las_guardias_del_motor(self):
        d = _construida()
        brokers.assert_types_conocidos(d['activities'])
        brokers.assert_instrumentos_resueltos(d['activities'])


class TestPosicionesYEfectivo(unittest.TestCase):
    def test_la_caja_es_la_suma_de_movimientos(self):
        caja = {b['currency']['code']: b['cash'] for b in _construida()['balances']}
        self.assertEqual(caja, {'EUR': 1903.2})

    def test_sin_precio_se_toma_importe_entre_unidades_y_el_coste_es_exacto(self):
        pos = {p['_instrument_id']: p for p in _construida()['positions']}
        a = pos['isin:ES0165265002']
        self.assertAlmostEqual(a['units'], 1000.5)
        self.assertAlmostEqual(a['units'] * a['average_purchase_price'], 1500.0, places=6)

    def test_el_ticker_del_libro_es_el_que_se_ve_y_sin_ticker_sale_el_isin(self):
        pos = {p['_instrument_id']: p for p in _construida()['positions']}
        self.assertEqual(pos['isin:ES0165265002']['_ticker'], 'MYNQ100')
        self.assertEqual(pos['isin:LU0996182563']['_ticker'], 'LU0996182563')

    def test_una_compra_sin_ingreso_deja_caja_negativa(self):
        d = _construida(_libro(
            '2026-03-10;compra;ES0165265002;;Fondo;10;100,00;EUR;;;'))
        self.assertEqual(base.caja_negativa(d), {'EUR': -100.0})


class TestControl(unittest.TestCase):
    def test_un_control_que_cuadra_no_se_nota(self):
        myinvestor.leer(_ejemplo())

    def test_un_movimiento_olvidado_se_ve_en_el_control(self):
        # En Windows con autocrlf el fichero llega con CRLF y el `\n` suelto no casa.
        ejemplo = _ejemplo().replace(b'\r\n', b'\n')
        sin_retirada = ejemplo.replace(b'2026-05-15;retirada;;;Transferencia a otro banco;;500,00;EUR;;;\n', b'')
        with self.assertRaises(libro.ControlNoCuadra) as e:
            myinvestor.leer(sin_retirada)
        msg = str(e.exception)
        self.assertIn('1.903,20', msg)
        self.assertIn('2.403,20', msg)
        self.assertIn('-500,00', msg)
        self.assertIn('falta una salida', msg)

    def test_el_control_solo_cuenta_lo_anterior_a_su_fecha(self):
        myinvestor.leer(_libro(
            '2026-03-01;ingreso;;;A;;100,00;EUR;;;',
            '2026-03-05;control;;;;;100,00;EUR;;;',
            '2026-03-10;ingreso;;;B;;50,00;EUR;;;'))

    def test_el_control_es_por_moneda(self):
        with self.assertRaises(libro.ControlNoCuadra):
            myinvestor.leer(_libro(
                '2026-03-01;ingreso;;;A;;100,00;EUR;;;',
                '2026-03-05;control;;;;;100,00;USD;;;'))


class TestLoQueDebeRechazarse(unittest.TestCase):
    def test_importe_negativo(self):
        with self.assertRaises(base.FilaNoReconocida):
            myinvestor.leer(_libro('2026-03-01;retirada;;;A;;-50,00;EUR;;;'))

    def test_operacion_no_soportada_como_un_traspaso(self):
        with self.assertRaises(base.FilaNoReconocida):
            myinvestor.leer(_libro('2026-03-01;traspaso;;;A;;50,00;EUR;;;'))

    def test_fecha_ilegible(self):
        with self.assertRaises(base.FilaNoReconocida):
            myinvestor.leer(_libro('1 de marzo;ingreso;;;A;;50,00;EUR;;;'))

    def test_numero_con_punto_decimal_se_rechaza_en_vez_de_leerse_como_miles(self):
        with self.assertRaises(base.FilaNoReconocida):
            myinvestor.leer(_libro('2026-03-01;ingreso;;;A;;3500.00;EUR;;;'))

    def test_miles_con_punto_se_leen_bien(self):
        self.assertEqual(myinvestor.leer(_libro('2026-03-01;ingreso;;;A;;3.500;EUR;;;'))[0]['amount'], 3500.0)

    def test_compra_sin_isin(self):
        with self.assertRaises(base.FilaNoReconocida):
            myinvestor.leer(_libro('2026-03-01;compra;;MYNQ;Fondo;10;100,00;EUR;;;'))

    def test_compra_sin_unidades(self):
        with self.assertRaises(base.FilaNoReconocida):
            myinvestor.leer(_libro('2026-03-01;compra;ES0165265002;;Fondo;;100,00;EUR;;;'))

    def test_precio_que_no_cuadra_con_unidades_e_importe(self):
        with self.assertRaises(base.FilaNoReconocida):
            myinvestor.leer(_libro('2026-03-01;compra;ES0165265002;;Fondo;10;100,00;EUR;12,00;;'))

    def test_faltan_columnas(self):
        with self.assertRaises(base.FilaNoReconocida):
            myinvestor.leer(b'fecha;operacion\n2026-03-01;ingreso\n')

    def test_filas_vacias_se_ignoran(self):
        self.assertEqual(len(myinvestor.leer(_libro('', '2026-03-01;ingreso;;;A;;10,00;EUR;;;', ';;;;;;;;;;'))), 1)


class _Resp:
    def __init__(self, cuerpo, status=200):
        self.cuerpo, self.status_code = cuerpo, status

    def json(self):
        return self.cuerpo

    def raise_for_status(self):
        pass


def _epoch(dia):
    return int(datetime.datetime.fromisoformat(dia).replace(
        hour=7, tzinfo=datetime.timezone.utc).timestamp())


def _get_series(cierres):
    def get(url, **kw):
        if url == yahoo._BUSCAR:
            return _Resp({'quotes': [{'symbol': 'X.F', 'quoteType': 'MUTUALFUND'}]})
        if kw.get('params', {}).get('range'):
            return _Resp({'chart': {'result': [{'meta': {'currency': 'EUR'}}]}})
        return _Resp({'chart': {'result': [{
            'timestamp': [_epoch(d) for d in cierres],
            'indicators': {'quote': [{'close': list(cierres.values())}]}}]}})
    return get


def _compra(fecha, precio, tipo_yf='MUTUALFUND'):
    ins = base.instrumento(moneda='EUR', isin='ES0165265002')
    ins['yf_symbol'], ins['yf_tipo'] = 'X.F', tipo_yf
    return base.movimiento(tipo='BUY', fecha=fecha, importe=-2025, moneda='EUR',
                           instrumento=ins, unidades=2025 / precio, precio=precio)


VL = {'2026-11-16': 1.64346, '2026-11-17': 1.6194, '2026-11-18': 1.62818}


class TestFechaDelValorLiquidativo(unittest.TestCase):
    def test_encuentra_el_dia_cuyo_valor_es_el_precio_pagado(self):
        self.assertEqual(yahoo.dias_que_cuadran(VL, 2025 / 1250.4387651), ['2026-11-17'])

    def test_ningun_dia_si_el_precio_no_es_de_ninguno(self):
        self.assertEqual(yahoo.dias_que_cuadran(VL, 1.5), [])

    def test_con_la_fecha_buena_no_hay_aviso(self):
        self.assertEqual(yahoo.revisar_fechas([_compra('2026-11-17', 1.6194)], get=_get_series(VL)), [])

    def test_con_la_fecha_de_la_orden_avisa_y_dice_cual_es(self):
        avisos = yahoo.revisar_fechas([_compra('2026-11-16', 1.6194)], get=_get_series(VL))
        self.assertEqual(len(avisos), 1)
        self.assertIn('2026-11-17', avisos[0])

    def test_si_no_cuadra_con_ningun_dia_lo_dice(self):
        avisos = yahoo.revisar_fechas([_compra('2026-11-17', 1.50)], get=_get_series(VL))
        self.assertIn('ningun dia', avisos[0])

    def test_en_una_accion_no_se_compara(self):
        self.assertEqual(yahoo.revisar_fechas([_compra('2026-11-16', 1.6194, 'EQUITY')],
                                              get=_get_series(VL)), [])

    def test_resolver_guarda_el_tipo_del_instrumento(self):
        m = _compra('2026-11-17', 1.6194)
        m['symbol'].pop('yf_symbol'), m['symbol'].pop('yf_tipo')
        yahoo.resolver([m], get=_get_series(VL))
        self.assertEqual((m['symbol']['yf_symbol'], m['symbol']['yf_tipo']), ('X.F', 'MUTUALFUND'))


if __name__ == '__main__':
    unittest.main()
