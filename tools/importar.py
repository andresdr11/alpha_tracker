"""Importa el extracto de un broker sin conexion automatica.

    python tools/importar.py MYINVESTOR extracto.csv --usuario <uuid> --cuenta "Fondos"

Sin --usuario no escribe nada en la base: exige --salida y deja un JSON local
que el notebook puede leer con IMPORTADOS_JSON. Es lo que hay que usar mientras
se desarrolla un importador.

    python tools/importar.py MYINVESTOR extracto.csv --cuenta "Fondos" --salida prueba.json

Importar dos veces el mismo extracto, o extractos que se solapan, no duplica
movimientos. Guia: docs/anadir-un-broker.md
"""
import argparse
import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

import requests
from dotenv import load_dotenv

# La red corporativa inspecciona TLS y Python no confia en esa CA por defecto.
try:
    import truststore
    truststore.inject_into_ssl()
except ImportError:
    pass

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ / 'notebook'))
load_dotenv(RAIZ / '.env.local')

from importadores import base, importador_de, yahoo  # noqa: E402
from supabase_rest import cabeceras  # noqa: E402


def _a_supabase(ficha, user_id, movs, fichero, ahora):
    url = os.environ['NEXT_PUBLIC_SUPABASE_URL'].rstrip('/') + '/rest/v1/'
    key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
    cab = {**cabeceras(key), 'Content-Type': 'application/json',
           'Prefer': 'resolution=merge-duplicates,return=minimal'}

    r = requests.get(url + 'imported_activities',
                     params={'select': 'activity_id', 'user_id': 'eq.' + user_id,
                             'account_id': 'eq.' + ficha['account_id']},
                     headers=cabeceras(key, Range='0-99999'), timeout=60)
    r.raise_for_status()
    ya = {x['activity_id'] for x in r.json()}

    requests.post(url + 'imported_accounts', params={'on_conflict': 'user_id,account_id'},
                  headers=cab, timeout=30, json=[{
                      'user_id': user_id, 'account_id': ficha['account_id'],
                      'broker': ficha['broker'], 'name': ficha['name'],
                      'imported_at': ahora}]).raise_for_status()

    filas = [{'user_id': user_id, 'account_id': ficha['account_id'],
              'activity_id': m['id'], 'trade_date': m['trade_date'], 'record': m,
              'source_file': fichero, 'imported_at': ahora} for m in movs]
    for i in range(0, len(filas), 500):
        requests.post(url + 'imported_activities',
                      params={'on_conflict': 'user_id,account_id,activity_id'},
                      headers=cab, timeout=60, json=filas[i:i + 500]).raise_for_status()
    return len({m['id'] for m in movs} - ya)


def main():
    p = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    p.add_argument('broker')
    p.add_argument('fichero')
    p.add_argument('--cuenta', required=True, help='Nombre de la cuenta en la app')
    p.add_argument('--usuario', help='user_id de Supabase del dueno del extracto')
    p.add_argument('--salida', help='Escribe un JSON local en vez de ir a Supabase')
    a = p.parse_args()

    if bool(a.usuario) == bool(a.salida):
        raise SystemExit('Indica --usuario (escribe en Supabase) o --salida (JSON local), uno de los dos.')

    imp = importador_de(a.broker)
    contenido = Path(a.fichero).read_bytes()
    try:
        movs = imp.leer(contenido)
    except base.FilaNoReconocida as e:
        raise SystemExit(f'\nImportacion rechazada, no se ha guardado nada:\n  {e}')
    if not movs:
        raise SystemExit('El extracto no tiene movimientos.')

    sin_resolver = yahoo.resolver(movs)
    if sin_resolver:
        print('AVISO: Yahoo no tiene precio en la moneda correcta para:', sin_resolver)
        print('       El sync fallara con estos instrumentos hasta resolverlos.')

    ahora = datetime.now(timezone.utc).isoformat()
    user = a.usuario or 'local'
    ficha = base.cuenta(account_id=base.id_cuenta(user, imp.BROKER, a.cuenta),
                        broker=imp.BROKER, nombre=a.cuenta, importado_en=ahora)
    movs = base.asignar_ids(ficha['account_id'], movs)
    d = base.construir_cuenta(ficha, movs)

    for aviso in yahoo.revisar_fechas(movs):
        print('AVISO:', aviso)

    negativa = base.caja_negativa(d)
    if negativa:
        raise SystemExit(
            f'Importacion rechazada, no se ha guardado nada. Caja negativa {negativa}: '
            'faltan ingresos en el extracto (historial incompleto, o compras pagadas '
            'desde otra cuenta). Ver "Limites conocidos" en docs/anadir-un-broker.md.')

    fechas = sorted(m['trade_date'] for m in movs)
    print(f'{len(movs)} movimientos, de {fechas[0]} a {fechas[-1]}')
    print('Posiciones deducidas:')
    for pos in d['positions']:
        print(f"  {pos['_ticker']:<14} {pos['units']:>12.4f}  {pos['symbol']['symbol']['description']}")
    print('Caja deducida:', {b['currency']['code']: b['cash'] for b in d['balances']})
    print('Comparalo con lo que muestra el broker: si no cuadra, falta historial o hay una fila mal leida.')

    if a.salida:
        previo = []
        if Path(a.salida).exists():
            previo = [c for c in json.loads(Path(a.salida).read_text('utf-8'))['cuentas']
                      if c['cuenta']['account_id'] != ficha['account_id']]
        Path(a.salida).write_text(json.dumps(
            {'cuentas': previo + [{'cuenta': ficha, 'movimientos': movs}]},
            ensure_ascii=False, indent=1), 'utf-8')
        print('Escrito', a.salida)
        return

    nuevos = _a_supabase(ficha, a.usuario, movs, Path(a.fichero).name, ahora)
    print(f'Guardado: {nuevos} nuevos, {len(movs) - nuevos} ya estaban. Entra en el proximo sync.')


if __name__ == '__main__':
    main()
