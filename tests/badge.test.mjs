import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../app.js',import.meta.url),'utf8').replace(/^import[^\n]*\n/,'');
function fixture({permission='granted',api=true,fail=false}={}){
 const els=new Map(),calls=[];let notifications=0,registered=0;
 const element=id=>{if(!els.has(id))els.set(id,{id,callbacks:{},addEventListener(k,f){this.callbacks[k]=f;},textContent:'',disabled:false});return els.get(id);};
 const document={getElementById:element,querySelectorAll:()=>[],addEventListener(){}};
 const registration={async showNotification(){notifications++;}};
 const navigator={serviceWorker:{addEventListener(){},register(){registered++;return Promise.resolve(registration);},ready:Promise.resolve(registration)},...(api?{async setAppBadge(n){calls.push(n);if(fail)throw Error('DENIED');},async clearAppBadge(){calls.push(0);}}:{})};
 const window={isSecureContext:true,Notification:{},location:{hash:''},addEventListener(){}};
 const Notification={permission};
 new Function('document','navigator','window','Notification','canTest',source)(document,navigator,window,Notification,(s,r,p)=>s&&r&&p==='granted');
 return {calls,element,registered:()=>registered,notifications:()=>notifications,ready:window.__shunxWorkerReady};
}
test('badge local test and explicit acknowledgement never send or change subscription',async()=>{
 const f=fixture();await f.ready;assert.deepEqual(f.calls,[]);
 await f.element('badge-test').callbacks.click();assert.deepEqual(f.calls,[1]);assert.match(f.element('badge-status').textContent,/ホーム画面/);
 await f.element('badge-clear').callbacks.click();assert.deepEqual(f.calls,[1,0]);assert.equal(f.notifications(),0);assert.equal(f.registered(),1);
});
test('unsupported and refused badge API handled without false success',async()=>{
 const a=fixture({api:false});await a.ready;assert.equal(a.element('badge-test').disabled,true);await a.element('badge-clear').callbacks.click();assert.match(a.element('badge-status').textContent,/利用できません/);
 const b=fixture({fail:true});await b.ready;await b.element('badge-test').callbacks.click();assert.match(b.element('badge-status').textContent,/失敗/);
 const c=fixture({permission:'denied'});await c.ready;await c.element('badge-test').callbacks.click();assert.deepEqual(c.calls,[]);
});
