// Only input rows on stdin. No access to expected values is required.
const path=require('node:path'),fs=require('node:fs'),cp=require('node:child_process')
const root=path.resolve(process.argv[2]),version='1d025b5ee4679047ba582da9c5ee998adc7067ea'
const git=(...args)=>cp.execFileSync('git',['-c','safe.directory='+root.replaceAll('\\','/'),'-C',root,...args],{encoding:'utf8'})
const ts=require(require.resolve('typescript',{paths:[root]}))
const cache={}
function core(name){
 if(!/^\.\/[a-zA-Z0-9_-]+$/.test(name))throw Error(name)
 if(cache[name])return cache[name]
 const src=git('show',version+':src/core/'+name.slice(2)+'.ts')
 const js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 const exports=cache[name]={}
 new Function('require','exports',js)(core,exports)
 return exports
}
const {assessChange}=core('./calculate')
const rows=JSON.parse(fs.readFileSync(0,'utf8')),history=[],results=[]
for(const r of rows){
 const prior=rows.some(x=>x.id===r.predicate&&x.family===r.family)
 const v=prior?2:1
 // Standard sensitivity isolates arithmetic. No company limits, answers or decisions.
 const field={id:r.field,name:r.field,unit:r.unit,kind:'number',sensitivity:'standard',clearedValue:r.before}
 const baseline={id:r.family,version:v,revision:1,clearanceNumber:r.predicate,characteristics:[field]}
 const change={id:r.key,baselineId:r.family,baselineVersion:v,baselineRevision:1,characteristicId:r.field,unit:r.unit,startingValue:r.before,newValue:r.after,lifecycle:'submitted',revision:1,answers:[]}
 const earlier=history.filter(x=>x.baselineId===r.family&&x.baselineVersion<v&&x.characteristicId===r.field)
 const input={change,baseline,changes:[...earlier,change],decisions:[],reopenEvents:[],ledgerVersion:v}
 const run=requireQuestions=>{
   const a=assessChange({...input,requireQuestions})
   return {step:a.thisChange,total:a.total,current:a.currentValue,codes:a.reasonCodes,state:a.state,included:a.changesIncluded}
 }
 results.push({key:r.key,earlier:earlier.map(x=>x.id),preview:run(false),full:run(true)})
 history.push({...change,isPastChange:true})
}
console.log(JSON.stringify({version,results},null,2))
