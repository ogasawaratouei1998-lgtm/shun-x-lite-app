// Staged browser adapter for dedicated SHUN-X push service; no secret storage.
const BASE='https://kdvkbkdfnrwvrbugpnaq.supabase.co/functions/v1/shunx-push';
const APP='shunx-lite';
const B64=/^[A-Za-z0-9_-]+$/;
function publicKey(value){
 if(typeof value!=='string'||value.length!==87||!B64.test(value))throw Error('PUBLIC_KEY');
 const b=Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')+'='),v=>v.charCodeAt(0));
 if(b.length!==65||b[0]!==4)throw Error('PUBLIC_KEY');
 return b;
}
async function request(op,{fetcher=fetch,body}={}){
 const r=await fetcher(BASE+'/'+op,{method:body?'POST':'GET',credentials:'omit',cache:'no-store',redirect:'error',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error('BACKEND_'+r.status);
 return r.json();
}
export async function prepare(fetcher=fetch){
 const h=await request('health',{fetcher});
 if(h.ready!==true||h.signupsOpen!==true)throw Error('ENROLLMENT_UNAVAILABLE');
 return publicKey(h.vapidPublicKey);
}
export async function register({manager,key,code,permission,fetcher=fetch}){
 if(permission!=='granted'||!(key instanceof Uint8Array)||key.length!==65||typeof code!=='string'||code.length!==43||!B64.test(code))throw Error('SETUP_REQUIRED');
 // invoke subscribe immediately in the button gesture, after separate health and permission steps
 const sub=await manager.subscribe({userVisibleOnly:true,applicationServerKey:key});
 try{
  const actual=sub.options.applicationServerKey;
  if(!actual||new Uint8Array(actual).length!==key.length||new Uint8Array(actual).some((v,i)=>v!==key[i]))throw Error('KEY_MISMATCH');
  const v=await request('subscribe',{fetcher,body:{app:APP,code,subscription:sub.toJSON()}});
  if(v.registered!==true)throw Error('REGISTER_FAILED');
  return {registered:true};
 }catch(e){
  // subscribe() may return an existing valid subscription. A 409 or
  // ambiguous response cannot justify destroying it. Keep it for explicit
  // authenticated inspection or repair; never revoke automatically.
  throw e;
 }
}
export async function unregister({manager,fetcher=fetch}){
 const sub=await manager.getSubscription();
 if(!sub)return {localRevoked:true,serverConfirmed:false};
 let serverConfirmed=false,localRevoked=false;
 try{const v=await request('unsubscribe',{fetcher,body:{app:APP,endpoint:sub.endpoint}});serverConfirmed=v.removed===true;}catch{}
 try{localRevoked=await sub.unsubscribe();}catch{}
 return {localRevoked,serverConfirmed};
}

// User-initiated single remote connectivity test, fixed generic payload on the server.
// The owner pairing code is sent only in this explicit HTTPS request and never saved.
export async function oneTimeTest({code,fetcher=fetch}){
 if(typeof code!=='string'||code.length!==43||!B64.test(code))throw Error('SETUP_REQUIRED');
 const response=await request('test',{fetcher,body:{app:APP,code}});
 if(response?.alreadyAttempted===true)return {alreadyAttempted:true};
 if(response?.accepted===true&&response.deliveryConfirmed===false)return {accepted:true,deliveryConfirmed:false};
 throw Error('TEST_UNCONFIRMED');
}

// A new, explicitly requested physical display check. This does not re-run test v1.
export async function secondDisplayTest({code,fetcher=fetch}){
 if(typeof code!=='string'||code.length!==43||!B64.test(code))throw Error('SETUP_REQUIRED');
 const result=await request('test',{fetcher,body:{app:APP,code,testVersion:2}});
 if(result?.alreadyAttempted===true)return {alreadyAttempted:true,deliveryConfirmed:false};
 if(result?.accepted===true&&result.deliveryConfirmed===false)return {accepted:true,deliveryConfirmed:false};
 throw Error('TEST_UNCONFIRMED');
}

// Direct user gesture only; do not revoke new local subscription on a transport failure.
export async function recoverSubscription({manager,key,code,permission,fetcher=fetch}){
 if(permission!=='granted'||!(key instanceof Uint8Array)||key.length!==65||typeof code!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(code))throw Error('SETUP_REQUIRED');
 const sub=await manager.subscribe({userVisibleOnly:true,applicationServerKey:key});
 const actual=sub.options?.applicationServerKey;
 if(!actual||new Uint8Array(actual).length!==key.length||new Uint8Array(actual).some((v,i)=>v!==key[i]))throw Error('KEY_MISMATCH');
 const result=await request('repair',{fetcher,body:{app:APP,code,subscription:sub.toJSON()}});
 if(result?.repaired!==true)throw Error('REPAIR_UNCONFIRMED');
 // Verify the same local endpoint is still present and read back the
 // owner-authenticated server slot using the same in-memory code.
 const current=await manager.getSubscription();
 if(!current||current.endpoint!==sub.endpoint)throw Error('LOCAL_SUBSCRIPTION_CHANGED');
 const state=await inspectRemote({code,endpoint:current.endpoint,fetcher});
 if(!state.deviceRegistered||!state.deviceMatches)throw Error('REPAIR_READBACK_MISMATCH');
 return {repaired:true,deviceMatches:true,deliveryConfirmed:false};
}
export async function thirdDisplayTest({code,fetcher=fetch}){
 if(typeof code!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(code))throw Error('SETUP_REQUIRED');
 const v=await request('test',{fetcher,body:{app:APP,code,testVersion:3}});
 if(v?.alreadyAttempted===true)return {alreadyAttempted:true,deliveryConfirmed:false};
 if(v?.accepted===true&&v.deliveryConfirmed===false)return {accepted:true,deliveryConfirmed:false};
 throw Error('TEST_UNCONFIRMED');
}

// Owner-authorized read-only inspection; only a SHA-256 digest leaves the device, never the endpoint itself.
export async function inspectRemote({code,endpoint,fetcher=fetch}){
 if(typeof code!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(code)||typeof endpoint!=='string'||!endpoint.startsWith('https://'))throw Error('SETUP_REQUIRED');
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(endpoint));
 const endpointHash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 const info=await request('inspect',{fetcher,body:{app:APP,code,endpointHash}});
 if(typeof info?.deviceRegistered!=='boolean'||typeof info?.deviceMatches!=='boolean'||!info?.tests||typeof info.tests.first!=='string'||typeof info.tests.second!=='string'||typeof info.tests.third!=='string'||info.deliveryConfirmed!==false)throw Error('INSPECT_UNCONFIRMED');
 // Missing or malformed history is unavailable, not unsent.
 const states=new Set(['accepted','not_attempted','unknown','claimed','gone']);
 const remote=info.remoteTests;
 const remoteTests=remote&&['connectivity','foreground','background'].every(k=>states.has(remote[k]))?
  {connectivity:remote.connectivity,foreground:remote.foreground,background:remote.background}:null;
 return {deviceRegistered:info.deviceRegistered,deviceMatches:info.deviceMatches,tests:{first:info.tests.first,second:info.tests.second,third:info.tests.third},remoteTests,deliveryConfirmed:false};
}
