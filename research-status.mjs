// Read-only operational status. Registered subscription proof is never persisted.
const ENDPOINT='https://kdvkbkdfnrwvrbugpnaq.supabase.co/functions/v1/shunx-push/read-research-status';
export const MAX_STATUS_AGE_MS=5*60*60*1000;
const STATES=new Set(['REPORT_READY','NO_RELEVANT_HEADLINES','PARTIAL','UNAVAILABLE']);
const CANDIDATES=new Set(['ELIGIBLE_AT_RUN','NO_NOTICE_IN_SCREEN','UNCONFIRMED']);
const TIME=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|\+00:00)$/;
const RUN=/^[1-9][0-9]{0,19}$/;
function time(s,nullable=false){
 if(s===null&&nullable)return null;
 if(typeof s!=='string'||!TIME.test(s))throw Error('STATUS_SCHEMA');
 const t=Date.parse(s);if(!Number.isFinite(t))throw Error('STATUS_SCHEMA');return t;
}
export function validateStatus(body,now=Date.now()){
 if(!body||Object.keys(body).sort().join(',')!=='schema,status'||body.schema!==1)throw Error('STATUS_SCHEMA');
 if(body.status===null)return null;
 const v=body.status;
 if(!v||Object.keys(v).sort().join(',')!=='candidate,lastSuccessAt,observedAt,processedAt,runId,state'||typeof v.runId!=='string'||!RUN.test(v.runId)||!STATES.has(v.state)||!CANDIDATES.has(v.candidate))throw Error('STATUS_SCHEMA');
 const p=time(v.processedAt),o=time(v.observedAt,true),last=time(v.lastSuccessAt,true);
 if(p>now||o!==null&&(o>p||p-o>86400000)||last!==null&&last>p)throw Error('STATUS_TIME');
 if(['REPORT_READY','NO_RELEVANT_HEADLINES'].includes(v.state)&&(o===null||last!==p))throw Error('STATUS_SCHEMA');
 if(v.candidate==='ELIGIBLE_AT_RUN'&&v.state!=='REPORT_READY'||['PARTIAL','UNAVAILABLE'].includes(v.state)&&v.candidate!=='UNCONFIRMED')throw Error('STATUS_SCHEMA');
 return {...v,processed:p,observed:o,lastSuccess:last};
}
export function acceptStatus(previous,next){
 if(!previous)return next;
 if(!next||BigInt(next.runId)<BigInt(previous.runId)||next.processed<previous.processed)throw Error('STATUS_ROLLBACK');
 if(next.runId===previous.runId&&JSON.stringify(next)!==JSON.stringify(previous))throw Error('STATUS_CONFLICT');
 return next;
}
export async function requestStatus(subscription,{now=Date.now(),fetcher=fetch,cryptoApi=crypto}={}){
 const data=subscription?.toJSON?.(),auth=data?.keys?.auth,endpoint=subscription?.endpoint;
 if(typeof auth!=='string'||! /^[A-Za-z0-9_-]{22}$/.test(auth)||typeof endpoint!=='string'||endpoint.length>2048)throw Error('DEVICE_UNAVAILABLE');
 const timestamp=Math.floor(now/1000),encoder=new TextEncoder();
 const key=await cryptoApi.subtle.importKey('raw',encoder.encode(auth),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=await cryptoApi.subtle.sign('HMAC',key,encoder.encode('shunx-research-status-v1\n'+timestamp+'\n'+endpoint));
 const proof=Array.from(new Uint8Array(sig),b=>b.toString(16).padStart(2,'0')).join('');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
 try{
  const r=await fetcher(ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({app:'shunx-lite',schema:1,timestamp,proof}),cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:controller.signal});
  if(r.status===401||r.status===403)throw Error('DEVICE_UNAVAILABLE');
  if(!r.ok)throw Error('STATUS_NETWORK');
  const raw=await r.text();if(raw.length>4096)throw Error('STATUS_SCHEMA');
  return validateStatus(JSON.parse(raw),Date.now());
 }finally{clearTimeout(timer);}
}
export function statusMessage(v,now=Date.now(),failed=false){
 if(!v)return {state:'unavailable',message:'最新の分析状態は未取得です。',times:'',candidate:''};
 const stale=now-v.processed>MAX_STATUS_AGE_MS;
 const format=t=>t===null?'未確認':new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t)+' JST';
 const label={REPORT_READY:'今回の分析レポート作成済み',NO_RELEVANT_HEADLINES:'今回の探索で関連見出しなし',PARTIAL:'一部の情報・分析が未確認',UNAVAILABLE:'今回の処理結果を確認できません'}[v.state];
 const cand={ELIGIBLE_AT_RUN:'この実行時点で購入検討候補あり（現在の条件は未確認）',NO_NOTICE_IN_SCREEN:'この実行の探索範囲では通知対象なし',UNCONFIRMED:'候補の有無は未確認'}[v.candidate];
 return {state:failed?'fallback':stale?'stale':v.state.toLowerCase(),message:(failed?'取得に失敗しました。前回取得値：':stale?'更新遅延・未更新：':'')+label,
  times:'分析処理：'+format(v.processed)+' / 情報基準：'+format(v.observed)+' / 最終正常：'+format(v.lastSuccess),
  candidate:failed||stale?'現在の候補状態は未確認です。':cand};
}
export function mount(doc,win,nav,{reader=requestStatus,clock=()=>Date.now()}={}){
 const get=id=>doc.getElementById(id),out=get('research-status'),times=get('research-times'),cand=get('research-candidate-state'),button=get('research-refresh');
 if(!out||!times||!cand||!button)return;
 let latest=null,busy=false,lastAttempt=-Infinity,failed=false;
 const unlocked=()=>get('app-lock')?.hidden===true;
 function paint(v){out.dataset.state=v.state;out.textContent=v.message;times.textContent=v.times;cand.textContent=v.candidate;}
 async function refresh(force=false){
  if(!unlocked()||doc.visibilityState==='hidden'||busy)return;
  if(!force&&clock()-lastAttempt<60000){paint(statusMessage(latest,clock(),failed));return;}
  busy=true;button.disabled=true;lastAttempt=clock();
  try{
   const registration=await nav.serviceWorker?.getRegistration?.();
   const subscription=await registration?.pushManager?.getSubscription();
   if(!subscription)throw Error('DEVICE_UNAVAILABLE');
   const next=await reader(subscription,{now:clock()});
   latest=acceptStatus(latest,next);failed=false;
   if(unlocked())paint(statusMessage(latest,clock()));
  }catch(error){
   if(error?.message==='DEVICE_UNAVAILABLE'){
    latest=null;failed=true;
    if(unlocked())paint({state:'unauthorized',message:'登録済み端末を確認できません。設定の通知診断をご確認ください。',times:'',candidate:''});
   }else{
    failed=true;if(unlocked())paint(latest?statusMessage(latest,clock(),true):{state:'unavailable',message:'分析状態の取得に失敗しました。候補の有無は未確認です。',times:'',candidate:''});
   }
  }finally{busy=false;button.disabled=false;}
 }
 button.addEventListener('click',()=>refresh(true));
 win.addEventListener('shunx-local-screen-unlocked',()=>refresh(true));
 win.addEventListener('focus',()=>refresh());
 doc.addEventListener('visibilitychange',()=>{if(doc.visibilityState==='visible')return refresh();});
 win.setInterval?.(()=>{if(unlocked()&&latest&&!busy&&doc.visibilityState==='visible')paint(statusMessage(latest,clock(),failed));},60000);
 if(unlocked())void refresh(true);
 return {refresh};
}
if(typeof document!=='undefined'&&typeof window!=='undefined'&&typeof navigator!=='undefined')mount(document,window,navigator);
