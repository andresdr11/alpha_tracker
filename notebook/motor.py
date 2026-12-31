"""Las formulas financieras, aisladas para poder probarlas.

Por que existe este fichero
---------------------------
El notebook es el motor de calculo y eso no cambia (decision 0001). Lo que
cambia es que las formulas dejan de vivir sueltas dentro de las celdas.

Dentro de una celda una formula no se puede probar sin arrancar un kernel,
descargar de SnapTrade y de Yahoo, y comparar el artefacto entero. Eso obliga a
verificar cada cambio a mano con un diff numerico — que funciona mientras haya
alguien haciendolo, y no es un proceso.

Y hay una razon mas concreta: **la misma formula estaba escrita varias veces**.
El TWR aparecia en cuatro sitios y el coste base en dos. Cuando el TWR resulto
tener un fallo en el divisor —Interactive Brokers daba -1.310,40%— hubo que
arreglarlo en los cuatro. Tres copias de una formula financiera son tres
formulas el dia que alguien arregle una.

Aqui no se inventa nada: son las mismas formulas, validadas numero a numero
contra DEGIRO, movidas a un sitio donde se les puede pasar un caso y comprobar
el resultado. Ver notebook/test_motor.py.
"""

from __future__ import annotations

from collections import defaultdict

# Por debajo de este valor una cartera no tiene rentabilidad que medir.
MIN_CARTERA_TWR = 100.0   # EUR


def twr_encadenado(totales, pnls, minimo: float = MIN_CARTERA_TWR):
    """Rentabilidad time-weighted acumulada, en porcentaje, dia a dia.

        rentabilidad_dia = cambio de P&L / (valor del dia ANTERIOR + lo que entro hoy)

    El cambio de P&L y no el del valor, porque una aportacion mueve el valor
    pero no el P&L: asi el TWR mide como lo has hecho eligiendo, sin premiar ni
    castigar cuando metiste el dinero.

    Lo que entra cuenta desde el principio del dia, porque la compra que se hace con
    ello ya gana o pierde ese mismo dia (decision 0015). Dividir solo entre el valor
    anterior inflaba cada dia de aportacion: con 1.000 EUR, 9.000 nuevos invertidos y
    una subida del 2%, salia +20%. Lo que sale cuenta hasta el final: estuvo
    invertido. El flujo no hace falta pedirlo: es lo que cambia el valor y no el P&L.

    El `minimo` guarda las DOS puntas de la division, y ahi estaba el fallo que
    tuvo esto durante meses. Solo se comprobaba el valor de hoy, no el del dia
    anterior. Con una cartera que arranca —IBKR tenia 1 EUR en diciembre y 850
    en julio— el primer dia que cruza el umbral divide entre calderilla y el
    resultado se dispara: salia -1.310,40%.

    Los dias en que cualquiera de las dos puntas esta por debajo del minimo no
    se encadenan y el acumulado se mantiene.

    Devuelve una lista del mismo largo que la entrada.
    """
    if len(totales) != len(pnls):
        raise ValueError(
            f'totales y pnls tienen que ir en paralelo: {len(totales)} vs {len(pnls)}')

    cum, out = 1.0, []
    for i in range(len(totales)):
        if i == 0 or totales[i] <= minimo or totales[i - 1] <= minimo:
            out.append(round((cum - 1) * 100, 4))
            continue
        ganado = pnls[i] - pnls[i - 1]
        entrada = max(0.0, totales[i] - totales[i - 1] - ganado)
        cum *= 1 + ganado / (totales[i - 1] + entrada)
        out.append(round((cum - 1) * 100, 4))
    return out


def coste_base(operaciones, precio_eur):
    """Coste medio ponderado por instrumento, y P&L realizado.

    `operaciones` es una lista de dicts ya ordenada por fecha, cada uno con:
        clave     identidad del instrumento DENTRO de su cuenta
        tipo      'BUY' | 'SELL'
        unidades  positivas
        (lo que necesite `precio_eur` para dar el precio en euros)

    `precio_eur(op)` devuelve el precio unitario en EUR al cambio del dia de la
    operacion. Se pasa como funcion para que esto no dependa del historico de
    divisas: el cambio historico lo resuelve el notebook, aqui solo se aplica.

    Ojo con el nombre que se usa en el notebook: aqui pone "coste base" y en
    varios sitios pone FIFO, pero lo que se calcula es coste MEDIO PONDERADO —
    al vender se descuenta coste_total/unidades_totales, no el lote mas
    antiguo. Las dos convenciones son legitimas; esta es la que esta validada
    contra DEGIRO numero a numero.

    Se llama una vez POR CUENTA, y eso no es un detalle de implementacion: no
    puedes vender en un broker las acciones que tienes en el otro, asi que
    mezclar los lotes daria un coste medio que no es el de ninguna de las dos.

    Devuelve (unidades, coste, realizado, realizado_por_clave).
    """
    unidades = defaultdict(float)
    coste = defaultdict(float)
    realizado_por = defaultdict(float)
    realizado = 0.0

    for op in operaciones:
        k = op['clave']
        u = abs(op['unidades'] or 0)
        pe = precio_eur(op)

        if op['tipo'] == 'BUY':
            coste[k] += pe * u
            unidades[k] += u
        elif op['tipo'] == 'SELL' and unidades[k] > 0:
            # Una venta de mas unidades de las que constan no se rechaza: se
            # vende lo que hay. Pasa cuando los movimientos van por detras de
            # la posicion real, y es preferible a tirar la operacion entera.
            u = min(u, unidades[k])
            medio = coste[k] / unidades[k]
            realizado += (pe - medio) * u
            realizado_por[k] += (pe - medio) * u
            coste[k] -= medio * u
            unidades[k] -= u

    return dict(unidades), dict(coste), realizado, dict(realizado_por)


def ganancia_total(latente, realizado, dividendos, comisiones):
    """La identidad de la atribucion, en un solo sitio.

        latente + realizado + dividendos - comisiones = ganancia

    Parece trivial y por eso conviene tenerla escrita una vez: cuando la
    cabecera de la tarjeta y su lista se calcularon por caminos distintos,
    salio una ganancia total MENOR que el latente —imposible si el realizado y
    los dividendos son positivos— y nadie lo detecto durante dias.
    """
    return round(latente + realizado + dividendos - comisiones, 2)


def cuadra(a: float, b: float, tolerancia: float = 0.02) -> bool:
    """Si dos caminos al mismo numero coinciden.

    La tolerancia por defecto es de dos centimos: lo que puede mover el
    redondeo, no un error de formula.
    """
    return abs(a - b) <= tolerancia


# ---------------------------------------------------------------------------
# Movimientos que el broker ya cuenta pero SnapTrade todavia no ha entregado
# ---------------------------------------------------------------------------
# Medido el 23/11/2026: SnapTrade da el efectivo al instante (`holdings`) y los
# MOVIMIENTOS con dias de retraso (`sync_status.transactions.last_successful_sync`
# iba por el 21/11). Un ingreso de 600 EUR hecho esa manana hizo saltar la
# guardia del 1%: el efectivo real lo traia y la serie reconstruida no. La
# guardia hizo bien en parar -- publicar el efectivo sin el movimiento enseñaria
# 600 EUR de ganancia que no existe --, pero el mensaje decia "se desvia 600 EUR"
# y nada mas, y quien lo leia no podia saber que bastaba esperar.
#
# Dos salidas (decision 0014). Si SOLO falta efectivo y los titulos cuadran uno a
# uno, `movimiento_provisional` lo apunta y el sync sigue. En cualquier otro caso
# (una compra o una venta sin llegar) `movimientos_pendientes` pone nombre al
# fallo y el sync para, como siempre.
MARCA_PENDIENTES = 'movimientos_pendientes'


def es_espera_conocida(texto):
    """Si un mensaje de fallo es `movimientos_pendientes` y no una averia.

    Lo usa `scripts/record_failure.py` para decidir si el run de GitHub Actions
    debe terminar en rojo. GitHub manda un correo por cada run que falla, y
    este caso no es un fallo: el sync para a proposito, la web explica por que
    y se arregla solo cuando SnapTrade ponga al dia sus movimientos. Una
    definicion unica, aqui, junto a quien escribe la marca.
    """
    return f'[{MARCA_PENDIENTES};' in str(texto or '')


def _dia(valor):
    """'2026-11-21' o '2026-11-21T10:00:00+00:00' -> date. None si no se lee."""
    from datetime import date
    try:
        return date.fromisoformat(str(valor)[:10])
    except (TypeError, ValueError):
        return None


def movimientos_pendientes(broker, desvio_caja, desvio_posiciones,
                           movimientos_hasta, hoy):
    """Si un desvio de la guardia se explica porque SnapTrade va atrasado.

    `desvio_caja` y `desvio_posiciones` son REAL menos RECONSTRUIDO, con signo.
    `movimientos_hasta` es lo que SnapTrade dice de su propio historial
    (`transactions.last_successful_sync`); `hoy` un `date`.

    Devuelve None si NO hay motivo para pensar que es un retraso (sin fecha, o
    el historial llega a hoy): entonces el desvio es otra cosa y el mensaje
    generico de siempre es el correcto. Si lo hay, devuelve un dict con una
    frase para leer y la marca con los datos, en UNA sola linea -- el
    registrador de fallos solo conserva la ultima linea del traceback.

    Solo se afirma "efectivo" cuando el desvio es casi todo de caja. Con las
    posiciones tambien descuadradas puede ser una compra o venta pendiente, y
    ahi solo se dice que faltan movimientos, no cuanto.
    """
    hasta = _dia(movimientos_hasta)
    if hasta is None or hasta >= hoy:
        return None

    solo_caja = (abs(desvio_caja) >= 0.5
                 and abs(desvio_posiciones) <= 0.1 * abs(desvio_caja))
    importe = round(desvio_caja, 2) if solo_caja else None

    if solo_caja:
        frase = (f'{broker}: falta un movimiento de {importe:+,.2f} EUR de efectivo. '
                 f'SnapTrade ya cuenta ese efectivo, pero sus movimientos solo '
                 f'llegan hasta el {hasta.isoformat()}. Se actualizara solo.')
    else:
        frase = (f'{broker}: faltan movimientos. SnapTrade ya trae las posiciones '
                 f'de hoy, pero sus movimientos solo llegan hasta el '
                 f'{hasta.isoformat()}. Se actualizara solo.')
    marca = (f'[{MARCA_PENDIENTES}; broker={broker}; '
             f'importe={"" if importe is None else format(importe, ".2f")}; '
             f'hasta={hasta.isoformat()}]')
    return {'broker': broker, 'importe': importe, 'hasta': hasta,
            'mensaje': f'{frase} {marca}'}


# Por debajo de esto no se apunta nada: un dividendo o una comision sueltos no son
# un ingreso ni una retirada, y la guardia del 1% no los necesita para pasar.
PROVISIONAL_MIN = 50.0


def movimiento_provisional(caja_real, caja_apuntada, titulos_reales, titulos_apuntados,
                           valor_cuenta, movimientos_hasta, hoy):
    """La retirada (o el ingreso) que el broker ya cuenta y aun no ha llegado.

    `caja_real` es el efectivo que da el broker (None si no lo da) y
    `caja_apuntada` la suma de los movimientos. `titulos_*` son {instrumento:
    unidades}. Devuelve {'importe', 'dia'} o None.

    Es una SUPOSICION acotada, y por eso exige todo esto a la vez:
      - SnapTrade reconoce que su historial va por detras de hoy;
      - los titulos cuadran uno a uno: con una compra o una venta pendiente el
        efectivo tambien se mueve, y apuntarla como retirada seria inventar;
      - hay efectivo de verdad: un saldo vacio o a cero es mas probable que sea
        un fallo de SnapTrade que una retirada de todo, y ahi se para;
      - el hueco es de los que harian parar el sync.

    Cuenta como capital y no como resultado: una retirada no es una perdida. Si
    acaba siendo otra cosa (una comision), el beneficio sale desviado en ese
    importe hasta que llegue el movimiento real, que lo sustituye solo: con el
    apuntado, el hueco desaparece y esto devuelve None.

    El dia es el primero que SnapTrade no cubre, no hoy: asi no cambia de fecha en
    cada sync.
    """
    from datetime import timedelta
    hasta = _dia(movimientos_hasta)
    if hasta is None or hasta >= hoy or caja_real is None or caja_real < 0.01:
        return None
    for k in set(titulos_reales) | set(titulos_apuntados):
        real, apuntado = titulos_reales.get(k, 0), titulos_apuntados.get(k, 0)
        if abs(real - apuntado) > max(0.01, abs(real) * 0.0001):
            return None
    importe = round(caja_real - caja_apuntada, 2)
    if abs(importe) < min(PROVISIONAL_MIN, abs(valor_cuenta) * 0.01) or abs(importe) < 0.5:
        return None
    return {'importe': importe, 'dia': min(hasta + timedelta(days=1), hoy)}


# ---------------------------------------------------------------------------
# Monedas menores
# ---------------------------------------------------------------------------
# Londres cotiza en peniques, Johannesburgo en centimos y Tel Aviv en agoras. El broker
# lleva la posicion en libras: sin pasar el precio a la moneda mayor no casan, o sale por
# cien. Nadie mas alla de yahoo.py y brokers.py ve un penique.
MENORES = {'GBp': 'GBP', 'GBX': 'GBP', 'ZAc': 'ZAR', 'ILA': 'ILS'}


# ---------------------------------------------------------------------------
# Efectivo en varias divisas
# ---------------------------------------------------------------------------
# Lo que puede separar la suma de los movimientos del saldo del broker en una divisa y
# seguir diciendo que los movimientos lo explican: 1 unidad o el 1% del saldo.
SALDO_EXPLICADO_MIN = 1.0
# Por debajo de esto no es un resultado: es la compra apuntada un dia y su cambio de
# divisa otro, o redondeo.
CAMBIO_CAJA_MIN = 5.0


def efectivo_eur(saldos, a_eur):
    """El efectivo de una cuenta en euros: TODAS sus divisas, no solo la que va en euros.

    `saldos` es [(divisa, importe)] y `a_eur(importe, divisa)` convierte al cambio de hoy.
    """
    return sum(a_eur(v or 0, c) for c, v in saldos)


def saldo_explicado(apuntado, real):
    """Los movimientos en una divisa suman el saldo que da el broker en esa divisa."""
    real = real or 0.0
    return abs(apuntado - real) <= max(SALDO_EXPLICADO_MIN, abs(real) * 0.01)


def caja_diaria(flujos, dias, cambio, saldos):
    """El efectivo en euros de cada dia, y lo que ha hecho el cambio con el.

    `flujos` es [(dia, divisa, importe, importe_eur)] con el importe ya convertido al
    cambio de SU dia; `cambio(divisa, dia)` da el de cualquier otro; `saldos` es
    {divisa: importe} segun el broker hoy, o None si no lo da.

    Mil dolares parados no valen siempre los mismos euros. Sumando cada flujo a su cambio
    el efectivo se queda congelado: la serie se separa del saldo real con cada movimiento
    del dolar, y el sync acaba parando por una deriva que no es ningun movimiento perdido.
    Por eso el efectivo de otra divisa se valora cada dia al cambio de ese dia, y la
    diferencia sale aparte: es un resultado (`capital = valor - P&L` tiene que cuadrar).

    Solo se hace con las divisas que los movimientos EXPLICAN, es decir, las que suman el
    saldo del broker. Si faltan apuntes en esa divisa no se sabe cuanto hubo cada dia, y
    revalorar un saldo inventado seria peor que dejarlo a su cambio de entrada.

    Devuelve (caja, efecto): `caja` es una lista de euros por dia y `efecto`
    {divisa: lista de euros por dia, acumulada}.
    """
    por_divisa = {}
    for f in sorted(flujos, key=lambda f: f[0]):
        por_divisa.setdefault(f[1], []).append(f)

    caja = [0.0] * len(dias)
    efecto = {}
    for divisa, movs in por_divisa.items():
        saldo = historico = 0.0
        i, a_su_cambio, a_hoy = 0, [], []
        for dia in dias:
            while i < len(movs) and movs[i][0] <= dia:
                saldo += movs[i][2]
                historico += movs[i][3]
                i += 1
            a_su_cambio.append(historico)
            # Un saldo a cero vale cero: sin esto quedaria el polvo de los redondeos.
            a_hoy.append(saldo * cambio(divisa, dia) if abs(saldo) >= 0.005 else 0.0)
        serie = a_su_cambio
        if divisa != 'EUR' and saldos is not None:
            dif = [h - s for h, s in zip(a_hoy, a_su_cambio)]
            if (saldo_explicado(sum(m[2] for m in movs), saldos.get(divisa))
                    and max(map(abs, dif), default=0.0) >= CAMBIO_CAJA_MIN):
                serie = a_hoy
                efecto[divisa] = dif
        caja = [c + v for c, v in zip(caja, serie)]
    return caja, efecto


# ---------------------------------------------------------------------------
# Capital aportado
# ---------------------------------------------------------------------------
# Los movimientos de dinero que DEGIRO no tipa como tales. Cambio de formato en
# enero de 2026: las retiradas pasaron de `WITHDRAWAL` a `CASH_TRANSACTION` con
# descripcion "Retirada SEPA inmediata", y 3.250 EUR dejaron de contarse en el
# capital durante siete meses. La pista se aplica al TEXTO porque el tipo ya no
# distingue, y suma con signo, de modo que un ingreso por SEPA tambien cuenta.
PISTAS_CAPITAL = ('sepa',)


def capital_aportado(movimientos, a_eur, pistas=PISTAS_CAPITAL):
    """Lo que metiste menos lo que sacaste, en EUR al cambio de cada dia.

    `movimientos` es una lista de dicts con:
        tipo          'CONTRIBUTION' | 'WITHDRAWAL' | 'CASH_TRANSACTION' | ...
        descripcion   texto del broker, para las pistas
        (lo que necesite `a_eur` para dar el importe en euros)

    `a_eur(mov)` devuelve el importe CON SIGNO en euros al cambio del dia del
    movimiento. Se pasa como funcion por lo mismo que en `coste_base`: el
    cambio historico lo resuelve el notebook y aqui solo se aplica.

    Se llama una vez POR CUENTA. El capital de la cartera junta es la suma de
    los de cada una — a diferencia del TWR, esto son euros y si se suman.

    Devuelve (depositos, retiradas, neto), los tres positivos salvo el neto.
    """
    depositos = 0.0
    retiradas = 0.0
    for m in movimientos:
        eur = a_eur(m)
        tipo = m.get('tipo')
        if tipo == 'CONTRIBUTION':
            depositos += eur
        elif tipo == 'WITHDRAWAL':
            retiradas += -eur
        elif tipo == 'CASH_TRANSACTION':
            desc = (m.get('descripcion') or '').lower()
            if any(p in desc for p in pistas):
                retiradas += -eur
    return round(depositos, 2), round(retiradas, 2), round(depositos - retiradas, 2)


# ---------------------------------------------------------------------------
# Fusion de posiciones entre carteras
# ---------------------------------------------------------------------------
def fusionar_posiciones(por_cuenta):
    """Une las posiciones de varias carteras en una sola lista.

    `por_cuenta` es una lista de (id_cuenta, posiciones), donde cada posicion
    lleva al menos: instrumento, ticker, moneda, unidades, precio_medio,
    valor_eur, coste_eur.

    Se agrupa por INSTRUMENTO y no por ticker: SOFI esta en DEGIRO y en IBKR y
    tiene que salir como una sola linea de 162 titulos. Y al reves, una call
    sobre SOFI comparte nombre con la accion y no es el mismo instrumento.

    El precio medio se PONDERA. Heredar el de la primera cuenta daba una cifra
    que no es de nadie: 132 titulos a 16,7504 y 30 a 15,6183 dan 16,5408, no
    16,7504. No se veia mientras el precio medio no se pintaba; en cuanto sale
    en pantalla es una mentira.

    Lanza si el mismo instrumento aparece en dos monedas: ponderar precios de
    distinta divisa no significa nada, y es mejor parar que publicar la media
    de dos monedas.
    """
    fusion = {}
    for id_cuenta, posiciones in por_cuenta:
        for p in posiciones:
            clave = p.get('instrumento') or p.get('ticker')
            m = fusion.get(clave)
            if m is None:
                fusion[clave] = dict(p, cuentas=[id_cuenta],
                                     _coste_titulo=p['unidades'] * (p.get('precio_medio') or 0))
                continue
            if p.get('moneda') != m.get('moneda'):
                raise ValueError(
                    f"{p.get('ticker')}: el mismo instrumento aparece en "
                    f"{m.get('moneda')} y en {p.get('moneda')}. No se puede "
                    "ponderar el precio medio entre divisas distintas.")
            m['_coste_titulo'] += p['unidades'] * (p.get('precio_medio') or 0)
            m['unidades'] += p['unidades']
            m['valor_eur'] = round(m['valor_eur'] + p['valor_eur'], 2)
            m['coste_eur'] = round(m['coste_eur'] + p['coste_eur'], 2)
            m['cuentas'].append(id_cuenta)

    salida = []
    for m in fusion.values():
        m['precio_medio'] = (round(m.pop('_coste_titulo') / m['unidades'], 4)
                             if m['unidades'] else 0)
        m['pnl_eur'] = round(m['valor_eur'] - m['coste_eur'], 2)
        m['pnl_pct'] = (round(m['pnl_eur'] / m['coste_eur'] * 100, 2)
                        if m['coste_eur'] else 0)
        salida.append(m)
    return sorted(salida, key=lambda r: -r['valor_eur'])


# ---------------------------------------------------------------------------
# Atribucion por instrumento
# ---------------------------------------------------------------------------
def ratios_de_atribucion(fila, capital, valor_total=None):
    """Los porcentajes de una fila de atribucion. Un solo sitio.

    Se llama dos veces: al construir la lista de una cuenta y al recalcularla
    para la cartera agregada, que no puede heredarlos. La fila agregada de SOFI
    llego a decir 8,77% —el porcentaje de DEGIRO— sobre 113,25 EUR combinados
    de las dos carteras: euros de un alcance y porcentaje de otro. Los euros se
    suman; los porcentajes se vuelven a dividir.

    Cada uno tiene SU divisor y no son intercambiables:
        retorno_pct      todo el P&L      / todo lo invertido alguna vez
        latente_pct      solo el latente  / el coste de lo que aun tienes
        contribucion_pp  todo el P&L      / el capital aportado
        peso_pct         el valor de hoy  / el valor de la cartera
    """
    inv = fila.get('invertido_eur') or 0
    abierto = fila.get('coste_abierto_eur') or 0
    fila['retorno_pct'] = round(fila['total_eur'] / inv * 100, 2) if inv else 0
    fila['latente_pct'] = (round(fila['latente_eur'] / abierto * 100, 2)
                           if abierto else 0)
    fila['contribucion_pp'] = (round(fila['total_eur'] / capital * 100, 2)
                               if capital else 0)
    fila['peso_pct'] = (round(fila['valor_eur'] / valor_total * 100, 2)
                        if valor_total else 0)
    return fila


def atribucion_por_instrumento(abiertas, realizado_por, dividendos_por,
                               invertido_por, comisiones, capital,
                               descripcion=None, valor_total=None):
    """De donde vino la rentabilidad, instrumento a instrumento.

    Incluye las CERRADAS: la pregunta es de donde vino la ganancia, y una
    posicion vendida con beneficio es parte de la respuesta aunque hoy no la
    tengas. Por eso salen Tesla y Novo Nordisk en una cartera que ya no las
    tiene.

    Las comisiones NO se reparten por instrumento. Las de DEGIRO llegan como
    movimientos de caja sueltos sin instrumento asociado, y prorratearlas a
    ojo seria inventarse un dato: van como una fila propia.

    La lista tiene que sumar la ganancia total de su propia cuenta. Es la
    comprobacion que faltaba cuando la cabecera de la tarjeta paso a ser
    combinada y su lista siguio siendo de una sola cartera: 75 EUR de hueco que
    nadie detecto. Usa `cuadra()` para verificarlo.
    """
    nombre = descripcion or (lambda t: t)
    filas = {}
    for p in abiertas:
        t = p['ticker']
        filas[t] = {
            'ticker': t,
            'descripcion': p.get('descripcion') or nombre(t),
            'abierta': True,
            'valor_eur': p['valor_eur'],
            'latente_eur': p['pnl_eur'],
            'invertido_eur': invertido_por.get(t, p.get('coste_eur', 0.0)),
            # El latente se mide contra el coste de lo que AUN tienes, no
            # contra todo lo que metiste alguna vez. Si vendiste la mitad de
            # GDX, el 102% que sube lo que te queda no se convierte en un 82%
            # por haber invertido mas en su dia — son dos preguntas distintas y
            # esta columna responde la primera.
            'coste_abierto_eur': p.get('coste_eur', 0.0),
            'realizado_eur': 0.0,
            'dividendos_eur': 0.0,
        }

    for t in set(realizado_por) | set(dividendos_por):
        if t not in filas:
            filas[t] = {
                'ticker': t,
                'descripcion': nombre(t),
                'abierta': False,
                'valor_eur': 0.0,
                'latente_eur': 0.0,
                'invertido_eur': invertido_por.get(t, 0.0),
                'coste_abierto_eur': 0.0,
                'realizado_eur': 0.0,
                'dividendos_eur': 0.0,
            }
    for t, v in realizado_por.items():
        filas[t]['realizado_eur'] = round(v, 2)
    for t, v in dividendos_por.items():
        filas[t]['dividendos_eur'] = round(v, 2)

    salida = []
    for f in filas.values():
        f['total_eur'] = round(f['latente_eur'] + f['realizado_eur']
                               + f['dividendos_eur'], 2)
        salida.append(ratios_de_atribucion(f, capital, valor_total))

    if comisiones:
        salida.append(ratios_de_atribucion({
            'ticker': 'Comisiones',
            'descripcion': 'Comisiones y costes',
            'abierta': False,
            'valor_eur': 0.0,
            'latente_eur': 0.0,
            'invertido_eur': 0.0,
            'coste_abierto_eur': 0.0,
            'realizado_eur': round(-comisiones, 2),
            'dividendos_eur': 0.0,
            'total_eur': round(-comisiones, 2),
        }, capital, valor_total))
    return sorted(salida, key=lambda r: -r['total_eur'])
