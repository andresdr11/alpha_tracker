"""El simbolo de Yahoo de un instrumento, a partir del ticker y la bolsa que da el broker.

Yahoo distingue la bolsa por un sufijo (`VWCE.DE`). Devuelve candidatos en orden: el
notebook se queda con el primero cuyo precio venga en la moneda de la posicion. Una bolsa
que falte aqui deja al instrumento sin precio, y el sync para.
"""

from __future__ import annotations

# Codigo MIC de la bolsa -> sufijo de Yahoo.
BOLSAS = {
    'XETR': 'DE', 'XGAT': 'DE', 'XFRA': 'F', 'XSTU': 'SG', 'XMUN': 'MU', 'XBER': 'BE',
    'XDUS': 'DU', 'XHAM': 'HM',
    'XMAD': 'MC', 'XMIL': 'MI', 'MTAA': 'MI', 'ETFP': 'MI', 'XAMS': 'AS', 'XPAR': 'PA',
    'XBRU': 'BR', 'XLIS': 'LS', 'XLON': 'L', 'XDUB': 'IR', 'XSWX': 'SW', 'XVTX': 'SW',
    'XWBO': 'VI', 'XATH': 'AT', 'XWAR': 'WA', 'XPRA': 'PR', 'XBUD': 'BD',
    'XSTO': 'ST', 'XCSE': 'CO', 'XHEL': 'HE', 'XOSL': 'OL',
    'XTSE': 'TO', 'XTSX': 'V', 'XASX': 'AX', 'XHKG': 'HK', 'XTKS': 'T', 'XSES': 'SI',
}
_SUFIJOS = set(BOLSAS.values())

# Los que no salen de la regla.
A_MANO = {
    'EUNL.XGAT': ['EUNL.DE', 'EUNL.F', 'IWDA.AS'],
    'OHLA.MC':   ['OHLA.MC', 'OHL.MC'],
    'NOVC.XGAT': ['NVO.DE', 'NOVOB.DE', 'NOVO-B.CO', 'NVO'],
    'GDX.MI':    ['GDX.MI', 'GDX'],
    'G2XJ.DE':   ['G2XJ.DE', 'G2XJ.F'],
    'BRK.B':     ['BRK-B'],
}


def candidatos(ticker: str, mic: str | None, moneda: str) -> list[str]:
    if ticker in A_MANO:
        return list(A_MANO[ticker])
    raiz, _, final = ticker.rpartition('.')
    bolsa = BOLSAS.get(mic or '') or (final if raiz and final in _SUFIJOS else '')
    # `NOVO.B.CO`: el ultimo punto separa la bolsa, los demas son la clase (Yahoo: `NOVO-B`).
    base = (raiz or ticker).replace('.', '-') if raiz else ticker
    if moneda == 'USD':
        # Un fondo en dolares de Londres trae su sufijo; una clase americana (`BF.B`), no.
        salida = [ticker, f'{base}-{final}' if raiz else ticker]
        if bolsa:
            salida.insert(1, f'{base}.{bolsa}')
    elif bolsa:
        if bolsa == 'HK' and base.isdigit():
            base = base.zfill(4)
        salida = [f'{base}.{bolsa}', base]
    else:
        salida = [ticker, base]
    return list(dict.fromkeys(salida))
