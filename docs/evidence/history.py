"""Exploratory after the main test. No outcomes inferred."""
import csv
from decimal import Decimal
from pathlib import Path
root=Path(__file__).parent
rows={r['key']:r for r in csv.DictReader((root/'results.csv').open())}
out=[]
for r in rows.values():
 if not r['prior_rows']:continue
 p=rows[r['prior_rows']]
 assert p['id']==r['predicate'] and p['field']==r['field'] and p['unit']==r['unit'] and p['after']==r['before']
 span=Decimal(r['after'])-Decimal(p['before'])
 assert span==Decimal(p['step'])+Decimal(r['step'])
 out.append(dict(family=r['family'],field=r['field'],unit=r['unit'],first=p['predicate'],middle=p['id'],last=r['id'],initial=p['before'],prior=p['after'],latest=r['after'],step=r['step'],span=str(span),first_source=p['url'],second_source=r['url']))
with (root/'history.csv').open('w',newline='') as f:
 w=csv.DictWriter(f,fieldnames=out[0])
 w.writeheader()
 w.writerows(out)
print(len(out),'two-transition fields,',sum(Decimal(r['step'])==0 for r in out),'latest deltas zero,',sum(Decimal(r['span'])!=0 for r in out),'nonzero historical spans')
