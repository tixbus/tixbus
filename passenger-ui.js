/* Passenger-facing simplification. This module keeps the existing timetable,
   itinerary engine and GPS alert validation as the sources of truth. */
(()=>{
 'use strict';
 const qs=(s,el=document)=>el.querySelector(s);
 const qsa=(s,el=document)=>Array.from(el.querySelectorAll(s));
 const get=id=>document.getElementById(id);
 const text=(el,value)=>{if(el&&el.textContent!==value)el.textContent=value};
 const PREF='tixbus-device-alerts', ASKED='tixbus-alert-welcome-v1';
 const stored=k=>{try{return localStorage.getItem(k)}catch{return null}};
 const save=(k,v)=>{try{localStorage.setItem(k,v)}catch{}};
 const supported=()=>window.isSecureContext&&'Notification' in window;
 const PUSH_ON='tixbus-push-enabled-v1',PUSH_TOKEN='tixbus-push-token-v1',PUSH_ASKED='tixbus-push-welcome-v1';
 const pushSupported=()=>supported()&&'serviceWorker' in navigator&&'PushManager' in window;
 let pushReg=null,pushKey=null,pushSub=null,pushWarm=null,lastRemote=stored('tixbus-remote-watch')||'',lastRemoteAt=0,remoteBusy=false,remoteDirty=false;
 const pushUrl=()=>cloudURL+'/functions/v1/tixbus-push';
 function pushToken(){let t=stored(PUSH_TOKEN);if(!t){t=Array.from(crypto.getRandomValues(new Uint8Array(32)),n=>n.toString(16).padStart(2,'0')).join('');save(PUSH_TOKEN,t)}return t}
 function b64(s){return Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0))}
 async function pushRequest(x){const r=await fetch(pushUrl(),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...x,token:pushToken()}),signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('push');return r.json()}
 function warmPush(){
  if(!pushSupported())return Promise.resolve(false);
  if(pushWarm)return pushWarm;
  pushWarm=(async()=>{
   try{
    const [r,reg]=await Promise.all([fetch(pushUrl(),{cache:'no-store',signal:AbortSignal.timeout(10000)}),navigator.serviceWorker.register('./bus-alert-sw.js',{scope:'./'})]);
    if(!r.ok)throw Error('config');
    const data=await r.json();pushKey=b64(data.publicKey);
    pushReg=reg.active?reg:await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('worker')),10000))]);
    pushSub=await pushReg.pushManager.getSubscription();
    if(pushSub&&stored(PUSH_ON)==='1'&&Notification.permission==='granted'){save(PREF,'0');document.documentElement.dataset.tixPush='on'}
    return true;
   }catch{pushWarm=null;return false}
  })();return pushWarm;
 }
 async function enablePush(){
  if(!pushSupported())return false;
  try{
   if(!pushReg||!pushKey){if(!await warmPush())return false}
   // Subscription is requested from a direct user gesture. Existing permissions
   // are reused without another prompt.
   pushSub=pushSub||await pushReg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:pushKey});
   save(PUSH_ON,'1');save(PREF,'0');document.documentElement.dataset.tixPush='on';syncRemote();return true;
  }catch{return false}
 }
 const setPermission=async()=>{
  if(!supported())return false;
  if(pushSupported()&&await enablePush())return true;
  try{
   const status=Notification.permission==='granted'?'granted':await Notification.requestPermission();
   if(status==='granted'){save(PREF,'1');return true}
  }catch{}
  return false;
 };
 function welcome(){
  if(!supported())return;
  const upgrade=pushSupported()&&stored(PUSH_ON)!=='1'&&!stored(PUSH_ASKED);
  if(Notification.permission==='granted'&&!upgrade){if(stored(PREF)===null&&stored(PUSH_ON)!=='1')save(PREF,'1');return}
  if(Notification.permission==='denied'||(!upgrade&&stored(ASKED)))return;
  const d=document.createElement('dialog');d.id='tixWelcomeAlerts';d.setAttribute('aria-labelledby','tixWelcomeTitle');
  d.innerHTML='<h2 id="tixWelcomeTitle">Avisos de chegada</h2><p>Receba avisos da linha consultada quando estiver perto da parada, inclusive em segundo plano nos dispositivos compatíveis. O acompanhamento da última parada dura até 30 minutos.</p><button type="button" class="act" id="tixWelcomeEnable">Permitir avisos</button><button type="button" class="chip" id="tixWelcomeLater">Agora não</button>';
  document.body.append(d);
  const close=()=>{save(ASKED,'1');if(upgrade)save(PUSH_ASKED,'1');d.close();d.remove()};
  const allow=get('tixWelcomeEnable');
  if(upgrade){allow.disabled=true;warmPush().finally(()=>{allow.disabled=false})}
  allow.onclick=()=>{const pending=setPermission();close();pending.then(ok=>{if(!ok&&typeof toast==='function')toast('Avisos do aparelho não autorizados.')})};
  get('tixWelcomeLater').onclick=close;
  d.addEventListener('cancel',e=>{e.preventDefault();close()});d.showModal();
 }
 function routeProjection(p,shape){
  let best=null,along=0;const k=111320*Math.cos(p[0]*Math.PI/180);
  for(let i=1;i<shape.length;i++){const a=shape[i-1],b=shape[i],x=(b[1]-a[1])*k,y=(b[0]-a[0])*110540,px=(p[1]-a[1])*k,py=(p[0]-a[0])*110540,len=Math.hypot(x,y);if(!len)continue;const t=Math.max(0,Math.min(1,(x*px+y*py)/(len*len))),off=Math.hypot(px-t*x,py-t*y);if(!best||off<best.off)best={off,pos:along+t*len};along+=len}
  return best;
 }
 // One automatic boarding consultation is anchored to its original platform.
 let journey=null;
 function currentJourney(){
  if(!cur?.l)return null;
  if(journey?.context!==cur)journey={context:cur,session:Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join(''),anchor:null,ended:false,vehicle:null,eta:0,ts:0};
  return journey;
 }
 function endJourney(j){
  if(!j||j.ended)return;
  j.ended=true;remoteDirty=true;
  window.TixBusHideLocalAlert?.();syncRemote();
 }
 function anchorJourney(code,stopId,xy,dir){
  const j=currentJourney();if(!j||j.ended)return null;
  if(!j.anchor)j.anchor={code,stopId:String(stopId),xy,dir};
  return j.anchor.code===code&&j.anchor.stopId===String(stopId)&&j.anchor.dir===dir?j:null;
 }
 function passengerMoved(j,xy,accuracy,ts,speed){
  if(!j?.anchor||j.ended||!Number.isFinite(accuracy)||accuracy>80||!Number.isFinite(ts)||Date.now()-ts>30000)return false;
  const d=dist(xy,j.anchor.xy),old=j.fix;
  if(old&&ts<=old.ts)return false;
  j.fix={xy,ts,d,accuracy};
  const moving=old&&ts-old.ts>=3000&&ts-old.ts<=120000&&d-old.d>Math.max(30,accuracy,old.accuracy)&&dist(old.xy,xy)/(ts-old.ts)*1000>=4;
  return d>350+accuracy||d>150+accuracy&&moving&&(!Number.isFinite(speed)||speed>=3);
 }
 function observeJourneyPosition(xy,accuracy,ts,speed){
  const j=currentJourney();if(passengerMoved(j,xy,accuracy,ts,speed))endJourney(j);
 }
 window.TixBusAlertAllowed=(code,stopId,xy,dir)=>!!anchorJourney(code,stopId,xy,dir);
 window.TixBusAlertPosition=observeJourneyPosition;
 window.TixBusAlertRows=(rows,now)=>{
  const j=currentJourney();if(!j||j.ended)return [];
  if(!j.vehicle)return rows;
  if(now>=j.eta-45000){endJourney(j);return []}
  return rows.filter(r=>r.id===j.vehicle);
 };
 window.TixBusAlertLock=r=>{
  const j=currentJourney();if(!j||j.ended)return;
  if(!j.vehicle||j.vehicle===r.id&&r.ts>j.ts){j.vehicle=r.id;j.eta=r.eta;j.ts=r.ts}
 };
 let remoteGeometry=null;
 function remoteTarget(){
  if(!active()||cur.l.METRO||!cur.stop||cur.day!==todayDay(cur.l.COD)||!me||meAcc>80||Date.now()-meAt>180000)return null;
  const code=cur.l.COD,all=stops[code]||[],candidates=all.filter(s=>s[0]===cur.stop&&(!cur.dir||s[5]===cur.dir)&&Number.isFinite(s[2])&&Number.isFinite(s[3]));
  let choice='';try{choice=JSON.parse(cur.scheduleChoice||'null')?.[0]||''}catch{}
  const selected=choice?candidates.filter(s=>s[5]+'|'+s[7]===choice):candidates;
  if(!selected.length||new Set(selected.map(s=>s[5])).size!==1)return null;
  const byDistance=selected.map(s=>({s,d:dist(me,[s[2],s[3]])})).sort((a,b)=>a.d-b.d),near=byDistance[0];
  if(near.d>350||!near.s[5])return null;
  if(cur.auto&&!cur.dir&&!choice&&all.some(s=>s[0]!==near.s[0]&&s[5]!==near.s[5]&&dist(me,[s[2],s[3]])<=near.d+Math.max(10,Math.min(40,meAcc))&&dist([near.s[2],near.s[3]],[s[2],s[3]])>12))return null;
  const j=anchorJourney(code,near.s[0],[near.s[2],near.s[3]],near.s[5]);if(!j)return null;
  // Eligibility still depends on each fresh GPS fix. Only the static geometry
  // for the chosen platform/pattern is cached; expiration and alerts are unchanged.
  const geometryKey=JSON.stringify([code,cur.stop,near.s[5],choice,j.session]);
  const geometry=shapes[code];
  if(remoteGeometry?.key===geometryKey&&remoteGeometry.all===all&&remoteGeometry.geometry===geometry){
   return remoteGeometry.target;
  }
  const routes=[];
  for(const target of selected){
   const group=all.filter(s=>s[7]===target[7]&&s[5]===target[5]).sort((a,b)=>Number(a[4])-Number(b[4])),i=group.indexOf(target),other=group[i+1]||group[i-1];if(!other)continue;
   const stop=[target[2],target[3]],otherPoint=[other[2],other[3]];
   for(const shape of Object.values(shapes[code]||{})){
    if(shape.length<2||shape.length>3000)continue;
    const a=routeProjection(stop,shape),b=routeProjection(otherPoint,shape);
    if(a&&b&&a.off<=75&&b.off<=75&&Math.abs(a.pos-b.pos)>=25&&Math.abs(a.pos-b.pos)<=3500)routes.push({stop,other:otherPoint,order:group[i+1]?1:-1,shape});
   }
  }
  if(!routes.length||routes.length>8)return null;
  const target={key:[code,cur.stop,near.s[5],choice,j.session].join('|'),session:j.session,code,stopId:String(cur.stop),direction:near.s[5],lineName:cur.l.NOME,routes};
  remoteGeometry={key:geometryKey,all,geometry,target};
  return target;
 }
 async function syncRemote(){
  if(document.hidden||remoteBusy||!pushSupported()||stored(PUSH_ON)!=='1'||Notification.permission!=='granted')return;
  if(!pushSub){await warmPush();if(!pushSub)return}
  const t=remoteTarget(),now=Date.now();if(!t&&!lastRemote)return;
  // A transient GPS failure must not reset the backend's one-vehicle lock.
  if(!t&&active()&&journey?.anchor&&!journey.ended&&lastRemote.endsWith('|'+journey.session))return;
  if(t&&t.key===lastRemote&&now-lastRemoteAt<60000)return;
  remoteBusy=true;remoteDirty=false;
  try{
   if(!t){await pushRequest({action:'cancel'});lastRemote='';lastRemoteAt=0;save('tixbus-remote-watch','')}
   else {const r=await pushRequest({action:'watch',code:t.code,stopId:t.stopId,direction:t.direction,session:t.session,lineName:t.lineName,routes:t.routes,subscription:pushSub.toJSON()});if(r.ok){lastRemote=t.key;lastRemoteAt=now;save('tixbus-remote-watch',t.key)}}
  }catch{}finally{remoteBusy=false;if(remoteDirty)queueMicrotask(syncRemote)}
 }
 const css=`
 #tixWelcomeAlerts{width:min(360px,calc(100% - 32px));box-sizing:border-box;border:1px solid var(--bd);border-radius:18px;background:var(--card);color:var(--fg);padding:20px;box-shadow:0 18px 80px #0007}
 #tixWelcomeAlerts::backdrop{background:#0009}
 #tixWelcomeAlerts h2{font-size:19px;margin:0 0 8px}
 #tixWelcomeAlerts p{font-size:14px;line-height:1.5;margin:0 0 16px}
 #tixWelcomeAlerts button{width:100%;margin-top:8px}
 #sb>button[data-a="share"],#sb button[data-a="nearest"],#sb button[data-a="sstop"][data-v=""],#sb #liveInfo,#sb .tix-terminal-duplicate,#vRoute .ndpref{display:none!important}
 #sb>.fb-photo-btn,#sb>button[data-a="pin"],#sb>.chips>button[data-a="pin"],#sb>.chips>button[data-a="amepLocate"]{display:none!important}
 #sb #urbsArrivalMeta>.m{display:none!important}
 #sb #urbsArrivalMeta:not(:has(button:not([aria-pressed="true"]))){display:none!important}
 [data-tix-push="on"] #sb #fbDeviceBusAlert{display:none!important}
 [data-tix-push="on"] #sb #urbsArrivalMeta:not(:has(#fbAlertLocate)){display:none!important}
 #sb .tix-arrival-source{font-size:12px;color:var(--mut);margin-top:4px}
 .card>.i>.n,#sheet .sh>.i>.n,.arrival .i>.n{white-space:normal;overflow-wrap:anywhere;text-overflow:clip;line-height:1.2}
 #sb #fbDeviceBusAlert[aria-pressed="true"]{display:none!important}
 #rtStops{margin-top:12px}
 #rtStops>summary{cursor:default;list-style:none}
 #rtStops>summary::-webkit-details-marker{display:none}
 #rtStops #rtList .stp{cursor:pointer}
 #rtStops #rtList a[data-v^="amep-search:"]{display:none}
 `;
 const style=document.createElement('style');style.id='tix-passenger-ui';style.textContent=css;document.head.append(style);
 function cleanSheet(){
  const sb=get('sb');if(!sb)return;
  const share=qs('.sh button[data-a="share"]',get('sheet'));
  if(share&&!share.hasAttribute('aria-label'))share.setAttribute('aria-label','Compartilhar horários');
  if(share)share.title='Compartilhar horários';
  // Remove the extra photo and pin controls only from the timetable.
  // Photos in the itinerary and existing saved stops remain available.
  if(cur?.tab==='h'){
   for(const el of qsa(':scope > .chips',sb)){
    if(qsa('button',el).every(b=>['nearest','amepLocate','pin'].includes(b.dataset.a)))el.hidden=true;
   }
  }
  if(cur?.tab==='r'){
   for(const el of qsa(':scope > .tch',sb)){
    if(!el.classList.contains('tix-terminal-duplicate'))el.classList.add('tix-terminal-duplicate');
    const label=el.previousElementSibling;
    if(label?.textContent.trim().startsWith('Terminais deste percurso')&&!label.classList.contains('tix-terminal-duplicate'))label.classList.add('tix-terminal-duplicate');
   }
  }
  const meta=get('urbsArrivalMeta');
  if(meta){
   for(const el of qsa(':scope > .m',meta))el.hidden=true;
   const enabled=qsa('button',meta).some(button=>button.id!=='fbDeviceBusAlert'||button.getAttribute('aria-pressed')!=='true');
   meta.hidden=!enabled;
  }
  // Mark the prediction source in the arrival card itself, not above it.
  for(const card of qsa('.arrival',sb)){
   const header=qs('.up',card),time=qs('strong',card);
   if(!header||!time)continue;
   const gps=card.id==='urbsGpsPanel';
   const status=cur?.l?.METRO?'metro':cur?.day!==todayDay(cur?.l.COD)?'other-day':window.TixBusGpsArrivalStatus?.(cur?.l?.COD);
   const labels={departure:'Tabela URBS · saída programada',active:'Tabela URBS · GPS ativo, chegada não confirmada',waiting:'Tabela URBS · GPS ativo, aguardando movimento',loading:'Tabela URBS · consultando GPS','no-vehicle':'Tabela URBS · nenhum veículo localizado',unavailable:'Tabela URBS · GPS indisponível','other-day':'Tabela URBS · dia selecionado',metro:'Tabela AMEP · sem GPS de veículos'};
   const label=gps?'Com GPS · URBS':(labels[status]||'Tabela URBS');
   let source=qs('.tix-arrival-source',card);
   if(!source){source=document.createElement('div');source.className='tix-arrival-source';time.insertAdjacentElement('afterend',source)}
   text(source,label);
  }
  text(get('urbsScheduleSummary'),'Tabela de horários e feedback');
  for(const el of qsa('#amepSchedule p.m',sb)){
   if(el.textContent.startsWith('Previsão baseada no horário'))text(el,'Previsão pela tabela AMEP · sem GPS dos veículos.');
   else if(el.textContent.startsWith('Horários programados de saída.'))text(el,'Horários da tabela AMEP · sem GPS dos veículos.');
  }
  if(cur?.tab==='h'){
   for(const el of qsa('.m',sb)){
    if(/\d+ passagens estimadas/.test(el.textContent)&&(qs('button[data-a="sstop"][data-v=""]',el)||/^\d+ passagens estimadas$/.test(el.textContent.trim()))){
     el.hidden=true;
    }else if(el.textContent.startsWith('Estimativa calculada pelo TIXBUS'))text(el,'Estimativa pela tabela URBS; sujeita ao trânsito.');
   }
  }
 }
 // The route editor already routes exact coordinates to nearby boarding stops.
 // Extend the search catalogue to AMEP as well as the unified route planner.
 let metroCache=null,metroLines=null;
 function metroStops(){
  if(!Array.isArray(lines))return [];
  if(metroLines===lines)return metroCache;
  metroLines=lines;
  const byId=new Map();
  for(const l of lines){
   if(!l.METRO)continue;
   for(const p of amepRecord(l)?.p||[])for(const st of p.t||[]){
    const [id,name,lat,lng]=st;
    if(!name||!Number.isFinite(lat)||!Number.isFinite(lng))continue;
    const key='amep-search:'+id+':'+lat.toFixed(5)+':'+lng.toFixed(5);
    let s=byId.get(key);
    if(!s){s={id:key,name,lat,lng,type:/^Terminal\b/i.test(name)?'Plataforma':/^Esta[çc][ãa]o\b/i.test(name)?'Estação tubo':'Parada',lines:new Set()};byId.set(key,s)}
    s.lines.add(String(l.AMEP_CODE||l.COD));
   }
  }
  return metroCache=[...byId.values()];
 }
 function cleanRoutes(){
  const input=get('rtq'),list=get('rtList'),details=get('rtStops');
  if(!input||!list||!details)return;
  if(!input.dataset.tixUnified){
   input.dataset.tixUnified='1';
   const original=input.oninput;
   if(typeof original==='function')input.oninput=function(e){
    const old=allStops;
    try{allStops=old.concat(metroStops());original.call(this,e)}
    finally{allStops=old}
    details.open=!!input.value.trim();
   };
   input.placeholder='Endereço, local, parada ou terminal';
  }
  const summary=qs('summary',details);text(summary,'Paradas e terminais');
  if(input.value.trim()&&list.childElementCount)details.open=true;
  const intro=qsa(':scope > .m',input.parentElement).find(x=>x.textContent.startsWith('Digite o nome de uma rua'));
  if(intro)text(intro,'Busque endereço, comércio, parada ou terminal. O trajeto usa o local escolhido e calcula o embarque próximo. A busca envia o texto ao serviço de mapas.');
 }
 // Reuse the official line state. A geolocation watch runs only while consulting
 // a line, never after closing it or hiding the application.
 let watch=null,watchTarget=null,requestToken=0,pending=false;
 function active(){return !!(cur?.l&&get('sheet')?.classList.contains('on')&&get('vMap')?.classList.contains('on')&&!document.hidden&&['h','r'].includes(cur.tab)&&!get('app')?.classList.contains('navDrive'))}
 function stopWatch(){
  requestToken++;pending=false;
  if(watch!==null)navigator.geolocation?.clearWatch(watch);
  watch=null;watchTarget=null;
 }
 function updatePosition(p,target){
  if(cur!==target||!active())return;
  const latitude=p.coords.latitude,longitude=p.coords.longitude,accuracy=p.coords.accuracy;
  if(!Number.isFinite(latitude)||!Number.isFinite(longitude)||!Number.isFinite(accuracy)||accuracy>80)return;
  me=[latitude,longitude];meAt=p.timestamp||Date.now();meAcc=accuracy;
  observeJourneyPosition(me,accuracy,meAt,p.coords.speed);
  if(target.l.METRO){
   if(!target.amepAuto||target.amepLoc==='loading')return;
   const r=amepRecord(target.l),n=amepBestStop(r,me,target.day),old=amepStopAt(amepSelectTrip(r),target.amepStop);
   if(n&&(!old||dist(me,[old[2],old[3]])-n.d>Math.max(12,accuracy/2))){
    if(amepSetStop(n.p.i,n.st[0],true)){target.amepLoc='ready';draw(false);body()}
   }
   return;
  }
  if(!target.auto||target.gpsState==='loading')return;
  const candidates=(stops[target.l.COD]||[]).filter(s=>Number.isFinite(s[2])&&Number.isFinite(s[3])&&(!target.dir||s[5]===target.dir));
  let best=null;
  for(const s of candidates){const d=dist(me,[s[2],s[3]]);if(!best||d<best.d)best={s,d}}
  const old=candidates.find(s=>s[0]===target.stop);
  if(best&&(!old||dist(me,[old[2],old[3]])-best.d>Math.max(12,accuracy/2))){
   target.stop=best.s[0];target.scheduleChoice='';target.gpsState='ready';draw(false);body();
  }else if(best&&target.gpsState!=='ready'){target.gpsState='ready';body()}
 }
 async function syncWatch(){
  if(!active()||!navigator.geolocation){if(watch!==null||pending)stopWatch();return}
  const target=cur;if(watchTarget===target&&(watch!==null||pending))return;
  stopWatch();watchTarget=target;pending=true;const token=requestToken;
  let granted=false;
  try{if(navigator.permissions)granted=(await navigator.permissions.query({name:'geolocation'})).state==='granted';else granted=!!me&&Date.now()-meAt<180000}catch{}
  if(token!==requestToken)return;
  pending=false;if(!granted||cur!==target||!active()){watchTarget=null;return}
  try{watch=navigator.geolocation.watchPosition(p=>updatePosition(p,target),()=>{}, {enableHighAccuracy:true,maximumAge:10000,timeout:20000})}catch{watchTarget=null}
 }
 // Reuse the same font measurement canvas and batch reads before writes.
 // Measurements are bounded and remain keyed by the actual font and text.
 const fontWidths=new Map();let fontContext=null;
 function fitLineNames(){
  fontContext=fontContext||document.createElement('canvas').getContext('2d');
  if(!fontContext)return;
  const ctx=fontContext,updates=[];
  for(const el of qsa('.card>.i>.n,#sheet .sh>.i>.n,.arrival .i>.n')){
   const width=el.clientWidth;if(!width)continue;
   const css=getComputedStyle(el),base=Number(el.dataset.tixBaseFont)||parseFloat(css.fontSize)||16;
   const font=css.fontWeight+' '+base+'px '+css.fontFamily,key=font+'|'+el.textContent;
   let measured=fontWidths.get(key);
   if(measured===undefined){
    ctx.font=font;measured=ctx.measureText(el.textContent).width;
    if(fontWidths.size>=1024)fontWidths.delete(fontWidths.keys().next().value);
    fontWidths.set(key,measured);
   }
   const size=Math.max(Math.min(12,base),Math.min(base,Math.floor(base*width/Math.max(1,measured))));
   updates.push({el,base,size});
  }
  for(const {el,base,size} of updates){
   if(!el.dataset.tixBaseFont)el.dataset.tixBaseFont=String(base);
   if(el.style.fontSize!==size+'px')el.style.fontSize=size+'px';
  }
 }
 // The original headway calculation stays authoritative, but identical
 // timetable arrays/day types must not be sorted on every filter keystroke.
 function installHeadwayCache(){
  const original=hw,cache=new WeakMap();
  hw=function(code){
   const rows=times?.[code];if(!Array.isArray(rows))return original(code);
   const day=todayDay(code);
   let days=cache.get(rows);if(!days){days=new Map();cache.set(rows,days)}
   if(!days.has(day))days.set(day,original(code));
   return days.get(day);
  };
 }
 // Keep all stops in the itinerary and use the original URBS and AMEP arrival
 // functions. Only the visible/adjacent cells are evaluated and refreshed.
 // Older browsers without IntersectionObserver retain the original behavior.
 function installDiagramOptimization(){
  if(typeof IntersectionObserver!=='function')return ()=>{};
  const originalBody=body,originalRefresh=refreshDiagramArrivals,
    originalUrban=lineDiagramTab,originalMetro=amepRouteTab,
    urbanArrival=diagramArrivalHtml,metroArrival=amepDiagramTimes;
  const blank='<span class="fb-diagram-time empty" aria-label="Carregando horários">—</span>';
  let state=null;
  function reset(){
   if(state){state.observer?.disconnect();state.scroll.removeEventListener('focusin',state.focus);state=null}
  }
  function valid(x){return state===x&&x.context===cur&&cur?.tab==='r'&&x.scroll.isConnected&&get('sheet')?.classList.contains('on')}
  function update(x,boxes){
   if(!valid(x)||document.hidden)return;
   let p,r,clock;
   if(cur.l.METRO){r=amepRecord(cur.l);p=amepSelectTrip(r)||amepFallback(r,cur.day);clock=amepClock();if(!p)return}
   for(const box of boxes){
    const i=x.index.get(box);if(i===undefined)continue;
    const html=cur.l.METRO?(i===p.t.length-1?'<span>Fim</span>':p.t[i]?metroArrival(r,p,p.t[i],clock):''):urbanArrival(cur.l.COD,box.dataset.stop,box.dataset.dir,box.dataset.group);
    if(x.html.get(box)!==html){box.innerHTML=html;x.html.set(box,html)}
   }
  }
  function observe(){
   const scroll=get('sb')?.querySelector('.fb-diagram-scroll');
   if(!cur||cur.tab!=='r'||!scroll||!get('sheet')?.classList.contains('on')){reset();return}
   if(state?.scroll===scroll&&state.context===cur)return;
   reset();
   const boxes=Array.from(scroll.querySelectorAll('.fb-diagram-arrivals'));
   const x={context:cur,scroll,index:new Map(boxes.map((b,i)=>[b,i])),html:new WeakMap(),visible:new Set(),observer:null,focus:null};
   state=x;
   x.focus=e=>{
    const box=e.target.closest('.fb-diagram-station')?.querySelector('.fb-diagram-arrivals');
    if(box)update(x,[box]);
   };
   try{
    x.observer=new IntersectionObserver(entries=>{
     if(!valid(x))return;
     const entered=[];
     for(const entry of entries){
      if(entry.isIntersecting){x.visible.add(entry.target);entered.push(entry.target)}
      else x.visible.delete(entry.target);
     }
     update(x,entered);
    },{root:scroll,rootMargin:'0px 116px',threshold:0});
    for(const box of boxes)x.observer.observe(box);
    scroll.addEventListener('focusin',x.focus);
   }catch{
    // If observation is unavailable at runtime, preserve every prediction.
    x.observer?.disconnect();x.observer=null;for(const box of boxes)x.visible.add(box);
    update(x,boxes);
   }
  }
  lineDiagramTab=function(...args){
   diagramArrivalHtml=()=>blank.repeat(3);
   try{return originalUrban.apply(this,args)}finally{diagramArrivalHtml=urbanArrival}
  };
  amepRouteTab=function(...args){
   amepDiagramTimes=()=>blank;
   try{return originalMetro.apply(this,args)}finally{amepDiagramTimes=metroArrival}
  };
  body=function(...args){
   reset();const result=originalBody.apply(this,args);observe();return result;
  };
  refreshDiagramArrivals=function(...args){
   if(!cur||cur.tab!=='r'||document.hidden)return;
   observe();
   if(state)update(state,state.visible);else return originalRefresh.apply(this,args);
  };
  return observe;
 }
 function init(){
  const sheet=get('sheet'),route=get('vRoute');if(!sheet||!route)return;
  // Watch only the relevant views, with coalesced, idempotent updates.
  installHeadwayCache();
  const syncDiagram=installDiagramOptimization();
  let frame=0;
  const refresh=()=>{if(frame)return;frame=requestAnimationFrame(()=>{frame=0;syncDiagram();cleanSheet();cleanRoutes();fitLineNames();syncWatch();syncRemote()})};
  const observer=new MutationObserver(refresh);
  observer.observe(sheet,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
  observer.observe(route,{childList:true,subtree:true});
  for(const id of ['vLines','vFav']){const el=get(id);if(el)observer.observe(el,{childList:true,subtree:true})}
  window.addEventListener('resize',refresh);
  observer.observe(get('vMap'),{attributes:true,attributeFilter:['class']});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stopWatch();else {refresh();if(cur?.tab==='r')refreshDiagramArrivals()}});
  window.addEventListener('pagehide',stopWatch);
  setInterval(()=>{syncWatch();syncRemote()},8000);
  if(pushSupported()){
   warmPush();
   document.addEventListener('click',e=>{
    if(!e.target.closest('#fbDeviceBusAlert')||(pushSub&&stored(PUSH_ON)==='1'))return;
    e.stopImmediatePropagation();setPermission().then(ok=>{if(ok&&typeof toast==='function')toast('Avisos autorizados');else if(typeof toast==='function')toast('Não foi possível ativar os avisos.')});
   },true);
   // Turning permission off at the OS prevents notifications; revocation is
   // also available in the appearance dialog without adding clutter to the line.
   document.addEventListener('click',e=>{
    if(!e.target.closest('#thb')||stored(PUSH_ON)!=='1')return;
    setTimeout(()=>{const d=get('fbThemeDialog');if(!d||get('tixPushOff'))return;
     const b=document.createElement('button');b.type='button';b.className='chip';b.id='tixPushOff';b.textContent='Desativar avisos em segundo plano';b.onclick=async()=>{try{await pushRequest({action:'cancel'});await pushSub?.unsubscribe()}catch{}pushSub=null;lastRemote='';save('tixbus-remote-watch','');save(PUSH_ON,'0');save(PREF,'0');delete document.documentElement.dataset.tixPush;b.remove()};d.append(b);
    },0)
   });
  }
  refresh();welcome();
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();


/* Monochrome payment marks in dark and full-black themes. */
(() => {
  if (typeof document === "undefined" || document.getElementById("tix-dark-payment-logos")) return;
  const style = document.createElement("style");
  style.id = "tix-dark-payment-logos";
  style.textContent = `
    html[data-theme="dark"] .fare-brands img,
    html[data-theme="dark"] img.fare-metrocard {
      filter: brightness(0) invert(1);
    }
  `;
  document.head?.appendChild?.(style);
})();
