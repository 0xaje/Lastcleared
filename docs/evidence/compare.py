from pathlib import Path
import json,csv,datetime,sys,subprocess
from decimal import Decimal
from seal import root,digest
def read(n):return json.loads((root/n).read_text(encoding='utf8'))
for n,h in read('seal.json')['sha256'].items():
 if digest(n)!=h:raise ValueError('modified: '+n)
repo=Path(sys.argv[1]) if len(sys.argv)>1 else Path.home()/'Downloads/lastcleared'
# No oracle or output labels on stdin. Process must finish before scoring.
raw=subprocess.check_output(['node',str(root/'engine.cjs'),str(repo)],input=(root/'inputs.json').read_bytes())
obj=json.loads(raw)
assert obj['version']=='1d025b5ee4679047ba582da9c5ee998adc7067ea'
expected=read('expected.json')
rows=read('inputs.json')
assert len(rows)==len(obj['results'])==len(expected)
out=[]
for r,o in zip(rows,obj['results']):
 assert r['key']==o['key']
 key=r['key']
 val=Decimal(expected[key])
 p=o['preview']
 f=o['full']
 errors=[]
 for mode,a in [('preview',p),('full',f)]:
  for k in ['step','total']:
   if a[k] is None or Decimal(a[k])!=val:errors.append(mode+' '+k)
  if a['current']!=r['before'] or a['included']:errors.append(mode+' baseline')
  if set(a['codes'])&{'OVER_LIMIT','WITHIN_LIMIT','AT_LIMIT'}:errors.append(mode+' unsupported limit')
  if ('NO_LIMIT_SET' if val else 'NO_VALUE_CHANGE') not in a['codes']:errors.append(mode+' reason')
 if val and p['state']!='held':errors.append('preview state')
 if f['state']!='cannot_assess' or 'QUESTIONS_INCOMPLETE' not in f['codes']:errors.append('questions')
 out.append(dict(**r,expected=str(val),step=p['step'],total=p['total'],prior_rows=' '.join(o['earlier']),preview=p['state'],preview_codes='|'.join(p['codes']),full=f['state'],full_codes='|'.join(f['codes']),result=', '.join(errors) or 'match'))
with (root/'results.csv').open('w',encoding='utf8',newline='') as f:
 w=csv.DictWriter(f,fieldnames=out[0].keys())
 w.writeheader()
 w.writerows(out)
(root/'actual.json').write_bytes(raw)
summary=dict(utc=datetime.datetime.now(datetime.timezone.utc).isoformat(),version=obj['version'],fields=len(out),pairs=len(set(r['id'] for r in out)),families=len(set(r['family'] for r in out)),changed=sum(r['before']!=r['after'] for r in out),prior=sum(bool(r['prior_rows']) for r in out),errors=[(r['key'],r['result']) for r in out if r['result']!='match'],hashes={n:digest(n) for n in ['seal.json','actual.json','results.csv']})
print(summary)
(root/'run.json').write_text(json.dumps(summary,indent=2))
if summary['errors']:sys.exit(1)
