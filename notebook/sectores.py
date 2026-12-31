"""El sector de cada instrumento: la primera capa del treemap de Finviz.

Un diccionario grande y estatico, a mano. La alternativa —preguntarselo a Yahoo
o a SnapTrade en cada run— deja el sector a merced de una red que ya ha fallado
(`yf_get_history`) y de nombres que ya llegaron rotos (`"23"` por Novo Nordisk).
Un sector cambia una vez cada años; un diccionario versionado en Git se revisa,
se prueba y no falla un martes.

Los once sectores son los de Finviz, que son los de Morningstar y los de Yahoo
(`assetProfile.sector`), no los de GICS. Se nota en tres sitios: Amazon es
Consumer Cyclical (en GICS, Consumer Discretionary), Visa y Mastercard son
Financial, y Alphabet y Meta son Communication Services. Solo la PRIMERA capa:
"Semiconductors" o "Software - Application" no se guardan.

Fuera de las acciones hay cuatro cubos que el treemap no tiene:

    Diversified    fondos e ETF que reparten entre sectores (MSCI World, S&P 500,
                   Nasdaq 100). Un indice amplio no es de ningun sector.
    Commodities    oro fisico y materias primas. Las MINERAS de oro (GDX) si son
                   Basic Materials: son empresas, y el treemap las pone ahi.
    Fixed Income   renta fija y monetarios.
    Other          lo que no esta aqui. La celda 17 los imprime para que se anadan.

Un ETF SECTORIAL (XLK, SMH) lleva el sector que replica.

Y una segunda pregunta, aparte del sector: `tipo_de()` dice si es un fondo (o
ETF) o una accion. El sector de un ETF sectorial es el que replica; el tipo, 'fund'.

El motor no lee esto: es una etiqueta para pintar, no una formula.
"""

from __future__ import annotations

import re

DIVERSIFIED = 'Diversified'
COMMODITIES = 'Commodities'
FIXED_INCOME = 'Fixed Income'
OTHER = 'Other'

FUND = 'fund'
STOCK = 'stock'

SECTORES_ACCION = (
    'Technology', 'Financial', 'Healthcare', 'Industrials', 'Consumer Cyclical',
    'Consumer Defensive', 'Communication Services', 'Energy', 'Utilities',
    'Real Estate', 'Basic Materials',
)

# ---------------------------------------------------------------------------
# Acciones. Una lista por sector, separada por espacios: legible, y un ticker
# repetido en dos sectores lo caza la prueba, no el ojo.
# Los tickers de otra bolsa llevan su sufijo de Yahoo (SAN.MC): el ticker pelado
# es del mercado americano y a veces es OTRA empresa (SAN es Santander en NYSE y
# Sanofi en Paris).
# ---------------------------------------------------------------------------

_POR_SECTOR: dict[str, str] = {

    'Technology': """
        AAPL MSFT NVDA AVGO ORCL CRM ADBE AMD CSCO ACN IBM INTU NOW TXN QCOM AMAT MU
        ADI LRCX KLAC PANW SNPS CDNS CRWD ANET APH MSI ROP FTNT ADSK WDAY NXPI MCHP ON
        TEL GLW HPQ HPE DELL NTAP STX WDC SMCI PLTR FICO CDW TER MPWR SWKS QRVO FSLR
        ENPH TYL PTC GDDY AKAM FFIV EPAM IT GEN TRMB ZBRA KEYS TDY VRSN CTSH INTC ADP
        UBER ARM TSM ASML SAP SHOP NET DDOG SNOW MDB ZS TEAM OKTA TWLO DOCU HUBS XYZ
        TOST PATH GTLB ESTC CFLT DT MNDY WIX NICE CHKP CYBR ZM DBX BOX BILL PCTY PAYC
        ASAN NTNX PSTG MANH PEGA CIEN LITE COHR SNDK MRVL ALAB CRDO ONTO ENTG MKSI
        LSCC SLAB RMBS AMKR SITM WOLF VRT OLED BR FIS FI FISV JKHY SSNC NBIS IONQ
        RGTI QBTS SOUN BBAI AI QLYS TENB RPD VRNS CVLT DOCN FSLY SEDG
        ASML.AS ADYEN.AS ASM.AS BESI.AS IFX.DE SAP.DE CAP.PA DSY.PA STMPA.PA STM.PA
        AMS.MC IDR.MC NOKIA.HE LOGN.SW
        1810.HK 6861.T 8035.T 6857.T 2330.TW 005930.KS 000660.KS
    """,

    'Financial': """
        BRK.B BRK.A JPM BAC WFC C GS MS SCHW BLK BX KKR APO ARES AXP V MA PYPL COF DFS
        SYF AIG MET PRU ALL TRV PGR CB AFL HIG CINF L MMC AON AJG WTW BRO ACGL EG ERIE
        GL AIZ UNM PFG CBOE CME ICE NDAQ MSCI SPGI MCO FDS MKTX TROW BEN IVZ STT BK
        NTRS USB PNC TFC FITB RF HBAN KEY CFG MTB ZION CMA WRB RJF AMP COIN HOOD SOFI
        AFRM UPST LC ALLY FHN WAL EWBC SNV VLY PNFP ONB WBS BOKF FNB CFR IBKR LPLA
        HLI PIPR EVR MORN JEF LAZ OWL TPG CG BAM BN BNS RY TD BMO CM FOUR WU LMND
        CRBG GNW RGA KNSL RLI THG AFG MKL FNF FAF ORI RNR AGNC NLY ARCC MAIN OBDC FSK
        HSBC BCS LYG DB UBS SAN BBVA ING NWG MUFG SMFG IBN HDB
        SAN.MC BBVA.MC CABK.MC SAB.MC BKT.MC UNI.MC MAP.MC
        BNP.PA GLE.PA ACA.PA CS.PA
        ALV.DE MUV2.DE DBK.DE CBK.DE DB1.DE HNR1.DE
        INGA.AS ABN.AS NN.AS
        UCG.MI ISP.MI G.MI BMPS.MI BAMI.MI
        UBSG.SW ZURN.SW SREN.SW
        HSBA.L BARC.L LLOY.L NWG.L STAN.L PRU.L LGEN.L LSEG.L AV.L
        DANSKE.CO DNB.OL SEB-A.ST SHB-A.ST SWED-A.ST NDA-SE.ST
        8306.T 8316.T 8411.T 0005.HK 0939.HK 1398.HK 3988.HK 1299.HK 2318.HK
    """,

    'Healthcare': """
        LLY JNJ ABBV MRK PFE AMGN GILD BMY UNH CVS CI ELV HUM CNC MOH TMO DHR ABT ISRG
        SYK BSX MDT EW ZBH BDX BAX REGN VRTX BIIB MRNA HCA LH DGX IQV A WAT MTD ILMN
        IDXX DXCM PODD ALGN RMD HOLX COO STE WST TECH CRL RVTY MCK COR CAH ZTS INCY
        HSIC UHS DVA SOLV GEHC VTRS XRAY TFX BIO HIMS TDOC VEEV PHG NVO AZN GSK SNY
        NVS BNTX ARGX GMAB ALNY BMRN EXEL NBIX UTHR SRPT JAZZ CRSP BEAM NTLA RXRX TEM
        NOVO-B.CO NOVC.XGAT NOVC.DE NOVC.F ZEAL.CO GN.CO COLO-B.CO DEMANT.CO LUN.CO
        ROG.SW NOVN.SW LONN.SW SOON.SW ALC.SW
        SAN.PA EL.PA
        BAYN.DE MRK.DE FRE.DE FME.DE SHL.DE QIA.DE
        AZN.L GSK.L HLN.L SN.L
        GRF.MC ALM.MC ROVI.MC PHM.MC
        UCB.BR 4502.T 4519.T 4568.T 4523.T 4507.T 4503.T
    """,

    'Industrials': """
        GE RTX BA LMT NOC GD LHX TDG HWM TXT HII LDOS CAT DE PCAR CMI PH ETN EMR ROK
        ITW DOV AME XYL IR OTIS CARR JCI TT LII ALLE MAS FAST GWW URI PWR HON MMM UNP
        CSX NSC UPS FDX ODFL JBHT CHRW EXPD LUV DAL UAL AAL ALK WM RSG CTAS CPRT VRSK
        EFX PAYX GNRC SWK SNA PNR IEX NDSN FTV AOS ROL WAB AXON VLTO BLDR HUBB GEV J
        ACM FIX EME STRL MTZ PRIM DY KBR BWXT CW HEI TRN AER GATX XPO SAIA KNX WERN
        LSTR TTEK CSL OC ITT FLS RRX OSK AGCO JOBY ACHR RKLB ASTS KTOS AVAV BAH SAIC
        CACI LYFT GFL WCN CLH ADT ASGN RHI ABM BE PLUG FCEL BLDP
        AIR.PA SAF.PA HO.PA DG.PA SGO.PA SU.PA LR.PA AM.PA EN.PA
        SIE.DE RHM.DE MTX.DE DHL.DE LHA.DE
        VOLV-B.ST ATCO-A.ST ATCO-B.ST SAND.ST SKF-B.ST ALFA.ST EPI-A.ST ASSA-B.ST
        SAAB-B.ST NIBE-B.ST
        MAERSK-B.CO DSV.CO VWS.CO
        ABBN.SW
        RR.L BA.L SMIN.L WEIR.L IMI.L EXPN.L BNZL.L
        FER.MC ACS.MC AENA.MC ANA.MC OHLA.MC SCYR.MC FDR.MC IAG.MC CAF.MC LOG.MC
        PRY.MI LDO.MI 7011.T 6501.T 6301.T 9020.T 9022.T 8058.T 8031.T 8001.T
    """,

    'Consumer Cyclical': """
        AMZN TSLA HD LOW MCD NKE SBUX BKNG ABNB TJX ROST ORLY AZO LULU CMG YUM MAR HLT
        RCL CCL NCLH F GM EBAY ETSY DRI LVS WYNN MGM DPZ ULTA BBY TSCO POOL GPC LEN DHI
        PHM NVR EXPE HAS DECK TPR RL APTV BWA LKQ KMX GRMN MHK WSM CZR LEA DASH
        BABA JD PDD MELI SE CPNG GRAB LI XPEV NIO RIVN LCID STLA TM HMC RACE VFC PVH UAA
        CROX ONON BIRK SKX HBI GIL LEVI GPS ANF AEO URBN M KSS BURL FIVE W CHWY CVNA
        DKS TOL KBH MTH TPH SHAK WING TXRH EAT BROS CAVA WEN QSR PZZA PLNT PTON H
        IP PKG BALL AVY SW AMCR BERY
        ITX.MC CIE.MC MEL.MC
        MC.PA RMS.PA KER.PA RNO.PA ML.PA
        VOW3.DE BMW.DE MBG.DE PAH3.DE ADS.DE PUM.DE ZAL.DE CON.DE P911.DE
        H-B.ST HM-B.ST ELUX-B.ST
        CFR.SW UHR.SW
        RACE.MI MONC.MI
        NXT.L JD.L IHG.L BKG.L
        6758.T 7203.T 7267.T 7201.T 9983.T 7974.T 9843.T
        9988.HK 3690.HK 1211.HK 2015.HK 9866.HK 9868.HK 0175.HK 2020.HK
    """,

    'Consumer Defensive': """
        WMT COST PG KO PEP PM MO MDLZ CL KMB GIS K KHC HSY CPB CAG SJM HRL TSN MKC KDP
        MNST STZ TAP BF.B BF.A KR SYY ADM TGT DG DLTR BJ EL KVUE CLX CHD LW WBA BG
        CASY SFM CELH COKE FMX BUD DEO BTI UL CCEP POST INGR PPC COTY ELF
        NESN.SW
        DANO.PA BN.PA RI.PA OR.PA CA.PA
        VIS.MC DIA.MC
        HEN3.DE BEI.DE
        ABI.BR HEIA.AS UNA.AS AD.AS
        ULVR.L DGE.L BATS.L IMB.L RKT.L TSCO.L SBRY.L
        CARL-B.CO
        2914.T 2502.T 2503.T 2802.T 4452.T 3382.T
    """,

    'Communication Services': """
        GOOGL GOOG META NFLX DIS CMCSA T VZ TMUS CHTR WBD PARA PSKY FOXA FOX NWSA NWS
        OMC IPG LYV EA TTWO MTCH APP RBLX SNAP PINS SPOT ROKU TKO LUMN LBRDK LBRDA
        SIRI FWONK FWONA SATS YELP IAC CNK AMC WMG NXST TGNA NYT RDDT BMBL TTD
        BIDU NTES TME BILI BCE TU RCI AMX VOD TEF ORAN
        TEF.MC CLNX.MC MFE.MC
        ORA.PA VIV.PA PUB.PA UMG.AS UBI.PA
        DTE.DE UTDI.DE
        KPN.AS VOD.L BT-A.L ITV.L WPP.L REL.L
        TEL2-B.ST TELIA.ST
        9432.T 9433.T 9434.T 9984.T
        0700.HK 0941.HK 0728.HK 0762.HK 1024.HK
    """,

    'Energy': """
        XOM CVX COP EOG SLB OXY PSX MPC VLO HES FANG DVN CTRA APA HAL BKR KMI WMB OKE
        TRGP LNG EQT MRO TPL EXE CHRD MTDR PR OVV SM MGY CRC NOG CHK RRC AR CNX
        KOS PTEN HP NBR RIG VAL NE DO TDW WHD LBRT NOV FTI TS WFRD XPRO
        DINO PBF DK CVI MPLX ET EPD PAA PAGP WES DTM AM HESM
        CCJ UEC UUUU NXE DNN LEU SMR OKLO
        SHEL BP TTE E EQNR PBR YPF ECA CNQ SU CVE IMO ENB TRP
        ARCH BTU CEIX HCC AMR CNR METC ARLP NRP
        REP.MC TRE.MC
        TTE.PA
        ENI.MI SRG.MI
        SHEL.L BP.L HBR.L TLW.L
        EQNR.OL AKRBP.OL VAR.OL DNO.OL SUBC.OL TGS.OL
        OMV.VI NESTE.HE
        0857.HK 0386.HK 0883.HK 5020.T 5019.T 1605.T
    """,

    'Utilities': """
        NEE SO DUK D AEP EXC SRE XEL PEG ED EIX WEC AWK DTE ETR PPL FE AEE CMS CNP ATO
        NI LNT EVRG PNW NRG VST CEG AES OGE IDA POR NWE BKH AVA MGEE OTTR ALE
        PNM HE NJR SWX SR NWN OGS CPK AWR SJW MSEX YORW CWT AQN BEP CWEN NEP
        ES.MC IBE.MC ELE.MC ENG.MC NTGY.MC REE.MC RED.MC SLR.MC ANE.MC
        EDP.LS EDPR.LS REN.LS EDF.PA ENGI.PA VIE.PA ORSTED.CO
        ENEL.MI A2A.MI HER.MI IRE.MI TRN.MI SNAM.MI ERG.MI
        RWE.DE EOAN.DE EBK.DE UN01.DE ENR.DE
        NG.L SSE.L SVT.L UU.L CNA.L DRX.L PNN.L
        FORTUM.HE VER.VI 0002.HK 0003.HK 0006.HK 0836.HK 2688.HK 9519.T 9501.T 9503.T
    """,

    'Real Estate': """
        PLD AMT EQIX CCI PSA O WELL SPG DLR VICI AVB EQR EXR IRM SBAC WY VTR ARE MAA
        INVH ESS UDR CPT KIM REG FRT HST BXP CBRE CSGP DOC NNN ADC STAG EGP FR COLD
        REXR TRNO LXP PECO BRX KRG SITC AKR IVT UE CUZ HIW KRC SLG VNO PDM DEI JBGS
        ELME IRT NXRT AIV UMH SUI ELS AMH NSA CUBE LAMR OUT EPR GLPI RHP PK APLE
        SHO RLJ DRH XHR PEB INN OHI SBRA NHI CTRE LTC MPW DHC JLL CWK NMRK EXPI RDFN
        COMP OPEN Z ZG RMAX RYN PCH LAND FPI GOOD GNL SAFE ALEX CTO BNL GTY OLP WPC
        EPRT FCPT
        COL.MC LAR.MC MRL.MC
        URW.PA KLE.PA COV.PA ICAD.PA GFC.PA
        VNA.DE LEG.DE TEG.DE AT1.DE AOX.DE
        LAND.L BLND.L SGRO.L DLN.L UTG.L PHP.L LMP.L BBOX.L SHB.L GPE.L SAFE.L
        WDP.BR COFB.BR AED.BR NSI.AS VASTN.AS WHA.AS
        1109.HK 0016.HK 1997.HK 1113.HK 0012.HK 0101.HK 0688.HK 8801.T 8802.T 8830.T
    """,

    'Basic Materials': """
        LIN SHW APD ECL DD DOW NEM FCX CTVA NUE STLD MLM VMC PPG IFF ALB LYB CF MOS
        EMN CE GOLD AEM WPM RIO BHP SCCO FNV KGC AU HMY GFI AGI BTG EGO OR IAG NGD
        SSRM CDE HL AG PAAS FSM MAG EXK SVM SILV ORLA OGC DRD SBSW AA CENX KALU ATI
        CRS CMC RS TX SCHN WOR MTUS X CLF MT VALE SID PKX GGB MP LAC SQM PLL TMC
        RPM AXTA HUN OLN TROX CC KRO WLK AVNT SXT NEU ESI FUL ASH MTX KWR IOSP HWKN
        BCPC AMRC IPI ICL SMG FMC NTR
        ACX.MC MTS.MC ZEL.MC
        AI.PA ERA.PA SOLB.BR UMI.BR MT.AS AKZA.AS OCI.AS
        BAS.DE SY1.DE WCH.DE LXS.DE SDF.DE HEI.DE EVK.DE KCO.DE
        GIVN.SW SIKA.SW HOLN.SW CLN.SW EMSN.SW
        RIO.L AAL.L GLEN.L ANTO.L FRES.L MNDI.L SMDS.L CRDA.L JMAT.L
        BOL.ST SSAB-A.ST HOLM-B.ST
        YAR.OL NHY.OL ELK.OL KNEBV.HE UPM.HE STERV.HE
        VOE.VI BHP.AX FMG.AX RIO.AX NST.AX EVN.AX
        5401.T 5411.T 5713.T 4005.T 4063.T 3407.T 1208.HK 0914.HK 2899.HK 3993.HK
    """,
}

# ---------------------------------------------------------------------------
# Fondos y ETF. Por ticker y por ISIN: un fondo de MyInvestor no tiene ticker de
# bolsa y solo se reconoce por su ISIN (`instrument_id` = 'isin:ES01...').
# ---------------------------------------------------------------------------

_FONDOS_POR_TICKER: dict[str, str] = {}

for _sector, _tickers in {
    DIVERSIFIED: """
        EUNL IWDA SWDA SSAC VWCE VWRL VWRA VT ACWI SPY IVV VOO VTI SXR8 CSPX VUAA VUSA
        XDWD VEUR IEUR IEMM EIMI VFEM VWO EEM EWJ QQQ QQQM CNDX EQQQ IWM IJR IJH MDY
        DIA VEA VXUS IXUS EFA IEFA SCHB SCHX SCHA SCHF SCHG SCHD VIG VYM VUG VTV VB
        VO MTUM QUAL USMV IWF IWD RSP SPLG JEPI JEPQ QYLD ARKK ARKW ARKQ
        MYNQ100 MYSP500 MYWORLD
        CW8.PA EWLD.PA PANX.PA PE500.PA PSP5.PA PAEEM.PA
        MWRD.L SWRD.L VWRL.L VUSA.L CSP1.L ISF.L
        EXS1.DE VWCE.DE EUNL.DE SXR8.DE XDWD.DE
    """,
    COMMODITIES: """
        GLD IAU GLDM SGOL PHYS PHAU SGLD IGLN SGLN SLV SIVR PSLV PHAG SSLN
        PPLT PALL CPER DBC GSG PDBC USO BNO UNG DBA DBB WEAT CORN SOYB
        4GLD EGLN XGDU
    """,
    FIXED_INCOME: """
        AGG BND BNDX BIV BSV BLV VGSH VGIT VGLT VCSH VCIT VCLT IEF IEI SHY TLT TLH SHV
        BIL SGOV GOVT MBB LQD HYG JNK EMB MUB TIP VTIP SCHZ SCHO SCHR IGSB IGIB IGLB
        IUSB IEAC IEGA VAGP VAGF AGGG
    """,
    'Technology': """
        XLK VGT FTEC IYW IGV SOXX SMH SOXQ CIBR HACK BUG SKYY CLOU WCLD FDN XSD PSI
        ROBO BOTZ AIQ CHAT QTUM WTAI.L RBOT.L QDVE.DE IUIT.L
    """,
    'Financial': """
        XLF VFH KBE KRE IYF IAI IAT KBWB FINX IPAY EXV1.DE IUFS.L
    """,
    'Healthcare': """
        XLV VHT IYH IBB XBI IHI IHF XHE XPH FHLC PJP HEAL.L HEAL SXLV.DE IUHC.L
    """,
    'Industrials': """
        XLI VIS IYJ ITA PPA XAR SHLD JETS PAVE IYT XTN ROKT UFO
    """,
    'Consumer Cyclical': """
        XLY VCR IYC XRT XHB ITB IBUY ONLN BETZ BJK CARZ PEJ FDIS
    """,
    'Consumer Defensive': """
        XLP VDC IYK PBJ FSTA
    """,
    'Communication Services': """
        XLC VOX IYZ FCOM XTL SOCL
    """,
    'Energy': """
        XLE VDE IYE XOP OIH AMLP FENY ICLN QCLN URA URNM NLR INRG.L ICLN.L IQQH.DE
    """,
    'Utilities': """
        XLU VPU IDU FUTY JXI
    """,
    'Real Estate': """
        XLRE VNQ VNQI IYR SCHH RWR USRT REM REZ MORT IPRP.L IWDP.L EPRA.PA TRET.L
    """,
    'Basic Materials': """
        XLB VAW IYM XME PICK SLX GDX GDXJ RING SIL SILJ COPX REMX LIT BATT
        GDX.MI GDX.PA GDX.L GDXJ.MI GDXJ.L G2X.DE RING.L SGDJ.L VVMX.DE URNU.L
    """,
}.items():
    for _t in _tickers.split():
        _FONDOS_POR_TICKER[_t] = _sector

_FONDOS_POR_ISIN: dict[str, str] = {
    # MyInvestor
    'ES0165265002': DIVERSIFIED,   # MyInvestor Nasdaq 100 (MYNQ100)
    # iShares / Vanguard / Amundi UCITS
    'IE00B4L5Y983': DIVERSIFIED,   # iShares Core MSCI World (IWDA, EUNL)
    'IE00BK5BQT80': DIVERSIFIED,   # Vanguard FTSE All-World Acc (VWCE)
    'IE00B3RBWM25': DIVERSIFIED,   # Vanguard FTSE All-World Dist (VWRL)
    'IE00B5BMR087': DIVERSIFIED,   # iShares Core S&P 500 Acc (CSPX, SXR8)
    'IE00B3XXRP09': DIVERSIFIED,   # Vanguard S&P 500 Dist (VUSA)
    'IE00BFMXXD54': DIVERSIFIED,   # Vanguard S&P 500 Acc (VUAA)
    'IE00B53SZB19': DIVERSIFIED,   # iShares Nasdaq 100 (CNDX)
    'IE00B0M62Q58': DIVERSIFIED,   # iShares MSCI World Dist
    'IE00BKM4GZ66': DIVERSIFIED,   # iShares Core MSCI EM IMI (EIMI)
    'LU1681043599': DIVERSIFIED,   # Amundi MSCI World
    'LU1681048804': DIVERSIFIED,   # Amundi S&P 500
    'LU0392494562': DIVERSIFIED,   # Xtrackers MSCI World
    'IE00BQQP9F84': 'Basic Materials',  # VanEck Gold Miners UCITS (GDX.MI)
    'US92189F1066': 'Basic Materials',  # VanEck Gold Miners (GDX)
    'US78462F1030': DIVERSIFIED,   # SPY
    'US46090E1038': DIVERSIFIED,   # QQQ
    'US9229083632': DIVERSIFIED,   # VOO
    'US9229087690': DIVERSIFIED,   # VTI
    'US78463V1070': COMMODITIES,   # GLD
    'IE00B4ND3602': COMMODITIES,   # iShares Physical Gold (SGLN)
    'IE00B579F325': COMMODITIES,   # Invesco Physical Gold (SGLD)
    'IE00B3YLTY66': DIVERSIFIED,   # SPDR MSCI ACWI IMI
    'IE00B3F81R35': FIXED_INCOME,  # iShares Core Euro Corporate Bond
    'IE00B3DKXQ41': FIXED_INCOME,  # iShares Core Euro Aggregate (VAGE-like)
    'IE00BZ163K21': FIXED_INCOME,  # Vanguard Global Aggregate Bond (VAGP)
}

# ---------------------------------------------------------------------------
# Por nombre: ultimo recurso para un FONDO que no esta arriba (los de gestora no
# tienen ticker). Las reglas van de lo especifico a lo general y solo se miran si
# el nombre parece de fondo: un "Gold Fields" no es oro fisico.
# ---------------------------------------------------------------------------

_PARECE_FONDO = re.compile(
    r'\b(etf|etc|fund|fondo|fi|index|indice|ucits|msci|ftse|s&p ?500|nasdaq ?100|'
    r'stoxx|acc|dist|gestion|gestión|cartera|renta|ishares|vanguard|amundi|xtrackers|'
    r'spdr|invesco|lyxor|myinvestor|indexa|vaneck|wisdomtree)\b', re.I)

_REGLAS_NOMBRE: tuple[tuple[re.Pattern, str], ...] = tuple(
    (re.compile(p, re.I), s) for p, s in (
        (r'bond|bono|renta fija|fixed income|treasury|aggregate|credit|monetario|money market|deposit', FIXED_INCOME),
        (r'physical gold|gold bullion|physical silver|oro f[ií]sico|\bgold\b.*(etc|physical)|commodit|materias primas', COMMODITIES),
        (r'gold miners|mining|minera|metals', 'Basic Materials'),
        (r'semiconductor|technology|tecnolog|software|cyber|artificial intelligence|\bia\b|cloud|robotics', 'Technology'),
        (r'health|salud|biotech|pharma|medical', 'Healthcare'),
        (r'financ|bank|banca', 'Financial'),
        (r'real estate|reit|inmobil', 'Real Estate'),
        (r'energy|energ[ií]a|oil|petr[oó]leo|clean|renewable|uranium|uranio', 'Energy'),
        (r'utilit', 'Utilities'),
        (r'defen[cs]e|aerospace|infrastructure|industrial', 'Industrials'),
        (r'consumer staples|consumo b[aá]sico', 'Consumer Defensive'),
        (r'consumer discretionary|consumo discrecional|luxury|lujo', 'Consumer Cyclical'),
        (r'telecom|communication|media', 'Communication Services'),
        (r'nasdaq|s&p|msci|ftse|stoxx|world|global|emerg|europe|usa|us equity|all.?world|index|[ií]ndice',
         DIVERSIFIED),
    ))


def _construir() -> dict[str, str]:
    """ticker -> sector, y falla si un ticker esta en dos sectores."""
    out: dict[str, str] = {}
    for sector, bloque in _POR_SECTOR.items():
        for t in bloque.split():
            if t in out and out[t] != sector:
                raise ValueError(f'{t} esta en {out[t]} y en {sector}')
            out[t] = sector
    return out


SECTOR_POR_TICKER: dict[str, str] = _construir()

# Lo que decidio el usuario y pesa mas que cualquier lista: un instrumento que el
# treemap pondria en un sitio y a el le interesa en otro. Vacio a proposito;
# se rellena con 'TICKER': 'Sector'.
OVERRIDES: dict[str, str] = {}

# Sufijos de bolsa de Yahoo y de SnapTrade/DEGIRO (`.XGAT`, `.MC`, `.DE`). Una
# CLASE de accion (`.B`, `.A`) no es un sufijo de bolsa y no se quita nunca.
_SUFIJO_BOLSA = re.compile(r'\.(?:[A-Z]{2,5}|[A-Z]{1,2}\d?)$')


def _claves(ticker: str):
    """Las formas en que puede llamarse el mismo ticker, de la mas a la menos exacta."""
    t = ticker.strip().upper()
    yield t
    if '-' in t:
        yield t.replace('-', '.')       # BRK-B (Yahoo) -> BRK.B
    if '/' in t:
        yield t.replace('/', '.')       # BRK/B -> BRK.B
    # Quitar la bolsa SOLO al final y solo si queda algo: AMZN.DE -> AMZN.
    # Se hace despues del intento exacto porque `SAN.MC` ya esta en la lista
    # con su sufijo y pelado seria Santander-ADR/Sanofi.
    m = _SUFIJO_BOLSA.search(t)
    if m and len(t) > len(m.group(0)):
        yield t[:m.start()]


def sector_de(ticker: str | None, isin: str | None = None,
              nombre: str | None = None) -> str:
    """El sector de la primera capa, o 'Other' si no se sabe.

    Orden: lo que decidio el usuario, el ISIN (un fondo no tiene ticker de
    bolsa), el ticker de una accion, el ticker de un ETF y por ultimo el nombre.
    El nombre solo se mira si parece un fondo.
    """
    isin = (isin or '').strip().upper()
    if isin.startswith('ISIN:'):
        isin = isin[5:]
    claves = list(_claves(ticker)) if ticker else []

    for c in claves:
        if c in OVERRIDES:
            return OVERRIDES[c]
    if isin in OVERRIDES:
        return OVERRIDES[isin]
    if isin in _FONDOS_POR_ISIN:
        return _FONDOS_POR_ISIN[isin]
    for c in claves:
        if c in SECTOR_POR_TICKER:
            return SECTOR_POR_TICKER[c]
    for c in claves:
        if c in _FONDOS_POR_TICKER:
            return _FONDOS_POR_TICKER[c]
    if nombre and _PARECE_FONDO.search(nombre):
        for patron, sector in _REGLAS_NOMBRE:
            if patron.search(nombre):
                return sector
    return OTHER


def tipo_de(ticker: str | None, isin: str | None = None,
            nombre: str | None = None) -> str:
    """'fund' (fondo o ETF) o 'stock' (accion). Lo que no se reconoce es 'stock'.

    Es una dimension APARTE del sector: un ETF sectorial (XLK) es 'fund' y su
    sector es Technology; GDX es 'fund' y su sector, Basic Materials. Mezclarlo
    en el sector es lo que metia un fondo MSCI World entre las acciones.
    Mismo orden que `sector_de`: ISIN, ticker de accion, ticker de ETF, nombre.
    """
    isin = (isin or '').strip().upper()
    if isin.startswith('ISIN:'):
        isin = isin[5:]
    if isin in _FONDOS_POR_ISIN:
        return FUND
    claves = list(_claves(ticker)) if ticker else []
    if any(c in SECTOR_POR_TICKER for c in claves):
        return STOCK
    if any(c in _FONDOS_POR_TICKER for c in claves):
        return FUND
    if nombre and _PARECE_FONDO.search(nombre):
        return FUND
    return STOCK


def sin_clasificar(posiciones) -> list[str]:
    """Los tickers que han caido en 'Other': los que hay que anadir aqui."""
    return [p['ticker'] for p in posiciones
            if sector_de(p.get('ticker'), p.get('instrument_id'),
                         p.get('description')) == OTHER
            and p.get('ticker') not in (None, 'Cash')]
