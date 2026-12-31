"""Aplica los movimientos que se han escrito en la web ("Add transaction").

    python tools/aplicar_cola.py                       # SYNC_USER_ID del entorno
    python tools/aplicar_cola.py --usuario <uuid>

Lo corre el workflow del sync ANTES del notebook: lo que la persona apunto en el
movil entra en `imported_activities` y el mismo sync lo calcula. La validacion
no esta aqui sino en `importadores/cola.py`; esto solo mueve datos.

    python tools/aplicar_cola.py --usuario <uuid> --cuenta <account_id> \\
        --entrada '{"operacion":"compra","fecha":"2026-11-18","isin":"ES0165265002",
                    "unidades":200,"importe":340,"saldo":5210.5}'

Con --entrada apunta ese movimiento en la cola y lo aplica enseguida: es como
entra una compra cuando se le pasa a Claude Code una captura. Mismo camino, misma
validacion, un unico libro (el de Supabase).

Una entrada se aplica o se rechaza entera. Un rechazo NO falla el run: la web
ensena el motivo y la persona la reenvia corregida. Un error inesperado deja la
entrada pendiente (se reintenta en el siguiente sync) y tampoco tumba el run.
"""
import argparse
import json
import os
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

import requests
from dotenv import load_dotenv

try:
    import truststore
    truststore.inject_into_ssl()
except ImportError:
    pass

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / 'notebook'))
load_dotenv(RAIZ / '.env.local')

from importadores import almacen, cola  # noqa: E402
from importadores.base import FilaNoReconocida  # noqa: E402
from supabase_rest import cabeceras  # noqa: E402


def _sin_tabla(r):
    """La migracion 0017 aun no aplicada no debe tumbar el sync de nadie."""
    return r.status_code == 404 or 'PGRST205' in r.text


class Cola:
    def __init__(self, url, key):
        self.url = url.rstrip('/') + '/rest/v1/'
        self.cab = cabeceras(key)

    def pendientes(self, user_id):
        r = requests.get(self.url + 'import_queue', headers=self.cab, timeout=30, params={
            'select': '*', 'user_id': 'eq.' + user_id, 'status': 'eq.pending',
            'order': 'created_at.asc'})
        if _sin_tabla(r):
            return None
        r.raise_for_status()
        return r.json()

    def encolar(self, user_id, cuenta, entrada):
        fila = {'id': str(uuid.uuid4()), 'user_id': user_id, 'account_id': cuenta,
                'entry': entrada}
        requests.post(self.url + 'import_queue', headers={**self.cab, 'Prefer': 'return=minimal'},
                      json=fila, timeout=30).raise_for_status()
        return {**fila, 'status': 'pending'}

    def cerrar(self, id_, estado, motivo=None, avisos=None):
        requests.patch(
            self.url + 'import_queue', params={'id': 'eq.' + id_},
            headers={**self.cab, 'Prefer': 'return=minimal'}, timeout=30,
            json={'status': estado, 'reason': motivo,
                  'notice': ' '.join(avisos) if avisos else None,
                  'processed_at': datetime.now(timezone.utc).isoformat()},
        ).raise_for_status()

    def guardar(self, user_id, cuenta, mov):
        requests.post(
            self.url + 'imported_activities', params={'on_conflict': 'user_id,account_id,activity_id'},
            headers={**self.cab, 'Content-Type': 'application/json',
                     'Prefer': 'resolution=merge-duplicates,return=minimal'},
            json=[{'user_id': user_id, 'account_id': cuenta, 'activity_id': mov['id'],
                   'trade_date': mov['trade_date'], 'record': mov, 'source_file': 'web',
                   'imported_at': datetime.now(timezone.utc).isoformat()}],
            timeout=30).raise_for_status()


def procesar(user_id, url, key, entrada_directa=None, cuenta_directa=None):
    q = Cola(url, key)
    if entrada_directa is not None:
        q.encolar(user_id, cuenta_directa, entrada_directa)

    pendientes = q.pendientes(user_id)
    if pendientes is None:
        print('import_queue no existe (migracion 0017 sin aplicar): nada que hacer.')
        return 0
    if not pendientes:
        print('Cola vacia.')
        return 0

    # Los libros de las cuentas por fichero de esta persona, una sola lectura.
    libros = {ficha['account_id']: (ficha, movs)
              for ficha, movs in almacen.desde_supabase(user_id, url, key)}

    aplicadas = rechazadas = 0
    for fila in pendientes:
        cuenta = fila['account_id']
        if cuenta not in libros:
            # Una cuenta que no es de esta persona (o no existe) no se toca.
            q.cerrar(fila['id'], 'rejected', 'La cuenta no existe o no admite movimientos a mano.')
            rechazadas += 1
            continue
        ficha, movs = libros[cuenta]
        try:
            ya = next((m for m in movs if m.get('id') == f'web:{fila["id"]}'), None)
            if ya is not None:
                # Se guardo el movimiento pero no se llego a cerrar la fila.
                q.cerrar(fila['id'], 'applied')
                continue
            mov, avisos = cola.aplicar(movs, fila['entry'], id_entrada=fila['id'],
                                       cuenta_id=cuenta)
        except FilaNoReconocida as e:
            q.cerrar(fila['id'], 'rejected', str(e))
            print(f'RECHAZADA {fila["id"]}: {e}')
            rechazadas += 1
            continue
        except Exception as e:  # noqa: BLE001 - un fallo de red no puede perder la entrada
            print(f'::warning::entrada {fila["id"]} sin procesar, se reintenta: {e}')
            continue
        q.guardar(user_id, cuenta, mov)
        q.cerrar(fila['id'], 'applied', avisos=avisos)
        movs.append(mov)
        aplicadas += 1
        print(f'APLICADA {fila["id"]}: {mov["type"]} {mov["amount"]} {mov["trade_date"]}',
              *(f'\n  aviso: {a}' for a in avisos))

    print(f'Cola: {aplicadas} aplicadas, {rechazadas} rechazadas.')
    return 0


def main():
    p = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    p.add_argument('--usuario', default=os.environ.get('SYNC_USER_ID'))
    p.add_argument('--cuenta', help='account_id de imported_accounts (con --entrada)')
    p.add_argument('--entrada', help='JSON con un movimiento: lo apunta y lo aplica')
    a = p.parse_args()
    if not a.usuario:
        raise SystemExit('Falta --usuario (o SYNC_USER_ID).')
    if bool(a.entrada) != bool(a.cuenta):
        raise SystemExit('--entrada y --cuenta van juntos.')
    url = os.environ.get('NEXT_PUBLIC_SUPABASE_URL')
    key = os.environ.get('SUPABASE_SERVICE_ROLE_KEY')
    if not url or not key:
        raise SystemExit('Faltan NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY.')
    return procesar(a.usuario, url, key,
                    json.loads(a.entrada) if a.entrada else None, a.cuenta)


if __name__ == '__main__':
    sys.exit(main())
