"""Pruebas de la cola (movimientos escritos en la web). Sin red: Yahoo es un doble."""

import datetime
import unittest

from importadores import base, cola
from importadores.base import FilaNoReconocida

CUENTA = '33333333-3333-3333-3333-333333333333'
ISIN = 'ES0165265002'
HOY = datetime.date(2026, 11, 23)

# Valores liquidativos de Yahoo del doble: el fondo cotiza a 1,60 el 17 y 1,70 el 18.
VL = {'2026-11-16': 1.50, '2026-11-17': 1.60, '2026-11-18': 1.70}


class _R:
    def __init__(self, cuerpo, status=200):
        self._c, self.status_code = cuerpo, status

    def json(self):
        return self._c

    def raise_for_status(self):
        pass


def yahoo_falso(serie=None, encuentra=True, llamadas=None):
    serie = VL if serie is None else serie

    def get(url, params=None, **kw):
        if llamadas is not None:
            llamadas.append(url)
        if 'search' in url:
            q = [{'symbol': '0P0001MRGW.F', 'quoteType': 'MUTUALFUND'}] if encuentra else []
            return _R({'quotes': q})
        if params and 'period1' in params:
            ts = [int(datetime.datetime.fromisoformat(d).replace(
                tzinfo=datetime.timezone.utc).timestamp()) for d in serie]
            return _R({'chart': {'result': [{
                'timestamp': ts, 'indicators': {'quote': [{'close': list(serie.values())}]}}]}})
        return _R({'chart': {'result': [{'meta': {'currency': 'EUR'}}]}})
    return get


def _mov(tipo, fecha, importe, **extra):
    m = base.movimiento(tipo=tipo, fecha=fecha, importe=importe, moneda='EUR', **extra)
    return m


def _ingreso(fecha, importe, id_='huella:a'):
    m = _mov('CONTRIBUTION', fecha, importe)
    m['id'] = id_
    return m


def _fondo_conocido():
    """Una compra ya guardada, con el simbolo de Yahoo resuelto."""
    ins = base.instrumento(moneda='EUR', isin=ISIN, ticker='MYNQ100',
                           nombre='MyInvestor Nasdaq 100', yf_symbol='0P0001MRGW.F')
    ins['yf_tipo'] = 'MUTUALFUND'
    m = _mov('BUY', '2026-11-17', -1600.0, instrumento=ins, unidades=1000.0, precio=1.6)
    m['id'] = 'huella:b'
    return m


def entrada(**kw):
    e = {'operacion': 'ingreso', 'fecha': '2026-11-19', 'importe': 500.0, 'moneda': 'EUR'}
    e.update(kw)
    return e


def aplicar(existentes, e, **kw):
    kw.setdefault('get', yahoo_falso())
    return cola.aplicar(existentes, e, id_entrada='q1', cuenta_id=CUENTA, hoy=HOY, **kw)


def _caja():
    return [_ingreso('2026-11-10', 2000.0), _fondo_conocido()]  # 400 en caja


class TestAplicar(unittest.TestCase):
    def test_un_ingreso_entra_con_signo_positivo_y_el_id_de_la_cola(self):
        m, avisos = aplicar(_caja(), entrada())
        self.assertEqual((m['type'], m['amount'], m['trade_date']),
                         ('CONTRIBUTION', 500.0, '2026-11-19'))
        self.assertEqual(m['id'], 'web:q1')
        self.assertTrue(any('saldo' in a.lower() for a in avisos))

    def test_una_retirada_resta(self):
        m, _ = aplicar(_caja(), entrada(operacion='retirada', importe=100.0))
        self.assertEqual(m['amount'], -100.0)

    def test_compra_de_un_fondo_conocido_hereda_simbolo_sin_tocar_la_red(self):
        llamadas = []
        e = entrada(operacion='compra', fecha='2026-11-18', isin=ISIN,
                    unidades=200.0, importe=340.0)
        m, _ = aplicar(_caja(), e, get=yahoo_falso(llamadas=llamadas))
        self.assertEqual(m['symbol']['yf_symbol'], '0P0001MRGW.F')
        self.assertEqual(m['symbol']['symbol'], 'MYNQ100')
        self.assertEqual(m['price'], 1.7)
        # La unica llamada permitida es la serie para comprobar la fecha.
        self.assertTrue(all('search' not in u for u in llamadas))

    def test_el_saldo_que_cuadra_pasa_y_no_avisa(self):
        # 400 en caja + 500 = 900.
        _, avisos = aplicar(_caja(), entrada(saldo=900.0))
        self.assertFalse(any('saldo' in a.lower() for a in avisos))

    def test_el_saldo_que_no_cuadra_rechaza_y_dice_cuanto_falta(self):
        with self.assertRaises(FilaNoReconocida) as c:
            aplicar(_caja(), entrada(saldo=1000.0))
        self.assertIn('no cuadra', str(c.exception))
        self.assertIn('+100,00', str(c.exception))

    def test_la_caja_negativa_rechaza(self):
        with self.assertRaises(FilaNoReconocida) as c:
            aplicar(_caja(), entrada(operacion='retirada', importe=5000.0))
        self.assertIn('negativo', str(c.exception))

    def test_una_fecha_futura_rechaza(self):
        with self.assertRaises(FilaNoReconocida) as c:
            aplicar(_caja(), entrada(fecha='2026-11-25'))
        self.assertIn('futura', str(c.exception))

    def test_operacion_desconocida_rechaza(self):
        with self.assertRaises(FilaNoReconocida):
            aplicar(_caja(), entrada(operacion='traspaso'))

    def test_importe_ausente_negativo_o_texto_rechaza(self):
        for malo in (None, -5.0, '500', float('nan'), True):
            with self.subTest(malo=malo), self.assertRaises(FilaNoReconocida):
                aplicar(_caja(), entrada(importe=malo))

    def test_compra_sin_participaciones_rechaza(self):
        with self.assertRaises(FilaNoReconocida):
            aplicar(_caja(), entrada(operacion='compra', isin=ISIN, importe=100.0))

    def test_isin_invalido_rechaza(self):
        with self.assertRaises(FilaNoReconocida):
            aplicar(_caja(), entrada(operacion='compra', isin='XX1', unidades=1.0, importe=1.0))

    def test_participaciones_x_precio_distinto_del_importe_no_pasa(self):
        # El precio sale de importe/unidades, asi que lo que descuadra es contra el
        # valor liquidativo: 100 participaciones por 150 EUR son 1,50, el del 16.
        with self.assertRaises(FilaNoReconocida) as c:
            aplicar(_caja(), entrada(operacion='compra', fecha='2026-11-18', isin=ISIN,
                                     unidades=100.0, importe=150.0))
        self.assertIn('2026-11-16', str(c.exception))

    def test_un_precio_que_no_es_de_ningun_dia_rechaza(self):
        with self.assertRaises(FilaNoReconocida) as c:
            aplicar(_caja(), entrada(operacion='compra', fecha='2026-11-18', isin=ISIN,
                                     unidades=100.0, importe=123.0))
        self.assertIn('ningun dia', str(c.exception))

    def test_fecha_mas_alla_de_lo_que_llega_yahoo_entra_con_aviso(self):
        # Yahoo llega al 18; la compra es del 19 a 1,75: no se puede comprobar.
        e = entrada(operacion='compra', fecha='2026-11-19', isin=ISIN,
                    unidades=200.0, importe=350.0)
        m, avisos = aplicar(_caja(), e)
        self.assertEqual(m['trade_date'], '2026-11-19')
        self.assertTrue(any('Yahoo solo llega al 2026-11-18' in a for a in avisos))

    def test_un_fondo_nuevo_sin_precio_en_yahoo_rechaza(self):
        e = entrada(operacion='compra', fecha='2026-11-17', isin='IE00B03HCZ61',
                    unidades=100.0, importe=160.0)
        with self.assertRaises(FilaNoReconocida) as c:
            aplicar(_caja(), e, get=yahoo_falso(encuentra=False))
        self.assertIn('Yahoo no tiene precio', str(c.exception))

    def test_un_fondo_nuevo_con_precio_se_resuelve(self):
        e = entrada(operacion='compra', fecha='2026-11-17', isin='IE00B03HCZ61',
                    unidades=100.0, importe=160.0, nombre='Otro fondo')
        m, _ = aplicar(_caja(), e)
        self.assertEqual(m['symbol']['yf_symbol'], '0P0001MRGW.F')
        self.assertEqual(m['symbol']['description'], 'Otro fondo')

    def test_el_mismo_movimiento_dos_veces_avisa(self):
        previa = _ingreso('2026-11-19', 500.0, id_='huella:c')
        _, avisos = aplicar(_caja() + [previa], entrada())
        self.assertTrue(any('identico' in a for a in avisos))

    def test_reintentar_la_misma_entrada_no_la_duplica(self):
        m, _ = aplicar(_caja(), entrada())
        with self.assertRaises(FilaNoReconocida) as c:
            aplicar(_caja() + [m], entrada())
        self.assertIn('ya estaba aplicada', str(c.exception))

    def test_no_modifica_lo_que_ya_estaba_guardado(self):
        previo = _caja()
        copia = [dict(x) for x in previo]
        aplicar(previo, entrada())
        self.assertEqual(previo, copia)

    def test_un_nombre_con_punto_y_coma_no_rompe_la_fila(self):
        e = entrada(operacion='compra', fecha='2026-11-17', isin=ISIN, unidades=100.0,
                    importe=160.0, nombre='Fondo; con "comillas"\nsalto')
        m, _ = aplicar([_ingreso('2026-11-10', 2000.0)], e)
        self.assertEqual(m['type'], 'BUY')

    def test_el_movimiento_resultante_entra_en_la_cuenta(self):
        m, _ = aplicar(_caja(), entrada(operacion='compra', fecha='2026-11-18', isin=ISIN,
                                        unidades=200.0, importe=340.0))
        ficha = base.cuenta(account_id=CUENTA, broker='MYINVESTOR', nombre='x',
                            importado_en='2026-11-23T00:00:00+00:00')
        d = base.construir_cuenta(ficha, _caja() + [m])
        self.assertEqual(round(d['positions'][0]['units'], 4), 1200.0)
        self.assertEqual(d['balances'][0]['cash'], 60.0)


if __name__ == '__main__':
    unittest.main()
