import webpush from 'npm:web-push@3.6.7';
import {watchDecision,normalizeRoutes,allowedEndpoint} from './eta.mjs';
const base=Deno.env.get('SUPABASE_URL')||'';
function keys(name:string){try{return Object.values(JSON.parse(Deno.env.get(name)||'{}')).filter(x=>typeof x==='string') as string[]}catch{return []}}
const admin=keys('SUPABASE_SECRET_KEYS')[0]||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'';
const pub=keys('SUPABASE_PUBLISHABLE_KEYS')[0]||Deno.env.get('SUPABASE_ANON_KEY')||'';
const origins=new Set(['https://tixbus.github.io']);
const config='tixbus_push_config?id=eq.1';
const table='tixbus_push_watches';
async function db(path:string,method='GET',body?:unknown,prefer?:string){
 const headers:Record<string,string>={apikey:admin,'Content-Type':'application/json','Accept':'application/json'};
 if(!admin.startsWith('sb_secret_'))headers.Authorization='Bearer '+admin;
 if(prefer)headers.Prefer=prefer;
 const res=await fetch(base+'/rest/v1/'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
 if(!res.ok)throw Error('db');
 const raw=await res.text();return raw?JSON.parse(raw):null;
}
async function settings(){
 let c=(await db(config))[0];if(!c)throw Error('config');
 if(!c.public_key){
  const k=webpush.generateVAPIDKeys();
  await db(config+'&public_key=is.null','PATCH',{public_key:k.publicKey,private_key:k.privateKey},'return=minimal');
  c=(await db(config))[0];
 }
 return c;
}
const hash=async(v:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),x=>x.toString(16).padStart(2,'0')).join('');
const safe=(v:unknown,max:number)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\u0000-\u001f<>]/.test(v);
const same=(a:string,b:string)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0};
async function monitor(c:any){
 const now=Date.now(),stamp=new Date(now).toISOString();
 await db(table+'?expires_at=lt.'+encodeURIComponent(stamp),'DELETE',undefined,'return=minimal');
 const watches=await db(table+'?expires_at=gt.'+encodeURIComponent(stamp)+'&limit=100&order=checked_at.asc.nullsfirst');
 // Keep the shared fleet warm even without an active notification watch.
 // urbs-gps enforces the existing global 130-second upstream lease.
 const res=await fetch(base+'/functions/v1/urbs-gps',{headers:{apikey:pub},signal:AbortSignal.timeout(16000)});
 if(!watches.length){await res.body?.cancel();return {active:0,sent:0}}
 if(!res.ok)return {active:watches.length,sent:0};
 const feed=await res.json(),generated=Date.parse(feed.generated_at);
 if(!['ok','cached','updating'].includes(feed.status)||!Array.isArray(feed.vehicles)||!Number.isFinite(generated)||generated>now+10000||now-generated>180000)return {active:watches.length,sent:0};
 let sent=0;
 await Promise.all(watches.map(async(w:any)=>{
  const where=table+'?id=eq.'+w.id+'&watch_key=eq.'+w.watch_key;
  try{
   await db(where,'PATCH',{checked_at:stamp},'return=minimal');
   const decision=watchDecision(w,feed.vehicles,Date.now());
   if(decision.action==='wait')return;
   const update=await db(where+'&checked_at=eq.'+encodeURIComponent(stamp),'PATCH',{last_notice:decision.marker},'return=representation');
   if(!update?.length||decision.action!=='send')return;
   const {a,minutes}=decision;
   const finalNow=Date.now();if(a.eta-finalNow<=45000)return;
   const payload={title:'Seu ônibus está próximo!',body:'('+w.code+') '+w.line_name+' está a '+minutes+' min do ponto',code:w.code,stopId:w.stop_id,dir:w.direction,eta:a.eta,expires:Math.min(a.eta-30000,finalNow+30000),minutes};
   try{await webpush.sendNotification(w.subscription,JSON.stringify(payload),{TTL:Math.max(0,Math.floor((payload.expires-finalNow)/1000)),urgency:'high',topic:'tixbus-arrival',vapidDetails:{subject:'https://tixbus.github.io/tixbus/',publicKey:c.public_key,privateKey:c.private_key},timeout:8000});sent++}
   catch(e:any){if([404,410].includes(e?.statusCode))await db(where,'DELETE',undefined,'return=minimal')}
  }catch{/* no endpoint or subscription in logs */}
 }));
 return {active:watches.length,sent};
}
Deno.serve(async req=>{
 const origin=req.headers.get('origin')||'',headers:Record<string,string>={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'content-type,apikey'};
 if(origins.has(origin))headers['Access-Control-Allow-Origin']=origin;
 const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{headers,status});
 if(req.method==='OPTIONS')return new Response(null,{headers,status:204});
 try{
  if(req.method==='POST'&&req.headers.has('x-tixbus-cron')){
   const c=await settings();if(!same(req.headers.get('x-tixbus-cron')||'',c.cron_token))return json({error:'unauthorized'},401);
   return json(await monitor(c));
  }
  if(!origins.has(origin)&&origin!=='')return json({error:'origin'},403);
  if(req.method==='GET'){const c=await settings();return json({publicKey:c.public_key})}
  if(req.method!=='POST')return json({error:'method'},405);
  if(Number(req.headers.get('content-length')||0)>550000)return json({error:'size'},413);
  const raw=await req.text();if(raw.length>550000)return json({error:'size'},413);
  const x=JSON.parse(raw);
  if(typeof x.token!=='string'||!(/^[a-f0-9]{64}$/).test(x.token))return json({error:'token'},401);
  const id=await hash(x.token),where=table+'?id=eq.'+id;
  if(x.action==='cancel'){await db(where,'DELETE',undefined,'return=minimal');return json({ok:true})}
  if(x.action!=='watch'||!safe(x.code,3)||!(/^[A-Z0-9]{3}$/).test(x.code)||!safe(x.stopId,12)||!(/^\d{1,12}$/).test(x.stopId)||!safe(x.direction,150)||!safe(x.lineName,160)||!allowedEndpoint(x.subscription?.endpoint)||!(/^[A-Za-z0-9_-]{87}$/).test(x.subscription?.keys?.p256dh||'')||!(/^[A-Za-z0-9_-]{22}$/).test(x.subscription?.keys?.auth||''))return json({error:'invalid'},400);
  if(x.session!==undefined&&(typeof x.session!=='string'||!/^[a-f0-9]{32}$/.test(x.session)))return json({error:'session'},400);
  const routes=normalizeRoutes(x.routes),watch_key=await hash([x.code,x.stopId,x.direction,...(x.session?[x.session]:[])].join('|'));
  const old=(await db(where+'&select=watch_key,last_notice,subscription'))[0];
  if(!old){
   const active=await db(table+'?select=id&expires_at=gt.'+encodeURIComponent(new Date().toISOString())+'&limit=500');
   if(active.length>=500)return json({error:'capacity'},429);
  }
  if(old?.watch_key===watch_key){
   const expires=new Date(Date.now()+30*60000).toISOString();
   await db(where+'&watch_key=eq.'+watch_key,'PATCH',{expires_at:expires,subscription:x.subscription},'return=minimal');
   return json({ok:true,expires});
  }
  const body={id,watch_key,code:x.code,line_name:x.lineName,stop_id:x.stopId,direction:x.direction,subscription:x.subscription,routes,expires_at:new Date(Date.now()+30*60000).toISOString(),last_notice:old?.watch_key===watch_key?old.last_notice:{},checked_at:null};
  await db(table+'?on_conflict=id','POST',body,'resolution=merge-duplicates,return=minimal');
  return json({ok:true,expires:body.expires_at});
 }catch{return json({error:'unavailable'},503)}
});
