import unittest

from simbolos import A_MANO, candidatos


def antes(ticker, mic, moneda):
    """La regla que hubo hasta el 30/12/2026, para no cambiar lo que ya resolvia."""
    if ticker in A_MANO:
        return A_MANO[ticker]
    if moneda == 'USD':
        return [ticker]
    base = ticker.split('.')[0]
    ext = {'XGAT': 'DE', 'XMAD': 'MC', 'XMIL': 'MI', 'XAMS': 'AS', 'XPAR': 'PA', 'XLON': 'L'}.get(mic, '')
    return [f'{base}.{ext}', base] if ext else [base]


class Candidatos(unittest.TestCase):
    def test_lo_que_ya_resolvia_no_cambia(self):
        for caso in [('NOVC.XGAT', 'XGAT', 'EUR'), ('EUNL.XGAT', 'XGAT', 'EUR'), ('GDX.MI', 'XMIL', 'EUR'),
                     ('G2XJ.DE', 'XETR', 'EUR'), ('OHLA.MC', 'XMAD', 'EUR'), ('BRK.B', 'XNYS', 'USD'),
                     ('SAN.MC', 'XMAD', 'EUR'), ('ASML.AS', 'XAMS', 'EUR'), ('VOD.L', 'XLON', 'GBP'),
                     ('RHM.XGAT', 'XGAT', 'EUR'), ('AMZN', 'XNAS', 'USD'), ('NOW', 'XNYS', 'USD')]:
            self.assertEqual(candidatos(*caso), antes(*caso), caso)

    def test_bolsas_que_faltaban(self):
        for t, mic, mon, espera in [
            ('VWCE.DE', 'XETR', 'EUR', 'VWCE.DE'), ('VWCE', 'XETR', 'EUR', 'VWCE.DE'),
            ('KBC.BR', 'XBRU', 'EUR', 'KBC.BR'), ('EDP.LS', 'XLIS', 'EUR', 'EDP.LS'),
            ('NESN.SW', 'XSWX', 'CHF', 'NESN.SW'), ('NOVO.B.CO', 'XCSE', 'DKK', 'NOVO-B.CO'),
            ('NOVO-B.CO', 'XCSE', 'DKK', 'NOVO-B.CO'), ('700', 'XHKG', 'HKD', '0700.HK'),
        ]:
            self.assertEqual(candidatos(t, mic, mon)[0], espera)

    def test_bolsa_desconocida_se_fia_del_sufijo(self):
        self.assertEqual(candidatos('ABC.LS', 'QUIEN', 'EUR')[0], 'ABC.LS')
        self.assertEqual(candidatos('ABC.XX', None, 'EUR'), ['ABC.XX', 'ABC'])

    def test_dolares(self):
        self.assertEqual(candidatos('BF.B', 'XNYS', 'USD'), ['BF.B', 'BF-B'])
        self.assertEqual(candidatos('CSPX.L', 'XLON', 'USD')[0], 'CSPX.L')
        self.assertIn('CSPX.L', candidatos('CSPX', 'XLON', 'USD'))


if __name__ == '__main__':
    unittest.main()
