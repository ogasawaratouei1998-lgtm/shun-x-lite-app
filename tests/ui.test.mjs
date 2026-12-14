import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const load=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const script=load('enrollment.js');
const body=script.replace(/^import[^\n]*\n/,'');
const evaluate=new Function('document','navigator','window','Notification','prepare','register','unregister','recoverSubscription','thirdDisplayTest','inspectRemote',body);
async function screen({standalone=true,permission='granted',health=true,hasSubscription=true,sharedWorker=false,remoteTests=null}={}){
 const ids=['push-prepare','push-enroll','push-repair','push-remove','push-remote-test','push-inspect','push-diagnose','pairing-code','remote-code','enroll-status','enroll-guidance','remote-test-status','inspect-status','diagnose-status'];
 const elements=Object.fromEntries(ids.map(id=>[id,{id,value:'',textContent:'',disabled:false,callbacks:{},setAttribute(){},addEventListener(type,fn){this.callbacks[type]=fn;}}]));
 const document={getElementById:id=>elements[id]};
 const manager={subscribe:async()=>({}),getSubscription:async()=>hasSubscription?({endpoint:'https://web.push.apple.com/synthetic'}):null};
 const reg={pushManager:manager,update:async()=>{},getNotifications:async()=>[]};
 let registrations=0;
 const navigator={userAgent:'Mozilla iPhone',standalone,serviceWorker:{register:async()=>{registrations++;return reg}}};
 const Notification={permission};
 const window={isSecureContext:true,Notification,matchMedia:()=>({matches:standalone}),addEventListener(){}};
 if(sharedWorker)window.__shunxWorkerReady=Promise.resolve(reg);
 let count=0,received=null,remote=0,inspections=0,repairs=0;
 evaluate(document,navigator,window,Notification,async()=>{if(!health)throw Error('ENROLLMENT_UNAVAILABLE');return new Uint8Array(65)},async args=>{count++;received=args;return {registered:true}},async()=>({localRevoked:true,serverConfirmed:true}),async({code})=>{repairs++;assert.equal(code,'A'.repeat(43));return {repaired:true,deviceMatches:true,deliveryConfirmed:false}},async({code})=>{remote++;assert.equal(code,'A'.repeat(43));return {accepted:true,deliveryConfirmed:false}},async({code,endpoint})=>{inspections++;assert.equal(code,'A'.repeat(43));assert.match(endpoint,/web.push.apple.com/);return {deviceRegistered:true,deviceMatches:true,tests:{first:'accepted',second:'accepted',third:'not_attempted'},remoteTests,deliveryConfirmed:false};});
 await new Promise(r=>setImmediate(r));
 return {elements,window,getRegistrations:()=>registrations,getCount:()=>count,getReceived:()=>received,getRemote:()=>remote,getInspections:()=>inspections,getRepairs:()=>repairs,click:async id=>elements[id].callbacks.click()};
}
test('notification controls are always interactive and report missing steps',async()=>{
 const v=await screen({permission:'default'});
 assert.equal(v.elements['push-enroll'].disabled,false);
 await v.click('push-enroll');
 assert.match(v.elements['enroll-status'].textContent,/通知の許可|登録できません/);
 assert.equal(v.getCount(),0);
});
test('iPhone Safari tab explains requirement instead of silent button',async()=>{
 const v=await screen({standalone:false});
 await v.click('push-enroll');
 assert.match(v.elements['enroll-status'].textContent,/ホーム画面に追加/);
 assert.equal(v.getCount(),0);
});
test('standalone granted app sends only explicitly entered pairing code',async()=>{
 const v=await screen();
 assert.equal(v.elements['push-prepare'].disabled,false);
 assert.equal(v.elements['pairing-code'].disabled,false);
 v.elements['pairing-code'].value='A'.repeat(43);
 v.elements['pairing-code'].callbacks.input();
 await v.click('push-enroll');
 assert.equal(v.getCount(),1);
 assert.equal(v.getReceived().code,'A'.repeat(43));
 assert.equal(v.elements['pairing-code'].value,'');
 assert.match(v.elements['enroll-status'].textContent,/登録に成功/);
});
test('server closed remains visible without submitting enrollment',async()=>{
 const v=await screen({health:false});
 assert.match(v.elements['enroll-status'].textContent,/登録を受け付けていません/);
 await v.click('push-enroll');
 assert.equal(v.getCount(),0);
});
test('public shell matches versioned script, cache and module and exposes no server secrets',()=>{
 const html=load('index.html'),sw=load('sw.js');
 assert.match(html,/boot\.js/);assert.match(html,/enrollment\.js\?v=32/);
 assert.match(sw,/shunx-pages-preview-v32/);
 assert.match(sw,/browser-registration\.js/);
 assert.match(sw,/boot\.js/);
 for(const t of [html,sw,script,load('boot.js')])assert.doesNotMatch(t,/SHUNX_PUSH_SEED|SUPABASE_SERVICE_ROLE_KEY|SHUNX_PUSH_DISPATCH/);
});

test('iPhone form labels and actions have explicit block layout and versioned assets',()=>{const css=load('style.css'),html=load('index.html'),sw=load('sw.js');assert.match(css,/#settings \.panel label\{display:block/);assert.match(css,/#settings \.panel button\{display:block;width:100%/);assert.match(html,/アプリ版：v32/);assert.match(html,/id="reload-app"/);assert.match(html,/id="enable"/);assert.match(html,/id="push-repair"/);assert.match(sw,/self\.skipWaiting\(\)/);});

test('remote delivery is never triggered by startup or by merely registering',async()=>{const v=await screen();assert.equal(v.getRemote(),0);v.elements['pairing-code'].value='A'.repeat(43);await v.click('push-enroll');assert.equal(v.getRemote(),0);});
test('remote physical delivery test requires explicit button and pairing code',async()=>{const v=await screen();await v.click('push-remote-test');assert.equal(v.getRemote(),0);v.elements['remote-code'].value='A'.repeat(43);await v.click('push-remote-test');assert.equal(v.getRemote(),1);assert.match(v.elements['remote-test-status'].textContent,/iPhoneに届いたか/);assert.equal(v.elements['remote-code'].value,'');});
test('remote physical test refuses unapproved notification permission',async()=>{const v=await screen({permission:'default'});v.elements['remote-code'].value='A'.repeat(43);await v.click('push-remote-test');assert.equal(v.getRemote(),0);});

test('missing remote test code is reported adjacent to the button and never triggers dispatch',async()=>{const v=await screen();await v.click('push-remote-test');assert.equal(v.getRemote(),0);assert.match(v.elements['remote-test-status'].textContent,/43文字|まだ送信していません/);assert.doesNotMatch(v.elements['remote-test-status'].textContent,/送信を受理/);});
test('remote test reports iPhone non-standalone restriction in the nearby status',async()=>{const v=await screen({standalone:false});v.elements['remote-code'].value='A'.repeat(43);await v.click('push-remote-test');assert.equal(v.getRemote(),0);assert.match(v.elements['remote-test-status'].textContent,/ホーム画面/);});
test('remote test has independent dedicated input and always-on fallback',()=>{const h=load('index.html'),b=load('boot.js'),e=load('enrollment.js');assert.match(h,/id="remote-code"/);assert.match(h,/for="remote-code"/);assert.match(b,/push-remote-test/);assert.match(b,/remote-test-status/);assert.match(e,/remoteMessage\('ボタン操作を受け付けました/);});

test('local notification diagnostics never dispatch a remote message',async()=>{const v=await screen();await v.click('push-diagnose');assert.equal(v.getRemote(),0);assert.match(v.elements['diagnose-status'].textContent,/通知許可済み|遠隔送信なし/);});
test('declarative WebKit push has an explicit matching service worker display path',()=>{const sw=load('sw.js');assert.ok(sw.includes('p?.web_push===8030'));assert.match(sw,/shunx-remote-connectivity-v2/);assert.match(sw,/showNotification/);});
test('PWA frontend uses separate owner-initiated second display attempt',()=>{const adapter=load('browser-registration.js'),en=load('enrollment.js'),html=load('index.html');assert.match(adapter,/export async function secondDisplayTest/);assert.match(adapter,/testVersion:2/);assert.ok(en.includes('thirdDisplayTest({code})'));assert.match(html,/id="push-diagnose"/);});


test('owner device inspection compares server registration without sending notification',async()=>{
 const v=await screen();
 await v.click('push-inspect');assert.equal(v.getInspections(),0);assert.match(v.elements['inspect-status'].textContent,/43文字/);
 v.elements['remote-code'].value='A'.repeat(43);
 await v.click('push-inspect');assert.equal(v.getInspections(),1);assert.equal(v.getRemote(),0);
 assert.match(v.elements['inspect-status'].textContent,/一致しています/);assert.match(v.elements['inspect-status'].textContent,/第3回：未送信/);
 assert.match(v.elements['inspect-status'].textContent,/遠隔送信なし/);
});
test('inspection control is included in startup fallback and versioned shell',()=>{const h=load('index.html'),s=load('sw.js'),b=load('boot.js');assert.match(h,/id="push-inspect"/);assert.match(h,/id="inspect-status"/);assert.match(b,/push-inspect/);assert.match(s,/shunx-pages-preview-v32/);});

test('missing local subscription is repaired only on an explicit owner tap, without sending',async()=>{
 const v=await screen();assert.equal(v.getRepairs(),0);assert.equal(v.getRemote(),0);
 await v.click('push-repair');assert.equal(v.getRepairs(),0);assert.match(v.elements['enroll-status'].textContent,/43文字/);
 v.elements['pairing-code'].value='A'.repeat(43);
 await v.click('push-repair');assert.equal(v.getRepairs(),1);assert.equal(v.getRemote(),0);
 assert.match(v.elements['enroll-status'].textContent,/復旧登録が完了/);
 assert.equal(v.elements['pairing-code'].value,'');
});
test('third remote test confirms matching local and server endpoints before sending',async()=>{
 const v=await screen();v.elements['remote-code'].value='A'.repeat(43);
 await v.click('push-remote-test');assert.equal(v.getInspections(),1);assert.equal(v.getRemote(),1);
});

test('premium preview retains every existing notification operation and hides private data',()=>{
 const html=load('index.html'),css=load('style.css'),app=load('app.js');
 for(const id of ['push-prepare','push-enroll','push-repair','push-remove','push-inspect','push-diagnose','push-remote-test','remote-code','pairing-code','reload-app','enroll-status']){
   assert.ok(html.includes('id="'+id+'"'),'missing '+id);
 }
 assert.match(html,/購入検討候補/);
 assert.match(html,/個別銘柄の評価・株価は非公開/);
 assert.match(html,/アプリ版：v32/);
 assert.doesNotMatch(html,/src="\.\/account\.js"/);
 assert.doesNotMatch(app,/\/api\/research|fetch\('\/api\//);
 assert.match(css,/--gold:/);
 assert.match(css,/\.bottom-nav/);
 const manifest=JSON.parse(load('manifest.webmanifest'));
 assert.equal(manifest.id,'./');assert.equal(manifest.start_url,'./');assert.equal(manifest.scope,'./');
 assert.ok(manifest.icons.some(x=>x.src==='./icon-180.png'));
});
test('public service worker retains fixed push payload handlers and scoped URLs',()=>{
 const sw=load('sw.js');
 assert.match(sw,/web_push===8030/);
 assert.match(sw,/REMOTE_CONNECTIVITY_TEST/);
 assert.match(sw,/notificationclick/);
 assert.match(sw,/shunx-pages-preview-v32/);
 assert.match(sw,/icon-180\.png/);
});

test('three primary navigation routes and obsolete manual request/demo absent',()=>{const h=load('index.html'),a=load('app.js');const nav=h.match(/<nav class="bottom-nav"[\s\S]*?<\/nav>/)[0];assert.deepEqual([...nav.matchAll(/data-page="([^"]+)"/g)].map(m=>m[1]),['home','approvals','settings']);assert.doesNotMatch(h,/id="ticker-request"|id="demo-research"|id="operations"|id="research"/);assert.doesNotMatch(a,/filterSamples|operationTab|api\.github\.com|Authorization|localStorage/);assert.match(h,/id="alerts-summary"/);assert.match(a,/function openAlert/);assert.match(a,/page\('approvals'\)/);});

test('approval center is notification and manual review only',()=>{const h=load('index.html'),a=load('app.js');assert.match(h,/id="approvals"/);assert.match(h,/承認件数は未取得/);assert.match(h,/GitHubで手動承認/);assert.doesNotMatch(h,/data-demo-decision/);assert.doesNotMatch(a,/data-demo-decision/);assert.match(a,/SHUNX_OPEN_APPROVALS/);assert.doesNotMatch(a,/fetch\([^\n]*approval|localStorage/);});

test('shared worker startup diagnoses missing subscription without registering again or sending',async()=>{
 const v=await screen({sharedWorker:true,hasSubscription:false});
 assert.equal(v.getRegistrations(),0);
 assert.match(v.elements['diagnose-status'].textContent,/有効なプッシュ購読がありません/);
 assert.equal(v.getRepairs(),0);assert.equal(v.getRemote(),0);assert.equal(v.getCount(),0);
});
test('register errors preserve an existing valid subscription; repair reads back same endpoint once',async()=>{
 const src=load('browser-registration.js');
 const adapter=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
 const key=new Uint8Array(65),code='A'.repeat(43);
 let revokes=0;
 const sub={endpoint:'https://web.push.apple.com/synthetic',options:{applicationServerKey:key.buffer},
   toJSON:()=>({endpoint:'https://web.push.apple.com/synthetic',keys:{p256dh:'synthetic',auth:'synthetic'}}),
   unsubscribe:async()=>{revokes++;return true;}};
 const manager={subscribe:async()=>sub,getSubscription:async()=>sub};
 await assert.rejects(adapter.register({manager,key,code,permission:'granted',fetcher:async()=>new Response('{}',{status:409})}),/BACKEND_409/);
 await assert.rejects(adapter.register({manager,key,code,permission:'granted',fetcher:async()=>{throw Error('NETWORK')}}),/NETWORK/);
 assert.equal(revokes,0);
 const calls=[];
 const fetcher=async(url,opts)=>{calls.push(url.split('/').pop());
  assert.equal(JSON.parse(opts.body).code,code);
  return new Response(JSON.stringify(url.endsWith('/repair')?{repaired:true}:
   {deviceRegistered:true,deviceMatches:true,tests:{first:'accepted',second:'accepted',third:'accepted'},deliveryConfirmed:false}));};
 assert.deepEqual(await adapter.recoverSubscription({manager,key,code,permission:'granted',fetcher}),{repaired:true,deviceMatches:true,deliveryConfirmed:false});
 assert.deepEqual(calls,['repair','inspect']);assert.equal(revokes,0);
});

test('owner inspection presents remote receipt categories separately without claiming display',async()=>{
 const v=await screen({remoteTests:{connectivity:'accepted',foreground:'unknown',background:'accepted'}});
 v.elements['remote-code'].value='A'.repeat(43);await v.click('push-inspect');
 const msg=v.elements['inspect-status'].textContent;
 assert.match(msg,/旧アプリ試験/);assert.match(msg,/接続：Apple側受付済み／起動中：結果不明／終了中：Apple側受付済み/);
 assert.match(msg,/表示やバッジ表示を証明するものではありません/);
 assert.equal(v.getInspections(),1);assert.equal(v.getRemote(),0);assert.equal(v.getRepairs(),0);
 const legacy=await screen();legacy.elements['remote-code'].value='A'.repeat(43);await legacy.click('push-inspect');
 assert.match(legacy.elements['inspect-status'].textContent,/管理者遠隔試験の履歴は未取得/);
});
test('browser inspect accepts only known remote receipt states and keeps old response compatible',async()=>{
 const adapter=await import('data:text/javascript;base64,'+Buffer.from(load('browser-registration.js')).toString('base64'));
 const base={deviceRegistered:true,deviceMatches:true,tests:{first:'accepted',second:'accepted',third:'not_attempted'},deliveryConfirmed:false};
 const valid={connectivity:'accepted',foreground:'unknown',background:'claimed'};
 for(const [extra,expected] of [[{},null],[{remoteTests:valid},valid],[{remoteTests:{...valid,background:'unexpected'}},null],[{remoteTests:{connectivity:'accepted'}},null]]){
  const result=await adapter.inspectRemote({code:'A'.repeat(43),endpoint:'https://web.push.apple.com/synthetic',fetcher:async(url,opts)=>{
   assert.match(url,/\/inspect$/);assert.equal(JSON.parse(opts.body).endpoint,undefined);return new Response(JSON.stringify({...base,...extra}));}});
  assert.deepEqual(result.remoteTests,expected);assert.equal(result.deliveryConfirmed,false);
 }
});

test('home screen explains the latest research state and separates unknown from no candidate',()=>{
 const h=load('index.html');
 assert.match(h,/<h2 id="home-title">今日のリサーチ状況<\/h2>/);
 assert.match(h,/購入候補の判定/);
 assert.match(h,/「候補なし」と「候補状態が未確認」は異なります/);
 assert.match(h,/調査対象を絞るための予算条件/);
 assert.match(h,/<span>ホーム<\/span>/);
 assert.match(h,/<span>お知らせ<\/span>/);
});
