import re
import unittest
from pathlib import Path

from supabase_rest import cabeceras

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


if __name__ == '__main__':
    unittest.main()
