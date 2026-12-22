const es=require('esbuild'),{chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('fs')
const build=o=>es.buildSync({bundle:true,write:false,...o}).outputFiles[0].text
const backend=build({platform:'node',stdin:{resolveDir:process.cwd(),contents:`
import {MemoryKv} from './src/storage/kv'
import {Repo} from './src/storage/repo'
import {LastClearedService} from './src/services/service'
import {FakeJira} from './test/fakes'
import {loadSample} from './src/sample/sample'
module.exports=async()=>{
const service=new LastClearedService({repo:new Repo(new MemoryKv()),jira:new FakeJira('admin'),actor:{accountId:'admin'}})
await loadSample(service,'DEV')
return service
}`}})
const api={};new Function('module','require',backend)(api,require)
const client=build({platform:'browser',stdin:{resolveDir:require('path').resolve('review'),loader:'ts',contents:fs.readFileSync('review/app.ts','utf8').replace("import { invoke, view } from '@forge/bridge';","const invoke=window.callApp,view={getContext:async()=>({extension:{}})};")}})
;(async()=>{const svc=await api.exports(),before=await svc.repo.snapshot()
const b=await chromium.launch({channel:'chrome',headless:true})
try{
const p=await b.newPage();p.setDefaultTimeout(5000)
p.on('pageerror',e=>console.log(e))
await p.exposeFunction('callApp',async(n,p)=>({ok:true,data:await (n==='ledger'?svc.ledger(p.baselineId,p.characteristicId):svc[n](p))}))
await p.setContent(fs.readFileSync('review/index.html','utf8').replace(/<script.*script>/,'').replace(/<link .*?>/,''))
await p.addStyleTag({path:'review/review.css'});await p.addScriptTag({content:client})
await p.waitForSelector('#graph circle')
for(const width of [1160,780,390,320]){
await p.setViewportSize({width,height:760})
await p.click('#choices button:first-child')
await p.waitForFunction(()=>document.querySelector('#total').textContent.includes('+6'))
assert.equal(await p.locator('details').count(),3)
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
await p.click('#choices button:last-child')
await p.waitForFunction(()=>document.querySelector('#total').textContent.includes('+5'))
await p.click('#next');assert(await p.isVisible('#steps'))
console.log(width,await p.locator('.pill').allTextContents())
}
await p.fill('#value','invalid');await p.click('#run');assert.equal(await p.innerText('#verdict'),'Unable to preview')
await p.fill('#value','15.1');await p.click('#run');await p.waitForFunction(()=>document.querySelector('#total').textContent.includes('+5.1'))
await p.click('#choose');await p.fill('#filter','zzz');assert(await p.isVisible('#empty'));await p.fill('#filter','alarm');assert.equal(await p.locator('#choicesList button:visible').count(),1);await p.click('#choicesList button:visible');await p.waitForFunction(()=>document.querySelector('#title').textContent.includes('alarm')&&!!document.querySelector('#graph circle'))
assert.deepEqual(await svc.repo.snapshot(),before)
console.log('PASS: fixture checks and no writes')
}finally{await b.close()}})()
