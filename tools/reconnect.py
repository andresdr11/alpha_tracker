"""Enlace del portal de SnapTrade para reconectar un broker.

La credencial del usuario sale de `broker_connections`, no del entorno. Vivia
en SNAPTRADE_USER_ID / SNAPTRADE_USER_SECRET, y mientras estuvo alli solo podia
existir un usuario: el que estuviera escrito en el .env.

Uso:  python tools/reconnect.py [user_id]
      Sin argumento usa SYNC_USER_ID, que es lo habitual en local.
"""
import os
import sys
from pathlib import Path

import requests
from dotenv import load_dotenv
from snaptrade.api_client.snaptrade_api_client import SnapTradeAPIClient

# Un unico fichero de secretos para todo el proyecto, en la raiz del repo.
load_dotenv(Path(__file__).resolve().parent.parent / '.env.local')

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'notebook'))
from supabase_rest import cabeceras  # noqa: E402


def credencial_de(user_id):
    """La identidad del usuario frente a SnapTrade.

    Se lee con la service_role key porque esa tabla no la puede leer nadie
    mas, ni siquiera el navegador de su dueno (migracion 0013).
    """
    url = os.environ['NEXT_PUBLIC_SUPABASE_URL'].rstrip('/')
    key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
    r = requests.get(
        url + '/rest/v1/broker_connections',
        params={'select': 'snaptrade_user_id,snaptrade_user_secret,status',
                'user_id': 'eq.' + user_id, 'broker': 'eq.snaptrade'},
        headers=cabeceras(key),
        timeout=30)
    r.raise_for_status()
    filas = r.json()
    if not filas:
        raise SystemExit(f'No hay broker conectado para el usuario {user_id}.')
    return filas[0]['snaptrade_user_id'], filas[0]['snaptrade_user_secret']


# CLIENT_ID y CONSUMER_KEY son de la aplicacion, no de una persona: esas si van
# en el entorno.
client = SnapTradeAPIClient(
    client_id=os.environ['SNAPTRADE_CLIENT_ID'],
    consumer_key=os.environ['SNAPTRADE_CONSUMER_KEY']
)

app_user = sys.argv[1] if len(sys.argv) > 1 else os.environ['SYNC_USER_ID']
user_id, user_secret = credencial_de(app_user)

result = client.get_user_login_redirect_uri(user_id=user_id, user_secret=user_secret)
print(f'Reconectando el broker de {app_user}.')
print('Abre este link en el navegador:')
print(result)
