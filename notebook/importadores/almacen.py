"""Donde quedan guardados los movimientos importados y como se recuperan.

El sync corre en GitHub Actions, donde no hay ficheros: `tools/importar.py`
escribe en Supabase y el notebook lee de aqui.

Con IMPORTADOS_JSON se lee de un fichero local. Sirve para desarrollar un
importador y correr el notebook entero sin tocar la base de datos.
"""

from __future__ import annotations

import json
import os

import requests


def desde_json(ruta):
    with open(ruta, encoding='utf-8') as f:
        return [(c['cuenta'], c['movimientos']) for c in json.load(f)['cuentas']]


def _tabla_no_existe(r):
    """La migracion 0016 aun no aplicada no debe tumbar el sync de nadie."""
    return r.status_code == 404 or 'PGRST205' in r.text


def desde_supabase(user_id, url, key):
    from importadores.base import cuenta
    from supabase_rest import cabeceras

    cab = cabeceras(key)
    base = url.rstrip('/') + '/rest/v1/'
    r = requests.get(base + 'imported_accounts',
                     params={'select': '*', 'user_id': 'eq.' + user_id},
                     headers=cab, timeout=30)
    if _tabla_no_existe(r):
        return []
    r.raise_for_status()

    salida = []
    for fila in r.json():
        movs, desde = [], 0
        while True:
            p = requests.get(
                base + 'imported_activities',
                params={'select': 'record', 'user_id': 'eq.' + user_id,
                        'account_id': 'eq.' + fila['account_id'],
                        'order': 'trade_date,activity_id'},
                headers={**cab, 'Range': f'{desde}-{desde + 999}'}, timeout=60)
            p.raise_for_status()
            lote = p.json()
            movs += [x['record'] for x in lote]
            if len(lote) < 1000:
                break
            desde += 1000
        ficha = cuenta(account_id=fila['account_id'], broker=fila['broker'],
                       nombre=fila['name'], importado_en=fila['imported_at'])
        salida.append((ficha, movs))
    return salida


def cuentas_de(user_id, url=None, key=None):
    """Las cuentas por fichero de un usuario: [(ficha, movimientos), ...]."""
    ruta = os.environ.get('IMPORTADOS_JSON')
    if ruta:
        return desde_json(ruta)
    url = url or os.environ.get('NEXT_PUBLIC_SUPABASE_URL') or os.environ.get('SUPABASE_URL')
    key = key or os.environ.get('SUPABASE_SERVICE_ROLE_KEY')
    if not url or not key:
        return []
    return desde_supabase(user_id, url, key)
