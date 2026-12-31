"""El pais de cada instrumento, para la vista Country de Distribution.

Como `sectores.py`: un diccionario versionado y una funcion pura, sin red. Es una
etiqueta para pintar, no una formula: el motor no lo lee.

Que pais es:

    Una accion   el de la EMPRESA, no el de la bolsa donde se compra ni el del
                 papel. Novo Nordisk comprada en Tradegate es Denmark; el ADR de
                 Alibaba (ISIN US...) es China; Accenture o Medtronic, con sede
                 fiscal en Irlanda, son United States.
    Un fondo     donde invierte, no donde esta domiciliado (casi todos en Irlanda o
                 Luxemburgo). Nasdaq 100 y S&P 500 son United States; lo que reparte
                 entre paises (MSCI World, las mineras de oro de VanEck) es Global.
    Other        lo que no se sabe. La celda 17 lo imprime para anadirlo aqui.
"""

from __future__ import annotations

import re

from sectores import FUND, SECTOR_POR_TICKER, _claves, tipo_de

GLOBAL = 'Global'
OTHER = 'Other'
US = 'United States'
EMERGENTES = 'Emerging Markets'
EUROPA = 'Europe'

# Empresas de fuera que cotizan con ticker americano, y las de otra bolsa cuyo
# sufijo o ISIN engaña. Lo que esta en sectores.py sin sufijo y no sale aqui es
# de Estados Unidos.
_ACCIONES: dict[str, str] = {
    'Argentina': 'YPF',
    'Australia': 'BHP',
    'Belgium': 'BUD',
    'Brazil': 'PBR VALE GGB SID',
    'Canada': """SHOP BAM BN BNS RY TD BMO CM GFL WCN BLDP GIL QSR LULU BCE TU RCI ECA CNQ SU
        CVE IMO ENB TRP CCJ NXE DNN AQN BEP GOLD AEM WPM FNV KGC AGI BTG EGO OR IAG NGD
        AG PAAS FSM MAG EXK SVM SILV ORLA OGC LAC TMC NTR""",
    'Chile': 'SQM',
    'China': 'BABA JD PDD LI XPEV NIO BIDU NTES TME BILI',
    'Denmark': 'NVO GMAB NOVC NOVC.XGAT NOVC.DE NOVC.F',
    'France': 'SNY TTE ORAN AIR.PA',
    'Germany': 'SAP DB BNTX BIRK QIA.DE',
    'India': 'IBN HDB',
    'Ireland': 'AER JAZZ SW',
    'Israel': 'CHKP CYBR NICE WIX MNDY ICL',
    'Italy': 'RACE E',
    'Japan': 'MUFG SMFG TM HMC',
    'Luxembourg': 'MT TX MT.AS',
    'Mexico': 'FMX AMX',
    'Netherlands': 'ASML NXPI ING PHG ARGX STLA NBIS',
    'Norway': 'EQNR',
    'Singapore': 'SE GRAB',
    'South Africa': 'HMY GFI AU DRD SBSW',
    'South Korea': 'CPNG PKX',
    'Spain': 'SAN BBVA TEF',
    'Sweden': 'SPOT',
    'Switzerland': 'UBS NVS CRSP ONON AMCR STMPA.PA STM.PA',
    'Taiwan': 'TSM',
    'United Kingdom': 'ARM HSBC BCS LYG NWG AZN GSK DEO BTI UL CCEP VOD SHEL BP RIO 0005.HK',
    'Uruguay': 'MELI',
}

# Fondos que NO son globales. Lo que falte y no lo diga el nombre es Global.
_FONDOS: dict[str, str] = {
    US: """
        SPY IVV VOO VTI SXR8 CSPX VUAA VUSA QQQ QQQM CNDX EQQQ IWM IJR IJH MDY DIA SCHB
        SCHX SCHA SCHG SCHD VIG VYM VUG VTV VB VO MTUM QUAL USMV IWF IWD RSP SPLG JEPI
        JEPQ QYLD ARKK ARKW ARKQ MYNQ100 MYSP500 PANX.PA PE500.PA PSP5.PA VUSA.L CSP1.L
        SXR8.DE
        XLK VGT FTEC IYW IGV XLF VFH KBE KRE IYF IAI IAT KBWB XLV VHT IYH IBB XBI IHI
        IHF XHE XPH XLI VIS IYJ ITA PPA XAR IYT XTN PAVE XLY VCR IYC XRT XHB ITB FDIS
        XLP VDC IYK PBJ FSTA XLC VOX IYZ FCOM XTL XLE VDE IYE XOP OIH AMLP FENY XLU VPU
        IDU FUTY XLRE VNQ IYR SCHH RWR USRT REM REZ MORT XLB VAW IYM XME
        QDVE.DE IUIT.L IUFS.L IUHC.L
        AGG BND BIV BSV BLV VGSH VGIT VGLT VCSH VCIT VCLT IEF IEI SHY TLT TLH SHV BIL
        SGOV GOVT MBB LQD HYG JNK MUB TIP VTIP SCHZ SCHO SCHR IGSB IGIB IGLB IUSB
    """,
    EMERGENTES: 'IEMM EIMI VFEM VWO EEM PAEEM.PA EMB',
    EUROPA: 'VEUR IEUR IEAC IEGA EXV1.DE EPRA.PA',
    'Japan': 'EWJ',
    'Germany': 'EXS1.DE',
    'United Kingdom': 'ISF.L',
}

_FONDOS_POR_ISIN: dict[str, str] = {
    'ES0165265002': US,            # MyInvestor Nasdaq 100
    'IE00BYX5NX33': GLOBAL,        # Fidelity MSCI World
    'IE00BQQP9F84': GLOBAL,        # VanEck Gold Miners (Canada, Australia, Sudafrica...)
    'US92189F1066': GLOBAL,        # VanEck Gold Miners (GDX)
    'IE00B5BMR087': US, 'IE00B3XXRP09': US, 'IE00BFMXXD54': US, 'IE00B53SZB19': US,
    'LU1681048804': US, 'US78462F1030': US, 'US46090E1038': US, 'US9229083632': US,
    'US9229087690': US,
    'IE00BKM4GZ66': EMERGENTES,
    'IE00B3F81R35': EUROPA, 'IE00B3DKXQ41': EUROPA,
}

# Por nombre, para un fondo que no esta arriba. De lo especifico a lo general.
_REGLAS_FONDO = tuple((re.compile(p, re.I), s) for p, s in (
    (r'world|global|acwi|all.?country|mundial', GLOBAL),
    (r'emerging|emergente', EMERGENTES),
    (r'nasdaq|s&p ?500|russell|dow jones|\busa\b|\bu\.?s\.?\b|north america|estados unidos', US),
    (r'japan|jap[oó]n|topix|nikkei', 'Japan'),
    (r'\bchina\b|hang seng', 'China'),
    (r'\bindia\b', 'India'),
    (r'ibex|spain|españa', 'Spain'),
    (r'\bdax\b|germany|alemania', 'Germany'),
    (r'ftse 100|united kingdom|\buk\b', 'United Kingdom'),
    (r'europe|europa|eurozone|stoxx|\bemu\b', EUROPA),
))

# El prefijo del ISIN. Sin los paraisos (KY, BM, JE...): son la sede en papel.
_POR_ISIN = {
    'US': US, 'ES': 'Spain', 'DE': 'Germany', 'FR': 'France', 'IT': 'Italy',
    'NL': 'Netherlands', 'BE': 'Belgium', 'PT': 'Portugal', 'IE': 'Ireland',
    'LU': 'Luxembourg', 'GB': 'United Kingdom', 'CH': 'Switzerland', 'AT': 'Austria',
    'DK': 'Denmark', 'SE': 'Sweden', 'NO': 'Norway', 'FI': 'Finland', 'PL': 'Poland',
    'GR': 'Greece', 'CA': 'Canada', 'JP': 'Japan', 'CN': 'China', 'HK': 'Hong Kong',
    'TW': 'Taiwan', 'KR': 'South Korea', 'IN': 'India', 'SG': 'Singapore',
    'AU': 'Australia', 'NZ': 'New Zealand', 'BR': 'Brazil', 'MX': 'Mexico',
    'AR': 'Argentina', 'CL': 'Chile', 'IL': 'Israel', 'ZA': 'South Africa',
}

# La bolsa, si no hay nada mejor. Tradegate (XGAT) no esta: alli cotiza de todo.
_POR_BOLSA = {
    'MC': 'Spain', 'PA': 'France', 'DE': 'Germany', 'F': 'Germany', 'AS': 'Netherlands',
    'BR': 'Belgium', 'LS': 'Portugal', 'MI': 'Italy', 'SW': 'Switzerland',
    'L': 'United Kingdom', 'CO': 'Denmark', 'ST': 'Sweden', 'OL': 'Norway',
    'HE': 'Finland', 'VI': 'Austria', 'IR': 'Ireland', 'WA': 'Poland', 'T': 'Japan',
    'HK': 'China', 'SS': 'China', 'SZ': 'China', 'TW': 'Taiwan', 'KS': 'South Korea',
    'AX': 'Australia', 'TO': 'Canada', 'V': 'Canada', 'NS': 'India', 'SA': 'Brazil',
    'MX': 'Mexico',
}

_ISIN = re.compile(r'^[A-Z]{2}[A-Z0-9]{9}\d$')


def _plano(tabla: dict[str, str]) -> dict[str, str]:
    """ticker -> pais, y falla si un ticker esta en dos."""
    out: dict[str, str] = {}
    for pais, bloque in tabla.items():
        for t in bloque.split():
            if t in out:
                raise ValueError(f'{t} esta en {out[t]} y en {pais}')
            out[t] = pais
    return out


PAIS_POR_TICKER = _plano(_ACCIONES)
PAIS_POR_FONDO = _plano(_FONDOS)

# Lo que decida el usuario pesa mas que todo: 'TICKER' o ISIN -> 'Pais'.
OVERRIDES: dict[str, str] = {}


def pais_de(ticker: str | None, isin: str | None = None,
            nombre: str | None = None) -> str:
    """El pais de la empresa o la zona donde invierte el fondo; 'Other' si no se sabe."""
    isin = (isin or '').strip().upper()
    if isin.startswith('ISIN:'):
        isin = isin[5:]
    if not _ISIN.match(isin):
        isin = ''                                   # 'broker:...' no dice nada
    claves = list(_claves(ticker)) if ticker else []

    for c in (*claves, isin):
        if c in OVERRIDES:
            return OVERRIDES[c]

    if tipo_de(ticker, isin, nombre) == FUND:
        if isin in _FONDOS_POR_ISIN:
            return _FONDOS_POR_ISIN[isin]
        for c in claves:
            if c in PAIS_POR_FONDO:
                return PAIS_POR_FONDO[c]
        for patron, pais in _REGLAS_FONDO:
            if patron.search(nombre or ''):
                return pais
        return GLOBAL

    por_isin = _POR_ISIN.get(isin[:2])
    if not claves:
        return por_isin or OTHER
    exacta, pelada = claves[0], claves[-1]
    if exacta in PAIS_POR_TICKER:
        return PAIS_POR_TICKER[exacta]
    bolsa = exacta.rpartition('.')[2] if '.' in exacta else ''
    if bolsa in ('', 'A', 'B'):
        # Sin bolsa es del mercado americano (la .B de BRK.B es la clase).
        if any(c in SECTOR_POR_TICKER for c in claves):
            return US
    elif exacta not in SECTOR_POR_TICKER and pelada in SECTOR_POR_TICKER:
        # Una americana comprada en otra bolsa (NVDA.DE), salvo que el ISIN diga que
        # el ticker pelado es OTRA empresa. IE, NL y CH no lo dicen: son sedes fiscales.
        if por_isin is None or isin[:2] in ('US', 'IE', 'NL', 'CH'):
            return PAIS_POR_TICKER.get(pelada, US)
    return por_isin or _POR_BOLSA.get(bolsa, OTHER)


def sin_pais(posiciones) -> list[str]:
    """Los tickers que han caido en 'Other': los que hay que anadir aqui."""
    return [p['ticker'] for p in posiciones
            if p.get('ticker') not in (None, 'Cash')
            and pais_de(p.get('ticker'), p.get('instrument_id'), p.get('description')) == OTHER]
