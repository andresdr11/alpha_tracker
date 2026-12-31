"""La cuenta fiscal: IRPF español, base del ahorro. Una ESTIMACION, no una declaracion.

El resto del motor lleva coste MEDIO PONDERADO y por cuenta, que es lo que enseña
DEGIRO. Hacienda pide otra cosa, y por eso esto es un modulo aparte y no una
variante de `motor.coste_base()`:

  * FIFO por valor homogeneo (ISIN), juntando TODOS los brokers (art. 37.2 LIRPF).
  * La regla de la recompra (art. 33.5 f y g): si pierdes y has comprado lo mismo
    poco antes o poco despues, esa perdida no cuenta hasta que vendas de verdad lo
    recomprado.

La mecanica de la recompra no es una interpretacion de quien escribe esto: es la que
aplica la Direccion General de Tributos en V0913-08 (cinco ejemplos con numeros) y
V3282-18 (doce operaciones en dos meses). Los dos casos estan enteros en
`test_impuestos.py`, con las cifras de Tributos. Resumida:

  1. Cuentan como recompra las compras del plazo ANTERIOR que sigas teniendo tras la
     venta, y todas las del plazo POSTERIOR.
  2. Excepcion: una sola compra en el plazo anterior y ninguna accion al empezarlo.
  3. Una misma compra no puede bloquear dos perdidas.
  4. Se difiere la perdida de las unidades vendidas compradas EN ULTIMO LUGAR.
  5. La perdida diferida va pegada a las unidades recompradas y se integra cuando
     estas se venden sin otra recompra en plazo. Si la hay, pasa a las nuevas.

El plazo (`plazo_meses`): dos meses si cotiza en un mercado regulado de la UE/EEE o
en uno que Bruselas declare equivalente (NYSE y Nasdaq: V0778-25, de mayo de 2025,
que cambia lo que decian V0515-16 y V0457-22); un año para lo demas, fondos sin
cotizar incluidos (ahi hay criterios encontrados y se toma el prudente).

Lo que NO hace, y la interfaz tiene que decir: no conoce ingresos del ahorro de fuera
de la app, ni opciones, ni traspasos entre fondos, ni lo que declaraste de verdad.
"""

from __future__ import annotations

import calendar
import itertools
import re
from collections import defaultdict
from datetime import date, datetime

import motor

EPS = 1e-6

# Escala del ahorro (estatal + autonomica): (hasta, tipo).
ESCALA = ((6_000, 0.19), (50_000, 0.21), (200_000, 0.23), (300_000, 0.27),
          (float('inf'), 0.30))
# Ganancias y rendimientos se compensan entre si solo hasta aqui (art. 49).
LIMITE_CRUZADO = 0.25
# Lo que quede en negativo se arrastra cuatro años.
ANIOS_ARRASTRE = 4
# Los convenios dejan al pais de origen quedarse un 15% del dividendo; lo que retenga
# de mas se le reclama a ese pais, no se descuenta aqui.
TOPE_CONVENIO = 0.15


# ---------------------------------------------------------------------------
# El valor y su plazo
# ---------------------------------------------------------------------------

_ISIN = re.compile(r'\(([A-Z]{2}[A-Z0-9]{9}\d)\)')

# Sufijos de mercados regulados del EEE, mas Hong Kong y Australia (equivalentes).
# XGAT es Tradegate. Londres, Suiza, Toronto o Tokio NO estan: van a un año.
_DOS_MESES = frozenset(
    'XGAT DE F BE DU HM HA MU SG MI PA AS BR LS IR MC CO ST HE OL IC VI AT WA PR BD '
    'HK AX'.split())


def isin_de(texto):
    """El ISIN que DEGIRO pone al final de cada orden: '...@45,10 EUR (DK0062498333)'."""
    m = _ISIN.search(texto or '')
    return m.group(1) if m else None


def plazo_meses(ticker, cotiza=True):
    """2 o 12. `cotiza` es False en un fondo de inversion corriente (sin bolsa)."""
    if not cotiza:
        return 12
    t = ticker or ''
    if '.' not in t:
        return 2                       # NYSE / Nasdaq
    sufijo = t.rsplit('.', 1)[1].upper()
    if sufijo in ('A', 'B', 'C', 'K'):
        return 2                       # clase de accion americana: BRK.B
    return 2 if sufijo in _DOS_MESES else 12


def sumar_meses(dia: date, meses: int) -> date:
    """De fecha a fecha. Si ese dia no existe, el ultimo del mes (art. 5 CC)."""
    n = dia.year * 12 + dia.month - 1 + meses
    a, m = divmod(n, 12)
    return date(a, m + 1, min(dia.day, calendar.monthrange(a, m + 1)[1]))


# ---------------------------------------------------------------------------
# FIFO y recompra de UN valor
# ---------------------------------------------------------------------------

def _partir(segs, k, u):
    """Parte segs[k] en dos: el primero con `u` unidades."""
    s = segs[k]
    if s['u'] - u > EPS:
        segs[k:k + 1] = [dict(s, u=u), dict(s, u=s['u'] - u)]


def liquidar(operaciones, meses, hoy=None):
    """FIFO y recompra de un valor, con todas sus operaciones por orden.

    Cada operacion: `tipo` ('BUY' | 'SELL'), `dia` (date), `unidades` (>0), `eur`
    (importe bruto, positivo) y `gastos` (comisiones en euros, opcional). Los gastos
    suben el coste al comprar y bajan lo cobrado al vender.

    Devuelve {'ventas', 'lotes', 'sin_origen'}. En cada venta:
        ganancia    lo que se ha ganado o perdido
        diferida    parte de la perdida que NO cuenta todavia (positiva)
        aflora      perdida de ventas anteriores que cuenta ahora (positiva)
        computable  lo que va a la declaracion: ganancia + diferida - aflora
        abierta_hasta  ultimo dia en que comprar lo mismo aun cambiaria esta venta
    """
    compras = {}          # indice de la operacion -> segmentos aun sin vender
    for i, o in enumerate(operaciones):
        if o['tipo'] == 'BUY' and o['unidades'] > EPS:
            compras[i] = [{'u': o['unidades'], 'usada': False, 'carga': 0.0,
                           'coste': (o['eur'] + (o.get('gastos') or 0)) / o['unidades']}]
    tengo = []            # indices de compras ya hechas, por orden
    ventas, sin_origen = [], 0.0

    for i, o in enumerate(operaciones):
        if i in compras:
            tengo.append(i)
            continue
        if o['tipo'] != 'SELL' or o['unidades'] <= EPS:
            continue

        precio = (o['eur'] - (o.get('gastos') or 0)) / o['unidades']
        falta, piezas = o['unidades'], []
        for j in tengo:
            segs = compras[j]
            while segs and falta > EPS:
                _partir(segs, 0, min(falta, segs[0]['u']))
                s = segs.pop(0)
                falta -= s['u']
                piezas.append(s)
        if falta > EPS:
            sin_origen += falta
        else:
            falta = 0.0

        desde, hasta = sumar_meses(o['dia'], -meses), sumar_meses(o['dia'], meses)
        previas = [j for j in tengo if operaciones[j]['dia'] >= desde]
        saldo_inicial = sum(
            (1 if x['tipo'] == 'BUY' else -1) * x['unidades']
            for x in operaciones[:i] if x['dia'] < desde)
        if len(previas) == 1 and saldo_inicial <= EPS:
            previas = []
        posteriores = [j for j in compras if j > i and operaciones[j]['dia'] <= hasta]

        # Lo que hay que justificar: unidades con perdida propia o con una pegada.
        libres = sum(s['u'] for j in previas + posteriores
                     for s in compras[j] if not s['usada'])
        n = min(libres, sum(p['u'] for p in piezas
                            if p['coste'] - precio > EPS or p['carga'] > EPS))
        pasan = []
        k = len(piezas) - 1
        while n > EPS and k >= 0:
            p = piezas[k]
            if p['coste'] - precio > EPS or p['carga'] > EPS:
                if p['u'] - n > EPS:
                    _partir(piezas, k, p['u'] - n)     # se quedan las primeras
                    k += 1
                    p = piezas[k]
                p['pasa'] = True
                pasan.insert(0, p)
                n -= p['u']
            k -= 1

        diferida = sum(p['u'] * max(p['coste'] - precio, 0) for p in pasan)
        aflora = sum(p['u'] * p['carga'] for p in piezas if not p.get('pasa'))

        # La perdida, pegada a las unidades recompradas, por orden de fecha.
        cola = [[p['u'], p['carga'] + max(p['coste'] - precio, 0)] for p in pasan]
        for j in previas + posteriores:
            segs, q = compras[j], 0
            while cola and q < len(segs):
                if not segs[q]['usada']:
                    u = min(cola[0][0], segs[q]['u'])
                    _partir(segs, q, u)
                    segs[q]['usada'] = True
                    segs[q]['carga'] += cola[0][1]
                    cola[0][0] -= u
                    if cola[0][0] <= EPS:
                        cola.pop(0)
                q += 1

        ganancia = sum(p['u'] * (precio - p['coste']) for p in piezas)
        ventas.append({
            'dia': o['dia'],
            'unidades': o['unidades'] - falta,
            'cobrado': sum(p['u'] for p in piezas) * precio,
            'coste': sum(p['u'] * p['coste'] for p in piezas),
            'ganancia': ganancia,
            'diferida': diferida,
            'aflora': aflora,
            'computable': ganancia + diferida - aflora,
            'abierta_hasta': (hasta if hoy and hasta >= hoy
                              and (ganancia + diferida < -EPS or aflora > EPS)
                              else None),
        })

    lotes = [{'dia': operaciones[j]['dia'], 'unidades': s['u'], 'coste': s['u'] * s['coste'],
              'carga': s['u'] * s['carga'], 'usada': s['usada']}
             for j in tengo for s in compras[j] if s['u'] > EPS]
    return {'ventas': ventas, 'lotes': lotes, 'sin_origen': sin_origen}


# ---------------------------------------------------------------------------
# De los movimientos del broker a operaciones fiscales
# ---------------------------------------------------------------------------

def repartir_gastos(operaciones, cargos):
    """DEGIRO cobra la comision en una linea aparte, sin decir de que orden es.

    Cada cargo va a las ordenes de su cuenta y su dia, primero a las del mismo valor
    si lo dice, en proporcion al importe. Devuelve lo que no se pudo asignar.
    """
    por_dia = defaultdict(list)
    for o in operaciones:
        por_dia[(o['cuenta'], o['dia'])].append(o)
    perdido = 0.0
    for c in cargos:
        dia = por_dia.get((c['cuenta'], c['dia']), [])
        suyas = [o for o in dia if c.get('valor') and o['valor'] == c['valor']] or dia
        total = sum(o['eur'] for o in suyas)
        if total <= 0:
            perdido += c['eur']
            continue
        for o in suyas:
            o['gastos'] = (o.get('gastos') or 0) + c['eur'] * o['eur'] / total
    return perdido


# DEGIRO apunta un split como una venta de todo y una compra de lo nuevo.
_CORPORATIVA = re.compile(r'\s*(escisi|split|cambio de isin|fusi[oó]n:|merger|canje)', re.I)


def normalizar_splits(operaciones):
    """Quita las parejas venta/compra de un split y pone lo anterior en titulos de hoy.

    Un split no es una venta: no hay ganancia ni recompra. Devuelve (operaciones,
    avisos); lo que parezca corporativo y no case como pareja se avisa y se deja fuera.
    """
    ops, avisos = [], []
    pendientes = {}
    for o in operaciones:
        if not _CORPORATIVA.match(o.get('descripcion') or ''):
            ops.append(dict(o))
            continue
        clave = (o['cuenta'], o['valor'], o['dia'])
        otra = pendientes.pop(clave, None)
        if otra is None or otra['tipo'] == o['tipo']:
            pendientes[clave] = o
            continue
        venta, compra = (otra, o) if otra['tipo'] == 'SELL' else (o, otra)
        factor = compra['unidades'] / venta['unidades']
        for x in ops:
            # Solo lo de esa cuenta: el split de la otra llega con su propia pareja.
            if x['valor'] == o['valor'] and x['cuenta'] == o['cuenta']:
                x['unidades'] *= factor
    avisos += [f'{o["ticker"]}: {o["descripcion"]}' for o in pendientes.values()]
    return ops, avisos


# La comision de una orden de DEGIRO llega como una linea de caja suelta; la tasa por
# comprar (la española, el stamp duty) como impuesto. Las dos suben el coste.
_COMISION = re.compile(r'costes de transacci', re.I)
_TASA = re.compile(r'transacciones financieras|stamp duty|\bITF\b|\bFTT\b', re.I)
# Los que retienen a cuenta de Hacienda. Los demas brokers son extranjeros: lo que
# aparece como impuesto es del pais que paga el dividendo.
_RETIENEN_AQUI = frozenset({'MYINVESTOR'})


def _dia(texto):
    return datetime.fromisoformat(str(texto).replace('Z', '+00:00')).date()


def de_movimientos(movimientos, a_eur, tipo_de, nombre_de=lambda t: t):
    """De los movimientos etiquetados por brokers.py a lo que piden las funciones de aqui.

    `a_eur(importe, moneda, dia)` convierte al cambio de ese dia: es la parte que no es
    de este modulo. Cada operacion va al cambio de SU dia, que es lo que pasa de verdad
    cuando el broker cambia los euros en cada orden (DEGIRO). Quien opere desde un saldo
    en dolares deberia convertir la ganancia al cambio de la venta (V0152-26): el total
    acaba siendo el mismo, cambia como se reparte.
    """
    movs = sorted((m for m in movimientos if m.get('trade_date')),
                  key=lambda m: str(m['trade_date']))
    # El mismo valor puede llegar con ids distintos (otra bolsa, otro broker): manda el
    # ISIN, y lo trae el texto de cualquiera de sus ordenes de DEGIRO.
    isin = {}
    for m in movs:
        i = (m.get('symbol') or {}).get('isin') if isinstance(m.get('symbol'), dict) else None
        i = i or (isin_de(m.get('description')) if m['type'] in ('BUY', 'SELL') else None)
        if i and m.get('_instrument_id'):
            isin.setdefault(m['_instrument_id'], i)

    def valor_de(m):
        iid = m.get('_instrument_id')
        return isin.get(iid) or iid or m.get('_ticker')

    ops, cargos, divs, valores = [], [], [], {}
    intereses, retenciones_es = defaultdict(float), defaultdict(float)
    impuestos, derivados = [], 0
    for m in movs:
        dia = _dia(m['trade_date'])
        moneda = m.get('currency')
        moneda = (moneda.get('code') if isinstance(moneda, dict) else moneda) or 'EUR'
        eur = lambda x: a_eur(x or 0, moneda, dia.isoformat())
        texto, v, tk = m.get('description') or '', valor_de(m), m.get('_ticker')
        if m['type'] in ('BUY', 'SELL'):
            if m.get('_kind') == 'option':
                derivados += 1
                continue
            iid = str(m.get('_instrument_id') or '')
            cotiza = '.' in (tk or '') or not (
                iid.startswith('isin:') and tipo_de(tk, iid, nombre_de(tk)) == 'fund')
            u = abs(m.get('units') or 0)
            ficha = valores.setdefault(v, {'ticker': tk, 'nombre': nombre_de(tk) or tk,
                                           'meses': plazo_meses(tk, cotiza)})
            ficha['meses'] = max(ficha['meses'], plazo_meses(tk, cotiza))
            ops.append({'tipo': m['type'], 'dia': dia, 'unidades': u, 'valor': v,
                        'cuenta': m.get('_account_id'), 'ticker': tk, 'descripcion': texto,
                        'eur': eur(u * abs(m.get('price') or 0)),
                        'gastos': eur(abs(m.get('fee') or 0))})
        elif m['type'] == 'CASH_TRANSACTION' and _COMISION.search(texto):
            cargos.append({'cuenta': m.get('_account_id'), 'dia': dia, 'valor': v,
                           'eur': -eur(m.get('amount'))})
        elif m['type'] == 'DIVIDEND':
            divs.append({'anio': dia.year, 'clave': v or texto, 'bruto': eur(m.get('amount')),
                         'retenido': 0.0, '_de': (m.get('_account_id'), dia)})
        elif m['type'] == 'INTEREST':
            # Los que se pagan (caja en negativo) no restan: solo cuentan los cobrados.
            intereses[dia.year] += max(eur(m.get('amount')), 0)
        elif m['type'] == 'TAX':
            if _TASA.search(texto):
                cargos.append({'cuenta': m.get('_account_id'), 'dia': dia, 'valor': v,
                               'eur': -eur(m.get('amount'))})
            elif m.get('_broker') in _RETIENEN_AQUI:
                retenciones_es[dia.year] -= eur(m.get('amount'))
            else:
                impuestos.append((v, dia, m.get('_account_id'), -eur(m.get('amount'))))
    for v, dia, cuenta, x in impuestos:
        # Sin valor, es del dividendo que se cobro ese dia en esa cuenta.
        clave = v or next((d['clave'] for d in divs if d.get('_de') == (cuenta, dia)), 'sin valor')
        divs.append({'anio': dia.year, 'clave': clave, 'bruto': 0.0, 'retenido': x})

    ops, corporativas = normalizar_splits(ops)
    sin_asignar = repartir_gastos(ops, cargos)
    return {'operaciones': ops, 'dividendos': divs, 'intereses': dict(intereses),
            'retenciones_es': dict(retenciones_es), 'valores': valores, 'valor_de': isin,
            'derivados': derivados, 'corporativas': corporativas,
            'gastos_sin_asignar': sin_asignar}


# ---------------------------------------------------------------------------
# El ejercicio
# ---------------------------------------------------------------------------

def cuota(base):
    """Lo que se paga por una base del ahorro, por tramos."""
    total, desde = 0.0, 0.0
    for hasta, tipo in ESCALA:
        if base <= desde:
            break
        total += (min(base, hasta) - desde) * tipo
        desde = hasta
    return total


def compensar(gp, rcm, arrastre=()):
    """Compensa ganancias y rendimientos del año y aplica lo arrastrado.

    `gp`: saldo de ganancias y perdidas computables. `rcm`: dividendos e intereses.
    `arrastre`: [(año, perdida positiva)], lo mas antiguo primero.

    Devuelve (base, usado de arrastre, arrastre que queda, perdida nueva sin usar).
    """
    tope = LIMITE_CRUZADO * rcm if rcm > 0 else 0.0
    nueva = 0.0
    if gp < 0:
        cruza = min(-gp, tope)
        nueva = -gp - cruza
        rcm, tope, gp = rcm - cruza, tope - cruza, 0.0
    usado, queda = 0.0, []
    for anio, p in arrastre:
        a = min(p, gp)
        gp -= a
        b = min(p - a, tope)
        rcm, tope = rcm - b, tope - b
        usado += a + b
        if p - a - b > EPS:
            queda.append((anio, p - a - b))
    return max(gp, 0) + max(rcm, 0), usado, queda, nueva


def doble_imposicion(dividendos, base, cuota_integra):
    """Lo retenido fuera que se puede descontar aqui.

    El menor de lo retenido (con el tope del convenio, dividendo a dividendo) y lo que
    esos mismos dividendos pagan en España al tipo medio, sin pasar de la base que quede.
    `dividendos`: {clave: (bruto, retenido)}.
    """
    if base <= EPS:
        return 0.0
    credito = sum(max(min(r, b * TOPE_CONVENIO), 0) for b, r in dividendos.values())
    bruto = sum(b for b, r in dividendos.values() if r > EPS)
    return min(credito, min(max(bruto, 0), base) * cuota_integra / base)


def ejercicio(gp, dividendos, intereses=0.0, retenido_es=0.0, arrastre=()):
    """Un año entero. `dividendos` es {clave: (bruto, retenido fuera)}."""
    bruto = sum(b for b, _ in dividendos.values())
    rcm = bruto + intereses
    base, usado, queda, nueva = compensar(gp, rcm, arrastre)
    integra = cuota(base)
    credito = doble_imposicion(dividendos, base, integra)
    return {
        'saldo_gp': gp, 'dividendos': bruto, 'intereses': intereses,
        'retenido_fuera': sum(r for _, r in dividendos.values()),
        'retenido_es': retenido_es,
        'base': base, 'cuota': integra, 'credito_fuera': credito,
        'a_pagar': integra - credito - retenido_es,
        'arrastre_usado': usado, '_queda': queda, 'pendiente_nueva': nueva,
    }


def cadena(anios, por_anio):
    """Los ejercicios en orden, cada uno con las perdidas que le deja el anterior."""
    arrastre, salida = [], {}
    for a in anios:
        arrastre = [(x, p) for x, p in arrastre if a - x <= ANIOS_ARRASTRE]
        e = ejercicio(arrastre=arrastre, **por_anio[a])
        e['arrastre_entra'] = sum(p for _, p in arrastre)
        arrastre = e.pop('_queda') + (
            [(a, e['pendiente_nueva'])] if e['pendiente_nueva'] > EPS else [])
        e['arrastre_sale'] = sum(p for _, p in arrastre)
        salida[a] = e
    return salida


# ---------------------------------------------------------------------------
# Todo junto
# ---------------------------------------------------------------------------

def _r(x):
    return round(x + 0.0, 2)


def informe(operaciones, dividendos, intereses, retenciones_es, valores, posiciones, hoy):
    """Lo que publica el sync: un bloque por año y las posiciones abiertas.

    operaciones     ver `liquidar`, mas `valor`, `cuenta`, `ticker`; por orden de fecha
    dividendos      [{'anio', 'clave', 'bruto', 'retenido'}]
    intereses       {año: euros}
    retenciones_es  {año: euros}
    valores         {valor: {'ticker', 'nombre', 'meses'}}
    posiciones      {valor: {'unidades', 'valor_eur'}}, lo que dice el broker AHORA
    """
    por_valor = defaultdict(list)
    for o in operaciones:
        por_valor[o['valor']].append(o)

    ventas, filas, avisos = [], [], []
    liquidado = {}
    for v, ops in por_valor.items():
        ficha = valores[v]
        x = liquidado[v] = liquidar(ops, ficha['meses'], hoy)
        ventas += [dict(s, valor=v) for s in x['ventas']]
        tengo = sum(l['unidades'] for l in x['lotes'])
        if x['sin_origen'] <= EPS:
            _, c, r, _ = motor.coste_base([dict(o, clave=v) for o in ops],
                                          lambda o: o['eur'] / o['unidades'])
            dif = cuadra_con_motor(ops, x['ventas'], x['lotes'], r, c.get(v, 0))
            if abs(dif) > 0.01:
                raise RuntimeError(f'Impuestos: {ficha["ticker"]} se desvia {dif:.2f} EUR '
                                   'del coste medio. Se ha perdido una operacion.')
        real = (posiciones.get(v) or {}).get('unidades', 0)
        if x['sin_origen'] > 0.01 or abs(tengo - real) > 0.01:
            avisos.append({'ticker': ficha['ticker'], 'calculado': round(tengo, 4),
                           'broker': round(real, 4)})
    avisos += [{'ticker': (p.get('ticker') or v), 'calculado': 0.0,
                'broker': round(p['unidades'], 4)}
               for v, p in posiciones.items() if v not in por_valor and p['unidades'] > 0.01]

    este = hoy.year
    anios = list(range(min([s['dia'].year for s in ventas] + [d['anio'] for d in dividendos]
                           + [este]), este + 1))
    por_anio = {}
    for a in anios:
        divs = {}
        for d in dividendos:
            if d['anio'] == a:
                b, r = divs.get(d['clave'], (0.0, 0.0))
                divs[d['clave']] = (b + d['bruto'], r + d['retenido'])
        por_anio[a] = {
            'gp': sum(s['computable'] for s in ventas if s['dia'].year == a),
            'dividendos': divs, 'intereses': intereses.get(a, 0.0),
            'retenido_es': retenciones_es.get(a, 0.0),
        }
    resultado = cadena(anios, por_anio)

    ejercicios = []
    for a in anios:
        suyas = sorted((s for s in ventas if s['dia'].year == a), key=lambda s: s['dia'])
        e = resultado[a]
        ejercicios.append({
            'anio': a,
            **{k: _r(x) for k, x in e.items()},
            'ganado': _r(sum(s['ganancia'] for s in suyas if s['ganancia'] > 0)),
            'perdido': _r(sum(s['ganancia'] for s in suyas if s['ganancia'] < 0)),
            'diferido': _r(sum(s['diferida'] for s in suyas)),
            'aflora': _r(sum(s['aflora'] for s in suyas)),
            'ventas': [{
                'dia': s['dia'].isoformat(), 'ticker': valores[s['valor']]['ticker'],
                'nombre': valores[s['valor']]['nombre'], 'unidades': round(s['unidades'], 4),
                **{k: _r(s[k]) for k in ('cobrado', 'coste', 'ganancia', 'diferida',
                                         'aflora', 'computable')},
                'abierta_hasta': s['abierta_hasta'].isoformat() if s['abierta_hasta'] else None,
            } for s in suyas],
        })

    # Cada posicion abierta: que pasaria en el impuesto de ESTE año si se vendiera
    # entera hoy. Entera a proposito: sin acciones despues de la venta, las compras de
    # los meses anteriores no bloquean nada (V0913-08, primer ejemplo).
    pago = resultado[este]['a_pagar']
    for v, x in liquidado.items():
        p = posiciones.get(v)
        if not p or not x['lotes']:
            continue
        ficha = valores[v]
        coste = sum(l['coste'] for l in x['lotes'])
        carga = sum(l['carga'] for l in x['lotes'])
        latente = p['valor_eur'] - coste
        prueba = {**por_anio, este: {**por_anio[este],
                                     'gp': por_anio[este]['gp'] + latente - carga}}
        desde = sumar_meses(hoy, -ficha['meses'])
        recientes = [l for l in x['lotes'] if not l['usada'] and l['dia'] >= desde]
        # La misma excepcion que al vender: una sola compra y nada antes no bloquea.
        antes = sum((1 if o['tipo'] == 'BUY' else -1) * o['unidades']
                    for o in por_valor[v] if o['dia'] < desde)
        if antes <= EPS and sum(o['tipo'] == 'BUY' and o['dia'] >= desde
                                for o in por_valor[v]) == 1:
            recientes = []
        filas.append({
            'ticker': ficha['ticker'], 'nombre': ficha['nombre'], 'meses': ficha['meses'],
            'unidades': round(sum(l['unidades'] for l in x['lotes']), 4),
            'valor': _r(p['valor_eur']), 'coste': _r(coste), 'latente': _r(latente),
            'carga': _r(carga),
            'efecto': _r(cadena(anios, prueba)[este]['a_pagar'] - pago),
            # Vendiendo solo una parte, estas compras si bloquearian la perdida.
            'recientes': round(sum(l['unidades'] for l in recientes), 4),
            'recientes_hasta': (max(sumar_meses(l['dia'], ficha['meses'])
                                    for l in recientes).isoformat() if recientes else None),
            'no_recomprar_hasta': sumar_meses(hoy, ficha['meses']).isoformat(),
        })
    filas.sort(key=lambda f: f['latente'])

    # Lo que se pagaria vendiendo cada COMBINACION de las que bajan el impuesto. Los
    # efectos no se suman (hay tramos y topes), asi que se calcula cada una entera aqui:
    # la interfaz solo busca su cifra. Cinco como mucho: 31 combinaciones.
    opciones = sorted((f for f in filas if f['efecto'] <= -1), key=lambda f: f['efecto'])[:5]
    si_vendes = {}
    for n in range(1, len(opciones) + 1):
        for grupo in itertools.combinations(opciones, n):
            suma = sum(f['latente'] - f['carga'] for f in grupo)
            prueba = {**por_anio, este: {**por_anio[este], 'gp': por_anio[este]['gp'] + suma}}
            clave = '|'.join(sorted(f['ticker'] for f in grupo))
            si_vendes[clave] = _r(cadena(anios, prueba)[este]['a_pagar'])
    ahorro = max([0.0] + [pago - x for x in si_vendes.values()])

    return {'dia': hoy.isoformat(), 'avisos': avisos, 'ejercicios': ejercicios,
            'posiciones': filas, 'opciones': [f['ticker'] for f in opciones],
            'si_vendes': si_vendes, 'ahorro_max': _r(ahorro)}


def cuadra_con_motor(operaciones, liquidado_ventas, lotes, realizado, coste_abierto):
    """FIFO y coste medio reparten distinto, pero el total tiene que ser el mismo.

        ganancia FIFO - coste de lo que queda + gastos
            == realizado medio - coste medio de lo que queda

    Las dos cosas son 'lo cobrado menos lo pagado'. Si no coincide, se ha perdido una
    operacion por el camino. Devuelve la diferencia en euros.
    """
    gastos = sum(o.get('gastos') or 0 for o in operaciones)
    a = sum(s['ganancia'] for s in liquidado_ventas) - sum(l['coste'] for l in lotes) + gastos
    return a - (realizado - coste_abierto)
