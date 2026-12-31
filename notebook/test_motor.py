"""Pruebas de las formulas financieras. Sin red, sin kernel, en milisegundos.

    python -m unittest discover -s notebook -p "test_*.py"

Hasta ahora el motor no tenia ni una prueba: cada cambio se verificaba
ejecutando el notebook entero y comparando el artefacto a mano. Eso funciona
mientras haya alguien haciendolo.

Varias de estas pruebas son fallos que ocurrieron de verdad, escritos para que
no vuelvan. Estan marcadas como REGRESION y llevan el numero real.
"""

import unittest
from datetime import date

import motor


class TestTwr(unittest.TestCase):

    def test_cartera_plana_no_rinde(self):
        self.assertEqual(motor.twr_encadenado([1000, 1000, 1000], [0, 0, 0])[-1], 0.0)

    def test_una_subida_del_diez_por_ciento(self):
        # 1.000 -> 1.100 sin aportaciones: el P&L sube 100 sobre un valor
        # previo de 1.000.
        r = motor.twr_encadenado([1000, 1100], [0, 100])
        self.assertAlmostEqual(r[-1], 10.0, places=4)

    def test_se_encadena_no_se_suma(self):
        """Dos dias al +10% son +21%, no +20%. Es un producto."""
        r = motor.twr_encadenado([1000, 1100, 1210], [0, 100, 210])
        self.assertAlmostEqual(r[-1], 21.0, places=4)

    def test_una_aportacion_no_cuenta_como_rentabilidad(self):
        """Lo que separa el TWR de mirar el saldo.

        Metes 1.000 EUR y la cartera pasa de 1.000 a 2.000. No has ganado un
        100%: no has ganado nada. El P&L no se mueve, y por eso la formula usa
        el cambio de P&L y no el del valor.
        """
        r = motor.twr_encadenado([1000, 2000], [50, 50])
        self.assertAlmostEqual(r[-1], 0.0, places=4)

    def test_perdida(self):
        r = motor.twr_encadenado([1000, 900], [0, -100])
        self.assertAlmostEqual(r[-1], -10.0, places=4)

    def test_regresion_el_dia_que_entra_dinero_no_se_infla(self):
        """REGRESION 29/12/2026: 1.000 EUR, entran 9.000, se invierten y suben un 2%.
        Se dividian los 200 ganados entre los 1.000 de ayer: +20%."""
        self.assertAlmostEqual(motor.twr_encadenado([1000, 10200], [0, 200])[-1], 2.0, places=4)
        # Y en un dia malo no se hunde: el error iba en los dos sentidos.
        self.assertAlmostEqual(motor.twr_encadenado([1000, 9800], [0, -200])[-1], -2.0, places=4)

    def test_lo_que_sale_estuvo_invertido_ese_dia(self):
        # 10.000 suben un 1% y se sacan 5.000 al cierre.
        self.assertAlmostEqual(motor.twr_encadenado([10000, 5100], [0, 100])[-1], 1.0, places=4)

    def test_partir_el_mismo_dinero_en_aportaciones_no_cambia_nada(self):
        """Sube un 1% diario, se aporte lo que se aporte: el TWR es el del mercado."""
        v, p, tot, pnl = 1000.0, 0.0, [1000.0], [0.0]
        for f in (0, 5000, 0, -2000, 12000, 300):
            g = (v + max(f, 0)) * 0.01
            v, p = v + f + g, p + g
            tot.append(v); pnl.append(p)
        self.assertAlmostEqual(motor.twr_encadenado(tot, pnl)[-1], (1.01 ** 6 - 1) * 100, places=3)

    # --- REGRESION -----------------------------------------------------------

    def test_regresion_cartera_que_arranca_desde_calderilla(self):
        """REGRESION: Interactive Brokers daba -1.310,40%.

        La cuenta tenia 1 EUR en diciembre y 850 en julio. El guardian solo
        miraba el valor de HOY, asi que el primer dia que cruzaba el umbral
        dividia entre el saldo anterior —un euro— y el resultado se disparaba.

        Con las dos puntas guardadas, esos dias no se encadenan.
        """
        totales = [1, 1, 1, 850, 900, 950]
        pnls = [0, 0, 0, 0, 50, 100]
        r = motor.twr_encadenado(totales, pnls)
        # De 850 a 900 son +50 sobre 850, y de 900 a 950 otros +50 sobre 900.
        esperado = ((1 + 50 / 850) * (1 + 50 / 900) - 1) * 100
        self.assertAlmostEqual(r[-1], esperado, places=3)
        self.assertLess(abs(r[-1]), 100, "una cartera al alza no puede dar miles de %")

    def test_el_dia_del_umbral_no_encadena(self):
        r = motor.twr_encadenado([50, 5000], [0, 4000])
        self.assertEqual(r[-1], 0.0, "no se mide contra una cartera vacia")

    def test_longitudes_distintas_es_un_error(self):
        with self.assertRaises(ValueError):
            motor.twr_encadenado([1, 2, 3], [1, 2])

    def test_devuelve_un_punto_por_dia(self):
        self.assertEqual(len(motor.twr_encadenado([100] * 7, [0] * 7)), 7)


def _precio(op):
    return op['precio']


class TestCosteBase(unittest.TestCase):

    def test_una_compra(self):
        u, c, real, _ = motor.coste_base(
            [{'clave': 'A', 'tipo': 'BUY', 'unidades': 10, 'precio': 5.0}], _precio)
        self.assertEqual(u['A'], 10)
        self.assertEqual(c['A'], 50.0)
        self.assertEqual(real, 0.0)

    def test_es_media_ponderada_no_fifo(self):
        """10 a 10 EUR y 10 a 20 dan un coste medio de 15, no de 10.

        Con FIFO estricto, vender 10 descontaria el lote de 10 EUR y el
        realizado seria otro. La convencion aqui es media ponderada.
        """
        ops = [
            {'clave': 'A', 'tipo': 'BUY', 'unidades': 10, 'precio': 10.0},
            {'clave': 'A', 'tipo': 'BUY', 'unidades': 10, 'precio': 20.0},
            {'clave': 'A', 'tipo': 'SELL', 'unidades': 10, 'precio': 25.0},
        ]
        u, c, real, _ = motor.coste_base(ops, _precio)
        self.assertAlmostEqual(real, 100.0, places=6)   # (25 - 15) x 10
        self.assertEqual(u['A'], 10)
        self.assertAlmostEqual(c['A'], 150.0, places=6)

    def test_vender_todo_deja_el_coste_a_cero(self):
        ops = [
            {'clave': 'A', 'tipo': 'BUY', 'unidades': 5, 'precio': 100.0},
            {'clave': 'A', 'tipo': 'SELL', 'unidades': 5, 'precio': 120.0},
        ]
        u, c, real, _ = motor.coste_base(ops, _precio)
        self.assertAlmostEqual(u['A'], 0.0, places=9)
        self.assertAlmostEqual(c['A'], 0.0, places=6)
        self.assertAlmostEqual(real, 100.0, places=6)

    def test_perdida_realizada(self):
        ops = [
            {'clave': 'A', 'tipo': 'BUY', 'unidades': 10, 'precio': 50.0},
            {'clave': 'A', 'tipo': 'SELL', 'unidades': 10, 'precio': 30.0},
        ]
        _, _, real, _ = motor.coste_base(ops, _precio)
        self.assertAlmostEqual(real, -200.0, places=6)

    def test_venta_sin_tener_nada_se_ignora(self):
        _, _, real, _ = motor.coste_base(
            [{'clave': 'A', 'tipo': 'SELL', 'unidades': 5, 'precio': 10.0}], _precio)
        self.assertEqual(real, 0.0)

    def test_vender_de_mas_vende_lo_que_hay(self):
        """Pasa cuando los movimientos van por detras de la posicion real."""
        ops = [
            {'clave': 'A', 'tipo': 'BUY', 'unidades': 3, 'precio': 10.0},
            {'clave': 'A', 'tipo': 'SELL', 'unidades': 100, 'precio': 12.0},
        ]
        u, _, real, _ = motor.coste_base(ops, _precio)
        self.assertAlmostEqual(u['A'], 0.0, places=9)
        self.assertAlmostEqual(real, 6.0, places=6)   # (12-10) x 3, no x 100

    def test_fraccionarias(self):
        ops = [{'clave': 'OUST', 'tipo': 'BUY', 'unidades': 0.8008, 'precio': 36.51},
               {'clave': 'OUST', 'tipo': 'BUY', 'unidades': 4.0, 'precio': 36.44}]
        u, c, _, _ = motor.coste_base(ops, _precio)
        self.assertAlmostEqual(u['OUST'], 4.8008, places=6)
        self.assertAlmostEqual(c['OUST'], 0.8008 * 36.51 + 4 * 36.44, places=6)

    # --- REGRESION -----------------------------------------------------------

    def test_regresion_dos_cuentas_no_comparten_lotes(self):
        """REGRESION: SOFI esta en DEGIRO y en Interactive Brokers.

        Indexado por ticker, las dos posiciones compartian cola de lotes. No
        puedes vender en un broker las acciones que tienes en el otro: la clave
        tiene que llevar la cuenta, y entonces cada una lleva su coste.
        """
        ops = [
            {'clave': ('degiro', 'SOFI'), 'tipo': 'BUY', 'unidades': 132, 'precio': 10.0},
            {'clave': ('ibkr', 'SOFI'), 'tipo': 'BUY', 'unidades': 30, 'precio': 15.585},
            {'clave': ('ibkr', 'SOFI'), 'tipo': 'SELL', 'unidades': 30, 'precio': 20.0},
        ]
        u, c, real, por = motor.coste_base(ops, _precio)
        # Se venden los de IBKR a su coste (15,585), no a la media de los dos.
        self.assertAlmostEqual(real, (20 - 15.585) * 30, places=6)
        self.assertAlmostEqual(u[('degiro', 'SOFI')], 132, places=9)
        self.assertAlmostEqual(c[('degiro', 'SOFI')], 1320.0, places=6)
        self.assertAlmostEqual(por[('ibkr', 'SOFI')], (20 - 15.585) * 30, places=6)

    def test_regresion_accion_y_opcion_no_se_mezclan(self):
        """REGRESION: una call sobre SOFI no es una accion de SOFI.

        Si las dos resolvieran a la misma clave, comprar la call subiria el
        coste medio de las acciones.
        """
        ops = [
            {'clave': 'inst-sofi', 'tipo': 'BUY', 'unidades': 10, 'precio': 15.0},
            {'clave': 'inst-call-sofi', 'tipo': 'BUY', 'unidades': 2, 'precio': 1.35},
        ]
        u, c, _, _ = motor.coste_base(ops, _precio)
        self.assertAlmostEqual(c['inst-sofi'], 150.0, places=6)
        self.assertAlmostEqual(c['inst-call-sofi'], 2.70, places=6)

    def test_el_precio_en_euros_lo_pone_quien_llama(self):
        """El cambio es el del dia de la operacion, no el de hoy.

        Comprar 10 a 100 USD con el dolar a 0,90 son 900 EUR de coste, y siguen
        siendo 900 aunque manana el dolar este a 0,80.
        """
        ops = [{'clave': 'A', 'tipo': 'BUY', 'unidades': 10,
                'precio': 100.0, 'fx': 0.90}]
        _, c, _, _ = motor.coste_base(ops, lambda op: op['precio'] * op['fx'])
        self.assertAlmostEqual(c['A'], 900.0, places=6)


class TestIdentidad(unittest.TestCase):

    def test_la_identidad_de_la_atribucion(self):
        self.assertEqual(motor.ganancia_total(3120.40, 905.25, 61.30, 142.75),
                         3944.20)

    def test_regresion_la_ganancia_no_puede_ser_menor_que_el_latente(self):
        """REGRESION: la fila agregada mezclaba alcances.

        Tenia el valor y el latente combinados pero el realizado y los
        dividendos de una sola cuenta, y salia una ganancia total MENOR que el
        latente. Con realizado y dividendos positivos eso es imposible.
        """
        latente, realizado, divid, comis = 3175.60, 905.25, 61.30, 144.85
        g = motor.ganancia_total(latente, realizado, divid, comis)
        self.assertGreater(g, latente)

    def test_las_magnitudes_se_suman_entre_carteras(self):
        """Los euros sí se suman. El TWR no — eso lo prueba TestTwr."""
        deg = motor.ganancia_total(3120.40, 905.25, 61.30, 142.75)
        ibk = motor.ganancia_total(55.20, 0.0, 0.0, 2.10)
        total = motor.ganancia_total(3120.40 + 55.20, 905.25, 61.30,
                                     142.75 + 2.10)
        self.assertTrue(motor.cuadra(deg + ibk, total))

    def test_cuadra_tolera_el_redondeo_pero_no_un_error(self):
        self.assertTrue(motor.cuadra(100.00, 100.01))
        self.assertFalse(motor.cuadra(100.00, 100.50))


# ---------------------------------------------------------------------------
def _eur(m):
    """El importe ya en euros. En el notebook aqui va el cambio historico."""
    return m['importe']


class TestCapitalAportado(unittest.TestCase):

    def test_un_ingreso(self):
        d, r, neto = motor.capital_aportado(
            [{'tipo': 'CONTRIBUTION', 'importe': 850.0}], _eur)
        self.assertEqual((d, r, neto), (850.0, 0.0, 850.0))

    def test_una_retirada_resta(self):
        movs = [{'tipo': 'CONTRIBUTION', 'importe': 1000.0},
                {'tipo': 'WITHDRAWAL', 'importe': -300.0}]
        d, r, neto = motor.capital_aportado(movs, _eur)
        self.assertEqual((d, r, neto), (1000.0, 300.0, 700.0))

    def test_la_retirada_sepa_cuenta(self):
        """La regresion de los 3.250 EUR.

        DEGIRO dejo de tipar las retiradas como WITHDRAWAL en enero de 2026 y
        empezo a mandarlas como CASH_TRANSACTION con "Retirada SEPA
        inmediata". Eran 27 movimientos que dejaron de restar del capital
        durante siete meses, y el capital salia inflado en esa cantidad.
        """
        movs = [{'tipo': 'CONTRIBUTION', 'importe': 1000.0},
                {'tipo': 'CASH_TRANSACTION', 'importe': -500.0,
                 'descripcion': 'Retirada SEPA inmediata'}]
        d, r, neto = motor.capital_aportado(movs, _eur)
        self.assertEqual(r, 500.0)
        self.assertEqual(neto, 500.0)

    def test_un_ingreso_por_sepa_tambien_cuenta(self):
        """La pista suma CON SIGNO, asi que sirve en las dos direcciones."""
        movs = [{'tipo': 'CASH_TRANSACTION', 'importe': 200.0,
                 'descripcion': 'Ingreso SEPA'}]
        _, r, neto = motor.capital_aportado(movs, _eur)
        self.assertEqual(r, -200.0)
        self.assertEqual(neto, 200.0)

    def test_un_cash_transaction_que_no_es_capital_se_ignora(self):
        """Una comision no es un movimiento de capital."""
        movs = [{'tipo': 'CONTRIBUTION', 'importe': 100.0},
                {'tipo': 'CASH_TRANSACTION', 'importe': -2.5,
                 'descripcion': 'Costes de transacción'}]
        self.assertEqual(motor.capital_aportado(movs, _eur)[2], 100.0)

    def test_un_ingreso_fallido_no_suma(self):
        """Los 11 PAYMENT de DEGIRO: "Ingreso fallido SOFORT@650 EUR".

        El importe es 0,00 y el texto dice 650. Quien lea la descripcion en vez
        del importe se inventa 2.860 EUR de capital que nunca entro.
        """
        movs = [{'tipo': 'PAYMENT', 'importe': 0.0,
                 'descripcion': 'Ingreso fallido SOFORT@650 EUR'}]
        self.assertEqual(motor.capital_aportado(movs, _eur), (0.0, 0.0, 0.0))


class TestFusionarPosiciones(unittest.TestCase):

    def _sofi(self, unidades, precio_medio, valor, coste):
        return {'instrumento': 'iid-sofi', 'ticker': 'SOFI', 'moneda': 'USD',
                'unidades': unidades, 'precio_medio': precio_medio,
                'valor_eur': valor, 'coste_eur': coste}

    def test_el_precio_medio_se_pondera(self):
        """El caso real: 66 titulos a 16,7504 y 15 a 15,6183.

        Heredar el de la primera cuenta daba 16,7504 para los 81, que no es el
        precio medio de nadie. El ponderado es 16,5408.
        """
        r = motor.fusionar_posiciones([
            ('degiro', [self._sofi(66, 16.7504, 1005.20, 1005.20)]),
            ('ibkr', [self._sofi(15, 15.6183, 215.60, 215.60)]),
        ])
        self.assertEqual(len(r), 1)
        self.assertEqual(r[0]['unidades'], 81)
        self.assertAlmostEqual(r[0]['precio_medio'], 16.5408, places=4)

    def test_suma_unidades_valor_y_coste(self):
        r = motor.fusionar_posiciones([
            ('a', [self._sofi(10, 10.0, 100.0, 100.0)]),
            ('b', [self._sofi(10, 20.0, 200.0, 200.0)]),
        ])[0]
        self.assertEqual(r['unidades'], 20)
        self.assertEqual(r['valor_eur'], 300.0)
        self.assertEqual(r['coste_eur'], 300.0)
        self.assertEqual(r['pnl_eur'], 0.0)

    def test_deja_constancia_de_en_que_cuentas_esta(self):
        r = motor.fusionar_posiciones([
            ('degiro', [self._sofi(66, 16.75, 1005.20, 1005.20)]),
            ('ibkr', [self._sofi(15, 15.62, 215.60, 215.60)]),
        ])[0]
        self.assertEqual(sorted(r['cuentas']), ['degiro', 'ibkr'])

    def test_agrupa_por_instrumento_no_por_ticker(self):
        """Una call sobre SOFI comparte nombre con la accion y no es lo mismo.

        Si se agrupara por ticker, dos contratos se sumarian a 66 acciones
        como si fueran la misma cosa.
        """
        call = {'instrumento': 'iid-call', 'ticker': 'SOFI', 'moneda': 'USD',
                'unidades': 2, 'precio_medio': 1.35, 'valor_eur': 250.0,
                'coste_eur': 270.0}
        r = motor.fusionar_posiciones([('a', [self._sofi(66, 16.75, 1005.20, 1005.20), call])])
        self.assertEqual(len(r), 2)

    def test_dos_monedas_para_el_mismo_instrumento_paran(self):
        """Ponderar precios de distinta divisa no significa nada."""
        otro = dict(self._sofi(10, 15.0, 100.0, 100.0), moneda='EUR')
        with self.assertRaises(ValueError) as ctx:
            motor.fusionar_posiciones([
                ('a', [self._sofi(10, 16.0, 100.0, 100.0)]),
                ('b', [otro]),
            ])
        self.assertIn('divisas distintas', str(ctx.exception))

    def test_una_cartera_sola_no_cambia_nada(self):
        r = motor.fusionar_posiciones([('a', [self._sofi(15, 15.6183, 215.60, 400.0)])])[0]
        self.assertAlmostEqual(r['precio_medio'], 15.6183, places=4)
        self.assertEqual(r['unidades'], 15)


class TestAtribucion(unittest.TestCase):

    ABIERTA = [{'ticker': 'NVDA', 'descripcion': 'NVIDIA', 'valor_eur': 1982.30,
                'pnl_eur': 916.75, 'coste_eur': 1065.55}]

    def test_la_lista_suma_la_ganancia_total(self):
        """La regresion de los 75 EUR.

        La cabecera de la tarjeta paso a ser combinada y su lista siguio siendo
        de una sola cartera. Decia 4.641,04 y sumaba 4.565,88; los 75,16 de
        diferencia eran Interactive Brokers entero, sin aparecer.
        """
        filas = motor.atribucion_por_instrumento(
            abiertas=self.ABIERTA,
            realizado_por={'TSLA': 354.30},
            dividendos_por={'NVDA': 5.12},
            invertido_por={'NVDA': 1065.55, 'TSLA': 1000.0},
            comisiones=142.75, capital=10400.00)
        suma = round(sum(f['total_eur'] for f in filas), 2)
        total = motor.ganancia_total(916.75, 354.30, 5.12, 142.75)
        self.assertTrue(motor.cuadra(suma, total), f'{suma} != {total}')

    def test_las_cerradas_tambien_cuentan(self):
        filas = motor.atribucion_por_instrumento(
            abiertas=self.ABIERTA, realizado_por={'TSLA': 354.30},
            dividendos_por={}, invertido_por={}, comisiones=0, capital=1000)
        tsla = next(f for f in filas if f['ticker'] == 'TSLA')
        self.assertFalse(tsla['abierta'])
        self.assertEqual(tsla['realizado_eur'], 354.30)

    def test_las_comisiones_van_en_su_propia_fila(self):
        """No se reparten por instrumento: las de DEGIRO llegan como
        movimientos de caja sueltos, sin instrumento al que atribuirlas."""
        filas = motor.atribucion_por_instrumento(
            abiertas=self.ABIERTA, realizado_por={}, dividendos_por={},
            invertido_por={}, comisiones=142.75, capital=1000)
        com = next(f for f in filas if f['ticker'] == 'Comisiones')
        self.assertEqual(com['total_eur'], -142.75)
        self.assertFalse(any(f['ticker'] == 'NVDA' and f['total_eur'] < 0 for f in filas))

    def test_sin_comisiones_no_hay_fila_de_comisiones(self):
        filas = motor.atribucion_por_instrumento(
            abiertas=self.ABIERTA, realizado_por={}, dividendos_por={},
            invertido_por={}, comisiones=0, capital=1000)
        self.assertFalse(any(f['ticker'] == 'Comisiones' for f in filas))

    def test_sin_capital_no_divide_entre_cero(self):
        filas = motor.atribucion_por_instrumento(
            abiertas=self.ABIERTA, realizado_por={}, dividendos_por={},
            invertido_por={}, comisiones=0, capital=0)
        self.assertEqual(filas[0]['contribucion_pp'], 0)

    def test_el_latente_se_mide_contra_lo_que_aun_tienes(self):
        """GDX vendido a medias: sube un 102% sobre lo que queda, no un 82%.

        Medirlo contra todo lo invertido alguna vez mezcla dos preguntas: lo
        que sube tu posicion actual y lo que has puesto en ella en total. La
        columna "Return" responde la primera.
        """
        filas = motor.atribucion_por_instrumento(
            abiertas=[{'ticker': 'GDX', 'descripcion': 'GDX',
                       'valor_eur': 1896.40, 'pnl_eur': 958.50,
                       'coste_eur': 937.90}],
            realizado_por={'GDX': 95.40}, dividendos_por={},
            invertido_por={'GDX': 1171.0},   # incluye lo que ya vendio
            comisiones=0, capital=10400.00)
        gdx = next(f for f in filas if f['ticker'] == 'GDX')
        self.assertAlmostEqual(gdx['latente_pct'], 102.19, places=1)
        # El retorno TOTAL si va contra todo lo invertido: son preguntas
        # distintas y cada una tiene su divisor.
        self.assertAlmostEqual(gdx['retorno_pct'], 89.99, places=1)

    def test_la_fila_agregada_no_hereda_el_porcentaje_de_una_cuenta(self):
        """SOFI esta en DEGIRO y en IBKR y sale en UNA linea combinada.

        La fila agregada llegaba con los euros sumados de las dos carteras
        (113,25) y el porcentaje de la primera (8,77%): euros de un alcance,
        porcentaje de otro. Sumar euros vale; heredar un porcentaje no.
        """
        degiro = {'total_eur': 83.40, 'latente_eur': 83.40, 'valor_eur': 1034.80,
                  'invertido_eur': 951.40, 'coste_abierto_eur': 951.40}
        ibkr = {'total_eur': 29.85, 'latente_eur': 29.85, 'valor_eur': 235.15,
                'invertido_eur': 205.30, 'coste_abierto_eur': 205.30}
        motor.ratios_de_atribucion(degiro, capital=10400.00)
        self.assertAlmostEqual(degiro['latente_pct'], 8.77, places=2)

        junta = {k: round(degiro[k] + ibkr[k], 2) for k in degiro
                 if k.endswith('_eur')}
        motor.ratios_de_atribucion(junta, capital=10400.00, valor_total=12500.0)
        self.assertAlmostEqual(junta['latente_eur'], 113.25, places=2)
        self.assertAlmostEqual(junta['latente_pct'], 9.79, places=2)
        self.assertAlmostEqual(junta['peso_pct'], 10.16, places=2)

    def test_el_peso_sale_del_valor_de_la_cartera(self):
        filas = motor.atribucion_por_instrumento(
            abiertas=self.ABIERTA, realizado_por={}, dividendos_por={},
            invertido_por={}, comisiones=0, capital=1000,
            valor_total=3964.60)
        self.assertAlmostEqual(filas[0]['peso_pct'], 50.0, places=1)

    def test_sin_valor_total_el_peso_es_cero_y_no_revienta(self):
        filas = motor.atribucion_por_instrumento(
            abiertas=self.ABIERTA, realizado_por={}, dividendos_por={},
            invertido_por={}, comisiones=0, capital=1000)
        self.assertEqual(filas[0]['peso_pct'], 0)

    def test_ordena_por_lo_que_mas_aporto(self):
        filas = motor.atribucion_por_instrumento(
            abiertas=self.ABIERTA, realizado_por={'TSLA': 354.30, 'BABA': 16.49},
            dividendos_por={}, invertido_por={}, comisiones=0, capital=1000)
        self.assertEqual([f['ticker'] for f in filas][:3], ['NVDA', 'TSLA', 'BABA'])

class TestMovimientosPendientes(unittest.TestCase):
    """REGRESION 23/11/2026: ingreso de 600 EUR en DEGIRO por la manana. El
    efectivo de SnapTrade ya lo traia (804,16) y sus movimientos iban por el
    21/11. La guardia paro con "se desvia 600,03 EUR", sin decir que bastaba
    esperar. Esto no relaja la guardia, solo la nombra."""

    HOY = date(2026, 11, 23)

    def _caso(self, **kw):
        base = dict(broker='DEGIRO', desvio_caja=600.00, desvio_posiciones=0.03,
                    movimientos_hasta='2026-11-21', hoy=self.HOY)
        base.update(kw)
        return motor.movimientos_pendientes(**base)

    def test_el_caso_real_de_hoy(self):
        r = self._caso()
        self.assertEqual(r['broker'], 'DEGIRO')
        self.assertEqual(r['importe'], 600.00)
        self.assertEqual(r['hasta'], date(2026, 11, 21))
        self.assertIn('+600.00 EUR de efectivo', r['mensaje'])

    def test_una_sola_linea(self):
        # El registrador de fallos solo conserva UNA linea del traceback.
        self.assertNotIn('\n', self._caso()['mensaje'])

    def test_la_marca_lleva_los_datos_para_la_web(self):
        self.assertTrue(self._caso()['mensaje'].endswith(
            '[movimientos_pendientes; broker=DEGIRO; importe=600.00; '
            'hasta=2026-11-21]'))

    def test_el_signo_se_conserva(self):
        # Caja real por DEBAJO de la reconstruida: algo salio y no esta apuntado.
        r = self._caso(desvio_caja=-250.0, desvio_posiciones=0.0)
        self.assertEqual(r['importe'], -250.0)
        self.assertIn('-250.00 EUR', r['mensaje'])

    def test_si_el_historial_llega_a_hoy_no_es_un_retraso(self):
        # Ahi el desvio es otra cosa y el mensaje generico es el correcto.
        self.assertIsNone(self._caso(movimientos_hasta='2026-11-23'))

    def test_sin_fecha_no_se_inventa_una_causa(self):
        self.assertIsNone(self._caso(movimientos_hasta=None))
        self.assertIsNone(self._caso(movimientos_hasta='no-es-una-fecha'))

    def test_acepta_la_marca_de_tiempo_completa(self):
        r = self._caso(movimientos_hasta='2026-11-21T10:00:00+00:00')
        self.assertEqual(r['hasta'], date(2026, 11, 21))

    def test_si_tambien_descuadran_las_posiciones_no_se_dice_cuanto(self):
        # Una compra pendiente mueve caja Y unidades: no es "un ingreso".
        r = self._caso(desvio_caja=-1000.0, desvio_posiciones=990.0)
        self.assertIsNone(r['importe'])
        self.assertIn('faltan movimientos', r['mensaje'])
        self.assertIn('importe=;', r['mensaje'])

    def test_el_mensaje_propio_es_una_espera_conocida(self):
        # Lo que decide si GitHub manda el correo de "run failed".
        self.assertTrue(motor.es_espera_conocida(self._caso()['mensaje']))
        self.assertTrue(motor.es_espera_conocida(
            'RuntimeError: ' + self._caso(desvio_posiciones=900.0)['mensaje']))

    def test_un_fallo_de_verdad_no_es_una_espera(self):
        # Estos SI deben seguir poniendo el run en rojo y avisando.
        for texto in (
            'RuntimeError: La reconstruccion del historico se desvia 600.03 EUR (5.16%)',
            'RuntimeError: La conexion de x figura disabled. Reconectar',
            'SnapTrade holdings[DEGIRO]: agotados 5 intentos',
            'El notebook fallo antes de generar datos (sin log disponible).',
            '', None):
            self.assertFalse(motor.es_espera_conocida(texto), texto)

    def test_un_desvio_de_caja_de_centimos_no_se_presenta_como_movimiento(self):
        r = self._caso(desvio_caja=0.04, desvio_posiciones=0.0)
        self.assertIsNone(r['importe'])


class TestMovimientoProvisional(unittest.TestCase):
    """REGRESION 27/12/2026: una retirada de DEGIRO dejo sin sync la cartera entera.
    19 de los 60 syncs anteriores habian parado por lo mismo."""

    HOY = date(2026, 12, 27)

    def _caso(self, **kw):
        base = dict(caja_real=100.02, caja_apuntada=300.0,
                    titulos_reales={'AMZN': 8, 'NOW': 32},
                    titulos_apuntados={'AMZN': 8.0, 'NOW': 32.0, 'TSLA': 0.0},
                    valor_cuenta=16000, movimientos_hasta='2026-12-25', hoy=self.HOY)
        base.update(kw)
        return motor.movimiento_provisional(**base)

    def test_el_caso_real(self):
        self.assertEqual(self._caso(), {'importe': -199.98, 'dia': date(2026, 12, 26)})

    def test_un_ingreso_tambien(self):
        self.assertEqual(self._caso(caja_real=1100.0)['importe'], 800.0)

    def test_al_llegar_el_movimiento_real_desaparece(self):
        self.assertIsNone(self._caso(caja_apuntada=120.0))

    def test_con_una_compra_sin_entregar_no_se_inventa_nada(self):
        self.assertIsNone(self._caso(titulos_reales={'AMZN': 9, 'NOW': 32}))
        self.assertIsNone(self._caso(titulos_reales={'AMZN': 8, 'NOW': 32, 'BE': 3}))

    def test_con_una_venta_sin_entregar_tampoco(self):
        self.assertIsNone(self._caso(titulos_reales={'AMZN': 8}, caja_real=2500.0))

    def test_sin_saldo_o_a_cero_se_para(self):
        self.assertIsNone(self._caso(caja_real=None))
        self.assertIsNone(self._caso(caja_real=0.0))

    def test_si_el_historial_llega_a_hoy_no_es_un_retraso(self):
        self.assertIsNone(self._caso(movimientos_hasta='2026-12-27'))
        self.assertIsNone(self._caso(movimientos_hasta=None))

    def test_lo_pequeno_no_se_apunta(self):
        self.assertIsNone(self._caso(caja_real=312.0))      # un dividendo
        self.assertIsNone(self._caso(caja_real=300.03))     # redondeo

    def test_en_una_cuenta_pequena_el_limite_es_su_uno_por_ciento(self):
        # Es el que haria parar el sync: 1% de 390 EUR.
        self.assertIsNotNone(self._caso(caja_real=290.0, valor_cuenta=390))

    def test_el_dia_no_pasa_de_hoy(self):
        r = self._caso(movimientos_hasta='2026-12-26T23:00:00+00:00')
        self.assertEqual(r['dia'], self.HOY)

    def test_como_retirada_no_toca_el_beneficio(self):
        # capital = valor - beneficio, antes y despues de sacar el dinero.
        import brokers
        cuenta = {'account_id': 'x', 'broker': 'DEGIRO', 'caps': {'display_name': 'DEGIRO'}}
        m = brokers.apuntar_provisional(cuenta, -199.98, date(2026, 12, 26))
        self.assertIn(m['type'], brokers.KNOWN_TYPES)
        movs = [{'tipo': 'CONTRIBUTION', 'eur': 1000.0}, {'tipo': m['type'], 'eur': m['amount']}]
        self.assertEqual(motor.capital_aportado(movs, lambda x: x['eur'])[2], 800.02)


class TestCajaEnVariasDivisas(unittest.TestCase):
    """Mil dolares parados no valen siempre los mismos euros."""

    DIAS = [date(2026, 1, 5), date(2026, 1, 6), date(2026, 1, 7)]
    FX = dict(zip(DIAS, (0.90, 0.95, 1.00)))

    def _caja(self, flujos, saldos):
        con_eur = [(d, c, v, v * (self.FX[d] if c == 'USD' else 1)) for d, c, v in flujos]
        return motor.caja_diaria(con_eur, self.DIAS, lambda c, d: self.FX[d], saldos)

    def test_solo_euros_no_cambia_nada(self):
        caja, efecto = self._caja([(self.DIAS[0], 'EUR', 500), (self.DIAS[2], 'EUR', -100)], {'EUR': 400})
        self.assertEqual(caja, [500, 500, 400])
        self.assertEqual(efecto, {})

    def test_unos_dolares_parados_se_valoran_cada_dia(self):
        caja, efecto = self._caja([(self.DIAS[0], 'USD', 1000)], {'USD': 1000})
        self.assertEqual([round(v, 2) for v in caja], [900, 950, 1000])
        self.assertEqual([round(v, 2) for v in efecto['USD']], [0, 50, 100])

    def test_al_gastarlos_se_queda_lo_que_hizo_el_cambio(self):
        # Entraron a 0,90 y salieron a 0,95: 50 euros ganados, y la caja a cero.
        caja, efecto = self._caja([(self.DIAS[0], 'USD', 1000), (self.DIAS[1], 'USD', -1000)], {'USD': 0})
        self.assertEqual([round(v, 2) for v in caja], [900, 0, 0])
        self.assertEqual(round(efecto['USD'][-1], 2), 50)

    def test_capital_es_valor_menos_resultado(self):
        caja, efecto = self._caja([(self.DIAS[0], 'USD', 1000)], {'USD': 1000})
        self.assertAlmostEqual(caja[-1] - efecto['USD'][-1], 900)

    def test_si_los_movimientos_no_dan_el_saldo_no_se_revalora(self):
        # Falta un apunte: no se sabe cuanto hubo cada dia.
        for saldos in ({'USD': 300}, {}, None):
            caja, efecto = self._caja([(self.DIAS[0], 'USD', 1000)], saldos)
            self.assertEqual(caja, [900, 900, 900])
            self.assertEqual(efecto, {})

    def test_comprar_y_cambiar_en_dias_distintos_no_es_un_resultado(self):
        # Una compra de 80 dolares cuyo cambio de divisa se apunta al dia siguiente.
        caja, efecto = self._caja([(self.DIAS[0], 'USD', -80), (self.DIAS[1], 'USD', 80)], {'USD': 0})
        self.assertEqual(efecto, {})
        self.assertAlmostEqual(caja[-1], 4)

    def test_el_efectivo_cuenta_todas_las_divisas(self):
        a_eur = lambda v, c: v * {'EUR': 1, 'USD': 0.9}[c]
        self.assertEqual(motor.efectivo_eur([('EUR', 100), ('USD', 1000), ('EUR', None)], a_eur), 1000)


if __name__ == '__main__':
    unittest.main(verbosity=2)
