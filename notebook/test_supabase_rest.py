import base64
import json
import re
import unittest
from pathlib import Path

from supabase_rest import cabeceras, que_falla

RAIZ = Path(__file__).resolve().parent.parent


class Cabeceras(unittest.TestCase):
    def test_clave_de_siempre(self):
        self.assertEqual(cabeceras('eyJx'), {'apikey': 'eyJx', 'Authorization': 'Bearer eyJx'})

    def test_clave_nueva_solo_en_apikey(self):
        self.assertEqual(cabeceras('sb_secret_x', Prefer='p'), {'apikey': 'sb_secret_x', 'Prefer': 'p'})

    def test_nadie_las_arma_por_su_cuenta(self):
        malos = [str(f.relative_to(RAIZ)) for d in ('notebook', 'tools', 'scripts')
                 for f in [*(RAIZ / d).rglob('*.py'), *(RAIZ / d).glob('*.ipynb')]
                 if f.name not in ('supabase_rest.py', 'test_supabase_rest.py') and not f.name.endswith('_executed.ipynb')
                 and re.search(r"'Authorization': 'Bearer '", f.read_text(encoding='utf-8'))]
        self.assertEqual(malos, [])


def _jwt(rol):
    return 'eyJx.' + base64.urlsafe_b64encode(json.dumps({'role': rol}).encode()).decode().rstrip('=') + '.firma'


class QueFalla(unittest.TestCase):
    URL = 'https://abcdefgh.supabase.co'

    def test_bien_puestas(self):
        for clave in ('sb_secret_x', _jwt('service_role'), 'otra-cosa'):
            for url in (self.URL, self.URL + '/', 'http://localhost:54321'):
                self.assertIsNone(que_falla(url, clave))

    def test_falta_una(self):
        # GitHub pasa un secreto que no existe como cadena vacia, no como ausente.
        for vacio in ('', None):
            self.assertIn('NEXT_PUBLIC_SUPABASE_URL is missing', que_falla(vacio, 'sb_secret_x'))
            self.assertIn('SUPABASE_SERVICE_ROLE_KEY is missing', que_falla(self.URL, vacio))

    def test_la_publica_en_el_sitio_de_la_secreta(self):
        for clave in ('sb_publishable_x', _jwt('anon')):
            self.assertIn('publishable', que_falla(self.URL, clave))

    def test_url_que_no_es_la_del_proyecto(self):
        for url in (self.URL + '/rest/v1/', 'abcdefgh.supabase.co', 'sb_secret_x'):
            self.assertIn('project URL', que_falla(url, 'sb_secret_x'))

    def test_no_ensena_la_clave(self):
        for clave in ('sb_publishable_TAPAME', 'sb_secret_TAPAME\n'):
            self.assertNotIn('TAPAME', que_falla(self.URL, clave))


if __name__ == '__main__':
    unittest.main()
