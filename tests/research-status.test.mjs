import {test} from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {validateStatus,acceptStatus,requestStatus,statusMessage,mount,MAX_STATUS_AGE_MS} from '../research-status.mjs';
const now=Date.parse('2026-12-13T12:00:00Z'),at=new Date(now-1000).toISOString();
const sample={schema:1,status:{runId:'123',processedAt:at,observedAt:at,lastSuccessAt:at,state:'REPORT_READY',candidate:'ELIGIBLE_AT_RUN'}};
test('fresh/old/partial state is distinct and extra fields rejected',()=>{
 const r=validateStatus(sample,now);assert.match(statusMessage(r,now).candidate,/実行時点/);
 assert.equal(statusMessage(r,now+MAX_STATUS_AGE_MS+1).state,'stale');assert.match(statusMessage(r,now+MAX_STATUS_AGE_MS+1).candidate,/未確認/);
 assert.equal(statusMessage(r,now,true).state,'fallback');assert.match(statusMessage(r,now,true).candidate,/未確認/);
 const partial=validateStatus({schema:1,status:{...sample.status,state:'PARTIAL',candidate:'UNCONFIRMED',lastSuccessAt:null}},now);
 assert.equal(statusMessage(partial,now).state,'partial');
 assert.throws(()=>validateStatus({schema:1,status:{...sample.status,ticker:'PRIVATE'}},now));
 assert.throws(()=>validateStatus({schema:1,status:{...sample.status,state:'PARTIAL'}},now));
 assert.equal(validateStatus({schema:1,status:null},now),null);
 assert.throws(()=>acceptStatus(r,{...r,runId:'122'}));assert.throws(()=>acceptStatus(r,{...r,candidate:'UNCONFIRMED'}));
});
test('only short-lived proof sent, no raw subscription or mutation',async()=>{
 const calls=[],sub={endpoint:'https://web.push.apple.com/synthetic',toJSON:()=>({keys:{auth:'A'.repeat(22)}})};
 const result=await requestStatus(sub,{now,cryptoApi:webcrypto,fetcher:async(url,opt)=>{calls.push({url,opt});return new Response(JSON.stringify(sample));}});
 assert.equal(result.runId,'123');assert.equal(calls.length,1);
 const {url,opt}=calls[0],body=JSON.parse(opt.body);assert.match(url,/read-research-status$/);assert.equal(opt.cache,'no-store');assert.equal(opt.credentials,'omit');
 assert.deepEqual(Object.keys(body).sort(),['app','proof','schema','timestamp']);assert.match(body.proof,/^[a-f0-9]{64}$/);
 assert.doesNotMatch(opt.body,/synthetic|AAAAAAAAAA/);
});
test('PIN gate, foreground refresh, and failed reads preserve historical status without current candidate',async()=>{
 const elements=new Map(),listeners={},docEvents={};
 const get=id=>{if(!elements.has(id))elements.set(id,{hidden:false,dataset:{},textContent:'',disabled:false,addEventListener(k,fn){this[k]=fn;}});return elements.get(id);};
 const doc={getElementById:get,visibilityState:'visible',addEventListener(k,fn){docEvents[k]=fn;}},win={addEventListener(k,fn){listeners[k]=fn;},setInterval(){}};
 const nav={serviceWorker:{getRegistration:async()=>({pushManager:{getSubscription:async()=>({})}})}};
 let reads=0,fail=false,t=now;
 const controller=mount(doc,win,nav,{clock:()=>t,reader:async()=>{reads++;if(fail)throw Error('network');return validateStatus(sample,now);}});
 await controller.refresh(true);assert.equal(reads,0);
 get('app-lock').hidden=true;await listeners['shunx-local-screen-unlocked']();assert.equal(reads,1);assert.match(get('research-candidate-state').textContent,/実行時点/);
 await listeners.focus();assert.equal(reads,1);
 fail=true;t+=61000;await docEvents.visibilitychange();assert.equal(reads,2);assert.match(get('research-status').textContent,/前回取得値/);assert.match(get('research-candidate-state').textContent,/未確認/);
});
