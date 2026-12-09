import {canTest} from './model.js?v=27';
const $=id=>document.getElementById(id);
const pages=['home','approvals','settings'];
function page(name){
 if(!pages.includes(name))return;
 for(const id of pages)$(id).hidden=id!==name;
 for(const b of document.querySelectorAll('nav button')){
  if(b.dataset.page===name)b.setAttribute('aria-current','page');
  else b.removeAttribute('aria-current');
 }
 if(name==='approvals')$('alerts-summary').hidden=true;
 window.scrollTo?.({top:0,behavior:'auto'});
}
document.querySelectorAll('nav button').forEach(b=>b.addEventListener('click',()=>page(b.dataset.page)));
document.querySelectorAll('[data-page-link]').forEach(b=>b.addEventListener('click',()=>page(b.dataset.pageLink)));
function openAlert(){
 page('approvals');
 const banner=$('alerts-summary');
 banner.textContent='重要通知から開きました。個別の分析詳細はこの公開画面には表示されません。';
 banner.hidden=false;
}
function openMaterialAlertSection(){
 if(window.location?.hash==='#approvals')page('approvals');
 else if(window.location?.hash==='#alerts')openAlert();
}
window.addEventListener?.('hashchange',openMaterialAlertSection);
if('serviceWorker' in navigator){
 navigator.serviceWorker.addEventListener?.('message',event=>{
  if(event.data?.type==='SHUNX_OPEN_APPROVALS')page('approvals');
  if(event.data?.type==='SHUNX_OPEN_ALERTS')openAlert();
 });
}
openMaterialAlertSection();
$('mode').textContent='進捗表示';
let registration;
const supported=window.isSecureContext&&'serviceWorker' in navigator&&'Notification' in window;
function status(){
 $('push-status').textContent=!supported?'HTTPSのホーム画面アプリまたは対応ブラウザが必要です。'
 :!registration?'通知基盤の起動状態を確認中です。'
 :Notification.permission==='granted'?'この端末の通知は許可済みです。遠隔通知の状態は別途診断できます。'
 :Notification.permission==='denied'?'通知が拒否されています。端末設定をご確認ください。':'この端末では通知がまだ許可されていません。';
 $('enable').disabled=!supported||!registration||Notification.permission==='denied';
 $('test').disabled=!canTest(supported,Boolean(registration),supported?Notification.permission:'denied');
}
$('enable').addEventListener('click',async()=>{
 try{await Notification.requestPermission();window.dispatchEvent(new Event('shunx-notification-permission-changed'));}
 catch{$('notice').textContent='通知許可を取得できませんでした。';}
 status();
});
$('test').addEventListener('click',async()=>{
 try{
  if(!canTest(supported,Boolean(registration),Notification.permission))return;
  await registration.showNotification('SHUN-X',{body:'端末内テスト通知です。投資判断ではありません。',tag:'local-test',data:{path:'./'}});
  $('push-status').textContent='端末内テストを要求しました。表示は実機で確認してください。';
 }catch{$('push-status').textContent='端末内テストに失敗しました。';}
});
window.addEventListener('focus',status);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')status();});
status();
if(supported){
 // One registration promise shared by the enrollment module. Do not
 // unregister, change scope, or force a second update at startup.
 window.__shunxWorkerReady=navigator.serviceWorker.register('./sw.js',{scope:'./'}).then(()=>navigator.serviceWorker.ready);
 window.__shunxWorkerReady.then(r=>{registration=r;status();})
  .catch(()=>{$('push-status').textContent='Service Workerの起動に失敗しました。';});
}

window.__shunxAppBooted=true;
