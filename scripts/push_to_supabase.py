# -*- coding: utf-8 -*-
"""
Lee portfolio_data.json (generado por analytics.ipynb) y lo sincroniza con Supabase.

No contiene ninguna logica de calculo financiero -- es un adaptador puro
JSON -> Supabase. Toda la logica de negocio (P&L, TWR, FX historico, etc.)
vive y se valida exclusivamente en analytics.ipynb.

Uso:
    python push_to_supabase.py

Variables de entorno requeridas (leidas de alpha-tracker/.env.local):
    NEXT_PUBLIC_SUPABASE_URL
    SUPABASE_SERVICE_ROLE_KEY
    SYNC_USER_ID           -- uuid del usuario en auth.users al que pertenecen los datos
"""
import json
import os
import sys
from datetime import date, timedelta
from pathlib import Path

from postgrest.exceptions import APIError
from supabase import create_client

from incremental import Tareas, guardar_huellas, leer_huellas, pasado_cambiado

HERE = Path(__file__).resolve().parent
ENV_LOCAL = HERE.parent / ".env.local"
# JSON path: env var wins (CI writes to the runner cwd); else the local default.
JSON_PATH = Path(
    os.environ.get("PORTFOLIO_JSON_PATH")
    or (HERE.parent / "data" / "portfolio_data.json")
)
# Where the run came from — CI sets SYNC_SOURCE=cron.
SYNC_SOURCE = os.environ.get("SYNC_SOURCE", "manual")

# incremental (por defecto): de las series temporales sólo se escribe la cola
# reciente. El notebook las sigue calculando enteras, pero reenviar los ~8.500
# puntos historicos en cada sync son 18 round-trips a Supabase para cambiar el
# ultimo dia. 'full' reescribe todo -- necesario tras cambiar una formula del
# notebook o si se corrige un dato antiguo (DEGIRO liquida a T+1 y el FX se
# ajusta, pero nunca mas alla de unos pocos dias).
SYNC_MODE = os.environ.get("SYNC_MODE", "incremental").strip().lower()
# 30 dias cubre de sobra el T+1 de DEGIRO y cualquier reajuste de FX.
INCREMENTAL_TAIL_DAYS = int(os.environ.get("INCREMENTAL_TAIL_DAYS", "30"))
# Dias anteriores a la cola que se comparan con lo guardado antes de fiarse de el.
COSTURA_DIAS = 10
# Donde se recuerda que se escribio la ultima vez (scripts/incremental.py). Sin
# esta variable se escribe todo, como siempre.
ESTADO_DIR = os.environ.get("ESTADO_DIR")
HUELLAS = Path(ESTADO_DIR) / "huellas.json" if ESTADO_DIR else None


def load_env(path: Path) -> dict:
    """Load KEY=VALUE lines from a .env file. Returns {} if it doesn't exist
    (in CI there is no .env.local — config comes from real env vars)."""
    env = {}
    if not path.exists():
        return env
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip()
    return env


def main():
    env = load_env(ENV_LOCAL)
    url = env.get("NEXT_PUBLIC_SUPABASE_URL") or os.environ.get("NEXT_PUBLIC_SUPABASE_URL")
    key = env.get("SUPABASE_SERVICE_ROLE_KEY") or os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    user_id = env.get("SYNC_USER_ID") or os.environ.get("SYNC_USER_ID")

    if not url or not key:
        sys.exit("Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY en .env.local")
    if not user_id:
        sys.exit("Falta SYNC_USER_ID en .env.local (uuid del usuario en auth.users)")

    sb = create_client(url, key)
    print(f"Modo: {SYNC_MODE} (tail={INCREMENTAL_TAIL_DAYS}d) | origen: {SYNC_SOURCE}")

    # Antes de apuntar este run: ¿lo que hay en la base de datos es lo que dejo el
    # ultimo sync del que tenemos huellas?
    previo = (sb.table("sync_runs").select("id,status").eq("user_id", user_id)
              .order("id", desc=True).limit(1).execute().data)
    huellas = {} if SYNC_MODE == "full" else leer_huellas(HUELLAS, previo[0] if previo else None)
    print("  huellas del ultimo sync: " + ("si, solo se escribe lo que cambia" if huellas
                                           else "no, se escribe todo"))

    run = sb.table("sync_runs").insert({
        "user_id": user_id,
        "status": "running",
        "source": SYNC_SOURCE,
    }).execute().data[0]
    run_id = run["id"]

    try:
        with open(JSON_PATH, encoding="utf-8") as f:
            data = json.load(f)

        tareas = Tareas(lambda: create_client(url, key), user_id, huellas)
        n = sync_all(tareas, user_id, data, sb)

        sb.table("sync_runs").update({
            "status": "success",
            "finished_at": "now()",
        }).eq("id", run_id).execute()
        guardar_huellas(HUELLAS, run_id, tareas.huellas)

        print("\nOK -- sync completo:")
        for table, count in n.items():
            print(f"  {table:<24} {count} filas")

    except Exception as e:
        sb.table("sync_runs").update({
            "status": "error",
            "error_message": str(e)[:2000],
            "finished_at": "now()",
        }).eq("id", run_id).execute()
        raise


# La vista agregada es una cuenta mas. Se descarto la alternativa —tablas
# agregadas aparte— porque duplica el esquema y crea dos caminos de codigo que
# acaban divergiendo. Asi toda consulta del frontend es identica y solo cambia
# un parametro.
AGREGADA = "ALL"


def sync_all(tareas: Tareas, user_id: str, data: dict, sb) -> dict:
    """Traduce el JSON a filas y apunta una tarea por tabla; se escriben al final."""
    cuentas = data.get("accounts") or []
    combinada = data.get("combined") or {}

    # ---- accounts (snapshot: la lista de cuentas es estado, no historico) ----
    #
    # `caps` viaja tal cual desde notebook/brokers.py: que da cada broker y que
    # no. Un `null` ahi dentro significa "sin verificar", que NO es lo mismo que
    # "no lo tiene" — ninguna posicion de IBKR reparte dividendo todavia, asi
    # que nadie ha podido comprobarlo. La interfaz lo lee para poder decir "de
    # esta cuenta no tenemos dividendos" en vez de pintar un cero.
    rows = [{
        "user_id": user_id,
        "account_id": a["account_id"],
        "broker": a.get("broker"),
        "display_name": a.get("display_name"),
        "institution": a.get("institution"),
        "name": a.get("name"),
        "disabled": bool(a.get("disabled")),
        "as_of": a.get("as_of"),
        "stale_reason": a.get("stale_reason"),
        "caps": a.get("caps") or {},
        "is_aggregate": False,
        "sort_order": i + 1,
    } for i, a in enumerate(cuentas)]
    if cuentas:
        rows.insert(0, {
            "user_id": user_id,
            "account_id": AGREGADA,
            "broker": None,
            "display_name": "All accounts",
            "institution": None,
            "name": None,
            # La agregada esta caida solo si lo estan TODAS: con una viva
            # sigue habiendo datos frescos que enseñar.
            "disabled": all(a.get("disabled") for a in cuentas),
            "as_of": max((a.get("as_of") or "" for a in cuentas), default=None) or None,
            # Se listan las cuentas con problema en vez de inventar un motivo
            # unico: "DEGIRO desconectada" es accionable, "algo va mal" no.
            "stale_reason": " | ".join(
                f'{a.get("display_name")}: {a["stale_reason"]}'
                for a in cuentas if a.get("stale_reason")) or None,
            "caps": {},
            "is_aggregate": True,
            "sort_order": 0,
        })
    tareas.snapshot("accounts", rows)

    # ---- daily_series: portfolio, pnl, twr, sp500, cash_flow, benchmarks.* ----
    series_map = {
        "portfolio": data.get("portfolio_history", []),
        "pnl": data.get("pnl_history", []),
        "twr": data.get("twr_history", []),
        "sp500": data.get("sp500_history", []),
        "cash_flow": data.get("cash_flow_series", []),
    }
    for name, points in (data.get("benchmarks") or {}).items():
        series_map[name] = points

    # Dedup por (series, date): algunas series (p.ej. cash_flow, un running
    # total) tienen varios puntos el mismo dia. Como los puntos vienen en
    # orden cronologico, nos quedamos con el ultimo -> valor acumulado al
    # cierre de ese dia. Necesario porque la PK es (user_id, series, date).
    # La serie agregada es la COMBINADA, no la de la cuenta principal. Las
    # tres del notebook (portfolio_history y companeras) son de la principal y
    # se publican bajo su propio account_id, no bajo ALL.
    if combinada:
        series_map["portfolio"] = combinada.get("history", [])
        series_map["pnl"] = combinada.get("pnl_history", [])
        series_map["twr"] = combinada.get("twr_history", [])

    dedup = {}
    for series_name, points in series_map.items():
        for p in points:
            dedup[(AGREGADA, series_name, p["date"])] = p["value"]

    # Y cada cuenta, con las suyas. El benchmark (sp500, msciw...) no se
    # duplica por cuenta: es el mismo indice para todas y no tiene sentido
    # guardarlo N veces.
    for a in cuentas:
        for nombre, clave in (("portfolio", "history"),
                              ("pnl", "pnl_history"),
                              ("twr", "twr_history")):
            for p in (a.get(clave) or []):
                dedup[(a["account_id"], nombre, p["date"])] = p["value"]

    rows = [{
        "user_id": user_id,
        "account_id": account_id,
        "series": series_name,
        "date": date,
        "value": value,
    } for (account_id, series_name, date), value in dedup.items()]
    entero = SYNC_MODE == "full" or _pasado_cambiado(sb, user_id, rows)
    if not entero:
        rows = _tail_window(rows, key="date", label="daily_series")
    vigentes = {(r["account_id"], r["series"], str(r["date"])) for r in rows}
    tareas.upsert("daily_series", rows, "user_id,account_id,series,date",
                  lambda sb: _limpiar_huerfanas(
                      sb, "daily_series", user_id, vigentes,
                      ["account_id", "series", "date"], entero))

    # ---- transactions (snapshot, se reemplaza entero en cada sync) ----
    # portfolio_data.json regenera la lista COMPLETA de transacciones cada
    # corrida del notebook, así que reemplazamos la tabla entera en vez de
    # deduplicar por activity_id. Más simple y robusto: no depende de que el
    # notebook incluya un id estable (ese campo se perdía al revertir el .ipynb).
    rows = [{
        "user_id": user_id,
        # Viene etiquetada desde la capa de adaptacion. Sin esto, elegir IBKR
        # mostraria un Activity vacio habiendo 5 compras y sus comisiones.
        "account_id": t.get("account_id") or AGREGADA,
        "snaptrade_activity_id": t.get("activity_id"),
        "date": t["date"],
        "type": t["type"],
        "ticker": t.get("ticker") or None,
        "description": t.get("description"),
        "currency": t.get("currency"),
        "amount_orig": t.get("amount_orig"),
        "amount_eur": t.get("amount_eur"),
    } for t in data.get("transactions", [])]
    tareas.snapshot("transactions", rows)

    # ---- positions (snapshot, se reemplaza entero en cada sync) ----
    #
    # Una fila por (cuenta, ticker). La vista agregada lleva las posiciones
    # FUSIONADAS por instrumento: los 132 SOFI de DEGIRO y los 30 de IBKR son
    # el mismo instrumento y salen como una linea de 162. Sin la dimension de
    # cuenta, esas dos filas peleaban por la misma clave y una se comia a la
    # otra sin que nada avisara.
    def _fila_posicion(p, account_id):
        return {
            "user_id": user_id,
            "account_id": account_id,
            "ticker": p["ticker"],
            "instrument_id": p.get("instrument_id"),
            "figi": p.get("figi"),
            "kind": p.get("kind"),
            "description": p.get("description"),
            "yf_symbol": p.get("yf_symbol"),
            "sector": p.get("sector"),
            "country": p.get("country"),
            "currency": p.get("currency"),
            "units": p.get("units"),
            "price": p.get("price"),
            "avg_price": p.get("avg_price"),
            "cost_eur": p.get("cost_eur"),
            "mkt_eur": p.get("mkt_eur"),
            "pnl_eur": p.get("pnl_eur"),
            "pnl_pct": p.get("pnl_pct"),
            "weight_pct": p.get("weight_pct"),
            "spark": p.get("spark"),
        }

    if cuentas:
        _total_all = combinada.get("total_mkt_eur") or 0
        pos_rows = [
            {**_fila_posicion(p, AGREGADA),
             "weight_pct": round(p["mkt_eur"] / _total_all * 100, 2) if _total_all else 0}
            for p in (combinada.get("positions") or [])
        ]
        for a in cuentas:
            _t = a.get("total_mkt_eur") or 0
            pos_rows += [
                {**_fila_posicion(p, a["account_id"]),
                 "weight_pct": round(p["mkt_eur"] / _t * 100, 2) if _t else 0}
                for p in (a.get("positions") or [])
            ]
        tareas.snapshot("positions", pos_rows)

    # Camino antiguo: sin bloque `accounts` en el artefacto —un notebook viejo—
    # se escribe la lista principal como agregada, que es lo que habia antes.
    rows = [{
        "user_id": user_id,
        "account_id": AGREGADA,
        "ticker": p["ticker"],
        "description": p.get("description"),
        "yf_symbol": p.get("yf_symbol"),
        "sector": p.get("sector"),
        "country": p.get("country"),
        "currency": p.get("currency"),
        "units": p.get("units"),
        "price": p.get("price"),
        "avg_price": p.get("avg_price"),
        "cost_eur": p.get("cost_eur"),
        "mkt_eur": p.get("mkt_eur"),
        "pnl_eur": p.get("pnl_eur"),
        "pnl_pct": p.get("pnl_pct"),
        "weight_pct": p.get("weight_pct"),
        "spark": p.get("spark"),
    } for p in data.get("positions", [])]
    if not cuentas:
        tareas.snapshot("positions", rows)

    # ---- intraday_series (snapshot: solo las ultimas 5 sesiones) ----
    #
    # Se reemplaza entera, al reves que daily_series. Aqui no se acumula
    # historico: para eso ya esta la diaria, y guardar velas de 5 minutos de
    # tres anos serian ~120.000 filas para dibujar dos pestanas.
    #
    # Una serie por cuenta mas la agregada. Sin la dimension, elegir una cartera
    # concreta dibujaba la curva de otra: 1D mostraba -97% porque la linea
    # acababa en 14k y el KPI decia 1,2k.
    porcuenta = data.get("intraday_by_account") or []
    if porcuenta:
        rows = [{
            "user_id": user_id,
            "account_id": r.get("account_id") or AGREGADA,
            "series": r["series"],
            "ts": r["ts"],
            "value": r["value"],
        } for r in porcuenta]
    else:
        # Camino antiguo: un artefacto sin el desglose se publica como agregada.
        rows = [{
            "user_id": user_id,
            "account_id": AGREGADA,
            "series": name,
            "ts": p["ts"],
            "value": p["value"],
        } for name, points in (data.get("intraday_series") or {}).items() for p in points]
    tareas.por_dias("intraday_series", rows)

    # ---- instrument_logos (upsert, NO snapshot) ----
    #
    # A diferencia de positions, esta tabla no se reemplaza: se acumula. Un
    # logo es propiedad del instrumento y tiene que sobrevivir a que cierres
    # la posicion, o la atribucion pierde el logo de todo lo que ya vendiste.
    #
    # Y solo se escribe lo que trae logo. Si un dia el CDN da un 404
    # transitorio, el resolver devuelve None y no queremos que ese None pise
    # un logo que ya funcionaba.
    rows = [{
        "user_id": user_id,
        "ticker": g["ticker"],
        # La identidad canonica: todas las filas de un mismo instrumento salen
        # de UNA resolucion, aunque los brokers le den tickers distintos.
        "instrument_id": g.get("instrument_id"),
        "logo": g.get("logo"),
        "logo_source": g.get("logo_source"),
        "logo_domain": g.get("logo_domain"),
    } for g in data.get("instrument_logos", [])
       # En incremental solo se escriben las que TIENEN logo: un 404 transitorio
       # del CDN no debe borrar uno que ya funcionaba. En full se escriben todas,
       # porque ahi si queremos que una resolucion que ahora dice "sin logo"
       # corrija a una vieja que lo tenia por haberse saltado la verificacion.
       if g.get("logo") or SYNC_MODE == "full"]
    con_fila = {(r["ticker"],) for r in rows}
    tareas.upsert("instrument_logos", rows, "user_id,ticker",
                  lambda sb: _limpiar_huerfanas(
                      sb, "instrument_logos", user_id, con_fila, ["ticker"]))

    # ---- pnl_breakdown ----
    # Una lista por cuenta mas la agregada, que es la FUSION de las otras
    # por ticker: SOFI aporta desde las dos carteras y sale en una linea.
    # Antes solo se escribia la de la principal, y como la cabecera de la
    # tarjeta ya venia de `portfolio_summary` —combinada desde la 0008—
    # el resultado era un total que su propia lista no cuadraba.
    _bd_fuentes = ([(AGREGADA, (combinada.get("breakdown") or []))]
                   + [(a["account_id"], a.get("breakdown") or []) for a in cuentas]
                   ) if cuentas else [(AGREGADA, data.get("pnl_breakdown", []))]
    _bd_rows = []
    for _aid_bd, _bd in _bd_fuentes:
        rows = [{
            "user_id": user_id,
            "account_id": _aid_bd,
            "ticker": b["ticker"],
            "description": b.get("description"),
            "is_open": b.get("is_open", False),
            "buy_date": b.get("buy_date") or None,
            "sell_date": b.get("sell_date") or None,
            "cost_eur_invested": b.get("cost_eur_invested"),
            "mkt_eur": b.get("mkt_eur"),
            "sell_proceeds_eur": b.get("sell_proceeds_eur"),
            "unrealized_eur": b.get("unrealized_eur"),
            "unrealized_pct": b.get("unrealized_pct"),
            "realized_eur": b.get("realized_eur"),
            "dividends_eur": b.get("dividends_eur"),
            "total_pnl_eur": b.get("total_pnl_eur"),
            "position_return_pct": b.get("position_return_pct"),
            "contribution_pp": b.get("contribution_pp"),
            "weight_pct": b.get("weight_pct"),
        } for b in _bd]
        _bd_rows += rows
    rows = _bd_rows
    tareas.snapshot("pnl_breakdown", rows)

    # ---- dividends.* ----
    dividends = data.get("dividends") or {}

    rows = [{
        "user_id": user_id,
        "ticker": d["ticker"],
        "description": d.get("description"),
        "units": d.get("units"),
        "cost_eur": d.get("cost_eur"),
        "currency": d.get("currency"),
        "div_rate_local": d.get("div_rate_local"),
        "annual_income_eur": d.get("annual_income_eur"),
        "yield_on_cost_pct": d.get("yield_on_cost_pct"),
        "next_ex_date": d.get("next_ex_date") or None,
        "paid_total_eur": d.get("paid_total_eur"),
    } for d in dividends.get("positions", [])]
    tareas.snapshot("dividends_by_position", rows)

    rows = [{
        "user_id": user_id,
        "ticker": s["ticker"],
        "description": s.get("description"),
        "ex_date": s.get("ex_date") or None,
        "frequency": s.get("frequency"),
        "dps_local": s.get("dps_local"),
        "currency": s.get("currency"),
        "estimated_eur": s.get("estimated_eur"),
    } for s in dividends.get("schedule", [])]
    tareas.snapshot("dividends_schedule", rows)

    rows = [{
        "user_id": user_id,
        "year": h["year"],
        "month": h["month"],
        "total_eur": h.get("total_eur"),
        "by_ticker": h.get("by_ticker"),
    } for h in dividends.get("history", [])]
    tareas.upsert("dividends_monthly", rows, "user_id,year,month")

    # ---- tax_years (un ejercicio por fila) ----
    # Lo calcula notebook/impuestos.py. None = en este sync no cuadro: se deja lo que
    # hubiera. Y la tabla (0019) la crea el autor a mano: sin ella, el resto del sync sigue.
    impuestos = data.get("impuestos")
    if impuestos and _existe(sb, "tax_years"):
        comun = {k: v for k, v in impuestos.items() if k not in ("ejercicios", "posiciones")}
        ultimo = max(e["anio"] for e in impuestos["ejercicios"])
        tareas.snapshot("tax_years", [{
            "user_id": user_id,
            "year": e["anio"],
            # Las posiciones abiertas solo dicen algo del año en curso.
            "data": {**e, **(dict(comun, posiciones=impuestos["posiciones"])
                             if e["anio"] == ultimo else {})},
        } for e in impuestos["ejercicios"]])

    # ---- monthly_contributions ----
    rows = [{
        "user_id": user_id,
        "month": m["month"],
        "amount": m.get("amount"),
    } for m in data.get("monthly_contributions", [])]
    for r in rows:
        r["account_id"] = AGREGADA
    # Y una fila por (cuenta, mes). La agregada de arriba es su suma, no un
    # calculo aparte: si divergieran, una de las dos estaria mintiendo.
    rows += [{
        "user_id": user_id,
        "account_id": m.get("account_id") or AGREGADA,
        "month": m["month"],
        "amount": m["amount"],
    } for m in (data.get("monthly_contributions_by_account") or [])]
    tareas.upsert("monthly_contributions", rows, "user_id,account_id,month")

    # ---- portfolio_summary (kpis + attribution_summary + dividends agregados) ----
    kpis = data.get("kpis") or {}
    attribution = data.get("attribution_summary") or {}
    summary = {
        "user_id": user_id,
        "total_portfolio_eur": kpis.get("total_portfolio_eur"),
        "total_mkt_eur": kpis.get("total_mkt_eur"),
        "cash_eur": kpis.get("cash_eur"),
        "capital_neto_eur": kpis.get("capital_neto_eur"),
        "total_pnl_eur": kpis.get("total_pnl_eur"),
        "total_pnl_pct": kpis.get("total_pnl_pct"),
        "dividendos_eur": kpis.get("dividendos_eur"),
        "dividendos_ytd_eur": kpis.get("dividendos_ytd_eur"),
        "best_ticker": (kpis.get("best") or {}).get("ticker"),
        "best_pnl_pct": (kpis.get("best") or {}).get("pnl_pct"),
        "worst_ticker": (kpis.get("worst") or {}).get("ticker"),
        "worst_pnl_pct": (kpis.get("worst") or {}).get("pnl_pct"),
        "realized_total_eur": attribution.get("realized_total_eur"),
        "unrealized_total_eur": attribution.get("unrealized_total_eur"),
        "commissions_eur": attribution.get("commissions_eur"),
        "total_gain_eur": attribution.get("total_gain_eur"),
        "portfolio_return_pct": attribution.get("portfolio_return_pct"),
        "dividends_projected_annual_eur": dividends.get("projected_annual_eur"),
        # Frescura de las posiciones, separada de la del sync: los precios
        # van al dia aunque la conexion con el broker este caida.
        "positions_as_of": data.get("positions_as_of"),
        "stale_reason": data.get("stale_reason"),
    }
    # La agregada lleva los totales de TODAS las cuentas, no los de la
    # principal. Lo que sigue viniendo solo de la principal —dividendos,
    # realizado, comisiones— se queda ahi hasta que el motor lo calcule por
    # cuenta; publicarlo como si fuera del conjunto seria mentir.
    summary["account_id"] = AGREGADA

    # Todas las magnitudes de la fila agregada salen del bloque combinado, que
    # las calcula como SUMA de las cuentas. Ninguna se hereda de la principal.
    #
    # Heredarlas fue un error real y visible: la fila ALL tenia el valor y el
    # latente combinados pero el realizado, los dividendos y el capital de
    # DEGIRO. El sintoma era que `total_gain` (4.548) salia MENOR que el
    # latente (4.652), que es imposible si el realizado y los dividendos son
    # positivos. Y al capital le faltaban los 900 EUR aportados a IBKR.
    #
    # Estas magnitudes SI se suman entre carteras porque son euros. El TWR no:
    # ese se reconstruye desde las series sumadas (ver la celda final).
    def _resumen_de(origen, account_id, as_of, stale):
        cap = origen.get("capital_eur")
        return {
            "user_id": user_id,
            "account_id": account_id,
            "total_portfolio_eur": origen.get("total_value_eur"),
            "total_mkt_eur": origen.get("total_mkt_eur"),
            "cash_eur": origen.get("cash_eur"),
            "capital_neto_eur": cap,
            "total_pnl_eur": origen.get("total_pnl_eur") or origen.get("unrealized_eur"),
            "unrealized_total_eur": origen.get("total_pnl_eur") or origen.get("unrealized_eur"),
            "realized_total_eur": origen.get("realized_eur"),
            "dividendos_eur": origen.get("dividends_eur"),
            "commissions_eur": origen.get("fees_eur"),
            "total_gain_eur": origen.get("total_gain_eur"),
            "portfolio_return_pct": origen.get("return_pct"),
            "total_pnl_pct": (round(origen["total_gain_eur"] / cap * 100, 2)
                              if cap and origen.get("total_gain_eur") is not None else None),
            "positions_as_of": as_of,
            "stale_reason": stale,
        }

    if combinada:
        summary.update(_resumen_de(
            combinada, AGREGADA,
            summary.get("positions_as_of"), summary.get("stale_reason")))

    resumenes = [summary]
    for a in cuentas:
        resumenes.append(_resumen_de(
            a, a["account_id"], a.get("as_of"), a.get("stale_reason")))
    tareas.upsert("portfolio_summary", resumenes, "user_id,account_id")

    return tareas.ejecutar()


def _existe(sb, tabla: str) -> bool:
    """False solo si la tabla no esta creada. Cualquier otro fallo se lanza."""
    try:
        sb.table(tabla).select("user_id").limit(1).execute()
        return True
    except APIError as e:
        if e.code not in ("PGRST205", "42P01"):
            raise
        print(f"  AVISO: falta la tabla {tabla} (ver supabase/migrations/). Se salta.")
        return False


def _corte() -> date:
    """El primer dia que se reescribe en incremental."""
    return date.today() - timedelta(days=INCREMENTAL_TAIL_DAYS)


def _pasado_cambiado(sb, user_id: str, rows: list) -> bool:
    """¿Casa lo que no se iba a reescribir con lo que da ahora el motor?

    El motor recalcula las series enteras en cada sync. Si un movimiento antiguo
    se corrige, cambia todo el nivel; ver `pasado_cambiado` en incremental.py."""
    desde = (_corte() - timedelta(days=COSTURA_DIAS)).isoformat()
    hasta = _corte().isoformat()
    guardadas = (sb.table("daily_series").select("account_id,series,date,value")
                 .eq("user_id", user_id).gte("date", desde).lt("date", hasta)
                 .execute().data)
    motivo = pasado_cambiado(
        guardadas, [r for r in rows if desde <= str(r["date"]) < hasta])
    print(f"  daily_series: el pasado {'NO casa' if motivo else 'casa'} con lo guardado"
          + (f" ({motivo}), se reescribe entera" if motivo else ""))
    return motivo is not None


def _tail_window(rows: list, key: str, label: str) -> list:
    """Solo las filas de los ultimos INCREMENTAL_TAIL_DAYS dias.

    Reenviar el historico entero en cada sync es trabajo tirado MIENTRAS sea el
    mismo; que lo es se comprueba antes, en `_pasado_cambiado`."""
    if not rows:
        return rows

    cutoff = _corte().isoformat()
    kept = [r for r in rows if str(r[key]) >= cutoff]
    print(f"  {label}: incremental, {len(kept)}/{len(rows)} filas desde {cutoff}")
    return kept


def _limpiar_huerfanas(sb, table: str, user_id: str, claves: set, cols: list,
                       entero: bool | None = None) -> int:
    """Borra las filas que el motor ya no produce. Solo si se ha escrito la tabla
    ENTERA (`mode=full`, o `entero=True`): con la cola, lo viejo pareceria sobrar.

    Las tablas de serie e historico se escriben con upsert y nunca borran, que
    es lo correcto en incremental: se manda la cola reciente y lo viejo se
    queda. Pero eso significa que cuando CAMBIA lo que una fila significa, la
    version antigua sobrevive para siempre.

    Paso dos veces:

      - La serie agregada conservaba seis puntos a 0,00 EUR de abril de 2023,
        de cuando 'ALL' era la cuenta principal y no la suma de las dos.
      - Un logo escrito saltandose la verificacion se quedo pegado, porque el
        push solo escribe filas CON logo y la resolucion correcta ya no daba
        ninguno.

    `mode=full` significa "reescribe el historico con las formulas de ahora", y
    sin esto solo reescribia lo que coincidia. El borrado va DESPUES del upsert
    y solo sobre lo que sobra: si el upsert falla, no se ha borrado nada.
    """
    if not (SYNC_MODE == "full" if entero is None else entero):
        return 0

    existentes, desde = [], 0
    while True:
        r = (sb.table(table).select(",".join(cols)).eq("user_id", user_id)
             .range(desde, desde + 999).execute())
        existentes += r.data
        if len(r.data) < 1000:
            break
        desde += 1000

    sobran = [x for x in existentes if tuple(str(x[c]) for c in cols) not in claves]
    for x in sobran:
        q = sb.table(table).delete().eq("user_id", user_id)
        for c in cols:
            q = q.eq(c, x[c])
        q.execute()
    if sobran:
        print(f"  {table}: {len(sobran)} filas huerfanas borradas "
              f"(ya no las produce el motor)")
    return len(sobran)


if __name__ == "__main__":
    main()
