"""Las cabeceras con las que se habla con la API de Supabase sin su libreria.

Hay dos generaciones de claves. Las de siempre (`anon`, `service_role`) son JWT y van en
`apikey` y en `Authorization`. Las nuevas (`sb_publishable_`, `sb_secret_`) no son JWT y van
SOLO en `apikey`: en `Authorization` Supabase las rechaza. Retira las viejas en 2027.
Solo stdlib: lo usa tambien el job que no instala nada.
"""

from __future__ import annotations


def cabeceras(clave: str, **otras: str) -> dict[str, str]:
    cab = {'apikey': clave, **otras}
    if not clave.startswith('sb_'):
        cab['Authorization'] = 'Bearer ' + clave
    return cab
