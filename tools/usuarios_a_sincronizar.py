"""Quienes tienen un broker conectado, para que el sync los recorra.

El workflow ejecutaba el pipeline una vez, para el usuario escrito en
`secrets.SYNC_USER_ID`. Eso no es "un sync": es el sync del autor. Aqui se
pregunta a la base de datos quien hay, y la matriz de GitHub Actions hace el
resto — que es lo que permite que entre un usuario nuevo sin tocar la
configuracion del repositorio.

Sin dependencias: urllib de la stdlib. El job que lo llama no instala nada, y
asi no paga los ~10s de arranque solo para leer una lista.

Con SOLO_USUARIO devuelve unicamente a esa persona. Es lo que manda el boton
"Sync now" de la app: sincronizar al que pulsa, no a todo el mundo. El cron no
lo pone y los recorre a todos.

Escribe en GITHUB_OUTPUT una linea `usuarios=["<uuid>", ...]`, que es lo que
consume `strategy.matrix`.
"""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'notebook'))
from supabase_rest import cabeceras, que_falla  # noqa: E402


def _aviso(texto):
    """Un error que GitHub ensena arriba del run, sin tener que abrir el log."""
    print(f'::error title=Supabase secrets::{texto} See step 4 of docs/self-hosting.md.')
    return 1


def usuarios_con_broker():
    url = os.environ['NEXT_PUBLIC_SUPABASE_URL'].rstrip('/')
    key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
    cab = cabeceras(key)
    q = urllib.parse.urlencode({'select': 'user_id', 'status': 'eq.active'})
    req = urllib.request.Request(url + '/rest/v1/broker_connections?' + q, headers=cab)
    with urllib.request.urlopen(req, timeout=30) as r:
        filas = json.loads(r.read().decode('utf-8'))

    # Quien entra por fichero no tiene fila en broker_connections, pero tambien
    # hay que recalcularle: los precios se mueven aunque no importe nada nuevo.
    # Sin la migracion 0016 aplicada la tabla no existe, y eso no es un fallo.
    req = urllib.request.Request(
        url + '/rest/v1/imported_accounts?select=user_id', headers=cab)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            filas += json.loads(r.read().decode('utf-8'))
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise
    # Un usuario con dos brokers conectados es UN sync, no dos: el notebook
    # descubre sus cuentas solo. De ahi el dedup, conservando el orden para
    # que dos ejecuciones seguidas no barajen la matriz.
    vistos, salida = set(), []
    for f in filas:
        if f['user_id'] not in vistos:
            vistos.add(f['user_id'])
            salida.append(f['user_id'])
    return salida


def main():
    mal = que_falla(os.environ.get('NEXT_PUBLIC_SUPABASE_URL'),
                    os.environ.get('SUPABASE_SERVICE_ROLE_KEY'))
    if mal:
        return _aviso(mal)
    try:
        usuarios = usuarios_con_broker()
    except urllib.error.HTTPError as e:
        if e.code == 401:
            return _aviso('Supabase rejects the key in SUPABASE_SERVICE_ROLE_KEY: '
                          'it is wrong, or from another project.')
        print(f'Supabase respondio {e.code} al listar broker_connections: '
              f'{e.read()[:200]!r}', file=sys.stderr)
        return 1

    except urllib.error.URLError as e:
        return _aviso(f'Could not reach the project in NEXT_PUBLIC_SUPABASE_URL ({e.reason}): '
                      'the URL is wrong, or the free project is paused.')

    # El boton de la app dice a quien sincronizar, pero se comprueba contra la
    # tabla en vez de creerselo: un id que llegue por el input y no tenga
    # conexion activa no se sincroniza, se rechaza.
    solo = (os.environ.get('SOLO_USUARIO') or '').strip()
    if solo:
        if solo not in usuarios:
            print(f'{solo} no tiene ninguna conexion de broker activa.',
                  file=sys.stderr)
            return 1
        usuarios = [solo]

    if not usuarios:
        # Con la lista vacia, `fromJSON` deja una matriz sin combinaciones y el
        # job se salta en silencio: parece un sync correcto que no sincronizo
        # nada. Mejor romper aqui y decir por que.
        print('No hay ninguna conexion de broker activa en broker_connections. '
              'No hay nada que sincronizar.', file=sys.stderr)
        return 1

    print(f'{len(usuarios)} usuario(s) a sincronizar', file=sys.stderr)
    salida = os.environ.get('GITHUB_OUTPUT')
    linea = 'usuarios=' + json.dumps(usuarios)
    if salida:
        with open(salida, 'a', encoding='utf-8') as f:
            f.write(linea + '\n')
    else:
        print(linea)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
