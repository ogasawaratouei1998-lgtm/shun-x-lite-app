import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import vm from 'node:vm';import {validateProgress,mount,MAX_PROGRESS_AGE_MS} from '../progress.mjs';
const load=n=>readFileSync(new URL('../'+n,import.meta.url),'utf8');
const data=()=>JSON.parse(load('public-progress.json'));
test('three main features, unique IDs, no synthetic chart or private data',()=>{
 const h=load('index.html'),s=load('style.css');
 for(const id of ['purchase-alert','home','approvals','settings'])assert.ok(h.includes('id="'+id+'"'));
 assert.doesNotMatch(h,/id="graph-demo"/);
 const ids=[...h.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);assert.equal(new Set(ids).size,ids.length);
 for(const match of h.matchAll(/aria-(?:labelledby|controls)="([^"]+)"/g))for(const id of match[1].split(/\s+/))assert.ok(ids.includes(id),id);
 assert.match(s,/color-scheme:light/);assert.match(h,/購入検討候補/);assert.doesNotMatch(h,/米国市場/);
});
test('schema 2 accepts only six audited operational checks',()=>{
 const d=data(),now=Date.parse(d.observed_at);
 assert.equal(validateProgress(d,now).verified,3);
 assert.equal(validateProgress(d,now+MAX_PROGRESS_AGE_MS).stale,false);
 assert.equal(validateProgress(d,now+MAX_PROGRESS_AGE_MS+1).stale,true);
 for(const v of [{...d,secret:'x'},{...d,counts:{}},{...d,checks:[true]},{...d,checks:[true,true,1,false,false,false]},{...d,observed_at:'2026-12-16T00:00:00.000Z'},{...d,focus:'x'.repeat(101)}])assert.throws(()=>validateProgress(v,now));
 assert.throws(()=>validateProgress({...d,observed_at:'invalid'},now));
});
test('retired manual request is not exposed or wired',()=>{assert.doesNotMatch(load('index.html'),/ticker-request|ticker-submit|SHUNX-TICKER/);assert.doesNotMatch(load('progress.mjs'),/requestUrl|SHUNX-TICKER|win\.open/);});
test('offline shell excludes the live aggregate, version and private API',async()=>{
 const handlers={},lookups=[],opened=[];const home='https://example.test/shun-x-lite-app/';
 const self={location:{origin:new URL(home).origin},registration:{scope:home},addEventListener:(k,f)=>handlers[k]=f};
 vm.runInNewContext(load('sw.js'),{self,URL,Set,Promise,Response,fetch:async()=>{throw Error('offline')},caches:{open:async key=>{opened.push(key);return {match:async x=>{lookups.push(x);return 'cached-shell'}}}}});
 const run=async(url,mode='navigate')=>{let p;handlers.fetch({request:{url,method:'GET',mode},respondWith:x=>p=x});return p?await p:undefined};
 assert.equal(await run(home+'?app=v34'),'cached-shell');assert.deepEqual(lookups,[home]);assert.deepEqual(opened,['shunx-pages-preview-v34']);
 for(const path of ['version.json?check=1','public-progress.json?check=1','api/private','?secret=1'])assert.equal(await run(home+path,'cors'),undefined);
 assert.match(load('sw.js'),/progress\.mjs\?v=33/);assert.match(load('index.html'),/progress\.mjs\?v=33/);assert.match(load('index.html'),/id="live-progress"/);assert.match(load('index.html'),/id="completion-meter"/);assert.match(load('app.js'),/model\.js\?v=31/);
});

test('progress refresh retains newer verified session data on rollback or conflicting same timestamp',async()=>{
 const ids=['completion-percent','progress-status','progress-freshness','live-progress','completion-checklist','completion-meter','completion-summary','improvement-current','progress-refresh'];
 const make=()=>({dataset:{},children:[],callbacks:{},hidden:false,textContent:'',append(...a){this.children.push(...a)},replaceChildren(){this.children=[]},setAttribute(){},removeAttribute(){},addEventListener(k,f){this.callbacks[k]=f}});
 const elements=Object.fromEntries(ids.map(id=>[id,make()]));
 const d=data();d.observed_at=new Date(Date.now()-1000).toISOString();
 const earlier={...d,observed_at:new Date(Date.parse(d.observed_at)-1000).toISOString(),counts:{...d.counts,research:1,annual:1}};
 const conflict={...d,counts:{...d.counts,research:d.counts.research-1,annual:Math.min(d.counts.annual,d.counts.research-1)}};
 const queue=[d,earlier,conflict,d];
 const doc={getElementById:id=>elements[id],createElement:make,addEventListener(){}};
 mount(doc,{setInterval(){}},async()=>({ok:true,json:async()=>queue.shift()}));
 await new Promise(r=>setImmediate(r));
 assert.equal(elements['progress-status'].dataset.state,'published');
 const number=()=>elements['live-progress'].children[0].children[0].children[1].textContent;
 assert.equal(number(),d.counts.research+'件');
 for(let i=0;i<2;i++){
  await elements['progress-refresh'].callbacks.click();
  assert.equal(elements['progress-status'].dataset.state,'fallback');
  assert.equal(number(),d.counts.research+'件');
  assert.match(elements['progress-freshness'].textContent,/前回取得値/);
 }
 await elements['progress-refresh'].callbacks.click();
 assert.equal(elements['progress-status'].dataset.state,'published');
});

test('audit ring shows evidence coverage, not total completion',()=>{
 const h=load('index.html'),s=load('style.css'),p=load('progress.mjs'),d=data();
 assert.match(h,/開発・稼働の確認状況/);assert.match(h,/リアルタイム稼働率ではありません/);
 assert.match(h,/id="completion-percent"/);assert.match(s,/\.progress-ring-value/);assert.match(p,/stroke-dasharray/);
 const v=validateProgress(d,Date.parse(d.observed_at));assert.equal(v.verified,3);assert.equal(v.total,6);assert.equal(v.stale,false);
 assert.deepEqual(v.checks,[true,true,true,false,false,false]);
});
