"""Capa de adaptacion por broker.

El motor de calculo no sabe de que broker viene un dato. Todo lo que un broker
tiene de particular vive aqui y en ningun otro sitio: es la costura que hace
que anadir el tercero sea un adaptador y una fila en `BROKER_CAPS`, en vez de
tocar 3.000 lineas de notebook.

Por que un modulo y no otra celda: esto no es una formula financiera --las
formulas se quedan en el notebook, decision 0001-- sino traduccion de entrada.
Separarlo permite probarlo sin arrancar un kernel y lo deja disponible para
`scripts/` y para las herramientas de `tools/`.

SnapTrade normaliza el sobre pero no la carta. Mismo JSON, mismos endpoints,
mismo objeto de simbolo... y luego cada broker rellena cosas distintas:

    DEGIRO   1053 movimientos,   0 ordenes,  fee en 0 de 122 compras
    IBKR        9 movimientos,   3 ordenes,  fee en 5 de 5

Medido, no supuesto. De ahi que exista `BROKER_CAPS`: lo que un broker no da
se declara, para que la interfaz pueda decir "de esta cuenta no tenemos
dividendos" en vez de pintar un cero que parece un dato.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor

from motor import MENORES

# ---------------------------------------------------------------------------
# Modelo canonico
# ---------------------------------------------------------------------------
# Deliberadamente NO se inventa una forma nueva: el movimiento canonico es el
# de SnapTrade enriquecido con tres campos. Cambiar de forma obligaria a
# reescribir todo el motor y no compraria nada -- los campos que el notebook
# consume (trade_date, type, units, price, amount, currency, description,
# symbol, fee) ya estan en las dos fuentes con el mismo nombre.
#
# Lo que se anade a cada registro:
#     _account_id     de que cuenta salio
#     _broker         slug del broker, para BROKER_CAPS
#     _instrument_id  identidad canonica del instrumento (ver abajo)

# Tipos que sabemos tratar. Un tipo fuera de esta lista PARA el run.
#
# No es celo: DEGIRO renombro `WITHDRAWAL` a `CASH_TRANSACTION` en enero de
# 2026, el codigo filtraba por tipo, y lo que no reconocia lo tiraba en
# silencio. 3.250 EUR se quedaron fuera del capital aportado durante siete
# meses. Con dos brokers y cuatro tipos de IBKR que todavia no hemos visto
# (SELL, DIVIDEND, TAX, WITHDRAWAL), fallar a gritos es la unica defensa.
KNOWN_TYPES = frozenset({
    'BUY',
    'SELL',
    'DIVIDEND',
    'TAX',
    'FEE',
    'INTEREST',
    'CONTRIBUTION',
    'WITHDRAWAL',
    'TRANSFER',
    'CASH_TRANSACTION',     # DEGIRO: cajon de sastre, se reclasifica en celda 13
    'FLATEX_CASH_SWEEP',    # DEGIRO: barrido nocturno a la cuenta de flatex
    # DEGIRO: ingresos que no cuajaron ("Ingreso fallido SOFORT@650 EUR").
    # Los 11 que hay traen `amount` = 0.0 y suman 0,00 EUR, asi que ignorarlos
    # es lo correcto. Ojo con la descripcion: ese "@650 EUR" es lo que se
    # INTENTO ingresar, no lo que entro. Quien parsee el texto en vez de leer
    # `amount` se inventa 2.860 EUR de capital aportado.
    'PAYMENT',
})


# ---------------------------------------------------------------------------
# Capacidades por broker
# ---------------------------------------------------------------------------
# Datos, no codigo. La interfaz lee esto para no prometer lo que un broker no
# manda. Todo lo que pone `None` es "no lo sabemos todavia" y NO debe leerse
# como "no lo tiene": simplemente aun no ha ocurrido ninguno.
BROKER_CAPS = {
    'DEGIRO': {
        'display_name': 'DEGIRO',
        'history': True,        # 1053 movimientos desde 2023-04-12
        'fees': False,          # el campo `fee` llega vacio en las 122 compras
        'dividends': True,
        # Medido el 23/11/2026 con sync_status de SnapTrade: posiciones y
        # efectivo al dia (holdings 11:08 UTC), pero los MOVIMIENTOS iban por
        # el 21/11 (transactions.last_successful_sync) y un ingreso hecho esa
        # manana no llegaba tres horas despues. Esto decia 'continuous' y era
        # falso: de ahi que cada ingreso parara el sync por la guardia del 1%.
        'freshness': 'movements_lag',
        'notes': 'Las comisiones no vienen por operacion; se derivan de los '
                 'movimientos de tipo CASH_TRANSACTION. Posiciones y efectivo '
                 'llegan al momento; los movimientos, con 1-2 dias de retraso '
                 '(sync_status.transactions de SnapTrade).',
    },
    'INTERACTIVE-BROKERS-FLEX': {
        'display_name': 'Interactive Brokers',
        'history': True,        # solo si la Flex Query lleva Statement of Funds
        'fees': True,           # 5 de 5 compras traen `fee`
        'dividends': None,      # ninguna posicion reparte todavia; sin verificar
        'freshness': 'daily_batch',
        'notes': 'Lote diario: la cache de SnapTrade caduca a las 24h, asi que '
                 'las unidades no se mueven intradia. Requiere la seccion '
                 'Statement of Funds en la Flex Query, o llegan 0 movimientos.',
    },
    # Sin API ni exportacion: entra por un libro escrito a mano desde la app.
    'MYINVESTOR': {
        'display_name': 'MyInvestor',
        'history': None,        # completo solo si el libro lo es; lo avalan los `control`
        'fees': False,          # los fondos no cobran comision por operacion
        'dividends': False,     # fondos de acumulacion: no reparten
        'freshness': 'file',    # llega hasta donde llegue el libro, no "se cae"
        'notes': 'Sin conexion automatica: las operaciones y el efectivo se '
                 'copian a mano. Los fondos cotizan una vez al dia y el valor '
                 'liquidativo llega con 1-2 dias de retraso.',
    },
}

_CAPS_DESCONOCIDO = {
    'display_name': None,
    'history': None,
    'fees': None,
    'dividends': None,
    'freshness': None,
    'notes': 'Broker sin validar. Los numeros de esta cuenta no se han '
             'comparado nunca contra un extracto real.',
}


def caps_for(broker_slug):
    """Capacidades declaradas de un broker, o el molde de 'sin validar'."""
    caps = dict(_CAPS_DESCONOCIDO)
    caps.update(BROKER_CAPS.get(broker_slug, {}))
    caps.setdefault('display_name', broker_slug)
    if not caps.get('display_name'):
        caps['display_name'] = broker_slug
    return caps


# ---------------------------------------------------------------------------
# Identidad del instrumento
# ---------------------------------------------------------------------------
def _es_opcion(sym):
    """Un simbolo es de opcion si trae los campos del contrato."""
    return isinstance(sym, dict) and (
        'option_type' in sym or 'strike_price' in sym or 'expiration_date' in sym)


def instrument_of(record):
    """Identidad canonica del instrumento de una posicion o un movimiento.

    Devuelve un dict:
        id                identidad canonica -- el CONTRATO si es una opcion
        ticker            'SOFI', o el simbolo OCC 'SOFI 260116C00020000'
        figi              solo acciones/ETF, y solo cuando SnapTrade lo da
        kind              'equity' | 'option'
        underlying_id     solo opciones: el subyacente
        underlying_ticker solo opciones

    Por que no vale el ticker como identidad, con dos casos reales:

      1. El MISMO activo en dos brokers. SOFI esta hoy en DEGIRO y en IBKR,
         asi que `(user_id, 'SOFI')` colisiona en el primer sync. Los dos
         traen el mismo universal_symbol.id, que es lo que los une bien.

      2. DISTINTOS activos con el mismo nombre. Tener acciones de SOFI y a la
         vez una call sobre SOFI son dos instrumentos: distinto precio,
         distinto riesgo, distinto vencimiento, y una de ellas caduca. Que las
         dos "digan SOFI" no las hace la misma cosa. SnapTrade les da ids
         distintos -- el del contrato y el del subyacente -- y aqui manda el
         del contrato.

      (Y ya nos paso el reves: `GDX.MI` devolvio General Dynamics una vez.)

    Se guarda ademas el subyacente para poder responder "cuanta exposicion
    tengo a SOFI" sumando acciones y opciones, sin por eso mezclarlas en la
    misma posicion.

    Las formas que manda SnapTrade, que no son una sola:
        posicion de accion   record['symbol']['symbol']['id']
        movimiento           record['symbol']['id']
        opcion               record['option_symbol']{id,ticker,option_type,...}
    """
    vacio = {'id': None, 'ticker': None, 'figi': None, 'kind': None,
             'underlying_id': None, 'underlying_ticker': None}

    # Las opciones primero: un movimiento sobre una opcion puede traer TAMBIEN
    # `symbol` con el subyacente, y quedarse con ese seria archivar la call
    # dentro de las acciones.
    opt = record.get('option_symbol')
    if not isinstance(opt, dict) and _es_opcion(record.get('symbol')):
        opt = record.get('symbol')

    if isinstance(opt, dict):
        sub = opt.get('underlying_symbol')
        sub = sub if isinstance(sub, dict) else {}
        return {
            'id': opt.get('id'),
            'ticker': opt.get('ticker') or opt.get('symbol'),
            'figi': None,
            'kind': 'option',
            'underlying_id': sub.get('id'),
            'underlying_ticker': sub.get('symbol'),
        }

    sym = record.get('symbol')
    if not isinstance(sym, dict):
        if isinstance(sym, str):
            return {**vacio, 'ticker': sym}
        return dict(vacio)

    inner = sym.get('symbol')
    sym = inner if isinstance(inner, dict) else sym

    return {
        'id': sym.get('id'),
        'ticker': sym.get('symbol'),
        'figi': sym.get('figi_code'),
        'kind': 'equity',
        'underlying_id': None,
        'underlying_ticker': None,
    }


# ---------------------------------------------------------------------------
# Descubrimiento de cuentas
# ---------------------------------------------------------------------------
def _slug_of(account, connections):
    """Slug del broker de una cuenta.

    `get_accounts` da `institution_name` ('DEGIRO', 'Interactive Brokers') pero
    el slug estable ('INTERACTIVE-BROKERS-FLEX') solo esta en la conexion. Se
    cruza por `brokerage_authorization`; si no casa, se cae al nombre en
    mayusculas, que es lo que ya usa DEGIRO.
    """
    auth = account.get('brokerage_authorization')
    auth_id = auth.get('id') if isinstance(auth, dict) else auth

    for conn in connections:
        if conn.get('id') == auth_id:
            slug = (conn.get('brokerage') or {}).get('slug')
            if slug:
                return slug

    return (account.get('institution_name') or 'UNKNOWN').upper()


def discover_accounts(st_call, client, user_id, user_secret):
    """Todas las cuentas conectadas, con su broker y su estado.

    Sustituye a `SNAPTRADE_ACCOUNT_ID`. Ese env var fijaba una sola cuenta y
    todo lo de abajo heredaba la suposicion de que solo habia una; con dos
    brokers deja de ser cierto, y un usuario que conecte dos carteras el dia
    que esto sea un producto tampoco cabe ahi.
    """
    with ThreadPoolExecutor(max_workers=2) as ex:
        f_accounts = ex.submit(st_call, 'accounts', client.get_accounts,
                               user_id=user_id, user_secret=user_secret)
        f_conns = ex.submit(st_call, 'connections', client.get_brokerage_connections,
                            user_id=user_id, user_secret=user_secret)
        accounts, conns = f_accounts.result(), f_conns.result()
    conns = conns if isinstance(conns, list) else (conns.get('data') or [])
    por_id = {c.get('id'): c for c in conns if isinstance(c, dict)}

    salida = []
    for a in accounts:
        if not isinstance(a, dict):
            continue
        slug = _slug_of(a, conns)
        auth = a.get('brokerage_authorization')
        auth_id = auth.get('id') if isinstance(auth, dict) else auth
        conn = por_id.get(auth_id) or {}
        sync = a.get('sync_status') or {}

        salida.append({
            'account_id': a.get('id'),
            'broker': slug,
            'name': a.get('name'),
            'institution': a.get('institution_name'),
            'number': a.get('number'),
            'connection_id': auth_id,
            'disabled': bool(conn.get('disabled')),
            'disabled_date': conn.get('disabled_date'),
            'holdings_synced_at': (sync.get('holdings') or {}).get(
                'last_successful_sync'),
            'transactions_synced_at': (sync.get('transactions') or {}).get(
                'last_successful_sync'),
            'caps': caps_for(slug),
        })

    # Orden estable: el broker con historial mas largo primero, para que la
    # cuenta principal no baile entre runs y los diffs sean legibles.
    salida.sort(key=lambda x: (x['broker'] != 'DEGIRO', x['broker'] or '',
                               x['account_id'] or ''))
    return salida


# ---------------------------------------------------------------------------
# Carga y normalizacion
# ---------------------------------------------------------------------------
def _a_moneda_mayor(record):
    """Un importe en peniques (GBp, GBX) pasa a libras. Las unidades no se tocan."""
    c = record.get('currency')
    codigo = c.get('code') if isinstance(c, dict) else c
    if codigo in MENORES:
        for k in ('price', 'amount', 'average_purchase_price', 'fee', 'cash'):
            if isinstance(record.get(k), (int, float)):
                record[k] /= 100
        record['currency'] = {'code': MENORES[codigo]}
    return record


def _tag(record, account):
    """Marca un registro con su cuenta, su broker y su instrumento."""
    _a_moneda_mayor(record)
    inst = instrument_of(record)
    record['_account_id'] = account['account_id']
    record['_broker'] = account['broker']
    record['_instrument_id'] = inst['id']
    record['_ticker'] = inst['ticker']
    record['_figi'] = inst['figi']
    record['_kind'] = inst['kind']
    record['_underlying_id'] = inst['underlying_id']
    record['_underlying_ticker'] = inst['underlying_ticker']
    return record


def load_account(st_call, client, user_id, user_secret, account,
                 start_date='2000-01-01', end_date='2030-12-31'):
    """Posiciones, saldos y movimientos de UNA cuenta, ya etiquetados.

    Sobre `orders`: hubo un momento en que IBKR mandaba sus operaciones por
    ahi y `activities` volvia vacio, mientras DEGIRO hacia justo lo contrario
    -- 1053 y 0 contra 0 y 3. Resulto ser que a la Flex Query le faltaba la
    seccion Statement of Funds; con ella puesta, IBKR rellena `activities`
    como todo el mundo y las unidades cuadran al decimal con las posiciones.
    Asi que aqui NO se lee `orders`: no hace falta, y un camino de codigo que
    no se ejercita es un camino que se pudre. Queda escrito por si el sintoma
    reaparece con otro broker.
    """
    aid = account['account_id']

    # `get_account_holdings` trae posiciones, saldos Y opciones en UNA llamada.
    # Comprobado contra las dos cuentas: `positions` y `balances` salen byte a
    # byte identicos a los de las llamadas sueltas, asi que esto no cambia
    # ningun numero -- solo ahorra una llamada por cuenta (que con el rate
    # limit de SnapTrade importa) y de paso recoge las opciones, que por las
    # llamadas sueltas no aparecian en ningun sitio.
    #
    # Las dos a la vez: no dependen una de otra y el SDK no guarda estado (cada
    # llamada es un `requests.get` suelto).
    with ThreadPoolExecutor(max_workers=2) as ex:
        f_holdings = ex.submit(
            st_call, f'holdings[{account["broker"]}]', client.get_account_holdings,
            user_id=user_id, user_secret=user_secret, account_id=aid)
        f_activities = ex.submit(
            st_call, f'activities[{account["broker"]}]', client.get_activities,
            user_id=user_id, user_secret=user_secret, account_ids=[aid],
            start_date=start_date, end_date=end_date)
        holdings, activities = f_holdings.result(), f_activities.result()

    holdings = holdings if isinstance(holdings, dict) else {}
    positions = [p for p in (holdings.get('positions') or []) if isinstance(p, dict)]
    options = [o for o in (holdings.get('option_positions') or []) if isinstance(o, dict)]
    balances = [b for b in (holdings.get('balances') or []) if isinstance(b, dict)]

    positions = [_tag(p, account) for p in positions]
    options = [_tag(o, account) for o in options]
    activities = [_tag(a, account) for a in activities if isinstance(a, dict)]
    for b in balances:
        _a_moneda_mayor(b)
        b['_account_id'] = aid
        b['_broker'] = account['broker']

    return {
        'positions': positions,
        # Separadas a proposito: una call sobre SOFI no es una accion de SOFI
        # y no debe caer en la misma fila. El motor decide si las suma para
        # la exposicion total, pero las guarda distintas.
        'option_positions': options,
        'balances': balances,
        'activities': activities,
    }


def apuntar_provisional(account, importe, dia):
    """El movimiento de `motor.movimiento_provisional`, con la forma de los demas.

    El id empieza por `provisional:` para que se reconozca; la descripcion es lo
    que se lee en Activity.
    """
    nombre = (account.get('caps') or {}).get('display_name') or account['broker']
    return _tag({
        'id': f'provisional:{account["account_id"]}',
        'type': 'CONTRIBUTION' if importe > 0 else 'WITHDRAWAL',
        'trade_date': f'{dia.isoformat()}T00:00:00+00:00',
        'amount': importe,
        'currency': {'code': 'EUR'},
        'description': f'Pending, {nombre} has not sent the details yet',
        'symbol': None, 'option_symbol': None,
        'units': None, 'price': None, 'fee': None,
    }, account)


def assert_types_conocidos(activities):
    """Para el run si aparece un tipo de movimiento que no sabemos tratar.

    Ver el comentario de KNOWN_TYPES: el precedente es de 3.250 EUR.
    """
    vistos = {}
    for a in activities:
        t = a.get('type')
        if t and t not in KNOWN_TYPES:
            vistos.setdefault(t, []).append(a)

    if not vistos:
        return

    detalle = []
    for t, ejemplos in sorted(vistos.items()):
        e = ejemplos[0]
        cur = e.get('currency')
        cur = cur.get('code') if isinstance(cur, dict) else cur
        detalle.append(
            f'  {t}  ({len(ejemplos)} movimientos)  broker={e.get("_broker")}  '
            f'ej: {str(e.get("trade_date"))[:10]} {e.get("amount")} {cur} '
            f'"{str(e.get("description"))[:60]}"')

    raise RuntimeError(
        'Tipos de movimiento desconocidos. El run para a proposito: '
        'ignorarlos en silencio es como 3.250 EUR se quedaron fuera del '
        'capital aportado durante siete meses.\n'
        + '\n'.join(detalle)
        + '\n\nSi el tipo es legitimo, anadelo a KNOWN_TYPES en '
          'notebook/brokers.py Y decide como lo trata la celda 13.')


def assert_instrumentos_resueltos(activities):
    """Para el run si un movimiento con unidades no tiene instrumento.

    Un `_instrument_id` a None se agrupa en silencio con todos los demas
    Nones, que es como se fabrica una posicion fantasma que suma cosas que no
    tienen nada que ver. Solo se exige a los movimientos que mueven titulos:
    un ingreso o una comision no llevan instrumento y esta bien que no lo
    lleven.
    """
    huerfanos = [a for a in activities
                 if a.get('type') in ('BUY', 'SELL')
                 and not a.get('_instrument_id')]
    if not huerfanos:
        return

    detalle = [
        f'  {str(a.get("trade_date"))[:10]}  {a.get("type")}  '
        f'broker={a.get("_broker")}  ticker={a.get("_ticker")}  '
        f'"{str(a.get("description"))[:50]}"'
        for a in huerfanos[:8]]
    raise RuntimeError(
        f'{len(huerfanos)} movimientos de compra/venta sin instrumento '
        f'identificable. Agruparlos por un id nulo los juntaria a todos en '
        f'una posicion inventada.\n' + '\n'.join(detalle)
        + '\n\nMira instrument_of() en notebook/brokers.py: probablemente '
          'SnapTrade manda una forma de simbolo que no contempla.')


def resumen(cuentas, por_cuenta):
    """Bloque legible de que se cargo de donde. Va al artefacto de CI."""
    lineas = ['', '=' * 66, '  CUENTAS CONECTADAS', '=' * 66]
    for c in cuentas:
        d = por_cuenta.get(c['account_id'], {})
        estado = 'DESCONECTADA' if c['disabled'] else 'ok'
        caps = c['caps']
        _op = len(d.get('option_positions', []))
        lineas.append(
            f'  {caps["display_name"]:<22} {estado:<14} '
            f'{len(d.get("positions", [])):>3} posiciones  '
            f'{len(d.get("activities", [])):>5} movimientos'
            + (f'  {_op} opciones' if _op else ''))
        lineas.append(
            f'    {"":22} frescura={caps["freshness"]}  '
            f'comisiones={caps["fees"]}  dividendos={caps["dividends"]}')
        if c['disabled']:
            lineas.append(f'    {"":22} desde {str(c["disabled_date"])[:10]} '
                          f'-- sirviendo cache')
    lineas.append('=' * 66)
    return '\n'.join(lineas)
