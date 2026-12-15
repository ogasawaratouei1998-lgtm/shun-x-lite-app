export const milestones=Object.freeze(["ニュース×ZENITHの通常調査実行","分析状態のDB保存・読み戻し","進捗画面の公開配信","4時間周期の連続稼働","iPhoneで認証済み状態を表示","候補発見時のiPhone通知受信"]);
export const MAX_PROGRESS_AGE_MS=24*60*60*1000;
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export function validateProgress(raw,now=Date.now()){
 if(!exact(raw,['schema','observed_at','checks','focus'])||raw.schema!==2||!Array.isArray(raw.checks)||raw.checks.length!==6||!raw.checks.every(x=>typeof x==='boolean')||typeof raw.focus!=='string'||raw.focus.length>100)throw Error('INVALID_PROGRESS');
 const stamp=Date.parse(raw.observed_at);
 if(typeof raw.observed_at!=='string'||!Number.isFinite(stamp)||new Date(stamp).toISOString()!==raw.observed_at||stamp>now+60000)throw Error('INVALID_DATE');
 return {checks:raw.checks,focus:raw.focus,stamp,stale:now-stamp>MAX_PROGRESS_AGE_MS,verified:raw.checks.filter(Boolean).length,total:6};
}
export function mount(doc,win,fetcher=fetch){
 const $=id=>doc.getElementById(id),freshness=$('progress-freshness'),status=$('progress-status'),list=$('live-progress'),checklist=$('completion-checklist'),meter=$('completion-meter'),summary=$('completion-summary'),percent=$('completion-percent'),current=$('improvement-current'),refresh=$('progress-refresh');
 if(!status||!list||!checklist||!meter||!summary||!current||!refresh)return;
 const node=(tag,cls,value)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=value;return n;};
 let busy=false,last=null;
 function paint(data,failed=false){
  list.replaceChildren();checklist.replaceChildren();
  if(!data){status.dataset.state='unavailable';status.textContent='監査データを取得できません。進捗率は表示しません。';if(freshness)freshness.textContent='通信または公開集計を確認できません。';meter.setAttribute('stroke-dasharray','0 282.743');summary.textContent='未取得';percent.textContent='—';current.textContent='未取得';return;}
  const stale=Date.now()-data.stamp>MAX_PROGRESS_AGE_MS,ratio=data.verified/data.total;
  status.dataset.state=failed?'fallback':stale?'stale':'audited';
  status.textContent=(failed?'更新失敗・前回監査値 / ':stale?'24時間超・古い監査値 / ':'最終監査記録 / ')+new Date(data.stamp).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',hour12:false})+' JST';
  if(freshness)freshness.textContent=(failed?'取得に失敗したため前回監査値を表示しています。':stale?'新しい監査結果は未確認です。':'これは監査時点の確認率です。リアルタイム稼働率や投資成績ではありません。')+' 未確認は失敗ではなく、証拠未取得を意味します。';
  milestones.forEach((label,i)=>{
   const done=data.checks[i],row=node('div','stage-meter-row'),head=node('div','stage-meter-label'),name=node('span','',label),flag=node('b',done?'verified':'pending',done?'確認済み':'未確認');
   head.append(name,flag);row.append(head);list.append(row);
   const line=node('div','completion-row '+(done?'verified':'pending')),labelNode=node('span','',label),state=node('b',done?'verified':'pending',done?'確認済み':'未確認');line.append(labelNode,state);checklist.append(line);
  });
  const value=Math.round(ratio*100);meter.setAttribute('stroke-dasharray',(282.743*ratio).toFixed(2)+' 282.743');meter.setAttribute('aria-label',data.verified+' / 6項目を監査確認済み');percent.textContent=value+'%';summary.textContent=data.verified+' / 6項目';current.textContent=data.focus;
 }
 async function load(){
  if(busy)return;busy=true;refresh.disabled=true;
  try{const r=await fetcher('./public-progress.json?check='+Date.now(),{cache:'no-store',credentials:'omit',redirect:'error',signal:typeof AbortSignal!=='undefined'&&AbortSignal.timeout?AbortSignal.timeout(10000):undefined});if(!r.ok)throw Error('HTTP');const candidate=validateProgress(await r.json());const signature=x=>JSON.stringify([x.checks,x.focus]);
   if(last&&(candidate.stamp<last.stamp||(candidate.stamp===last.stamp&&signature(candidate)!==signature(last))))throw Error('REGRESSING_PROGRESS');
   last=candidate;paint(last);
  }catch{paint(last,true);}finally{busy=false;refresh.disabled=false;}
 }
 refresh.addEventListener('click',load);doc.addEventListener('visibilitychange',()=>{if(!doc.hidden)load();});win.setInterval(()=>{if(!doc.hidden)load();},300000);load();
}
if(typeof document!=='undefined')mount(document,window);
