// Local read-only replay. Run with node replay.cjs <LastCleared checkout>.
// Uses the checkout's installed esbuild and unmodified assessment code. No network.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2] || path.join(__dirname,'../..'));
const file=n=>path.join(__dirname,n);
const records=require('./records.json');
const build=require(require.resolve('esbuild',{paths:[root]})).buildSync({
 entryPoints:[path.join(root,'src/core/calculate.ts')],bundle:true,write:false,platform:'node',format:'cjs'
});
const api={};new Function('module',build.outputFiles[0].text)(api);
const {assessChange}=api.exports;
const lines=fs.readFileSync(file('fields.tsv'),'utf8').trim().split(/\r?\n/).slice(1);
const history=[],results=[];
for(const line of lines){
 const [id,field,unit,before,after,expected]=line.split('\t');
 const v=records.findIndex(r=>r.id===id),src=records[v],prev=records[v-1];
 const kind=unit==='boolean'?'boolean':'number';
 // Analyst classifications only. No manufacturer sensitivity or internal limits supplied.
 const sensitivity=field.includes('age')||field.includes('listed')?'standard':'algorithm';
 const c={id:field,name:field,kind,unit:kind==='number'?unit:undefined,clearedValue:before,sensitivity};
 const baseline={id:'Control-IQ',version:v,revision:1,clearanceNumber:prev.id,clearedOn:prev.date,characteristics:[c]};
 const change={id:id+' '+field,baselineId:baseline.id,baselineVersion:v,baselineRevision:1,
 characteristicId:field,startingValue:before,newValue:after,unit:c.unit,revision:1,lifecycle:'submitted',answers:[]};
 const older=history.filter(h=>h.characteristicId===field);
 if(older.length)assert.equal(older.at(-1).newValue,before);
 // Previous comparisons are included as previous-version data to exercise version filtering.
 // No synthetic reviewer, documented decision, Jira issue or regulatory answer is supplied.
 const input={baseline,change,changes:[...history,change],decisions:[],reopenEvents:[],ledgerVersion:v};
 const r=assessChange({...input,requireQuestions:false}),full=assessChange(input);
 const changed=before!==after;
 assert.deepEqual(r.changesIncluded,[]);
 assert.equal(r.currentValue,before);
 assert.equal(full.state,'cannot_assess');
 assert(full.reasonCodes.includes('QUESTIONS_INCOMPLETE'));
 assert.equal(r.decisionsToReopen.length,0);
 assert(!r.reasonCodes.includes('OVER_LIMIT'));
 if(kind==='number'){
   assert.equal(Number(after)-Number(before),Number(expected));
   for(const result of [r,full]){
    assert.notEqual(result.total,null);assert.notEqual(result.thisChange,null);
    assert.equal(Number(result.thisChange),Number(expected));assert.equal(Number(result.total),Number(expected));
   }
   if(!changed) for(const result of [r,full]){
     assert(!result.reasonCodes.includes('WITHIN_LIMIT'));
     assert(result.reasonCodes.includes('NO_VALUE_CHANGE'));
   }
   assert(r.reasonCodes.includes(changed?'NO_LIMIT_SET':'NO_VALUE_CHANGE'));
 }else{
   assert.equal(r.total,null);assert.equal(r.thisChange,null);assert(r.reasonCodes.includes('NOT_A_NUMBER_KIND'));
 }
 if(changed)assert.equal(r.state,'held');
 results.push({predicate:prev.id,record:id,date:src.date,field,unit,before,after,expected,
 step:r.thisChange,total:r.total,olderSameField:older.length,included:r.changesIncluded.length,
 sensitivity,preview:r.state,reasons:r.reasonCodes.join('|'),full:full.state,fullReasons:full.reasonCodes.join('|'),
 source:src.pdf+'#page='+src.page});
 history.push({...change,isPastChange:true,recordedAt:src.date});
}
assert.equal(results.length,23);
assert.equal(results.filter(r=>r.unit!=='boolean').length,19);
assert.equal(results.filter(r=>r.before===r.after).length,9);
assert.equal(results.filter(r=>r.olderSameField>0).length,5);
const fields=Object.keys(results[0]);
const csv=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
fs.writeFileSync(file('results.csv'),[fields.join(','),...results.map(row=>fields.map(f=>csv(row[f])).join(','))].join('\r\n')+'\r\n');
console.log('All assertions passed',results.length);
console.log(results.reduce((a,r)=>{let k=r.reasons+' '+r.preview;a[k]=(a[k]||0)+1;return a},{}));
console.table(results.filter(r=>r.field.includes('minimum age')).map(({record,field,step,total,olderSameField,included})=>({record,field,step,total,olderSameField,included})));
