from pathlib import Path
import json,hashlib,datetime
from decimal import Decimal
from collections import Counter
root=Path(__file__).resolve().parent
def digest(n):return hashlib.sha256((root/n).read_bytes()).hexdigest()
if __name__=='__main__':
 assert digest('protocol.md')==(root/'protocol.sha256').read_text().strip().lower()
 records=json.loads((root/'records.json').read_text())
 rows=json.loads((root/'inputs.json').read_text())
 assert len({r['key'] for r in rows})==len(rows)
 assert max(Counter(r['family'] for r in records).values())<=2
 expect={}
 for r in rows:
  s=next(x for x in records if x['id']==r['id'])
  assert (s['predicate'],s['family'])==(r['predicate'],r['family'])
  assert r['url']==s['url']+'#page='+str(r['page'])
  prior=[x for x in rows if x['id']==r['predicate'] and x['field']==r['field'] and x['family']==r['family']]
  if prior:assert prior[0]['after']==r['before'] and prior[0]['unit']==r['unit']
  expect[r['key']]=str(Decimal(r['after'])-Decimal(r['before']))
 with (root/'expected.json').open('x',encoding='utf8') as f:json.dump(expect,f,indent=2)
 names=['protocol.md','screening.md','inputs.json','records.json','expected.json','seal.py','engine.cjs','compare.py']
 with (root/'seal.json').open('x') as f:json.dump(dict(utc=datetime.datetime.now(datetime.timezone.utc).isoformat(),sha256={n:digest(n) for n in names}),f,indent=2)
 print(len(expect),'rows sealed')
