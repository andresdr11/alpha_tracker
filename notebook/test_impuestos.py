"""python -m unittest discover -s notebook -p "test_*.py" """

import random
import unittest
from datetime import date

import motor
from impuestos import (cadena, compensar, cuadra_con_motor, cuota, de_movimientos,
                       doble_imposicion,
                       ejercicio, informe, isin_de, liquidar, normalizar_splits, plazo_meses,
                       repartir_gastos, sumar_meses)


def op(tipo, d, u, precio, gastos=0.0, **mas):
    return {'tipo': tipo, 'dia': date(*d), 'unidades': u, 'eur': u * precio,
            'gastos': gastos, **mas}


def C(d, u, p, g=0.0, **m):
    return op('BUY', d, u, p, g, **m)


def V(d, u, p, g=0.0, **m):
    return op('SELL', d, u, p, g, **m)


class Fifo(unittest.TestCase):
    def test_salen_los_lotes_mas_antiguos_con_sus_gastos(self):
        x = liquidar([C((2024, 1, 1), 100, 20, 8), C((2024, 2, 1), 150, 24, 10),
                      C((2024, 3, 1), 80, 30, 9), V((2025, 3, 1), 200, 28, 12)], 2)
        v = x['ventas'][0]
        self.assertAlmostEqual(v['cobrado'], 5588)
        self.assertAlmostEqual(v['coste'], 4414.67, 2)
        self.assertAlmostEqual(v['ganancia'], 1173.33, 2)
        self.assertAlmostEqual(sum(l['coste'] for l in x['lotes']), 3612.33, 2)

    def test_vender_mas_de_lo_que_consta_se_dice(self):
        x = liquidar([C((2025, 1, 1), 5, 10), V((2025, 6, 1), 8, 12)], 2)
        self.assertAlmostEqual(x['sin_origen'], 3)
        self.assertAlmostEqual(x['ventas'][0]['ganancia'], 10)


class TributosV0913_08(unittest.TestCase):
    """Los cinco ejemplos de la consulta vinculante V0913-08, con sus cifras."""

    BASE = [C((2025, 2, 1), 10, 100), C((2025, 4, 1), 10, 90)]

    def uno(self, *ops):
        return liquidar(list(ops), 2)['ventas']

    def test_1_sin_acciones_despues_cuenta_entera(self):
        v, = self.uno(*self.BASE, V((2025, 5, 15), 20, 80))
        self.assertAlmostEqual(v['ganancia'], -300)
        self.assertAlmostEqual(v['computable'], -300)

    def test_2_lo_que_queda_iguala_lo_comprado(self):
        v, = self.uno(*self.BASE, V((2025, 5, 15), 10, 80))
        self.assertAlmostEqual(v['ganancia'], -200)
        self.assertAlmostEqual(v['diferida'], 200)
        self.assertAlmostEqual(v['computable'], 0)

    def test_3_queda_menos_de_lo_comprado(self):
        v, = self.uno(*self.BASE, V((2025, 5, 15), 15, 80))
        self.assertAlmostEqual(v['ganancia'], -250)
        self.assertAlmostEqual(v['diferida'], 50)
        self.assertAlmostEqual(v['computable'], -200)

    def test_3_excepcion_una_sola_compra_y_nada_antes(self):
        for u, perdida in ((10, -100), (5, -50)):
            v, = self.uno(C((2025, 3, 1), 10, 100), V((2025, 4, 1), u, 90))
            self.assertAlmostEqual(v['computable'], perdida)

    def test_4_se_difieren_las_ultimas_compradas(self):
        v, = self.uno(C((2025, 1, 1), 100, 100), C((2025, 3, 1), 10, 100),
                      C((2025, 4, 1), 15, 85), V((2025, 4, 15), 120, 80),
                      C((2025, 4, 16), 5, 81))
        self.assertAlmostEqual(v['ganancia'], -2250)
        self.assertAlmostEqual(v['diferida'], 50)

    def test_5_la_perdida_aflora_en_la_venta_definitiva(self):
        a, b = self.uno(
            C((2025, 1, 1), 105, 950), C((2025, 2, 10), 900, 1000),
            V((2025, 2, 15), 1005, 850),
            C((2025, 3, 1), 950, 990), C((2025, 3, 10), 15, 980),
            V((2025, 4, 1), 965, 950),
            C((2025, 4, 5), 30, 900), C((2025, 4, 16), 10, 820))
        self.assertAlmostEqual(a['ganancia'], -145_500)
        self.assertAlmostEqual(a['computable'], -1_000)
        self.assertAlmostEqual(a['diferida'], 144_500)
        self.assertAlmostEqual(b['ganancia'], -38_450)
        self.assertAlmostEqual(b['diferida'], 300)
        self.assertAlmostEqual(b['aflora'], 138_500)
        self.assertAlmostEqual(b['computable'], -38_150 - 138_500)

    def test_5_lo_que_queda_diferido_va_con_las_acciones(self):
        x = liquidar([
            C((2025, 1, 1), 105, 950), C((2025, 2, 10), 900, 1000),
            V((2025, 2, 15), 1005, 850),
            C((2025, 3, 1), 950, 990), C((2025, 3, 10), 15, 980),
            V((2025, 4, 1), 965, 950),
            C((2025, 4, 5), 30, 900), C((2025, 4, 16), 10, 820)], 2)
        # 40 acciones con 150 de la primera venta y 300 euros de la segunda.
        self.assertAlmostEqual(sum(l['carga'] for l in x['lotes']), 6_000 + 300)
        self.assertAlmostEqual(sum(l['unidades'] for l in x['lotes']), 40)


class TributosV3282_18(unittest.TestCase):
    """Doce operaciones en dos meses: ninguna venta es definitiva en 2017.

    La consulta da los resultados y no los precios; se ponen unos que los reproducen.
    """

    def test_nada_se_integra_en_el_año(self):
        ops = [
            C((2017, 2, 5), 4000, 1.00), V((2017, 2, 8), 4000, 1.10),      # +400
            C((2017, 2, 15), 4000, 1.10), V((2017, 2, 20), 2000, 0.85),    # -500
            C((2017, 3, 15), 2000, 0.90), C((2017, 3, 20), 2000, 0.90),
            C((2017, 3, 24), 2000, 0.90), V((2017, 3, 26), 2000, 0.80),    # -600
            C((2017, 3, 28), 2000, 0.90), V((2017, 3, 31), 2000, 1.10),    # +400
            C((2017, 4, 1), 2000, 0.90), V((2017, 4, 5), 2000, 0.95),      # +100
        ]
        vs = liquidar(ops, 2)['ventas']
        self.assertEqual([round(v['ganancia']) for v in vs], [400, -500, -600, 400, 100])
        self.assertEqual([round(v['aflora']) for v in vs], [0] * 5)
        self.assertAlmostEqual(sum(v['diferida'] for v in vs), 1100)
        # Las ganancias si tributan: 400 + 400 + 100.
        self.assertAlmostEqual(sum(v['computable'] for v in vs), 900)


class Recompra(unittest.TestCase):
    def test_recompra_total_y_venta_definitiva(self):
        a, b = liquidar([C((2024, 1, 1), 200, 8), V((2025, 10, 15), 200, 6),
                         C((2025, 11, 5), 200, 6.2), V((2026, 9, 20), 200, 7.5)], 2)['ventas']
        self.assertAlmostEqual(a['computable'], 0)
        self.assertAlmostEqual(b['ganancia'], 260)
        self.assertAlmostEqual(b['computable'], -140)

    def test_recompra_parcial(self):
        v, = liquidar([C((2024, 1, 1), 300, 10), V((2025, 9, 15), 300, 7),
                       C((2025, 10, 3), 100, 7)], 2)['ventas']
        self.assertAlmostEqual(v['diferida'], 300)
        self.assertAlmostEqual(v['computable'], -600)

    def test_compra_previa_bloquea_aunque_salgan_las_viejas(self):
        v, = liquidar([C((2022, 1, 1), 200, 10), C((2025, 5, 20), 50, 6),
                       V((2025, 6, 10), 200, 6.5)], 2)['ventas']
        self.assertAlmostEqual(v['ganancia'], -700)
        self.assertAlmostEqual(v['diferida'], 175)

    def test_no_se_prorratea(self):
        v, = liquidar([C((2024, 1, 1), 70, 50), C((2024, 2, 1), 30, 60),
                       V((2025, 5, 1), 100, 30), C((2025, 5, 10), 30, 30)], 2)['ventas']
        self.assertAlmostEqual(v['diferida'], 900)
        self.assertAlmostEqual(v['computable'], -1400)

    def test_dentro_del_mismo_ciclo(self):
        a, b = liquidar([C((2025, 3, 1), 50, 10), C((2025, 3, 5), 50, 20),
                         V((2025, 3, 8), 50, 13), V((2025, 3, 20), 30, 10)], 2)['ventas']
        self.assertAlmostEqual(a['computable'], 150)
        self.assertAlmostEqual(b['diferida'], 200)
        self.assertAlmostEqual(b['computable'], -100)

    def test_un_lote_gana_y_otro_pierde_lectura_prudente(self):
        v, = liquidar([C((2024, 1, 10), 100, 15), C((2024, 6, 10), 100, 10),
                       V((2025, 3, 10), 200, 12), C((2025, 4, 5), 100, 11)], 2)['ventas']
        self.assertAlmostEqual(v['diferida'], 300)
        self.assertAlmostEqual(v['computable'], 200)

    def test_el_plazo_es_de_fecha_a_fecha(self):
        base = [C((2024, 1, 1), 10, 100), V((2025, 2, 15), 10, 80)]
        dentro, = liquidar(base + [C((2025, 4, 15), 10, 80)], 2)['ventas']
        fuera, = liquidar(base + [C((2025, 4, 16), 10, 80)], 2)['ventas']
        self.assertAlmostEqual(dentro['computable'], 0)
        self.assertAlmostEqual(fuera['computable'], -200)

    def test_con_un_año_de_plazo_bloquea_lo_que_con_dos_meses_no(self):
        ops = [C((2024, 1, 1), 10, 100), V((2025, 2, 15), 10, 80), C((2025, 9, 1), 10, 80)]
        self.assertAlmostEqual(liquidar(ops, 2)['ventas'][0]['computable'], -200)
        self.assertAlmostEqual(liquidar(ops, 12)['ventas'][0]['computable'], 0)

    def test_dice_hasta_cuando_una_compra_la_cambiaria(self):
        ops = [C((2024, 1, 1), 10, 100), V((2026, 12, 20), 10, 80)]
        v, = liquidar(ops, 2, hoy=date(2026, 12, 27))['ventas']
        self.assertEqual(v['abierta_hasta'], date(2027, 2, 20))
        v, = liquidar(ops, 2, hoy=date(2027, 2, 21))['ventas']
        self.assertIsNone(v['abierta_hasta'])
        gana, = liquidar([C((2024, 1, 1), 10, 100), V((2026, 12, 20), 10, 120)], 2,
                         hoy=date(2026, 12, 27))['ventas']
        self.assertIsNone(gana['abierta_hasta'])


class Invariantes(unittest.TestCase):
    """Con operaciones al azar: ni se pierde ni se inventa un euro."""

    def test_todo_cuadra(self):
        rnd = random.Random(7)
        for _ in range(400):
            ops, tengo, d = [], 0.0, date(2024, 1, 1).toordinal()
            for _ in range(rnd.randint(2, 25)):
                d += rnd.randint(0, 40)
                dia = date.fromordinal(d)
                if tengo > 0.5 and rnd.random() < 0.45:
                    u = tengo if rnd.random() < 0.3 else round(rnd.uniform(0.1, tengo), 3)
                    tipo, tengo = 'SELL', tengo - u
                else:
                    u = round(rnd.uniform(0.5, 50), 3)
                    tipo, tengo = 'BUY', tengo + u
                ops.append({'tipo': tipo, 'dia': dia, 'unidades': u, 'clave': 'x',
                            'eur': u * rnd.uniform(5, 15), 'gastos': rnd.choice([0, 1, 2.5])})
            x = liquidar(ops, rnd.choice([2, 12]))
            u, c, real, _ = motor.coste_base(ops, lambda o: o['eur'] / o['unidades'])
            self.assertAlmostEqual(sum(l['unidades'] for l in x['lotes']), tengo, 4)
            self.assertAlmostEqual(
                cuadra_con_motor(ops, x['ventas'], x['lotes'], real, c.get('x', 0)), 0, 4)
            # Lo diferido, o ha aflorado ya o sigue pegado a acciones que tienes.
            self.assertAlmostEqual(
                sum(v['diferida'] - v['aflora'] for v in x['ventas']),
                sum(l['carga'] for l in x['lotes']), 4)
            for v in x['ventas']:
                self.assertGreaterEqual(v['diferida'], -1e-9)
            if tengo < 1e-3:
                self.assertAlmostEqual(sum(v['computable'] for v in x['ventas']),
                                       sum(v['ganancia'] for v in x['ventas']), 2)


class Plazo(unittest.TestCase):
    def test_por_mercado(self):
        for t, m in (('AMZN', 2), ('BRK.B', 2), ('GDX.MI', 2), ('NOVC.XGAT', 2),
                     ('SAN.MC', 2), ('0700.HK', 2), ('HSBA.L', 12), ('NESN.SW', 12),
                     ('7203.T', 12)):
            self.assertEqual(plazo_meses(t), m, t)
        self.assertEqual(plazo_meses('MYNQ100', cotiza=False), 12)

    def test_meses_que_no_tienen_ese_dia(self):
        self.assertEqual(sumar_meses(date(2025, 12, 31), 2), date(2026, 2, 28))
        self.assertEqual(sumar_meses(date(2026, 1, 15), -2), date(2025, 11, 15))

    def test_isin_de_la_orden(self):
        self.assertEqual(isin_de('Compra 10 Novo Nordisk A/S Class B@45,10 EUR (DK0062498333)'),
                         'DK0062498333')
        self.assertIsNone(isin_de('Buy 3 SOFI (NASDAQ)'))


class Movimientos(unittest.TestCase):
    def ops(self):
        return [C((2025, 1, 2), 10, 10, cuenta='D', valor='A', ticker='A'),
                C((2025, 1, 2), 10, 30, cuenta='D', valor='B', ticker='B'),
                C((2025, 1, 2), 10, 30, cuenta='I', valor='B', ticker='B')]

    def test_la_comision_va_a_su_orden_o_se_reparte_en_el_dia(self):
        ops = self.ops()
        falta = repartir_gastos(ops, [
            {'cuenta': 'D', 'dia': date(2025, 1, 2), 'eur': 4, 'valor': None},
            {'cuenta': 'D', 'dia': date(2025, 1, 2), 'eur': 2, 'valor': 'A'},
            {'cuenta': 'D', 'dia': date(2025, 1, 9), 'eur': 1, 'valor': None}])
        self.assertEqual([o['gastos'] for o in ops], [3, 3, 0])
        self.assertEqual(falta, 1)

    def test_un_split_no_es_una_venta(self):
        comun = {'cuenta': 'D', 'valor': 'N', 'ticker': 'NOW'}
        ops, avisos = normalizar_splits([
            C((2025, 1, 2), 2, 1000, **comun),
            V((2025, 12, 18), 2, 800, descripcion='ESCISIÓN: Venta 2 ServiceNow', **comun),
            C((2025, 12, 18), 10, 160, descripcion='ESCISIÓN: Compra 10 ServiceNow', **comun),
            V((2026, 3, 1), 10, 150, **comun)])
        self.assertEqual(avisos, [])
        self.assertEqual(len(ops), 2)
        x = liquidar(ops, 2)
        self.assertAlmostEqual(x['ventas'][0]['ganancia'], 1500 - 2000)
        self.assertAlmostEqual(x['sin_origen'], 0)

    def test_una_mitad_suelta_se_avisa(self):
        _, avisos = normalizar_splits([V((2025, 12, 18), 2, 800, cuenta='D', valor='N',
                                         ticker='NOW', descripcion='FUSIÓN: Venta 2 X')])
        self.assertEqual(len(avisos), 1)


class DeMovimientos(unittest.TestCase):
    """La forma en que llegan de SnapTrade, ya etiquetados por brokers.py."""

    def m(self, tipo, dia, broker='DEGIRO', **k):
        return dict({'type': tipo, 'trade_date': dia + 'T15:30:00Z', '_broker': broker,
                     '_account_id': broker, 'currency': {'code': 'EUR'}, 'description': '',
                     '_ticker': None, '_instrument_id': None, '_kind': 'equity'}, **k)

    def leer(self, *movs):
        cambio = {'2025-01-10': 0.9, '2026-06-01': 0.8}
        return de_movimientos(
            movs, lambda x, c, d: x * (1 if c == 'EUR' else cambio.get(d, 1.0)),
            lambda t, i, n: 'fund' if t == 'MYNQ100' else 'stock')

    def test_dos_brokers_con_ids_distintos_son_el_mismo_valor(self):
        novo = dict(units=5, price=40, _ticker='NOVC.XGAT', _instrument_id='a1',
                    description='Compra 5 Novo Nordisk@40 EUR (DK0062498333)')
        x = self.leer(self.m('BUY', '2025-01-10', **novo),
                      self.m('SELL', '2026-06-01', **dict(
                          novo, _instrument_id='b2', _ticker='NOVO-B.CO',
                          description='Venta 5 Novo Nordisk@40 EUR (DK0062498333)')))
        self.assertEqual({o['valor'] for o in x['operaciones']}, {'DK0062498333'})

    def test_cada_operacion_al_cambio_de_su_dia_con_su_comision(self):
        d = dict(currency={'code': 'USD'}, _ticker='AMZN', _instrument_id='z')
        x = self.leer(
            self.m('BUY', '2025-01-10', units=10, price=100, **d),
            self.m('CASH_TRANSACTION', '2025-01-10', amount=-3,
                   description='Costes de transacción y/o externos de DEGIRO'),
            self.m('SELL', '2026-06-01', 'IBKR', units=10, price=100, fee=-1, **d))
        a, b = x['operaciones']
        self.assertEqual((a['eur'], a['gastos']), (900, 3))
        self.assertEqual((b['eur'], b['gastos']), (800, 0.8))
        self.assertAlmostEqual(liquidar(x['operaciones'], 2)['ventas'][0]['ganancia'],
                               799.2 - 903)

    def test_dividendo_y_su_retencion_aunque_no_diga_de_quien(self):
        x = self.leer(
            self.m('DIVIDEND', '2026-06-01', amount=10, _ticker='V', _instrument_id='v'),
            self.m('TAX', '2026-06-01', amount=-1.5, description='Retención del dividendo'),
            self.m('INTEREST', '2026-06-01', amount=2), self.m('INTEREST', '2026-06-01', amount=-9),
            self.m('TAX', '2026-06-01', 'MYINVESTOR', amount=-0.4))
        self.assertEqual({d['clave'] for d in x['dividendos']}, {'v'})
        self.assertAlmostEqual(sum(d['retenido'] for d in x['dividendos']), 1.5)
        self.assertEqual(x['intereses'], {2026: 2})
        self.assertEqual(x['retenciones_es'], {2026: 0.4})

    def test_el_fondo_a_un_año_y_la_opcion_fuera(self):
        x = self.leer(
            self.m('BUY', '2026-06-01', 'MYINVESTOR', units=10, price=1.5, _ticker='MYNQ100',
                   _instrument_id='isin:ES0165265002', symbol={'isin': 'ES0165265002'}),
            self.m('BUY', '2026-06-01', units=1, price=2, _ticker='SOFI 26C', _kind='option',
                   _instrument_id='o'))
        self.assertEqual(x['valores']['ES0165265002']['meses'], 12)
        self.assertEqual((len(x['operaciones']), x['derivados']), (1, 1))


class Ejercicio(unittest.TestCase):
    def test_tramos(self):
        self.assertAlmostEqual(cuota(6_000), 1_140)
        self.assertAlmostEqual(cuota(10_000), 1_980)
        self.assertAlmostEqual(cuota(50_000), 10_380)
        self.assertAlmostEqual(cuota(200_000), 44_880)
        self.assertAlmostEqual(cuota(300_000), 71_880)
        self.assertAlmostEqual(cuota(310_000), 74_880)
        self.assertEqual(cuota(0), 0)

    def test_las_perdidas_se_comen_como_mucho_un_25_de_los_dividendos(self):
        base, usado, queda, nueva = compensar(-300, 400)
        self.assertAlmostEqual(base, 300)
        self.assertAlmostEqual(nueva, 200)
        self.assertEqual((usado, queda), (0, []))

    def test_el_arrastre_va_primero_contra_ganancias_y_respeta_el_tope(self):
        base, usado, queda, nueva = compensar(100, 400, [(2024, 150), (2025, 80)])
        # 100 contra ganancias, y de los 130 que faltan solo 100 contra dividendos.
        self.assertAlmostEqual(usado, 200)
        self.assertAlmostEqual(base, 300)
        self.assertEqual([(a, round(p)) for a, p in queda], [(2025, 30)])
        self.assertEqual(nueva, 0)

    def test_el_tope_es_uno_solo_para_este_año_y_el_arrastre(self):
        base, usado, queda, nueva = compensar(-60, 400, [(2025, 100)])
        self.assertAlmostEqual(base, 300)
        self.assertAlmostEqual(usado, 40)
        self.assertAlmostEqual(queda[0][1], 60)

    def test_retencion_de_estados_unidos_y_de_dinamarca(self):
        # 15% de 100 cabe en el 19%; el 27% danes se queda en el tope del convenio.
        self.assertAlmostEqual(doble_imposicion({'US': (100, 15)}, 100, 19), 15)
        self.assertAlmostEqual(doble_imposicion({'DK': (100, 27)}, 100, 19), 15)
        # Si las perdidas bajan la cuota, tambien baja lo que se puede descontar.
        self.assertAlmostEqual(doble_imposicion({'US': (100, 15)}, 100, 10), 10)
        self.assertEqual(doble_imposicion({'US': (100, 15)}, 0, 0), 0)

    def test_un_año_normal(self):
        e = ejercicio(1000, {'US': (100, 15), 'ES': (50, 0)})
        self.assertAlmostEqual(e['base'], 1150)
        self.assertAlmostEqual(e['cuota'], 218.5)
        self.assertAlmostEqual(e['a_pagar'], 203.5)

    def test_lo_que_se_arrastra_caduca_a_los_cuatro_años(self):
        nada = {'gp': 0, 'dividendos': {}}
        anios = range(2020, 2026)
        por = {a: dict(nada) for a in anios}
        por[2020]['gp'], por[2025]['gp'] = -500, 500
        self.assertAlmostEqual(cadena(anios, por)[2025]['base'], 500)
        por[2024]['gp'] = 200
        x = cadena(anios, por)
        self.assertAlmostEqual(x[2024]['base'], 0)
        self.assertAlmostEqual(x[2024]['arrastre_sale'], 300)


class Informe(unittest.TestCase):
    HOY = date(2026, 12, 27)

    def hacer(self, **k):
        ops = [C((2024, 1, 10), 10, 100, cuenta='D', valor='A', ticker='AAA'),
               C((2026, 1, 10), 10, 50, cuenta='D', valor='B', ticker='BBB'),
               C((2026, 12, 1), 10, 40, cuenta='I', valor='B', ticker='BBB'),
               V((2026, 6, 1), 5, 140, cuenta='D', valor='A', ticker='AAA')]
        ops.sort(key=lambda o: o['dia'])
        base = dict(
            operaciones=ops,
            dividendos=[{'anio': 2026, 'clave': 'A', 'bruto': 100, 'retenido': 15}],
            intereses={}, retenciones_es={},
            valores={'A': {'ticker': 'AAA', 'nombre': 'A', 'meses': 2},
                     'B': {'ticker': 'BBB', 'nombre': 'B', 'meses': 2}},
            posiciones={'A': {'unidades': 5, 'valor_eur': 600},
                        'B': {'unidades': 20, 'valor_eur': 600}}, hoy=self.HOY)
        return informe(**dict(base, **k))

    def test_el_año_en_curso(self):
        x = self.hacer()
        self.assertEqual(x['avisos'], [])
        self.assertEqual([e['anio'] for e in x['ejercicios']], [2026])
        e = x['ejercicios'][-1]
        self.assertEqual((e['ganado'], e['perdido'], e['saldo_gp']), (200, 0, 200))
        self.assertAlmostEqual(e['base'], 300)
        self.assertAlmostEqual(e['a_pagar'], 57 - 15)

    def test_que_pasaria_si_vendes_una_posicion_entera(self):
        x = self.hacer()
        b, a = x['posiciones']
        self.assertEqual((b['ticker'], b['latente']), ('BBB', -300))
        # 200 contra la ganancia y 25 contra dividendos: quedan 75 de base, y la
        # retencion ya no cabe entera (19% de 75 es 14,25).
        self.assertAlmostEqual(b['efecto'], 0 - 42)
        self.assertEqual(b['recientes'], 10)
        self.assertEqual(b['recientes_hasta'], '2027-02-01')
        self.assertEqual(b['no_recomprar_hasta'], '2027-02-27')
        self.assertGreater(a['efecto'], 0)

    def test_cada_combinacion_se_calcula_entera(self):
        ops = [C((2024, 1, 10), 10, 100, cuenta='D', valor='A', ticker='AAA'),
               C((2025, 1, 10), 10, 50, cuenta='D', valor='B', ticker='BBB'),
               C((2025, 1, 11), 10, 50, cuenta='D', valor='E', ticker='EEE'),
               V((2026, 6, 1), 5, 140, cuenta='D', valor='A', ticker='AAA')]
        ficha = lambda t: {'ticker': t, 'nombre': t, 'meses': 2}
        x = self.hacer(operaciones=ops, dividendos=[],
                       valores={'A': ficha('AAA'), 'B': ficha('BBB'), 'E': ficha('EEE')},
                       posiciones={'A': {'unidades': 5, 'valor_eur': 600},
                                   'B': {'unidades': 10, 'valor_eur': 350},
                                   'E': {'unidades': 10, 'valor_eur': 400}})
        # 200 de ganancia: con B (-150) quedan 50 y con E (-100), 100. Las dos juntas
        # la agotan: 38 menos, y no los 47,5 que saldrian sumando los efectos.
        self.assertEqual(x['opciones'], ['BBB', 'EEE'])
        self.assertEqual(x['si_vendes'], {'BBB': 9.5, 'EEE': 19.0, 'BBB|EEE': 0.0})
        self.assertEqual(x['ahorro_max'], 38.0)

    def test_sin_perdidas_no_hay_opciones(self):
        x = self.hacer(posiciones={'A': {'unidades': 5, 'valor_eur': 600},
                                   'B': {'unidades': 20, 'valor_eur': 6000}})
        self.assertEqual((x['opciones'], x['si_vendes'], x['ahorro_max']), ([], {}, 0.0))

    def test_una_sola_compra_reciente_no_bloquea(self):
        x = self.hacer(operaciones=[C((2026, 12, 1), 5, 200, cuenta='D', valor='A', ticker='AAA')],
                       posiciones={'A': {'unidades': 5, 'valor_eur': 600}})
        self.assertEqual((x['posiciones'][0]['recientes'],
                          x['posiciones'][0]['recientes_hasta']), (0, None))

    def test_avisa_si_no_cuadra_con_el_broker(self):
        x = self.hacer(posiciones={'A': {'unidades': 5, 'valor_eur': 600},
                                   'B': {'unidades': 25, 'valor_eur': 600},
                                   'C': {'unidades': 3, 'valor_eur': 30, 'ticker': 'CCC'}})
        self.assertEqual([a['ticker'] for a in x['avisos']], ['BBB', 'CCC'])


if __name__ == '__main__':
    unittest.main()
