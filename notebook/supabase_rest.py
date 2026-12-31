"""Las cabeceras con las que se habla con la API de Supabase sin su libreria.

Hay dos generaciones de claves. Las de siempre (`anon`, `service_role`) son JWT y van en
`apikey` y en `Authorization`. Las nuevas (`sb_publishable_`, `sb_secret_`) no son JWT y van
SOLO en `apikey`: en `Authorization` Supabase las rechaza. Retira las viejas en 2027.
Solo stdlib: lo usa tambien el job que no instala nada.
"""

from __future__ import annotations

import base64
import json
import re


def cabeceras(clave: str, **otras: str) -> dict[str, str]:
    cab = {'apikey': clave, **otras}
    if not clave.startswith('sb_'):
        cab['Authorization'] = 'Bearer ' + clave
    return cab


def _rol(clave: str) -> str | None:
    """El rol de una clave de las de siempre (`anon`, `service_role`), que va dentro del JWT."""
    try:
        medio = clave.split('.')[1]
        return json.loads(base64.urlsafe_b64decode(medio + '=' * (-len(medio) % 4))).get('role')
    except (IndexError, ValueError, AttributeError):
        return None


def que_falla(url: str | None, clave: str | None) -> str | None:
    """Que esta mal puesto en los dos secretos, o None. En ingles, como la guia.

    La clave publica en el sitio de la secreta es la peor: Supabase no da error, devuelve
    listas vacias (RLS), y el sync decia que no habia ningun broker conectado.
    Nunca repite el valor: esto sale en un log.
    """
    for nombre, valor in (('NEXT_PUBLIC_SUPABASE_URL', url), ('SUPABASE_SERVICE_ROLE_KEY', clave)):
        if not valor:
            return f'The secret {nombre} is missing.'
        if re.search(r'\s', valor):
            return f'The secret {nombre} has a space or a line break in it.'
    if not re.fullmatch(r'https?://[^/]+/?', url):
        return ('NEXT_PUBLIC_SUPABASE_URL has to be the project URL and nothing else, '
                'like https://abcdefgh.supabase.co')
    if clave.startswith('sb_publishable_') or _rol(clave) == 'anon':
        return ('SUPABASE_SERVICE_ROLE_KEY holds the publishable (public) key. '
                'It has to be the secret one.')
    return None
