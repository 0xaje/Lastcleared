import { invoke, view } from '@forge/bridge';
import { parseDecimal as dec, add, sub, format, sameDecimal, cmp } from '../src/core/decimal';
import { mainReason, nextStep, STATE_LABEL, REOPEN_CAUSE_TEXT, withUnit } from '../src/ui/text';

const el = (id:string) => document.getElementById(id)!;
const set = (id:string,value:string) => { el(id).textContent=value };
const field = el('value') as HTMLInputElement;
const filter = el('filter') as HTMLInputElement;
let selectedIndex=0;
function showPicker(open:boolean) {
 el('options').hidden=!open;
 el('choose').setAttribute('aria-expanded',String(open));
 set('choose',open?'Close choices ×':'Change characteristic ⌄');
 if(open){filter.value='';matchChoices();filter.focus()}
 else el('choose').focus();
}
function matchChoices(){
 const term=filter.value.trim().toLocaleLowerCase();
 const buttons=Array.from(el('choicesList').children) as HTMLElement[];
 buttons.forEach((b,i)=>{
   b.hidden=!(b.textContent||'').toLocaleLowerCase().includes(term);
   b.setAttribute('aria-pressed',String(i===selectedIndex));
 });
 el('empty').hidden=buttons.some(b=>!b.hidden);
}
el('choose').onclick=()=>showPicker(el('options').hidden);
el('options').onkeydown=e=>{if(e.key==='Escape')showPicker(false)};
filter.oninput=matchChoices;
const main = document.querySelector('main')!;
const graph = document.querySelector('svg')!;
type Scope = {device:any, characteristic:any, candidate?:any};
let scopes:Scope[]=[];
let version=0, ledger:any, visible:any[]=[], scope:Scope;
let selectedValue='', currentIssue='';
const unit=(v:string|null)=>withUnit(v,scope.characteristic.unit);
function element(tag:string,label:string,cls=''){
 const node=document.createElement(tag); node.textContent=label; node.className=cls; return node;
}
async function request(name:string,payload:Record<string,unknown>={}){
 const result=await invoke(name,payload) as {ok:true;data:any}|{ok:false;error:string};
 if(!result.ok) throw new Error(result.error);
 return result.data;
}
function fail(error:unknown){
 el('load').hidden=false;
 set('load',error instanceof Error? error.message:'Unable to load the comparison.');
 el('retry').hidden=false;
}
async function load(){
 const turn=++version;
 el('retry').hidden=true; main.hidden=true; el('load').hidden=false;
 set('load','Reading the change ledger…');
 try{
 const ctx=await view.getContext();
 currentIssue=ctx.extension?.issue?.key || '';
 const data=await request(currentIssue?'issueView':'home');
 if(turn!==version)return;
 scopes=[];
 for(const device of data.devices){
  for(const characteristic of device.characteristics){
   if(characteristic.kind!=='number')continue;
   if(currentIssue&&!data.changes.some((v:any)=>v.change.lifecycle!=='withdrawn'&&v.change.characteristicId===characteristic.id&&v.change.baselineId===device.baselineId))continue;
   scopes.push({device,characteristic});
  }
 }
 selectedIndex=0;
 el('options').hidden=true;
 el('choicesList').replaceChildren();
 scopes.forEach(({device,characteristic:c},i)=>{
   const b=element('button','');
   b.append(element('strong',c.name+(c.unit?' ('+c.unit+')':'')),element('span',device.deviceName+' · v'+device.clearedVersion,'sub'));
   b.onclick=()=>{selectedIndex=i;showPicker(false);pick()};
   el('choicesList').append(b);
 });
 if(!scopes.length){set('load','No numeric changes to compare.');return}
 el('scope').hidden=scopes.length<2;
 main.hidden=false;
 await pick();
 }catch(error){if(turn===version) fail(error)}
}
async function pick(){
 const turn=++version;
 scope=scopes[selectedIndex];
 const {device,characteristic:c}=scope;
 const payload={baselineId:device.baselineId,characteristicId:c.id};
 el('content').hidden=true;el('load').hidden=false;el('retry').hidden=true;
 set('load','Reading the change ledger…');
 set('title',c.name);set('device',device.deviceName+' · Cleared version '+device.clearedVersion);
 el('sample').hidden=!device.isSample;
 try{
 const [l,all]=await Promise.all([request('ledger',payload),request('allChanges',{baselineId:device.baselineId})]);
 if(turn!==version)return;
 ledger=l;visible=all;
 const pending=all.filter((v:any)=>v.change.baselineId===device.baselineId&&v.change.characteristicId===c.id&&
 (!currentIssue||v.change.issueKey===currentIssue)&&['submitted','draft'].includes(v.change.lifecycle)&&!v.standingDecision&&
 !l.rows.some((r:any)=>r.changeId===v.change.id)&&dec(v.change.newValue)&&sameDecimal(v.change.startingValue,l.currentValue));
 scope.candidate=pending.find((v:any)=>v.assessment.state==='held')||pending[0];
 const first=scope.candidate?.change;
 const initial=first?.newValue??l.currentValue;
 set('unit','Proposed value'+(c.unit?' ('+c.unit+')':''));
 set('counted','Currently counted · '+unit(l.currentValue));
 const choices=el('choices');choices.replaceChildren();
 const base=dec(l.clearedValue), delta=dec(c.maxIncrease);
 const upper=base&&delta?format(add(base,delta)):null;
 const values=[initial,upper&&!sameDecimal(initial,upper)?upper:l.currentValue];
 for(const [i,value] of values.entries()){
  if(i===1&&sameDecimal(initial,value))continue;
  const label=i===0?(first?(first.issueKey||'Proposal'):'Current'):(upper&&sameDecimal(value,upper)?'Limit':'Current');
  const button=element('button',unit(value)+' · '+label);
  button.dataset.value=value;button.onclick=()=>preview(value);choices.append(button);
 }
 el('load').hidden=true;el('content').hidden=false;
 await preview(initial);
 }catch(e){if(turn===version)fail(e)}
}
function draw(){
 if(!ledger||!selectedValue||!graph.clientWidth)return;
 const {clearedValue:base,rows,characteristic:c}=ledger;
 const pts=[{k:'Cleared',v:base},...rows.map((r:any)=>({k:r.issueKey||'Past',v:r.newValue})),{k:'Preview',v:selectedValue}];
 const down=Number(selectedValue)<Number(base);
 const bound=down?dec(c.maxDecrease):dec(c.maxIncrease);
 const limit=bound&&dec(base)?format((down?sub:add)(dec(base)!,bound)):null;
 const values=pts.map(p=>Number(p.v));if(limit!=null)values.push(Number(limit));
 graph.replaceChildren();
 graph.setAttribute('aria-label',pts.map(p=>p.k+' '+unit(p.v)).join(', '));
 if(!values.every(Number.isFinite)){set('caption','Incomplete history. See the Ledger for details.');return}
 const lo=Math.min(...values),hi=Math.max(...values), w=Math.max(390,graph.clientWidth),h=235;
 graph.setAttribute('viewBox','0 0 '+w+' '+h);
 const x=(i:number)=>52+(w-112)*i/(pts.length-1);
 const y=(v:string)=>hi===lo?116:181-126*(Number(v)-lo)/(hi-lo);
 function svg(tag:string,attrs:Record<string,string|number>,label=''){
  const a=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))a.setAttribute(k,String(v));
  a.textContent=label;graph.append(a);
 }
 for(const height of [55,97,139,181])svg('path',{d:'M10 '+height+' H'+(w-20),class:'guide'});
 if(limit!==null){
 svg('path',{d:'M10 '+y(limit)+' H'+(w-20),stroke:'#b26912','stroke-width':1.7,'stroke-dasharray':'5 5'});
 svg('text',{x:10,y:20,class:'val'},'Company limit · '+unit(limit));
 }
 const end=pts.length-1;
 const points=pts.slice(0,-1).map((p,i)=>x(i)+','+y(p.v)).join(' ');
 svg('polygon',{points:points+' '+x(end-1)+',184 52,184',fill:'#0c66e4','fill-opacity':.08});
 svg('polyline',{points,fill:'none',stroke:'#0c66e4','stroke-width':4,'stroke-linejoin':'round'});
 svg('line',{x1:x(end-1),y1:y(pts[end-1].v),x2:x(end),y2:y(selectedValue),class:'forecast','stroke-dasharray':'7 5','stroke-width':4});
 const stride=Math.max(1,Math.ceil(108/(x(1)-x(0))));
 pts.forEach((p,i)=>{
  const last=i===end;
  if(!last&&i%stride!==0&&! (i===end-1&&stride===1))return;
  if(!last&&i>0&&end-i<stride)return;
  svg('circle',{cx:x(i),cy:y(p.v),r:last?9:5,fill:'white',class:last?'forecast':'',stroke:'#0c66e4','stroke-width':3});
  const attrs={x:x(i),'text-anchor':'middle'};
  if(unit(p.v).length<12)svg('text',{...attrs,y:y(p.v)+((i===0&&y(p.v)<65)||(limit&&y(p.v)>y(limit)&&y(p.v)-y(limit)<32)?25:-17),class:last?'val last':'val'},unit(p.v));
  svg('text',{...attrs,y:218,class:last?'val last':''},p.k.length>11?p.k.slice(0,9)+'…':p.k);
 });
 set('caption','Cleared at '+unit(base)+' · '+rows.length+' counted change'+(rows.length===1?'':'s')+' · Preview '+unit(selectedValue));
}
function decisions(result:any){
 const list=el('list');list.replaceChildren();
 const current=scope.candidate?.change;
 const visibleKeys=new Map(visible.filter(v=>v.change.issueKey).map(v=>[v.change.issueKey,v]));
 const open=visible.flatMap(v=>v.reopensOnThis.filter((r:any)=>r.isOpen&&r.event.causedByChangeId===current?.id));
 const targets=result.wouldReopen||[];
 const oldKeys=new Set(open.map(r=>r.decisionIssueKey).filter(Boolean));
 const items=[...open.map(r=>({key:r.decisionIssueKey,cause:r.event.cause,reason:r.decision?.reason,open:true})),
 ...targets.filter((t:any)=>!t.issueKey||!oldKeys.has(t.issueKey)).map((t:any)=>({key:t.issueKey,cause:t.cause,reason:visibleKeys.get(t.issueKey)?.standingDecision?.reason,open:false}))];
 el('reviews').hidden=!items.length;
 set('count',String(items.length));set('expand','Expand all');
 set('summary',open.length?'See which reviews still apply at this value. A preview cannot close a review.':'These decisions would need another look. No review has been opened by this preview.');
 for(const item of items){
 const visibleRow=visibleKeys.get(item.key);
 const still=targets.some((t:any)=>t.issueKey&&t.issueKey===item.key);
 const detail=document.createElement('details');detail.className='item';
 const label=document.createElement('summary');
 const clear=item.open&&!still&&item.key&&item.cause==='limit_crossed'&&result.state!=='cannot_assess'&&!sameDecimal(current?.newValue,result.newValue);
 label.append(element('span',visibleRow?item.key:item.key?'Restricted':'Past change','key'),element('strong',item.cause==='reasoning_affected'?'Depends on '+scope.characteristic.name.toLocaleLowerCase():REOPEN_CAUSE_TEXT[item.cause as keyof typeof REOPEN_CAUSE_TEXT]||'Review dependency'),element('span',clear?'Limit trigger removed':item.open?'Open review':'Would flag',clear?'pill closed':item.cause==='reasoning_affected'?'pill stay':'pill'));
 detail.append(label,element('p',visibleRow&&item.reason?item.reason:'Review the earlier decision in the ledger.','detail'));list.append(detail);
 }
}
async function preview(raw:string){
 const turn=++version;
 field.value=raw;selectedValue='';graph.replaceChildren();el('reviews').hidden=true;
 el('steps').hidden=true;el('next').setAttribute('aria-expanded','false');set('next','See next steps →');el('next').hidden=true;
 for(const k of ['step','limit','total'])set(k,'—');
 set('verdict','Checking proposal…');set('why','');set('caption','');
 document.querySelectorAll<HTMLElement>('#choices button').forEach(b=>b.setAttribute('aria-pressed',String(sameDecimal(b.dataset.value,raw)===true)));
 const {device,characteristic:c}=scope;
 try{
 if(!dec(raw))throw new Error('Enter a valid decimal number.');
 const r=await request('whatIf',{baselineId:device.baselineId,characteristicId:c.id,newValue:raw});
 if(turn!==version)return;
 if(!sameDecimal(r.currentValue,ledger.currentValue)||!sameDecimal(r.clearedValue,ledger.clearedValue)||r.limits.maxIncrease!==ledger.characteristic.maxIncrease||r.limits.maxDecrease!==ledger.characteristic.maxDecrease)throw new Error('The ledger changed. Refresh before comparing.');
 selectedValue=r.newValue;
 const t=dec(r.totalSinceClearance),direction=t&&t.units<0n?-1:1;
 const limit=dec(direction<0?r.limits.maxDecrease:r.limits.maxIncrease);
 const magnitude=t&&direction<0?sub(dec('0')!,t):t;
 const over=limit&&magnitude?cmp(magnitude,limit):null;
 document.body.classList.toggle('alt',over!==1);
 set('step',unit(r.thisChange));set('total',unit(r.totalSinceClearance));
 set('limit',limit?unit((direction<0?'−':'+')+format(limit)):'Unset');
 set('verdict',over===1?unit(format(sub(magnitude!,limit!)))+' beyond the limit':over===0?'Exactly at the limit':STATE_LABEL[r.state as keyof typeof STATE_LABEL]);
 const draft=scope.candidate?.change.lifecycle==='draft' && sameDecimal(scope.candidate.change.newValue,raw);
 set('why',(draft?'Draft · ':'')+'Preview outcome · '+STATE_LABEL[r.state as keyof typeof STATE_LABEL]+'. '+(mainReason(r.reasonCodes)||'A named reviewer makes the decision.'));
 set('steps',nextStep(r.state,r.reasonCodes)+' A preview does not include the full question check.');
 el('next').hidden=false;draw();decisions(r);
 }catch(e){if(turn===version){set('verdict','Unable to preview');set('why',e instanceof Error?e.message:'Try again.');}}
}
el('retry').onclick=load;
document.querySelector('form')!.onsubmit=e=>{e.preventDefault();preview(field.value.trim())};
field.oninput=()=>{++version;el('reviews').hidden=true;el('next').hidden=true;el('steps').hidden=true;set('verdict','Preview this value');set('why','Select Preview to calculate the new total.');selectedValue='';graph.replaceChildren();set('caption','');for(const id of ['step','total','limit'])set(id,'—');document.querySelectorAll('#choices button').forEach(b=>b.setAttribute('aria-pressed','false'));};
el('next').onclick=()=>{const open=el('steps').hidden;el('steps').hidden=!open;el('next').setAttribute('aria-expanded',String(open));set('next',open?'Hide next steps':'See next steps →')};
el('expand').onclick=()=>{const entries=Array.from(document.querySelectorAll('details'));const expand=entries.some(e=>!e.open);entries.forEach(e=>e.open=expand);set('expand',expand?'Collapse all':'Expand all')};
el('list').addEventListener('toggle',()=>set('expand',Array.from(document.querySelectorAll('details')).every(d=>d.open)?'Collapse all':'Expand all'),true);
new ResizeObserver(()=>draw()).observe(el('graph'));
load();
