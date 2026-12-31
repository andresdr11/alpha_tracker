"""Pruebas de la capa de adaptacion. Sin red y sin dependencias nuevas.

    python -m unittest discover -s notebook -p "test_*.py"

`unittest` y no pytest a proposito: instalar dependencias son 3s de los ~119s
del sync, y una mas se paga en cada ejecucion del cron, todos los dias, para
siempre. Estas pruebas cuestan 1s y no anaden nada al `uv install`.

Los datos de los tests son las formas REALES que devuelve SnapTrade, copiadas
de respuestas de verdad. Ese es medio valor de estas pruebas: si algun dia
cambian la forma del JSON, aqui se ve antes que en un numero raro en pantalla.
"""

import unittest

import brokers


# Formas reales, recortadas. Fijate en la asimetria: en una posicion el
# simbolo va anidado dos veces y en un movimiento va plano. Es la clase de
# detalle que se olvida y produce un `None` silencioso.
POSICION_SOFI_DEGIRO = {
    'units': 12.0,
    'price': 18.06,
    'symbol': {
        'id': 'e658a922-79ca-4c41-9882-0d7d5ac66cc5',
        'symbol': {
            'id': 'dc81792b-c751-4683-b624-2fda7a9ab26b',
            'symbol': 'SOFI',
            'description': 'SoFi Technologies, Inc.',
            'figi_code': 'BBG00YB1ZDQ5',
            'exchange': {'code': 'NASDAQ', 'mic_code': 'XNAS'},
        },
    },
}

POSICION_SOFI_IBKR = {
    'units': 30.0,
    'price': 18.06,
    'symbol': {
        'id': 'otro-id-de-posicion',
        'symbol': {
            'id': 'dc81792b-c751-4683-b624-2fda7a9ab26b',
            'symbol': 'SOFI',
            'description': 'SoFi Technologies, Inc.',
            'figi_code': 'BBG00YB1ZDQ5',
            'exchange': {'code': 'NASDAQ', 'mic_code': 'XNAS'},
        },
    },
}

MOVIMIENTO_COMPRA = {
    'trade_date': '2026-08-25',
    'type': 'BUY',
    'units': 4.0,
    'price': 36.44,
    'amount': -146.4676,
    'fee': 0.7076,
    'currency': {'code': 'USD'},
    'description': 'TRADE OUSTER INC',
    'symbol': {
        'id': '24eb147f-8247-4e53-ae43-e2a129455d8b',
        'symbol': 'OUST',
        'description': 'Ouster Inc.',
        'figi_code': 'BBG00XS151K4',
    },
}

# EUNL.XGAT no tiene FIGI. Por eso la identidad canonica es el id del
# universal_symbol y no el FIGI: cobertura 12/12 contra 11/12.
POSICION_SIN_FIGI = {
    'units': 40.0,
    'symbol': {'symbol': {'id': '3545737b-0000-0000-0000-000000000000',
                          'symbol': 'EUNL.XGAT', 'figi_code': None}},
}

# Una call sobre SOFI. Es OTRO instrumento que las acciones de SOFI: otro
# precio, otro riesgo, y esta caduca. SnapTrade le da su propio id y lo manda
# por un campo distinto (`option_symbol`), con el subyacente colgando dentro.
#
# Forma tomada de la documentacion de SnapTrade, no de una respuesta real:
# no hay ninguna opcion en las cuentas todavia. Por eso instrument_of acepta
# las dos formas plausibles y hay una guardia que para el run si un BUY se
# queda sin instrumento.
MOVIMIENTO_CALL = {
    'trade_date': '2026-09-01',
    'type': 'BUY',
    'units': 2.0,
    'price': 1.35,
    'amount': -270.0,
    'currency': {'code': 'USD'},
    'description': 'BOT 2 SOFI 16JAN26 20.0 C',
    'symbol': None,
    'option_type': 'CALL',
    'option_symbol': {
        'id': 'aaaaaaaa-1111-2222-3333-444444444444',
        'ticker': 'SOFI 260116C00020000',
        'option_type': 'CALL',
        'strike_price': 20.0,
        'expiration_date': '2026-01-16',
        'underlying_symbol': {
            'id': 'dc81792b-c751-4683-b624-2fda7a9ab26b',
            'symbol': 'SOFI',
            'description': 'SoFi Technologies, Inc.',
        },
    },
}

# Algunos endpoints mandan el contrato en `symbol` en vez de en
# `option_symbol`. Se reconoce por los campos del contrato.
POSICION_CALL_EN_SYMBOL = {
    'units': 2.0,
    'price': 1.35,
    'symbol': {
        'id': 'aaaaaaaa-1111-2222-3333-444444444444',
        'ticker': 'SOFI 260116C00020000',
        'option_type': 'CALL',
        'strike_price': 20.0,
        'expiration_date': '2026-01-16',
        'underlying_symbol': {'id': 'dc81792b-c751-4683-b624-2fda7a9ab26b',
                              'symbol': 'SOFI'},
    },
}


CUENTA = {'account_id': 'cuenta-1', 'broker': 'DEGIRO'}


class TestIdentidadInstrumento(unittest.TestCase):

    def test_posicion_simbolo_anidado(self):
        r = brokers.instrument_of(POSICION_SOFI_DEGIRO)
        self.assertEqual(r['id'], 'dc81792b-c751-4683-b624-2fda7a9ab26b')
        self.assertEqual(r['ticker'], 'SOFI')
        self.assertEqual(r['figi'], 'BBG00YB1ZDQ5')
        self.assertEqual(r['kind'], 'equity')

    def test_movimiento_simbolo_plano(self):
        r = brokers.instrument_of(MOVIMIENTO_COMPRA)
        self.assertEqual(r['id'], '24eb147f-8247-4e53-ae43-e2a129455d8b')
        self.assertEqual(r['ticker'], 'OUST')

    def test_mismo_instrumento_en_dos_brokers(self):
        """El caso que rompe `(user_id, ticker)` como clave primaria.

        SOFI esta hoy en DEGIRO y en IBKR. La identidad canonica tiene que
        coincidir aunque las posiciones sean lotes distintos.
        """
        self.assertEqual(brokers.instrument_of(POSICION_SOFI_DEGIRO)['id'],
                         brokers.instrument_of(POSICION_SOFI_IBKR)['id'])

    def test_sin_figi_pero_con_id(self):
        r = brokers.instrument_of(POSICION_SIN_FIGI)
        self.assertIsNotNone(r['id'])
        self.assertIsNone(r['figi'])

    def test_simbolo_ausente_no_revienta(self):
        r = brokers.instrument_of({'type': 'CONTRIBUTION'})
        self.assertIsNone(r['id'])
        self.assertIsNone(r['ticker'])

    # --- opciones ---------------------------------------------------------

    def test_la_opcion_tiene_identidad_propia(self):
        """Una call sobre SOFI NO es una accion de SOFI.

        Si las dos resolvieran al mismo id acabarian en la misma posicion,
        sumando dos contratos con 12 acciones como si fueran la misma cosa.
        """
        accion = brokers.instrument_of(POSICION_SOFI_DEGIRO)
        call = brokers.instrument_of(MOVIMIENTO_CALL)
        self.assertNotEqual(accion['id'], call['id'])
        self.assertEqual(call['kind'], 'option')
        self.assertEqual(call['ticker'], 'SOFI 260116C00020000')

    def test_la_opcion_recuerda_su_subyacente(self):
        """Para poder responder "cuanta exposicion tengo a SOFI" sumando
        acciones y opciones, sin por eso mezclarlas en la misma fila."""
        call = brokers.instrument_of(MOVIMIENTO_CALL)
        self.assertEqual(call['underlying_id'],
                         brokers.instrument_of(POSICION_SOFI_DEGIRO)['id'])
        self.assertEqual(call['underlying_ticker'], 'SOFI')

    def test_contrato_en_el_campo_symbol(self):
        """La otra forma en que SnapTrade puede mandarlo."""
        r = brokers.instrument_of(POSICION_CALL_EN_SYMBOL)
        self.assertEqual(r['kind'], 'option')
        self.assertEqual(r['id'], 'aaaaaaaa-1111-2222-3333-444444444444')

    def test_la_opcion_gana_al_subyacente(self):
        """Un movimiento de opcion puede traer TAMBIEN el subyacente en
        `symbol`. Quedarse con ese archivaria la call entre las acciones."""
        mov = dict(MOVIMIENTO_CALL)
        mov['symbol'] = {'id': 'dc81792b-c751-4683-b624-2fda7a9ab26b',
                         'symbol': 'SOFI'}
        self.assertEqual(brokers.instrument_of(mov)['kind'], 'option')
        self.assertEqual(brokers.instrument_of(mov)['id'],
                         'aaaaaaaa-1111-2222-3333-444444444444')


class TestInstrumentosHuerfanos(unittest.TestCase):

    def test_compra_sin_instrumento_para_el_run(self):
        with self.assertRaises(RuntimeError) as ctx:
            brokers.assert_instrumentos_resueltos([
                {'type': 'BUY', 'trade_date': '2026-01-01',
                 '_instrument_id': None, '_broker': 'RARO',
                 'description': 'algo que no supimos leer'}])
        self.assertIn('instrument_of', str(ctx.exception))

    def test_un_ingreso_sin_instrumento_es_normal(self):
        """Una aportacion o una comision no llevan instrumento y esta bien."""
        brokers.assert_instrumentos_resueltos([
            {'type': 'CONTRIBUTION', '_instrument_id': None},
            {'type': 'FEE', '_instrument_id': None}])

    def test_compras_bien_resueltas_pasan(self):
        brokers.assert_instrumentos_resueltos([
            brokers._tag(dict(MOVIMIENTO_COMPRA), CUENTA),
            brokers._tag(dict(MOVIMIENTO_CALL), CUENTA)])


class TestTiposDesconocidos(unittest.TestCase):

    def test_los_conocidos_pasan(self):
        brokers.assert_types_conocidos([
            MOVIMIENTO_COMPRA,
            {'type': 'CONTRIBUTION'},
            {'type': 'FLATEX_CASH_SWEEP'},
        ])

    def test_uno_desconocido_para_el_run(self):
        with self.assertRaises(RuntimeError) as ctx:
            brokers.assert_types_conocidos([{'type': 'CRIPTO_STAKING_REWARD',
                                             '_broker': 'ALGUNO'}])
        self.assertIn('CRIPTO_STAKING_REWARD', str(ctx.exception))

    def test_el_error_dice_donde_arreglarlo(self):
        with self.assertRaises(RuntimeError) as ctx:
            brokers.assert_types_conocidos([{'type': 'XYZ'}])
        self.assertIn('KNOWN_TYPES', str(ctx.exception))

    def test_payment_esta_permitido(self):
        """Regresion: 11 ingresos fallidos de DEGIRO, todos con importe 0.

        La descripcion dice "@650 EUR" pero `amount` es 0.0 y la suma de los
        once es 0,00 EUR. Ignorarlos es correcto; parsear la descripcion se
        inventaria 2.860 EUR de capital aportado.
        """
        brokers.assert_types_conocidos([
            {'type': 'PAYMENT', 'amount': 0.0,
             'description': 'Ingreso fallido SOFORT@650 EUR'}])

    def test_currency_como_dict_no_rompe_el_mensaje(self):
        with self.assertRaises(RuntimeError) as ctx:
            brokers.assert_types_conocidos([
                {'type': 'XYZ', 'currency': {'code': 'EUR'}, 'amount': 1}])
        self.assertIn('EUR', str(ctx.exception))
        self.assertNotIn("{'code'", str(ctx.exception))


class TestCapacidades(unittest.TestCase):

    def test_broker_conocido(self):
        caps = brokers.caps_for('INTERACTIVE-BROKERS-FLEX')
        self.assertEqual(caps['display_name'], 'Interactive Brokers')
        self.assertTrue(caps['fees'])
        self.assertEqual(caps['freshness'], 'daily_batch')

    def test_degiro_no_se_declara_continuo(self):
        """REGRESION 23/11/2026: decia 'continuous' y SnapTrade entrega los
        movimientos de DEGIRO con dias de retraso (el efectivo, al instante).
        Declararlo continuo escondia por que un ingreso paraba el sync."""
        self.assertEqual(brokers.caps_for('DEGIRO')['freshness'], 'movements_lag')

    def test_dividendos_sin_verificar_es_none_no_false(self):
        """`None` es "no lo sabemos", no "no lo tiene".

        Ninguna posicion de IBKR reparte dividendo todavia, asi que no hemos
        podido comprobarlo. Ponerlo a False haria que la interfaz afirmara
        algo que nadie ha verificado.
        """
        self.assertIsNone(brokers.caps_for('INTERACTIVE-BROKERS-FLEX')['dividends'])
        self.assertIs(brokers.caps_for('DEGIRO')['fees'], False)

    def test_broker_nuevo_no_revienta(self):
        caps = brokers.caps_for('ROBINHOOD')
        self.assertEqual(caps['display_name'], 'ROBINHOOD')
        self.assertIsNone(caps['history'])
        self.assertIn('sin validar', caps['notes'])


class TestDescubrimiento(unittest.TestCase):

    CONEXIONES = [
        {'id': 'conn-ib', 'disabled': False,
         'brokerage': {'slug': 'INTERACTIVE-BROKERS-FLEX'}},
        {'id': 'conn-dg', 'disabled': True, 'disabled_date': '2026-08-30T21:02:46Z',
         'brokerage': {'slug': 'DEGIRO'}},
    ]

    def _client(self, cuentas):
        conexiones = self.CONEXIONES

        class Fake:
            def get_accounts(self, **kw):
                return cuentas

            def get_brokerage_connections(self, **kw):
                return conexiones

        return Fake()

    @staticmethod
    def _st_call(what, fn, *a, **k):
        return fn(*a, **k)

    def test_slug_desde_la_conexion(self):
        cuentas = [{'id': 'a1', 'name': 'IB', 'institution_name': 'Interactive Brokers',
                    'brokerage_authorization': {'id': 'conn-ib'}}]
        out = brokers.discover_accounts(self._st_call, self._client(cuentas), 'u', 's')
        self.assertEqual(out[0]['broker'], 'INTERACTIVE-BROKERS-FLEX')
        self.assertFalse(out[0]['disabled'])

    def test_conexion_caida_se_propaga(self):
        cuentas = [{'id': 'a2', 'name': 'Trader', 'institution_name': 'DEGIRO',
                    'brokerage_authorization': {'id': 'conn-dg'}}]
        out = brokers.discover_accounts(self._st_call, self._client(cuentas), 'u', 's')
        self.assertTrue(out[0]['disabled'])
        self.assertTrue(out[0]['disabled_date'].startswith('2026-08-30'))

    def test_sin_conexion_cae_al_nombre_de_la_institucion(self):
        cuentas = [{'id': 'a3', 'name': 'X', 'institution_name': 'Trading 212',
                    'brokerage_authorization': {'id': 'no-existe'}}]
        out = brokers.discover_accounts(self._st_call, self._client(cuentas), 'u', 's')
        self.assertEqual(out[0]['broker'], 'TRADING 212')

    def test_degiro_va_primero(self):
        """Orden estable: si la cuenta principal bailara entre runs, el diff
        numerico contra el artefacto anterior seria ilegible."""
        cuentas = [
            {'id': 'a1', 'institution_name': 'Interactive Brokers',
             'brokerage_authorization': {'id': 'conn-ib'}},
            {'id': 'a2', 'institution_name': 'DEGIRO',
             'brokerage_authorization': {'id': 'conn-dg'}},
        ]
        out = brokers.discover_accounts(self._st_call, self._client(cuentas), 'u', 's')
        self.assertEqual(out[0]['broker'], 'DEGIRO')


class TestEtiquetado(unittest.TestCase):

    def test_tag_anade_cuenta_broker_e_instrumento(self):
        rec = brokers._tag(dict(MOVIMIENTO_COMPRA), CUENTA)
        self.assertEqual(rec['_account_id'], 'cuenta-1')
        self.assertEqual(rec['_broker'], 'DEGIRO')
        self.assertEqual(rec['_ticker'], 'OUST')
        self.assertEqual(rec['_kind'], 'equity')
        self.assertEqual(rec['_instrument_id'],
                         '24eb147f-8247-4e53-ae43-e2a129455d8b')

    def test_tag_de_una_opcion(self):
        rec = brokers._tag(dict(MOVIMIENTO_CALL), CUENTA)
        self.assertEqual(rec['_kind'], 'option')
        self.assertEqual(rec['_underlying_ticker'], 'SOFI')

    def test_los_campos_originales_no_se_tocan(self):
        """El motor lee `trade_date`, `type`, `units`... por su nombre de
        siempre. Etiquetar es anadir, nunca renombrar."""
        rec = brokers._tag(dict(MOVIMIENTO_COMPRA), CUENTA)
        for campo in ('trade_date', 'type', 'units', 'price', 'amount',
                      'fee', 'currency', 'description', 'symbol'):
            self.assertEqual(rec[campo], MOVIMIENTO_COMPRA[campo], campo)


if __name__ == '__main__':
    unittest.main(verbosity=2)
