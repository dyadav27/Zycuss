import unittest
from src.validation import verify, RULES, timing_edit, complex_edit
from src.provider import validate


def assess(text='Payment is Net 15.', **changes):
    row=dict(quote=text,ref='§2',status='Deviation',why='Short payment period',impact='Cash flow',
             confidence='High',risk='Moderate',human='yes',propose='yes',basis='Explicit period',negotiate='Extend')
    return verify('analysis','payment',dict(original=text,policy=RULES['payment'],ref='§2'),{**row,**changes})


class Checks(unittest.TestCase):
    def test_deviation(self):
        self.assertEqual(assess()['status'],'Deviation')

    def test_compliance(self):
        self.assertEqual(assess('Payment is Net 45.',status='Compliant',propose='no',why='Meets minimum')['status'],'Compliant')

    def test_uncertain(self):
        self.assertEqual(assess('Payment period depends on delivery.',status='Ambiguous',propose='no')['status'],'Ambiguous')

    def test_unsupported(self):
        for bad in [dict(why='GDPR requires this'),dict(quote='Net 99'),dict(ref='§4'),dict(status='Compliant',propose='no'),dict(why='Net 90 required')]:
            self.assertIn('issue',assess(**bad))

    def test_different_valid_terms(self):
        for n in [30,45,60]:
            self.assertTrue(timing_edit('payment','Pay Net 15.',f'Pay Net {n}.',30))

    def test_draft_scope(self):
        for edit in ['Pay Net 20.','Pay Net 30 with additional fees.','Vendor pays Net 30.']:
            self.assertFalse(timing_edit('payment','Pay Net 15.',edit,30))

    def test_punctuation(self):
        q="Terminate for convenience upon 7 days' written notice."
        row=dict(ref='1',quote=q,edit="Terminate for convenience upon 30 days’ written notice",resolution='Extends notice')
        item=dict(ref='1',original=q,evidence=q,policy=RULES['termination'])
        self.assertEqual(verify('redlines','termination',item,row)['edit'],q.replace('7','30'))

    def test_renewal(self):
        q='Non-renewal at least 10 days before expiration.'
        e=q.replace('10','30')+' Either party may cancel without penalty.'
        self.assertTrue(timing_edit('renewal',q,e,30))
        self.assertFalse(timing_edit('renewal',q,e[:-1]+' and no extra conditions.',30))

    def test_reciprocal(self):
        q="Customer shall indemnify, defend and hold harmless Vendor from claims, damages, liabilities and expenses arising out of Customer's use of the services."
        e=q.replace('Customer shall','Each party shall').replace('Vendor','the other party').replace("Customer's",'its own')
        self.assertTrue(complex_edit('indemnity',q,e))
        self.assertFalse(complex_edit('indemnity',q,e+' The customer shall pay a fine.'))

    def test_ownership(self):
        q='All data, insights, and derivative works shall be owned by Vendor'
        e='All data processed under this Agreement shall be owned by Zycus or its customer where applicable.'
        row=dict(ref='5',quote=q,edit=e,resolution='Restores ownership')
        item=dict(ref='5',original=q+', and Vendor may use data.',evidence=q,policy=RULES['data'])
        self.assertTrue(verify('redlines','data',item,row.copy())['edit'].endswith('Insights and derivative works shall be owned by Vendor'))
        self.assertIn('issue',verify('redlines','data',item,dict(row,edit=e+' Extra license.')))

    def test_bad_passage(self):
        job=dict(stage='analysis',input={'payment':dict(ref='1',passages=['Payment Net 15'])})
        self.assertIsNone(validate(job,{'payment':dict(ref='1',passage='99')})['payment'])
